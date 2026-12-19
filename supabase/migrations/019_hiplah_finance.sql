-- 019_hiplah_finance.sql
-- 1. Add user currency preferences on public.profiles (preferred_currency, quick_converter_currency)
-- 2. Create hiplah Finance tables (expense_trackers, expense_tracker_members, expense_entries, expense_entry_splits)
-- 3. Add indexes, enable strict owner-only RLS policies, and configure column-scoped grants (excluding pin_hash/pin_salt)

-- 1. User currency preferences on profiles
alter table public.profiles
  add column if not exists preferred_currency text not null default 'USD',
  add column if not exists quick_converter_currency text;

-- 2. Core Finance tables
create table if not exists public.expense_trackers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  base_currency text not null default 'USD',
  fx_rates jsonb not null default '{}'::jsonb,
  chapter_id uuid unique references public.chapters(id) on delete set null,
  plan_id uuid unique references public.trip_plans(id) on delete set null,
  share_token text not null unique,
  companion_enabled boolean not null default false,
  pin_hash text,
  pin_salt text,
  pin_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.expense_tracker_members (
  id uuid primary key default gen_random_uuid(),
  tracker_id uuid not null references public.expense_trackers(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.expense_entries (
  id uuid primary key default gen_random_uuid(),
  tracker_id uuid not null references public.expense_trackers(id) on delete cascade,
  client_tx_id text,
  entry_type text not null default 'expense' check (entry_type in ('expense', 'settlement')),
  title text not null,
  category text not null default 'General',
  amount_minor integer not null check (amount_minor > 0),
  currency text not null,
  fx_rate numeric(18, 8) not null check (fx_rate > 0),
  base_amount_minor integer not null check (base_amount_minor >= 0),
  paid_by_member_id uuid not null references public.expense_tracker_members(id) on delete restrict,
  split_type text not null default 'equal' check (split_type in ('equal', 'exact', 'shares', 'settlement')),
  plan_day_id uuid references public.trip_plan_days(id) on delete set null,
  expense_date date,
  notes text,
  added_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.expense_entry_splits (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.expense_entries(id) on delete cascade,
  member_id uuid not null references public.expense_tracker_members(id) on delete restrict,
  share_value numeric(12, 4),
  amount_minor integer not null check (amount_minor >= 0),
  base_amount_minor integer not null check (base_amount_minor >= 0)
);

-- 3. Indexes
create index if not exists expense_trackers_owner_id_idx
  on public.expense_trackers(owner_id);

create index if not exists expense_trackers_share_token_idx
  on public.expense_trackers(share_token);

create index if not exists expense_tracker_members_tracker_sort_idx
  on public.expense_tracker_members(tracker_id, sort_order);

create index if not exists expense_entries_tracker_created_idx
  on public.expense_entries(tracker_id, created_at desc);

create index if not exists expense_entries_plan_day_id_idx
  on public.expense_entries(plan_day_id)
  where plan_day_id is not null;

create unique index if not exists expense_entries_tracker_client_tx_id_unique
  on public.expense_entries(tracker_id, client_tx_id)
  where client_tx_id is not null;

create index if not exists expense_entry_splits_entry_id_idx
  on public.expense_entry_splits(entry_id);

create index if not exists expense_entry_splits_member_id_idx
  on public.expense_entry_splits(member_id);

-- 4. Enable RLS
alter table public.expense_trackers enable row level security;
alter table public.expense_tracker_members enable row level security;
alter table public.expense_entries enable row level security;
alter table public.expense_entry_splits enable row level security;

-- 5. Owner-only RLS policies
drop policy if exists "Expense tracker owners can read trackers" on public.expense_trackers;
create policy "Expense tracker owners can read trackers"
on public.expense_trackers
for select
to authenticated
using (owner_id = auth.uid());

drop policy if exists "Expense tracker owners can create trackers" on public.expense_trackers;
create policy "Expense tracker owners can create trackers"
on public.expense_trackers
for insert
to authenticated
with check (
  owner_id = auth.uid()
  and (
    chapter_id is null
    or exists (
      select 1
      from public.chapters ch
      where ch.id = expense_trackers.chapter_id
        and ch.owner_id = auth.uid()
        and ch.parent_chapter_id is null
    )
  )
  and (
    plan_id is null
    or exists (
      select 1
      from public.trip_plans tp
      where tp.id = expense_trackers.plan_id
        and tp.owner_id = auth.uid()
    )
  )
);

drop policy if exists "Expense tracker owners can update trackers" on public.expense_trackers;
create policy "Expense tracker owners can update trackers"
on public.expense_trackers
for update
to authenticated
using (owner_id = auth.uid())
with check (
  owner_id = auth.uid()
  and (
    chapter_id is null
    or exists (
      select 1
      from public.chapters ch
      where ch.id = expense_trackers.chapter_id
        and ch.owner_id = auth.uid()
        and ch.parent_chapter_id is null
    )
  )
  and (
    plan_id is null
    or exists (
      select 1
      from public.trip_plans tp
      where tp.id = expense_trackers.plan_id
        and tp.owner_id = auth.uid()
    )
  )
);

drop policy if exists "Expense tracker owners can delete trackers" on public.expense_trackers;
create policy "Expense tracker owners can delete trackers"
on public.expense_trackers
for delete
to authenticated
using (owner_id = auth.uid());

-- Members policies
drop policy if exists "Expense tracker owners can read members" on public.expense_tracker_members;
create policy "Expense tracker owners can read members"
on public.expense_tracker_members
for select
to authenticated
using (
  exists (
    select 1
    from public.expense_trackers et
    where et.id = expense_tracker_members.tracker_id
      and et.owner_id = auth.uid()
  )
);

drop policy if exists "Expense tracker owners can create members" on public.expense_tracker_members;
create policy "Expense tracker owners can create members"
on public.expense_tracker_members
for insert
to authenticated
with check (
  exists (
    select 1
    from public.expense_trackers et
    where et.id = expense_tracker_members.tracker_id
      and et.owner_id = auth.uid()
  )
);

drop policy if exists "Expense tracker owners can update members" on public.expense_tracker_members;
create policy "Expense tracker owners can update members"
on public.expense_tracker_members
for update
to authenticated
using (
  exists (
    select 1
    from public.expense_trackers et
    where et.id = expense_tracker_members.tracker_id
      and et.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.expense_trackers et
    where et.id = expense_tracker_members.tracker_id
      and et.owner_id = auth.uid()
  )
);

drop policy if exists "Expense tracker owners can delete members" on public.expense_tracker_members;
create policy "Expense tracker owners can delete members"
on public.expense_tracker_members
for delete
to authenticated
using (
  exists (
    select 1
    from public.expense_trackers et
    where et.id = expense_tracker_members.tracker_id
      and et.owner_id = auth.uid()
  )
);

-- Entries policies
drop policy if exists "Expense tracker owners can read entries" on public.expense_entries;
create policy "Expense tracker owners can read entries"
on public.expense_entries
for select
to authenticated
using (
  exists (
    select 1
    from public.expense_trackers et
    where et.id = expense_entries.tracker_id
      and et.owner_id = auth.uid()
  )
);

drop policy if exists "Expense tracker owners can create entries" on public.expense_entries;
create policy "Expense tracker owners can create entries"
on public.expense_entries
for insert
to authenticated
with check (
  exists (
    select 1
    from public.expense_trackers et
    where et.id = expense_entries.tracker_id
      and et.owner_id = auth.uid()
  )
  and exists (
    select 1
    from public.expense_tracker_members etm
    where etm.id = expense_entries.paid_by_member_id
      and etm.tracker_id = expense_entries.tracker_id
  )
);

drop policy if exists "Expense tracker owners can update entries" on public.expense_entries;
create policy "Expense tracker owners can update entries"
on public.expense_entries
for update
to authenticated
using (
  exists (
    select 1
    from public.expense_trackers et
    where et.id = expense_entries.tracker_id
      and et.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.expense_trackers et
    where et.id = expense_entries.tracker_id
      and et.owner_id = auth.uid()
  )
  and exists (
    select 1
    from public.expense_tracker_members etm
    where etm.id = expense_entries.paid_by_member_id
      and etm.tracker_id = expense_entries.tracker_id
  )
);

drop policy if exists "Expense tracker owners can delete entries" on public.expense_entries;
create policy "Expense tracker owners can delete entries"
on public.expense_entries
for delete
to authenticated
using (
  exists (
    select 1
    from public.expense_trackers et
    where et.id = expense_entries.tracker_id
      and et.owner_id = auth.uid()
  )
);

-- Entry splits policies
drop policy if exists "Expense tracker owners can read splits" on public.expense_entry_splits;
create policy "Expense tracker owners can read splits"
on public.expense_entry_splits
for select
to authenticated
using (
  exists (
    select 1
    from public.expense_entries ee
    join public.expense_trackers et on et.id = ee.tracker_id
    where ee.id = expense_entry_splits.entry_id
      and et.owner_id = auth.uid()
  )
);

drop policy if exists "Expense tracker owners can create splits" on public.expense_entry_splits;
create policy "Expense tracker owners can create splits"
on public.expense_entry_splits
for insert
to authenticated
with check (
  exists (
    select 1
    from public.expense_entries ee
    join public.expense_trackers et on et.id = ee.tracker_id
    join public.expense_tracker_members etm
      on etm.id = expense_entry_splits.member_id
      and etm.tracker_id = ee.tracker_id
    where ee.id = expense_entry_splits.entry_id
      and et.owner_id = auth.uid()
  )
);

drop policy if exists "Expense tracker owners can update splits" on public.expense_entry_splits;
create policy "Expense tracker owners can update splits"
on public.expense_entry_splits
for update
to authenticated
using (
  exists (
    select 1
    from public.expense_entries ee
    join public.expense_trackers et on et.id = ee.tracker_id
    where ee.id = expense_entry_splits.entry_id
      and et.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.expense_entries ee
    join public.expense_trackers et on et.id = ee.tracker_id
    join public.expense_tracker_members etm
      on etm.id = expense_entry_splits.member_id
      and etm.tracker_id = ee.tracker_id
    where ee.id = expense_entry_splits.entry_id
      and et.owner_id = auth.uid()
  )
);

drop policy if exists "Expense tracker owners can delete splits" on public.expense_entry_splits;
create policy "Expense tracker owners can delete splits"
on public.expense_entry_splits
for delete
to authenticated
using (
  exists (
    select 1
    from public.expense_entries ee
    join public.expense_trackers et on et.id = ee.tracker_id
    where ee.id = expense_entry_splits.entry_id
      and et.owner_id = auth.uid()
  )
);

-- 6. Revoke all from anon & authenticated, then apply minimal grants (no anon access; pin_hash/pin_salt excluded)
revoke all on public.expense_trackers from anon, authenticated;
revoke all on public.expense_tracker_members from anon, authenticated;
revoke all on public.expense_entries from anon, authenticated;
revoke all on public.expense_entry_splits from anon, authenticated;
revoke select (pin_hash, pin_salt) on public.expense_trackers from anon, authenticated;

grant select (
  id,
  owner_id,
  title,
  base_currency,
  fx_rates,
  chapter_id,
  plan_id,
  share_token,
  companion_enabled,
  pin_version,
  created_at,
  updated_at
) on public.expense_trackers to authenticated;

grant insert (
  owner_id,
  title,
  base_currency,
  fx_rates,
  chapter_id,
  plan_id,
  share_token,
  companion_enabled,
  pin_version,
  created_at,
  updated_at
) on public.expense_trackers to authenticated;

grant update (
  title,
  base_currency,
  fx_rates,
  chapter_id,
  plan_id,
  companion_enabled,
  pin_version,
  updated_at
) on public.expense_trackers to authenticated;

grant delete on public.expense_trackers to authenticated;

grant select, insert, update, delete on public.expense_tracker_members to authenticated;
grant select, insert, update, delete on public.expense_entries to authenticated;
grant select, insert, update, delete on public.expense_entry_splits to authenticated;
