alter table public.trip_plan_days
  add column if not exists night_area text,
  add column if not exists stay_name text,
  add column if not exists stay_map_url text,
  add column if not exists transports text[] not null default '{}';

drop function if exists public.companion_add_trip_plan_day(uuid, text, date, text);
drop function if exists public.companion_update_trip_plan_day(uuid, uuid, text, date, text);

create or replace function public.get_trip_plan_companion_details(
  p_plan_id uuid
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
    and (tp.companion_enabled = true or tp.owner_id = auth.uid());
$$;

create or replace function public.companion_add_trip_plan_day(
  p_plan_id uuid,
  p_title text default null,
  p_plan_date date default null,
  p_summary text default null,
  p_night_area text default null,
  p_stay_name text default null,
  p_stay_map_url text default null,
  p_transports text[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_day public.trip_plan_days%rowtype;
begin
  if not exists (
    select 1
    from public.trip_plans as tp
    where tp.id = p_plan_id
      and (tp.companion_enabled = true or tp.owner_id = auth.uid())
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
    nullif(trim(p_stay_map_url), ''),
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
  p_transports text[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated_day public.trip_plan_days%rowtype;
begin
  if not exists (
    select 1
    from public.trip_plans as tp
    where tp.id = p_plan_id
      and (tp.companion_enabled = true or tp.owner_id = auth.uid())
  ) then
    raise exception 'Companion access is not active';
  end if;
  if nullif(trim(p_title), '') is null then
    raise exception 'Day title is required';
  end if;

  update public.trip_plan_days as tpd
  set
    title = trim(p_title),
    plan_date = p_plan_date,
    summary = nullif(trim(p_summary), ''),
    night_area = nullif(trim(p_night_area), ''),
    stay_name = nullif(trim(p_stay_name), ''),
    stay_map_url = nullif(trim(p_stay_map_url), ''),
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
  where tp.chapter_id = p_chapter_id
    and tp.show_on_chapter = true;
$$;

revoke all on function public.companion_add_trip_plan_day(uuid, text, date, text, text, text, text, text[]) from public;
revoke all on function public.companion_update_trip_plan_day(uuid, uuid, text, date, text, text, text, text, text[]) from public;
grant execute on function public.companion_add_trip_plan_day(uuid, text, date, text, text, text, text, text[]) to anon, authenticated;
grant execute on function public.companion_update_trip_plan_day(uuid, uuid, text, date, text, text, text, text, text[]) to anon, authenticated;
