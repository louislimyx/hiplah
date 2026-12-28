-- 029_hiplah_plan_coordinates.sql
-- 1. Add nullable coordinate columns and range CHECK constraints to trip_plan_days and trip_plan_stops.
-- 2. Include stay_latitude, stay_longitude, latitude, and longitude in Plan companion and public RPCs.

-- 1. Additive coordinate columns & range constraints
alter table public.trip_plan_days
  add column if not exists stay_latitude double precision,
  add column if not exists stay_longitude double precision;

alter table public.trip_plan_days
  drop constraint if exists trip_plan_days_stay_latitude_range,
  drop constraint if exists trip_plan_days_stay_longitude_range;

alter table public.trip_plan_days
  add constraint trip_plan_days_stay_latitude_range
    check (stay_latitude is null or (stay_latitude >= -90 and stay_latitude <= 90)),
  add constraint trip_plan_days_stay_longitude_range
    check (stay_longitude is null or (stay_longitude >= -180 and stay_longitude <= 180));

alter table public.trip_plan_stops
  add column if not exists latitude double precision,
  add column if not exists longitude double precision;

alter table public.trip_plan_stops
  drop constraint if exists trip_plan_stops_latitude_range,
  drop constraint if exists trip_plan_stops_longitude_range;

alter table public.trip_plan_stops
  add constraint trip_plan_stops_latitude_range
    check (latitude is null or (latitude >= -90 and latitude <= 90)),
  add constraint trip_plan_stops_longitude_range
    check (longitude is null or (longitude >= -180 and longitude <= 180));

-- 2a. Update get_trip_plan_companion_details(p_plan_id uuid, p_allow_owner boolean)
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
          'stay_latitude', tpd.stay_latitude,
          'stay_longitude', tpd.stay_longitude,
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
          'latitude', tps.latitude,
          'longitude', tps.longitude,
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

revoke all on function public.get_trip_plan_companion_details(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.get_trip_plan_companion_details(uuid, boolean)
  to service_role;

-- 2b. Update get_unified_companion_trip(p_token text)
create or replace function public.get_unified_companion_trip(
  p_token text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_link public.trip_companion_links%rowtype;
  v_chapter public.chapters%rowtype;
  v_has_chapter boolean := false;
  v_plan public.trip_plans%rowtype;
  v_has_plan boolean := false;
  v_tracker public.expense_trackers%rowtype;
  v_has_tracker boolean := false;
  v_vault public.trip_vaults%rowtype;
  v_has_vault boolean := false;
  v_plan_json jsonb := null;
  v_finance_json jsonb := null;
  v_vault_json jsonb := null;
  v_journal_json jsonb := null;
  v_title text;
  v_country text;
  v_start_date date;
  v_end_date date;
begin
  select tcl.*
  into v_link
  from public.trip_companion_links as tcl
  where tcl.token = p_token
    and tcl.is_enabled = true;

  if not found then
    return null;
  end if;

  if v_link.chapter_id is not null then
    select c.* into v_chapter
    from public.chapters as c
    where c.id = v_link.chapter_id
      and c.owner_id = v_link.owner_id;
    v_has_chapter := found;
  end if;

  if v_link.plan_id is not null then
    select tp.* into v_plan
    from public.trip_plans as tp
    where tp.id = v_link.plan_id
      and tp.owner_id = v_link.owner_id;
    v_has_plan := found;
  end if;

  if v_link.finance_tracker_id is not null then
    select et.* into v_tracker
    from public.expense_trackers as et
    where et.id = v_link.finance_tracker_id
      and et.owner_id = v_link.owner_id;
    v_has_tracker := found;
  end if;

  if v_link.vault_id is not null then
    select tv.* into v_vault
    from public.trip_vaults as tv
    where tv.id = v_link.vault_id
      and tv.owner_id = v_link.owner_id;
    v_has_vault := found;
  end if;

  v_title := coalesce(
    case when v_has_plan then v_plan.title else null end,
    case when v_has_vault then v_vault.title else null end,
    case when v_has_chapter then v_chapter.title else null end,
    case when v_has_tracker then v_tracker.title else null end,
    'Shared Trip'
  );
  v_country := coalesce(
    case when v_has_plan then v_plan.country else null end,
    case when v_has_vault then v_vault.country else null end,
    case when v_has_chapter then v_chapter.country else null end
  );
  v_start_date := coalesce(
    case when v_has_plan then v_plan.start_date else null end,
    case when v_has_vault then v_vault.start_date else null end,
    case when v_has_chapter then v_chapter.event_date else null end
  );
  v_end_date := coalesce(
    case when v_has_plan then v_plan.end_date else null end,
    case when v_has_vault then v_vault.end_date else null end,
    case when v_has_chapter then v_chapter.end_date else null end
  );

  -- Only expose Journal link when chapter is explicitly shareable or on profile
  if v_has_chapter and v_chapter.visibility in ('shareable', 'profile') then
    v_journal_json := jsonb_build_object(
      'title', v_chapter.title,
      'share_token', v_chapter.share_token
    );
  end if;

  -- Plan payload (only when share_plan = true)
  if v_link.share_plan = true and v_has_plan then
    v_plan_json := jsonb_build_object(
      'plan', jsonb_build_object(
        'id', v_plan.id,
        'title', v_plan.title,
        'country', v_plan.country,
        'start_date', v_plan.start_date,
        'end_date', v_plan.end_date
      ),
      'days', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', d.id,
              'plan_id', d.plan_id,
              'day_number', d.day_number,
              'plan_date', d.plan_date,
              'title', d.title,
              'summary', d.summary,
              'night_area', d.night_area,
              'stay_name', d.stay_name,
              'stay_map_url', d.stay_map_url,
              'stay_latitude', d.stay_latitude,
              'stay_longitude', d.stay_longitude,
              'transports', d.transports,
              'linked_subchapter_id', null,
              'sort_order', d.sort_order
            )
            order by d.sort_order asc, d.day_number asc
          )
          from public.trip_plan_days as d
          where d.plan_id = v_plan.id
        ),
        '[]'::jsonb
      ),
      'stops', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', s.id,
              'day_id', s.day_id,
              'plan_id', s.plan_id,
              'start_time', s.start_time,
              'title', s.title,
              'address', s.address,
              'map_url', s.map_url,
              'latitude', s.latitude,
              'longitude', s.longitude,
              'drive_duration', s.drive_duration,
              'notes', s.notes,
              'backup_option', s.backup_option,
              'added_by', s.added_by,
              'sort_order', s.sort_order
            )
            order by s.sort_order asc, s.created_at asc
          )
          from public.trip_plan_stops as s
          where s.plan_id = v_plan.id
        ),
        '[]'::jsonb
      )
    );
  end if;

  -- Finance payload (only when share_finance = true)
  if v_link.share_finance = true and v_has_tracker then
    v_finance_json := jsonb_build_object(
      'tracker', jsonb_build_object(
        'id', v_tracker.id,
        'title', v_tracker.title,
        'base_currency', v_tracker.base_currency,
        'fx_rates', v_tracker.fx_rates,
        'updated_at', v_tracker.updated_at
      ),
      'members', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', m.id,
              'tracker_id', m.tracker_id,
              'name', m.name,
              'sort_order', m.sort_order,
              'created_at', m.created_at
            )
            order by m.sort_order asc, m.created_at asc
          )
          from public.expense_tracker_members as m
          where m.tracker_id = v_tracker.id
        ),
        '[]'::jsonb
      ),
      'entries', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', ee.id,
              'tracker_id', ee.tracker_id,
              'client_tx_id', ee.client_tx_id,
              'entry_type', ee.entry_type,
              'title', ee.title,
              'category', ee.category,
              'amount_minor', ee.amount_minor,
              'currency', ee.currency,
              'fx_rate', ee.fx_rate,
              'base_amount_minor', ee.base_amount_minor,
              'paid_by_member_id', ee.paid_by_member_id,
              'split_type', ee.split_type,
              'plan_day_id', ee.plan_day_id,
              'expense_date', ee.expense_date,
              'notes', ee.notes,
              'added_by', ee.added_by,
              'created_at', ee.created_at,
              'updated_at', ee.updated_at,
              'splits', coalesce(
                (
                  select jsonb_agg(
                    jsonb_build_object(
                      'id', es.id,
                      'entry_id', es.entry_id,
                      'member_id', es.member_id,
                      'share_value', es.share_value,
                      'amount_minor', es.amount_minor,
                      'base_amount_minor', es.base_amount_minor
                    )
                  )
                  from public.expense_entry_splits as es
                  where es.entry_id = ee.id
                ),
                '[]'::jsonb
              )
            )
            order by ee.expense_date desc nulls last, ee.created_at desc
          )
          from public.expense_entries as ee
          where ee.tracker_id = v_tracker.id
        ),
        '[]'::jsonb
      )
    );
  end if;

  -- Vault payload (only when share_vault = true; STRICTLY visibility = 'shared';
  -- heavy email bodies are omitted and fetched on demand via get_companion_booking_email)
  if v_link.share_vault = true and v_has_vault then
    v_vault_json := jsonb_build_object(
      'vault', jsonb_build_object(
        'id', v_vault.id,
        'title', v_vault.title,
        'country', v_vault.country,
        'start_date', v_vault.start_date,
        'end_date', v_vault.end_date,
        'updated_at', v_vault.updated_at
      ),
      'bookings', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'id', vb.id,
              'vault_id', vb.vault_id,
              'category', vb.category,
              'status', vb.status,
              'visibility', vb.visibility,
              'title', vb.title,
              'provider', vb.provider,
              'confirmation_code', vb.confirmation_code,
              'start_at', vb.start_at,
              'end_at', vb.end_at,
              'timezone', vb.timezone,
              'end_timezone', vb.end_timezone,
              'all_day', vb.all_day,
              'location_name', vb.location_name,
              'address', vb.address,
              'local_address', vb.local_address,
              'map_url', vb.map_url,
              'free_cancel_until', vb.free_cancel_until,
              'amount_minor', vb.amount_minor,
              'currency', vb.currency,
              'details_json', vb.details_json,
              'notes', vb.notes,
              'pushed_plan_stop_id', null,
              'pushed_finance_entry_id', null,
              'source', vb.source,
              'source_type', vb.source_type,
              'source_ref', null,
              'needs_review', false,
              'source_email_subject', vb.source_email_subject,
              'source_email_received_at', vb.source_email_received_at,
              'email_text_body', null,
              'email_html_snapshot', null,
              'has_email_body', (vb.email_text_body is not null and btrim(vb.email_text_body) <> ''),
              'has_email_html', (vb.email_html_snapshot is not null and btrim(vb.email_html_snapshot) <> ''),
              'sort_order', vb.sort_order,
              'created_at', vb.created_at,
              'updated_at', vb.updated_at,
              'attachments', coalesce(
                (
                  select jsonb_agg(
                    jsonb_build_object(
                      'id', va.id,
                      'vault_id', va.vault_id,
                      'booking_id', va.booking_id,
                      'original_filename', va.original_filename,
                      'mime_type', va.mime_type,
                      'file_size_bytes', va.file_size_bytes,
                      'file_hash', va.file_hash,
                      'is_primary', va.is_primary,
                      'created_at', va.created_at
                    )
                    order by va.is_primary desc, va.created_at asc
                  )
                  from public.vault_attachments as va
                  where va.booking_id = vb.id
                    and va.vault_id = v_vault.id
                ),
                '[]'::jsonb
              )
            )
            order by vb.start_at asc nulls last, vb.sort_order asc, vb.created_at asc
          )
          from public.vault_bookings as vb
          where vb.vault_id = v_vault.id
            and vb.visibility = 'shared'
        ),
        '[]'::jsonb
      )
    );
  end if;

  return jsonb_build_object(
    'link_id', v_link.id,
    'title', v_title,
    'country', v_country,
    'start_date', v_start_date,
    'end_date', v_end_date,
    'share_plan', v_link.share_plan,
    'share_finance', v_link.share_finance,
    'share_vault', v_link.share_vault,
    'journal', v_journal_json,
    'plan', v_plan_json,
    'finance', v_finance_json,
    'vault', v_vault_json
  );
end;
$$;

revoke all on function public.get_unified_companion_trip(text)
  from public, anon, authenticated;
grant execute on function public.get_unified_companion_trip(text)
  to service_role;

-- 2c. Update get_public_chapter_trip_plan(p_chapter_id uuid)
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
          'stay_latitude', tpd.stay_latitude,
          'stay_longitude', tpd.stay_longitude,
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
                'latitude', tps.latitude,
                'longitude', tps.longitude,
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
