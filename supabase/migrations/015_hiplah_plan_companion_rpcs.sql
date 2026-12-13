create or replace function public.get_trip_plan_companion_auth(
  p_share_token text
)
returns table (
  id uuid,
  title text,
  companion_enabled boolean,
  pin_hash text,
  pin_salt text,
  pin_version integer
)
language sql
stable
security definer
set search_path = public
as $$
  select
    tp.id,
    tp.title,
    tp.companion_enabled,
    tp.pin_hash,
    tp.pin_salt,
    tp.pin_version
  from public.trip_plans as tp
  where tp.share_token = p_share_token
  limit 1;
$$;

create or replace function public.owner_set_trip_plan_companion(
  p_plan_id uuid,
  p_companion_enabled boolean,
  p_pin_hash text default null,
  p_pin_salt text default null,
  p_share_token text default null
)
returns table (
  share_token text,
  companion_enabled boolean,
  has_pin boolean,
  pin_version integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.trip_plans%rowtype;
  v_updated public.trip_plans%rowtype;
begin
  select tp.* into v_existing
  from public.trip_plans as tp
  where tp.id = p_plan_id
    and tp.owner_id = auth.uid()
  for update;

  if not found then
    raise exception 'Plan not found';
  end if;
  if
    p_companion_enabled
    and p_pin_hash is null
    and v_existing.pin_hash is null
  then
    raise exception 'Set a PIN before enabling companion access';
  end if;

  update public.trip_plans as tp
  set
    companion_enabled = p_companion_enabled,
    pin_hash = coalesce(p_pin_hash, v_existing.pin_hash),
    pin_salt = coalesce(p_pin_salt, v_existing.pin_salt),
    share_token = coalesce(p_share_token, v_existing.share_token),
    pin_version = tp.pin_version + 1,
    updated_at = now()
  where tp.id = p_plan_id
    and tp.owner_id = auth.uid()
  returning tp.* into v_updated;

  return query
  select
    v_updated.share_token,
    v_updated.companion_enabled,
    v_updated.pin_hash is not null and v_updated.pin_salt is not null,
    v_updated.pin_version;
end;
$$;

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
      'id', plan.id,
      'owner_id', plan.owner_id,
      'chapter_id', plan.chapter_id,
      'title', plan.title,
      'country', plan.country,
      'start_date', plan.start_date,
      'end_date', plan.end_date,
      'show_on_chapter', plan.show_on_chapter,
      'companion_enabled', plan.companion_enabled,
      'pin_version', plan.pin_version,
      'created_at', plan.created_at,
      'updated_at', plan.updated_at,
      'linked_chapter', null
    ),
    'days', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', day.id,
          'plan_id', day.plan_id,
          'day_number', day.day_number,
          'plan_date', day.plan_date,
          'title', day.title,
          'summary', day.summary,
          'linked_subchapter_id', null,
          'sort_order', day.sort_order,
          'created_at', day.created_at,
          'updated_at', day.updated_at,
          'linked_subchapter', null
        )
        order by day.sort_order, day.created_at
      )
      from public.trip_plan_days day
      where day.plan_id = plan.id
    ), '[]'::jsonb),
    'stops', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', stop.id,
          'day_id', stop.day_id,
          'plan_id', stop.plan_id,
          'start_time', stop.start_time,
          'title', stop.title,
          'address', stop.address,
          'map_url', stop.map_url,
          'drive_duration', stop.drive_duration,
          'notes', stop.notes,
          'backup_option', stop.backup_option,
          'added_by', stop.added_by,
          'sort_order', stop.sort_order,
          'created_at', stop.created_at,
          'updated_at', stop.updated_at
        )
        order by stop.sort_order, stop.created_at
      )
      from public.trip_plan_stops stop
      where stop.plan_id = plan.id
    ), '[]'::jsonb),
    'unlinkedChapters', '[]'::jsonb
  )
  from public.trip_plans plan
  where plan.id = p_plan_id
    and (plan.companion_enabled = true or plan.owner_id = auth.uid());
$$;

create or replace function public.companion_add_trip_plan_day(
  p_plan_id uuid,
  p_title text default null,
  p_plan_date date default null,
  p_summary text default null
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
    from public.trip_plan_days as tpd
    where tpd.plan_id = p_plan_id
  ) >= 31 then
    raise exception 'Plans are limited to 31 days';
  end if;

  insert into public.trip_plan_days as tpd_new (
    plan_id,
    day_number,
    plan_date,
    title,
    summary,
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
  p_summary text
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
  p_added_by text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_stop public.trip_plan_stops%rowtype;
begin
  if not exists (
    select 1
    from public.trip_plans plan
    join public.trip_plan_days as day on day.plan_id = plan.id
    where plan.id = p_plan_id
      and (plan.companion_enabled = true or plan.owner_id = auth.uid())
      and day.id = p_day_id
  ) then
    raise exception 'Plan day is not available';
  end if;
  if nullif(trim(p_title), '') is null then
    raise exception 'Stop title is required';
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
    nullif(trim(p_map_url), ''),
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
  p_backup_option text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_updated_stop public.trip_plan_stops%rowtype;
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
    raise exception 'Stop title is required';
  end if;

  update public.trip_plan_stops as tps
  set
    start_time = nullif(trim(p_start_time), ''),
    title = trim(p_title),
    address = nullif(trim(p_address), ''),
    map_url = nullif(trim(p_map_url), ''),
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
  p_stop_id uuid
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
      and (tp.companion_enabled = true or tp.owner_id = auth.uid())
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
  p_ordered_stop_ids uuid[]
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
    from public.trip_plans plan
    join public.trip_plan_days day on day.plan_id = plan.id
    where plan.id = p_plan_id
      and (plan.companion_enabled = true or plan.owner_id = auth.uid())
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
    'title', plan.title,
    'country', plan.country,
    'start_date', plan.start_date,
    'end_date', plan.end_date,
    'days', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', day.id,
          'day_number', day.day_number,
          'plan_date', day.plan_date,
          'title', day.title,
          'summary', day.summary,
          'linked_subchapter_id', day.linked_subchapter_id,
          'stops', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'id', stop.id,
                'start_time', stop.start_time,
                'title', stop.title,
                'address', stop.address,
                'map_url', stop.map_url,
                'drive_duration', stop.drive_duration,
                'notes', stop.notes,
                'backup_option', stop.backup_option,
                'added_by', stop.added_by,
                'sort_order', stop.sort_order
              )
              order by stop.sort_order, stop.created_at
            )
            from public.trip_plan_stops stop
            where stop.day_id = day.id
              and stop.plan_id = plan.id
          ), '[]'::jsonb)
        )
        order by day.sort_order, day.created_at
      )
      from public.trip_plan_days day
      where day.plan_id = plan.id
    ), '[]'::jsonb)
  )
  from public.trip_plans plan
  where plan.chapter_id = p_chapter_id
    and plan.show_on_chapter = true;
$$;

revoke all on function public.get_trip_plan_companion_auth(text) from public;
revoke all on function public.owner_set_trip_plan_companion(uuid, boolean, text, text, text) from public;
revoke all on function public.get_trip_plan_companion_details(uuid) from public;
revoke all on function public.companion_add_trip_plan_day(uuid, text, date, text) from public;
revoke all on function public.companion_update_trip_plan_day(uuid, uuid, text, date, text) from public;
revoke all on function public.companion_add_trip_plan_stop(uuid, uuid, text, text, text, text, text, text, text, text) from public;
revoke all on function public.companion_update_trip_plan_stop(uuid, uuid, text, text, text, text, text, text, text) from public;
revoke all on function public.companion_delete_trip_plan_stop(uuid, uuid) from public;
revoke all on function public.companion_reorder_trip_plan_stops(uuid, uuid, uuid[]) from public;
revoke all on function public.get_public_chapter_trip_plan(uuid) from public;

grant execute on function public.get_trip_plan_companion_auth(text) to anon, authenticated;
grant execute on function public.owner_set_trip_plan_companion(uuid, boolean, text, text, text) to authenticated;
grant execute on function public.get_trip_plan_companion_details(uuid) to anon, authenticated;
grant execute on function public.companion_add_trip_plan_day(uuid, text, date, text) to anon, authenticated;
grant execute on function public.companion_update_trip_plan_day(uuid, uuid, text, date, text) to anon, authenticated;
grant execute on function public.companion_add_trip_plan_stop(uuid, uuid, text, text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.companion_update_trip_plan_stop(uuid, uuid, text, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.companion_delete_trip_plan_stop(uuid, uuid) to anon, authenticated;
grant execute on function public.companion_reorder_trip_plan_stops(uuid, uuid, uuid[]) to anon, authenticated;
grant execute on function public.get_public_chapter_trip_plan(uuid) to anon, authenticated;
