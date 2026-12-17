-- 018_security_and_exif_hardening.sql
-- 1. Add shutter_speed, gps_latitude, and gps_longitude to public.photos.
-- 2. Add durable rate limiting table and service-only RPCs.
-- 3. Lock down companion plan RPCs to service_role only (preventing anon PIN bypass),
--    adding owner-override flag, stop limits, and URL protocol checks.
-- 4. Enforce chapter visibility inside get_public_chapter_trip_plan.
-- 5. Lock down unused legacy public.interactions writes.

-- 1. Photo EXIF extensions (shutter speed & optional GPS coordinates)
alter table public.photos
  add column if not exists shutter_speed text,
  add column if not exists gps_latitude double precision,
  add column if not exists gps_longitude double precision;

alter table public.photos
  drop constraint if exists photos_gps_latitude_range_check,
  drop constraint if exists photos_gps_longitude_range_check;

alter table public.photos
  add constraint photos_gps_latitude_range_check
    check (gps_latitude is null or gps_latitude between -90 and 90),
  add constraint photos_gps_longitude_range_check
    check (gps_longitude is null or gps_longitude between -180 and 180);

-- 2. Durable rate limiting table & service-only RPCs
create table if not exists public.rate_limit_events (
  id bigint generated always as identity primary key,
  bucket text not null,
  created_at timestamptz not null default now()
);

create index if not exists rate_limit_events_bucket_created_idx
  on public.rate_limit_events (bucket, created_at desc);

alter table public.rate_limit_events enable row level security;
revoke all on public.rate_limit_events from public, anon, authenticated;

create or replace function public.consume_rate_limit(
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
)
returns table (
  allowed boolean,
  retry_after_seconds integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cutoff timestamptz;
  v_count integer;
  v_oldest timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext(p_bucket));
  v_cutoff := now() - make_interval(secs => greatest(1, p_window_seconds));

  delete from public.rate_limit_events as rle
  where rle.bucket = p_bucket
    and rle.created_at < v_cutoff;

  select count(*), min(rle.created_at)
  into v_count, v_oldest
  from public.rate_limit_events as rle
  where rle.bucket = p_bucket;

  if v_count >= p_limit then
    return query
    select
      false,
      greatest(
        1,
        ceil(
          extract(
            epoch from ((v_oldest + make_interval(secs => greatest(1, p_window_seconds))) - now())
          )
        )::integer
      );
    return;
  end if;

  insert into public.rate_limit_events (bucket)
  values (p_bucket);

  return query
  select true, 0;
end;
$$;

create or replace function public.check_rate_limit_count(
  p_bucket text,
  p_window_seconds integer
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cutoff timestamptz;
  v_count integer;
begin
  v_cutoff := now() - make_interval(secs => greatest(1, p_window_seconds));

  delete from public.rate_limit_events as rle
  where rle.bucket = p_bucket
    and rle.created_at < v_cutoff;

  select count(*)::integer
  into v_count
  from public.rate_limit_events as rle
  where rle.bucket = p_bucket;

  return coalesce(v_count, 0);
end;
$$;

create or replace function public.record_rate_limit_event(
  p_bucket text,
  p_window_seconds integer
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cutoff timestamptz;
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtext(p_bucket));
  v_cutoff := now() - make_interval(secs => greatest(1, p_window_seconds));

  delete from public.rate_limit_events as rle
  where rle.bucket = p_bucket
    and rle.created_at < v_cutoff;

  insert into public.rate_limit_events (bucket)
  values (p_bucket);

  select count(*)::integer
  into v_count
  from public.rate_limit_events as rle
  where rle.bucket = p_bucket;

  return coalesce(v_count, 0);
end;
$$;

create or replace function public.clear_rate_limit_bucket(
  p_bucket text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.rate_limit_events as rle
  where rle.bucket = p_bucket;
end;
$$;

revoke all on function public.consume_rate_limit(text, integer, integer) from public, anon, authenticated;
revoke all on function public.check_rate_limit_count(text, integer) from public, anon, authenticated;
revoke all on function public.record_rate_limit_event(text, integer) from public, anon, authenticated;
revoke all on function public.clear_rate_limit_bucket(text) from public, anon, authenticated;

grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;
grant execute on function public.check_rate_limit_count(text, integer) to service_role;
grant execute on function public.record_rate_limit_event(text, integer) to service_role;
grant execute on function public.clear_rate_limit_bucket(text) to service_role;

-- 3. Lock down companion RPCs to service_role only (no anon/authenticated direct access)
revoke all on function public.get_trip_plan_companion_auth(text) from public, anon, authenticated;
grant execute on function public.get_trip_plan_companion_auth(text) to service_role;

drop function if exists public.get_trip_plan_companion_details(uuid);
drop function if exists public.companion_add_trip_plan_day(uuid, text, date, text, text, text, text, text[]);
drop function if exists public.companion_update_trip_plan_day(uuid, uuid, text, date, text, text, text, text, text[]);
drop function if exists public.companion_add_trip_plan_stop(uuid, uuid, text, text, text, text, text, text, text, text);
drop function if exists public.companion_update_trip_plan_stop(uuid, uuid, text, text, text, text, text, text, text);
drop function if exists public.companion_delete_trip_plan_stop(uuid, uuid);
drop function if exists public.companion_reorder_trip_plan_stops(uuid, uuid, uuid[]);

create or replace function public.get_trip_plan_companion_details(
  p_plan_id uuid,
  p_allow_owner boolean default false
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'plan', jsonb_build_object(
      'id', tp.id,
      'owner_id', tp.owner_id,
      'chapter_id', tp.chapter_id,
      'title', tp.title,
      'country', tp.country,
      'start_date', tp.start_date,
      'end_date', tp.end_date,
      'show_on_chapter', tp.show_on_chapter,
      'companion_enabled', tp.companion_enabled,
      'pin_version', tp.pin_version,
      'created_at', tp.created_at,
      'updated_at', tp.updated_at,
      'linked_chapter', null
    ),
    'days', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', tpd.id,
          'plan_id', tpd.plan_id,
          'day_number', tpd.day_number,
          'plan_date', tpd.plan_date,
          'title', tpd.title,
          'summary', tpd.summary,
          'night_area', tpd.night_area,
          'stay_name', tpd.stay_name,
          'stay_map_url', tpd.stay_map_url,
          'transports', tpd.transports,
          'linked_subchapter_id', null,
          'sort_order', tpd.sort_order,
          'created_at', tpd.created_at,
          'updated_at', tpd.updated_at,
          'linked_subchapter', null
        )
        order by tpd.sort_order, tpd.created_at
      )
      from public.trip_plan_days as tpd
      where tpd.plan_id = tp.id
    ), '[]'::jsonb),
    'stops', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', tps.id,
          'day_id', tps.day_id,
          'plan_id', tps.plan_id,
          'start_time', tps.start_time,
          'title', tps.title,
          'address', tps.address,
          'map_url', tps.map_url,
          'drive_duration', tps.drive_duration,
          'notes', tps.notes,
          'backup_option', tps.backup_option,
          'added_by', tps.added_by,
          'sort_order', tps.sort_order,
          'created_at', tps.created_at,
          'updated_at', tps.updated_at
        )
        order by tps.sort_order, tps.created_at
      )
      from public.trip_plan_stops as tps
      where tps.plan_id = tp.id
    ), '[]'::jsonb),
    'unlinkedChapters', '[]'::jsonb
  )
  from public.trip_plans as tp
  where tp.id = p_plan_id
    and (tp.companion_enabled = true or p_allow_owner = true);
$$;

create or replace function public.companion_add_trip_plan_day(
  p_plan_id uuid,
  p_title text default null,
  p_plan_date date default null,
  p_summary text default null,
  p_night_area text default null,
  p_stay_name text default null,
  p_stay_map_url text default null,
  p_transports text[] default '{}',
  p_allow_owner boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_day public.trip_plan_days%rowtype;
  v_stay_map_url text;
begin
  if not exists (
    select 1
    from public.trip_plans as tp
    where tp.id = p_plan_id
      and (tp.companion_enabled = true or p_allow_owner = true)
  ) then
    raise exception 'Companion access is not active';
  end if;
  if (
    select count(*)
    from public.trip_plan_days as tpd_count
    where tpd_count.plan_id = p_plan_id
  ) >= 31 then
    raise exception 'Plans are limited to 31 days';
  end if;

  v_stay_map_url := nullif(trim(p_stay_map_url), '');
  if v_stay_map_url is not null and v_stay_map_url !~* '^https?://' then
    raise exception 'Stay map link must use http or https';
  end if;

  insert into public.trip_plan_days as tpd_new (
    plan_id,
    day_number,
    plan_date,
    title,
    summary,
    night_area,
    stay_name,
    stay_map_url,
    transports,
    sort_order
  )
  select
    p_plan_id,
    coalesce(max(tpd.day_number), 0) + 1,
    coalesce(p_plan_date, max(tpd.plan_date) + 1),
    coalesce(
      nullif(trim(p_title), ''),
      'Day ' || (coalesce(max(tpd.day_number), 0) + 1)
    ),
    nullif(trim(p_summary), ''),
    nullif(trim(p_night_area), ''),
    nullif(trim(p_stay_name), ''),
    v_stay_map_url,
    coalesce(p_transports, '{}'),
    coalesce(max(tpd.sort_order), -1) + 1
  from public.trip_plan_days as tpd
  where tpd.plan_id = p_plan_id
  returning tpd_new.* into v_new_day;

  return to_jsonb(v_new_day);
end;
$$;

create or replace function public.companion_update_trip_plan_day(
  p_plan_id uuid,
  p_day_id uuid,
  p_title text,
  p_plan_date date,
  p_summary text,
  p_night_area text default null,
  p_stay_name text default null,
  p_stay_map_url text default null,
  p_transports text[] default '{}',
  p_allow_owner boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated_day public.trip_plan_days%rowtype;
  v_stay_map_url text;
begin
  if not exists (
    select 1
    from public.trip_plans as tp
    where tp.id = p_plan_id
      and (tp.companion_enabled = true or p_allow_owner = true)
  ) then
    raise exception 'Companion access is not active';
  end if;
  if nullif(trim(p_title), '') is null then
    raise exception 'Day title is required';
  end if;

  v_stay_map_url := nullif(trim(p_stay_map_url), '');
  if v_stay_map_url is not null and v_stay_map_url !~* '^https?://' then
    raise exception 'Stay map link must use http or https';
  end if;

  update public.trip_plan_days as tpd
  set
    title = trim(p_title),
    plan_date = p_plan_date,
    summary = nullif(trim(p_summary), ''),
    night_area = nullif(trim(p_night_area), ''),
    stay_name = nullif(trim(p_stay_name), ''),
    stay_map_url = v_stay_map_url,
    transports = coalesce(p_transports, '{}'),
    updated_at = now()
  where tpd.id = p_day_id
    and tpd.plan_id = p_plan_id
  returning tpd.* into v_updated_day;

  if not found then
    raise exception 'Plan day not found';
  end if;
  return to_jsonb(v_updated_day);
end;
$$;

create or replace function public.companion_add_trip_plan_stop(
  p_plan_id uuid,
  p_day_id uuid,
  p_start_time text,
  p_title text,
  p_address text,
  p_map_url text,
  p_drive_duration text,
  p_notes text,
  p_backup_option text,
  p_added_by text,
  p_allow_owner boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_stop public.trip_plan_stops%rowtype;
  v_map_url text;
begin
  if not exists (
    select 1
    from public.trip_plans as plan
    join public.trip_plan_days as day on day.plan_id = plan.id
    where plan.id = p_plan_id
      and (plan.companion_enabled = true or p_allow_owner = true)
      and day.id = p_day_id
  ) then
    raise exception 'Plan day is not available';
  end if;
  if nullif(trim(p_title), '') is null then
    raise exception 'Stop title is required';
  end if;
  if (
    select count(*)
    from public.trip_plan_stops as tps_day
    where tps_day.day_id = p_day_id
      and tps_day.plan_id = p_plan_id
  ) >= 40 then
    raise exception 'Days are limited to 40 stops';
  end if;
  if (
    select count(*)
    from public.trip_plan_stops as tps_total
    where tps_total.plan_id = p_plan_id
  ) >= 200 then
    raise exception 'Plans are limited to 200 stops';
  end if;

  v_map_url := nullif(trim(p_map_url), '');
  if v_map_url is not null and v_map_url !~* '^https?://' then
    raise exception 'Map URL must use http or https';
  end if;

  insert into public.trip_plan_stops as tps_new (
    plan_id, day_id, start_time, title, address, map_url,
    drive_duration, notes, backup_option, added_by, sort_order
  )
  select
    p_plan_id,
    p_day_id,
    nullif(trim(p_start_time), ''),
    trim(p_title),
    nullif(trim(p_address), ''),
    v_map_url,
    nullif(trim(p_drive_duration), ''),
    nullif(trim(p_notes), ''),
    nullif(trim(p_backup_option), ''),
    nullif(trim(p_added_by), ''),
    coalesce(max(tps.sort_order), -1) + 1
  from public.trip_plan_stops as tps
  where tps.day_id = p_day_id
    and tps.plan_id = p_plan_id
  returning tps_new.* into v_new_stop;

  return to_jsonb(v_new_stop);
end;
$$;

create or replace function public.companion_update_trip_plan_stop(
  p_plan_id uuid,
  p_stop_id uuid,
  p_start_time text,
  p_title text,
  p_address text,
  p_map_url text,
  p_drive_duration text,
  p_notes text,
  p_backup_option text,
  p_allow_owner boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated_stop public.trip_plan_stops%rowtype;
  v_map_url text;
begin
  if not exists (
    select 1
    from public.trip_plans as tp
    where tp.id = p_plan_id
      and (tp.companion_enabled = true or p_allow_owner = true)
  ) then
    raise exception 'Companion access is not active';
  end if;
  if nullif(trim(p_title), '') is null then
    raise exception 'Stop title is required';
  end if;

  v_map_url := nullif(trim(p_map_url), '');
  if v_map_url is not null and v_map_url !~* '^https?://' then
    raise exception 'Map URL must use http or https';
  end if;

  update public.trip_plan_stops as tps
  set
    start_time = nullif(trim(p_start_time), ''),
    title = trim(p_title),
    address = nullif(trim(p_address), ''),
    map_url = v_map_url,
    drive_duration = nullif(trim(p_drive_duration), ''),
    notes = nullif(trim(p_notes), ''),
    backup_option = nullif(trim(p_backup_option), ''),
    updated_at = now()
  where tps.id = p_stop_id
    and tps.plan_id = p_plan_id
  returning tps.* into v_updated_stop;

  if not found then
    raise exception 'Plan stop not found';
  end if;
  return to_jsonb(v_updated_stop);
end;
$$;

create or replace function public.companion_delete_trip_plan_stop(
  p_plan_id uuid,
  p_stop_id uuid,
  p_allow_owner boolean default false
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_did_delete boolean;
begin
  if not exists (
    select 1
    from public.trip_plans as tp
    where tp.id = p_plan_id
      and (tp.companion_enabled = true or p_allow_owner = true)
  ) then
    return false;
  end if;

  delete from public.trip_plan_stops as tps
  where tps.id = p_stop_id
    and tps.plan_id = p_plan_id
  returning true into v_did_delete;
  return coalesce(v_did_delete, false);
end;
$$;

create or replace function public.companion_reorder_trip_plan_stops(
  p_plan_id uuid,
  p_day_id uuid,
  p_ordered_stop_ids uuid[],
  p_allow_owner boolean default false
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_valid_count integer;
begin
  if not exists (
    select 1
    from public.trip_plans as plan
    join public.trip_plan_days as day on day.plan_id = plan.id
    where plan.id = p_plan_id
      and (plan.companion_enabled = true or p_allow_owner = true)
      and day.id = p_day_id
  ) then
    raise exception 'Plan day is not available';
  end if;

  select count(*) into v_valid_count
  from public.trip_plan_stops as tps
  where tps.plan_id = p_plan_id
    and tps.day_id = p_day_id;
  if coalesce(array_length(p_ordered_stop_ids, 1), 0) <> v_valid_count
    or exists (
      select 1
      from unnest(p_ordered_stop_ids) as ordered_id(id)
      where ordered_id.id not in (
        select tps.id
        from public.trip_plan_stops as tps
        where tps.plan_id = p_plan_id
          and tps.day_id = p_day_id
      )
    )
    or (
      select count(distinct ordered_id.id)
      from unnest(p_ordered_stop_ids) as ordered_id(id)
    ) <> v_valid_count
  then
    raise exception 'Order must include every stop once';
  end if;

  update public.trip_plan_stops as stop
  set
    sort_order = ordered_id.position - 1,
    updated_at = now()
  from unnest(p_ordered_stop_ids)
    with ordinality as ordered_id(id, position)
  where stop.id = ordered_id.id
    and stop.plan_id = p_plan_id
    and stop.day_id = p_day_id;
  return true;
end;
$$;

revoke all on function public.get_trip_plan_companion_details(uuid, boolean) from public, anon, authenticated;
revoke all on function public.companion_add_trip_plan_day(uuid, text, date, text, text, text, text, text[], boolean) from public, anon, authenticated;
revoke all on function public.companion_update_trip_plan_day(uuid, uuid, text, date, text, text, text, text, text[], boolean) from public, anon, authenticated;
revoke all on function public.companion_add_trip_plan_stop(uuid, uuid, text, text, text, text, text, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.companion_update_trip_plan_stop(uuid, uuid, text, text, text, text, text, text, text, boolean) from public, anon, authenticated;
revoke all on function public.companion_delete_trip_plan_stop(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.companion_reorder_trip_plan_stops(uuid, uuid, uuid[], boolean) from public, anon, authenticated;

grant execute on function public.get_trip_plan_companion_details(uuid, boolean) to service_role;
grant execute on function public.companion_add_trip_plan_day(uuid, text, date, text, text, text, text, text[], boolean) to service_role;
grant execute on function public.companion_update_trip_plan_day(uuid, uuid, text, date, text, text, text, text, text[], boolean) to service_role;
grant execute on function public.companion_add_trip_plan_stop(uuid, uuid, text, text, text, text, text, text, text, text, boolean) to service_role;
grant execute on function public.companion_update_trip_plan_stop(uuid, uuid, text, text, text, text, text, text, text, boolean) to service_role;
grant execute on function public.companion_delete_trip_plan_stop(uuid, uuid, boolean) to service_role;
grant execute on function public.companion_reorder_trip_plan_stops(uuid, uuid, uuid[], boolean) to service_role;

-- 4. Enforce chapter visibility inside get_public_chapter_trip_plan
create or replace function public.get_public_chapter_trip_plan(
  p_chapter_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'title', tp.title,
    'country', tp.country,
    'start_date', tp.start_date,
    'end_date', tp.end_date,
    'days', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', tpd.id,
          'day_number', tpd.day_number,
          'plan_date', tpd.plan_date,
          'title', tpd.title,
          'summary', tpd.summary,
          'night_area', tpd.night_area,
          'stay_name', tpd.stay_name,
          'stay_map_url', tpd.stay_map_url,
          'transports', tpd.transports,
          'linked_subchapter_id', tpd.linked_subchapter_id,
          'stops', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', tps.id,
                'start_time', tps.start_time,
                'title', tps.title,
                'address', tps.address,
                'map_url', tps.map_url,
                'drive_duration', tps.drive_duration,
                'notes', tps.notes,
                'backup_option', tps.backup_option,
                'added_by', tps.added_by,
                'sort_order', tps.sort_order
              )
              order by tps.sort_order, tps.created_at
            )
            from public.trip_plan_stops as tps
            where tps.day_id = tpd.id
              and tps.plan_id = tp.id
          ), '[]'::jsonb)
        )
        order by tpd.sort_order, tpd.created_at
      )
      from public.trip_plan_days as tpd
      where tpd.plan_id = tp.id
    ), '[]'::jsonb)
  )
  from public.trip_plans as tp
  join public.chapters as c on c.id = tp.chapter_id
  where tp.chapter_id = p_chapter_id
    and tp.show_on_chapter = true
    and (
      c.visibility in ('shareable', 'profile')
      or c.owner_id = auth.uid()
    );
$$;

revoke all on function public.get_public_chapter_trip_plan(uuid) from public;
grant execute on function public.get_public_chapter_trip_plan(uuid) to anon, authenticated;

-- 5. Lock down unused legacy public.interactions table (non-destructive)
revoke insert, update, delete on public.interactions from anon, authenticated;
