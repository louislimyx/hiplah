-- 021_hiplah_vault.sql
-- 1. Create hiplah Vault tables (trip_vaults, vault_bookings with end_timezone, vault_attachments)
-- 2. Add indexes, enable strict owner-only RLS policies, and apply column-scoped grants (excluding pin_hash/pin_salt, zero anon access)
-- 3. Update public.get_user_quota_usage() to include vault_attachments.file_size_bytes in the unified 500 MB account storage quota

-- 1. Core Vault tables
create table if not exists public.trip_vaults (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  country text,
  start_date date,
  end_date date,
  chapter_id uuid references public.chapters(id) on delete set null,
  plan_id uuid references public.trip_plans(id) on delete set null,
  finance_tracker_id uuid references public.expense_trackers(id) on delete set null,
  share_token text not null unique,
  companion_enabled boolean not null default false,
  pin_hash text,
  pin_salt text,
  pin_version integer not null default 1,
  inbound_email_token text unique,
  inbound_email_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.vault_bookings (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null references public.trip_vaults(id) on delete cascade,
  category text not null default 'other' check (
    category in (
      'flight',
      'hotel',
      'car_rental',
      'train_ferry',
      'tour',
      'ticket',
      'insurance',
      'other'
    )
  ),
  status text not null default 'confirmed' check (
    status in ('confirmed', 'pending', 'cancelled')
  ),
  visibility text not null default 'personal' check (
    visibility in ('personal', 'shared')
  ),
  title text not null,
  provider text,
  confirmation_code text,
  start_at timestamptz,
  end_at timestamptz,
  timezone text,
  end_timezone text,
  all_day boolean not null default false,
  location_name text,
  address text,
  local_address text,
  map_url text,
  free_cancel_until timestamptz,
  amount_minor integer check (amount_minor is null or amount_minor >= 0),
  currency text,
  details_json jsonb not null default '{}'::jsonb,
  notes text,
  pushed_plan_stop_id uuid references public.trip_plan_stops(id) on delete set null,
  pushed_finance_entry_id uuid references public.expense_entries(id) on delete set null,
  source_type text not null default 'manual' check (
    source_type in ('manual', 'ai_import', 'email_inbound')
  ),
  source_ref text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.vault_attachments (
  id uuid primary key default gen_random_uuid(),
  vault_id uuid not null references public.trip_vaults(id) on delete cascade,
  booking_id uuid not null references public.vault_bookings(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  r2_key text not null unique,
  original_filename text not null,
  mime_type text not null check (
    mime_type in (
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp'
    )
  ),
  file_size_bytes bigint not null check (
    file_size_bytes > 0 and file_size_bytes <= 10485760
  ),
  file_hash text,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. Indexes
create index if not exists trip_vaults_owner_id_idx
  on public.trip_vaults(owner_id);

create unique index if not exists trip_vaults_chapter_id_unique
  on public.trip_vaults(chapter_id)
  where chapter_id is not null;

create unique index if not exists trip_vaults_plan_id_unique
  on public.trip_vaults(plan_id)
  where plan_id is not null;

create unique index if not exists trip_vaults_finance_tracker_id_unique
  on public.trip_vaults(finance_tracker_id)
  where finance_tracker_id is not null;

create index if not exists trip_vaults_share_token_idx
  on public.trip_vaults(share_token);

create unique index if not exists trip_vaults_inbound_email_token_unique
  on public.trip_vaults(inbound_email_token)
  where inbound_email_token is not null;

create index if not exists vault_bookings_vault_start_idx
  on public.vault_bookings(vault_id, start_at asc nulls last, sort_order asc);

create index if not exists vault_bookings_vault_visibility_idx
  on public.vault_bookings(vault_id, visibility);

create index if not exists vault_bookings_free_cancel_idx
  on public.vault_bookings(vault_id, free_cancel_until)
  where free_cancel_until is not null and status <> 'cancelled';

create unique index if not exists vault_bookings_source_ref_unique
  on public.vault_bookings(vault_id, source_ref)
  where source_ref is not null;

create index if not exists vault_attachments_booking_idx
  on public.vault_attachments(booking_id, is_primary desc, created_at asc);

create index if not exists vault_attachments_vault_idx
  on public.vault_attachments(vault_id);

create index if not exists vault_attachments_owner_idx
  on public.vault_attachments(owner_id);

-- 3. Enable RLS
alter table public.trip_vaults enable row level security;
alter table public.vault_bookings enable row level security;
alter table public.vault_attachments enable row level security;

-- 4. Owner-only RLS policies
drop policy if exists "Vault owners can read vaults" on public.trip_vaults;
create policy "Vault owners can read vaults"
on public.trip_vaults
for select
to authenticated
using (owner_id = auth.uid());

drop policy if exists "Vault owners can create vaults" on public.trip_vaults;
create policy "Vault owners can create vaults"
on public.trip_vaults
for insert
to authenticated
with check (
  owner_id = auth.uid()
  and (
    chapter_id is null
    or exists (
      select 1
      from public.chapters as ch
      where ch.id = trip_vaults.chapter_id
        and ch.owner_id = auth.uid()
        and ch.parent_chapter_id is null
    )
  )
  and (
    plan_id is null
    or exists (
      select 1
      from public.trip_plans as tp
      where tp.id = trip_vaults.plan_id
        and tp.owner_id = auth.uid()
    )
  )
  and (
    finance_tracker_id is null
    or exists (
      select 1
      from public.expense_trackers as et
      where et.id = trip_vaults.finance_tracker_id
        and et.owner_id = auth.uid()
    )
  )
);

drop policy if exists "Vault owners can update vaults" on public.trip_vaults;
create policy "Vault owners can update vaults"
on public.trip_vaults
for update
to authenticated
using (owner_id = auth.uid())
with check (
  owner_id = auth.uid()
  and (
    chapter_id is null
    or exists (
      select 1
      from public.chapters as ch
      where ch.id = trip_vaults.chapter_id
        and ch.owner_id = auth.uid()
        and ch.parent_chapter_id is null
    )
  )
  and (
    plan_id is null
    or exists (
      select 1
      from public.trip_plans as tp
      where tp.id = trip_vaults.plan_id
        and tp.owner_id = auth.uid()
    )
  )
  and (
    finance_tracker_id is null
    or exists (
      select 1
      from public.expense_trackers as et
      where et.id = trip_vaults.finance_tracker_id
        and et.owner_id = auth.uid()
    )
  )
);

drop policy if exists "Vault owners can delete vaults" on public.trip_vaults;
create policy "Vault owners can delete vaults"
on public.trip_vaults
for delete
to authenticated
using (owner_id = auth.uid());

-- Bookings policies
drop policy if exists "Vault owners can read bookings" on public.vault_bookings;
create policy "Vault owners can read bookings"
on public.vault_bookings
for select
to authenticated
using (
  exists (
    select 1
    from public.trip_vaults as tv
    where tv.id = vault_bookings.vault_id
      and tv.owner_id = auth.uid()
  )
);

drop policy if exists "Vault owners can create bookings" on public.vault_bookings;
create policy "Vault owners can create bookings"
on public.vault_bookings
for insert
to authenticated
with check (
  exists (
    select 1
    from public.trip_vaults as tv
    where tv.id = vault_bookings.vault_id
      and tv.owner_id = auth.uid()
  )
);

drop policy if exists "Vault owners can update bookings" on public.vault_bookings;
create policy "Vault owners can update bookings"
on public.vault_bookings
for update
to authenticated
using (
  exists (
    select 1
    from public.trip_vaults as tv
    where tv.id = vault_bookings.vault_id
      and tv.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.trip_vaults as tv
    where tv.id = vault_bookings.vault_id
      and tv.owner_id = auth.uid()
  )
);

drop policy if exists "Vault owners can delete bookings" on public.vault_bookings;
create policy "Vault owners can delete bookings"
on public.vault_bookings
for delete
to authenticated
using (
  exists (
    select 1
    from public.trip_vaults as tv
    where tv.id = vault_bookings.vault_id
      and tv.owner_id = auth.uid()
  )
);

-- Attachments policies
drop policy if exists "Vault owners can read attachments" on public.vault_attachments;
create policy "Vault owners can read attachments"
on public.vault_attachments
for select
to authenticated
using (
  owner_id = auth.uid()
  and exists (
    select 1
    from public.trip_vaults as tv
    where tv.id = vault_attachments.vault_id
      and tv.owner_id = auth.uid()
  )
);

drop policy if exists "Vault owners can create attachments" on public.vault_attachments;
create policy "Vault owners can create attachments"
on public.vault_attachments
for insert
to authenticated
with check (
  owner_id = auth.uid()
  and exists (
    select 1
    from public.vault_bookings as vb
    join public.trip_vaults as tv on tv.id = vb.vault_id
    where vb.id = vault_attachments.booking_id
      and vb.vault_id = vault_attachments.vault_id
      and tv.owner_id = auth.uid()
  )
);

drop policy if exists "Vault owners can update attachments" on public.vault_attachments;
create policy "Vault owners can update attachments"
on public.vault_attachments
for update
to authenticated
using (
  owner_id = auth.uid()
  and exists (
    select 1
    from public.trip_vaults as tv
    where tv.id = vault_attachments.vault_id
      and tv.owner_id = auth.uid()
  )
)
with check (
  owner_id = auth.uid()
  and exists (
    select 1
    from public.vault_bookings as vb
    join public.trip_vaults as tv on tv.id = vb.vault_id
    where vb.id = vault_attachments.booking_id
      and vb.vault_id = vault_attachments.vault_id
      and tv.owner_id = auth.uid()
  )
);

drop policy if exists "Vault owners can delete attachments" on public.vault_attachments;
create policy "Vault owners can delete attachments"
on public.vault_attachments
for delete
to authenticated
using (
  owner_id = auth.uid()
  and exists (
    select 1
    from public.trip_vaults as tv
    where tv.id = vault_attachments.vault_id
      and tv.owner_id = auth.uid()
  )
);

-- 5. Revoke all from anon & authenticated, then apply minimal grants (zero anon access; pin_hash/pin_salt excluded)
revoke all on public.trip_vaults from anon, authenticated;
revoke all on public.vault_bookings from anon, authenticated;
revoke all on public.vault_attachments from anon, authenticated;
revoke select (pin_hash, pin_salt) on public.trip_vaults from anon, authenticated;

grant select (
  id,
  owner_id,
  title,
  country,
  start_date,
  end_date,
  chapter_id,
  plan_id,
  finance_tracker_id,
  share_token,
  companion_enabled,
  pin_version,
  inbound_email_token,
  inbound_email_enabled,
  created_at,
  updated_at
) on public.trip_vaults to authenticated;

grant insert (
  owner_id,
  title,
  country,
  start_date,
  end_date,
  chapter_id,
  plan_id,
  finance_tracker_id,
  share_token,
  companion_enabled,
  pin_version,
  inbound_email_token,
  inbound_email_enabled,
  created_at,
  updated_at
) on public.trip_vaults to authenticated;

grant update (
  title,
  country,
  start_date,
  end_date,
  chapter_id,
  plan_id,
  finance_tracker_id,
  companion_enabled,
  pin_version,
  inbound_email_token,
  inbound_email_enabled,
  updated_at
) on public.trip_vaults to authenticated;

grant delete on public.trip_vaults to authenticated;

grant select, insert, update, delete on public.vault_bookings to authenticated;
grant select, insert, update, delete on public.vault_attachments to authenticated;

-- 6. Update unified account storage quota RPC to include vault_attachments
create or replace function public.get_user_quota_usage()
returns table (
  top_level_chapter_count bigint,
  total_storage_bytes bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce((
      select count(*)::bigint
      from public.chapters as c
      where c.owner_id = auth.uid()
        and c.parent_chapter_id is null
    ), 0)::bigint as top_level_chapter_count,
    (
      coalesce((
        select sum(p.file_size_bytes)::bigint
        from public.photos as p
        join public.chapters as c on c.id = p.chapter_id
        where c.owner_id = auth.uid()
      ), 0)::bigint
      +
      coalesce((
        select sum(va.file_size_bytes)::bigint
        from public.vault_attachments as va
        where va.owner_id = auth.uid()
      ), 0)::bigint
    )::bigint as total_storage_bytes;
$$;

revoke all on function public.get_user_quota_usage() from public, anon, authenticated;
grant execute on function public.get_user_quota_usage() to authenticated;
