create table public.trip_plans (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  chapter_id uuid references public.chapters(id) on delete set null,
  title text not null,
  country text,
  start_date date,
  end_date date,
  share_token text not null unique,
  show_on_chapter boolean not null default false,
  companion_enabled boolean not null default false,
  pin_hash text,
  pin_salt text,
  pin_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index trip_plans_chapter_id_unique
  on public.trip_plans(chapter_id)
  where chapter_id is not null;

create index trip_plans_owner_id_idx on public.trip_plans(owner_id);
create index trip_plans_share_token_idx on public.trip_plans(share_token);

create table public.trip_plan_days (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.trip_plans(id) on delete cascade,
  day_number integer not null,
  plan_date date,
  title text not null default '',
  summary text,
  linked_subchapter_id uuid references public.chapters(id) on delete set null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index trip_plan_days_plan_sort_idx
  on public.trip_plan_days(plan_id, sort_order);

create table public.trip_plan_stops (
  id uuid primary key default gen_random_uuid(),
  day_id uuid not null references public.trip_plan_days(id) on delete cascade,
  plan_id uuid not null references public.trip_plans(id) on delete cascade,
  start_time text,
  title text not null,
  address text,
  map_url text,
  drive_duration text,
  notes text,
  backup_option text,
  added_by text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index trip_plan_stops_day_sort_idx
  on public.trip_plan_stops(day_id, sort_order);

alter table public.trip_plans enable row level security;
alter table public.trip_plan_days enable row level security;
alter table public.trip_plan_stops enable row level security;

create policy "Trip plan owners can read plans"
on public.trip_plans
for select
to authenticated
using (owner_id = auth.uid());

create policy "Trip plan owners can create plans"
on public.trip_plans
for insert
to authenticated
with check (
  owner_id = auth.uid()
  and (
    chapter_id is null
    or exists (
      select 1
      from public.chapters chapter
      where chapter.id = trip_plans.chapter_id
        and chapter.owner_id = auth.uid()
        and chapter.parent_chapter_id is null
    )
  )
);

create policy "Trip plan owners can update plans"
on public.trip_plans
for update
to authenticated
using (owner_id = auth.uid())
with check (
  owner_id = auth.uid()
  and (
    chapter_id is null
    or exists (
      select 1
      from public.chapters chapter
      where chapter.id = trip_plans.chapter_id
        and chapter.owner_id = auth.uid()
        and chapter.parent_chapter_id is null
    )
  )
);

create policy "Trip plan owners can delete plans"
on public.trip_plans
for delete
to authenticated
using (owner_id = auth.uid());

create policy "Trip plan owners can read days"
on public.trip_plan_days
for select
to authenticated
using (
  exists (
    select 1
    from public.trip_plans plan
    where plan.id = trip_plan_days.plan_id
      and plan.owner_id = auth.uid()
  )
);

create policy "Trip plan owners can create days"
on public.trip_plan_days
for insert
to authenticated
with check (
  exists (
    select 1
    from public.trip_plans plan
    where plan.id = trip_plan_days.plan_id
      and plan.owner_id = auth.uid()
  )
  and (
    trip_plan_days.linked_subchapter_id is null
    or exists (
      select 1
      from public.trip_plans plan
      join public.chapters subchapter
        on subchapter.parent_chapter_id = plan.chapter_id
      where plan.id = trip_plan_days.plan_id
        and subchapter.id = trip_plan_days.linked_subchapter_id
        and plan.owner_id = auth.uid()
        and subchapter.owner_id = auth.uid()
    )
  )
);

create policy "Trip plan owners can update days"
on public.trip_plan_days
for update
to authenticated
using (
  exists (
    select 1
    from public.trip_plans plan
    where plan.id = trip_plan_days.plan_id
      and plan.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.trip_plans plan
    where plan.id = trip_plan_days.plan_id
      and plan.owner_id = auth.uid()
  )
  and (
    trip_plan_days.linked_subchapter_id is null
    or exists (
      select 1
      from public.trip_plans plan
      join public.chapters subchapter
        on subchapter.parent_chapter_id = plan.chapter_id
      where plan.id = trip_plan_days.plan_id
        and subchapter.id = trip_plan_days.linked_subchapter_id
        and plan.owner_id = auth.uid()
        and subchapter.owner_id = auth.uid()
    )
  )
);

create policy "Trip plan owners can delete days"
on public.trip_plan_days
for delete
to authenticated
using (
  exists (
    select 1
    from public.trip_plans plan
    where plan.id = trip_plan_days.plan_id
      and plan.owner_id = auth.uid()
  )
);

create policy "Trip plan owners can read stops"
on public.trip_plan_stops
for select
to authenticated
using (
  exists (
    select 1
    from public.trip_plans plan
    where plan.id = trip_plan_stops.plan_id
      and plan.owner_id = auth.uid()
  )
);

create policy "Trip plan owners can create stops"
on public.trip_plan_stops
for insert
to authenticated
with check (
  exists (
    select 1
    from public.trip_plans plan
    join public.trip_plan_days day on day.plan_id = plan.id
    where plan.id = trip_plan_stops.plan_id
      and day.id = trip_plan_stops.day_id
      and plan.owner_id = auth.uid()
  )
);

create policy "Trip plan owners can update stops"
on public.trip_plan_stops
for update
to authenticated
using (
  exists (
    select 1
    from public.trip_plans plan
    where plan.id = trip_plan_stops.plan_id
      and plan.owner_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.trip_plans plan
    join public.trip_plan_days day on day.plan_id = plan.id
    where plan.id = trip_plan_stops.plan_id
      and day.id = trip_plan_stops.day_id
      and plan.owner_id = auth.uid()
  )
);

create policy "Trip plan owners can delete stops"
on public.trip_plan_stops
for delete
to authenticated
using (
  exists (
    select 1
    from public.trip_plans plan
    where plan.id = trip_plan_stops.plan_id
      and plan.owner_id = auth.uid()
  )
);

revoke all on public.trip_plans from anon, authenticated;
revoke all on public.trip_plan_days from anon, authenticated;
revoke all on public.trip_plan_stops from anon, authenticated;
revoke select (pin_hash, pin_salt) on public.trip_plans from anon, authenticated;
grant select (
  id,
  owner_id,
  chapter_id,
  title,
  country,
  start_date,
  end_date,
  share_token,
  show_on_chapter,
  companion_enabled,
  pin_version,
  created_at,
  updated_at
) on public.trip_plans to authenticated;
grant insert (
  owner_id,
  chapter_id,
  title,
  country,
  start_date,
  end_date,
  share_token,
  show_on_chapter,
  companion_enabled,
  pin_version,
  created_at,
  updated_at
) on public.trip_plans to authenticated;
grant update (
  chapter_id,
  title,
  country,
  start_date,
  end_date,
  show_on_chapter,
  companion_enabled,
  pin_version,
  updated_at
) on public.trip_plans to authenticated;
grant delete on public.trip_plans to authenticated;

grant select, insert, update, delete on public.trip_plan_days to authenticated;
grant select, insert, update, delete on public.trip_plan_stops to authenticated;
