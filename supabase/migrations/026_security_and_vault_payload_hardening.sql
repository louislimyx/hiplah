-- 026_security_and_vault_payload_hardening.sql
-- 1. Enforce FK ownership at the database level via BEFORE INSERT OR UPDATE triggers on
--    public.trip_companion_links and public.trip_vaults so direct PostgREST writes can
--    never attach another user's chapter, plan, finance tracker, or vault UUID.
-- 2. Add service_role-only public.get_owner_storage_bytes(p_owner_id uuid) matching
--    get_user_quota_usage() for fast webhook storage quota checks.
-- 3. Harden public.get_unified_companion_trip(p_token text) with owner_id = v_link.owner_id
--    checks on every linked module and slim heavy email_html_snapshot / email_text_body
--    out of initial companion list payloads (replaced with has_email_body / has_email_html).
-- 4. Slim public.get_vault_companion_data(p_vault_id uuid) similarly and add on-demand
--    service_role-only email fetch RPCs: public.get_companion_booking_email and
--    public.get_vault_companion_booking_email.

-- 1a. Ownership trigger on public.trip_companion_links
create or replace function public.enforce_trip_companion_link_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.chapter_id is not null and not exists (
    select 1
    from public.chapters as c
    where c.id = new.chapter_id
      and c.owner_id = new.owner_id
  ) then
    raise exception 'Referenced chapter is not owned by this user.'
      using errcode = '42501';
  end if;

  if new.plan_id is not null and not exists (
    select 1
    from public.trip_plans as tp
    where tp.id = new.plan_id
      and tp.owner_id = new.owner_id
  ) then
    raise exception 'Referenced plan is not owned by this user.'
      using errcode = '42501';
  end if;

  if new.finance_tracker_id is not null and not exists (
    select 1
    from public.expense_trackers as et
    where et.id = new.finance_tracker_id
      and et.owner_id = new.owner_id
  ) then
    raise exception 'Referenced expense tracker is not owned by this user.'
      using errcode = '42501';
  end if;

  if new.vault_id is not null and not exists (
    select 1
    from public.trip_vaults as tv
    where tv.id = new.vault_id
      and tv.owner_id = new.owner_id
  ) then
    raise exception 'Referenced vault is not owned by this user.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_trip_companion_link_ownership()
  from public, anon, authenticated;

drop trigger if exists trg_trip_companion_links_enforce_ownership
  on public.trip_companion_links;

create trigger trg_trip_companion_links_enforce_ownership
  before insert or update of owner_id, chapter_id, plan_id, finance_tracker_id, vault_id
  on public.trip_companion_links
  for each row
  execute function public.enforce_trip_companion_link_ownership();

-- 1b. Ownership trigger on public.trip_vaults
create or replace function public.enforce_trip_vault_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.chapter_id is not null and not exists (
    select 1
    from public.chapters as c
    where c.id = new.chapter_id
      and c.owner_id = new.owner_id
  ) then
    raise exception 'Referenced chapter is not owned by this user.'
      using errcode = '42501';
  end if;

  if new.plan_id is not null and not exists (
    select 1
    from public.trip_plans as tp
    where tp.id = new.plan_id
      and tp.owner_id = new.owner_id
  ) then
    raise exception 'Referenced plan is not owned by this user.'
      using errcode = '42501';
  end if;

  if new.finance_tracker_id is not null and not exists (
    select 1
    from public.expense_trackers as et
    where et.id = new.finance_tracker_id
      and et.owner_id = new.owner_id
  ) then
    raise exception 'Referenced expense tracker is not owned by this user.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_trip_vault_ownership()
  from public, anon, authenticated;

drop trigger if exists trg_trip_vaults_enforce_ownership
  on public.trip_vaults;

create trigger trg_trip_vaults_enforce_ownership
  before insert or update of owner_id, chapter_id, plan_id, finance_tracker_id
  on public.trip_vaults
  for each row
  execute function public.enforce_trip_vault_ownership();

-- 2. Service-role-only owner storage bytes RPC (mirrors get_user_quota_usage())
create or replace function public.get_owner_storage_bytes(
  p_owner_id uuid
)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select (
    coalesce((
      select sum(p.file_size_bytes)::bigint
      from public.photos as p
      join public.chapters as c on c.id = p.chapter_id
      where c.owner_id = p_owner_id
    ), 0)::bigint
    +
    coalesce((
      select sum(va.file_size_bytes)::bigint
      from public.vault_attachments as va
      where va.owner_id = p_owner_id
    ), 0)::bigint
  );
$$;

revoke all on function public.get_owner_storage_bytes(uuid)
  from public, anon, authenticated;
grant execute on function public.get_owner_storage_bytes(uuid)
  to service_role;

-- 3. Harden & slim public.get_unified_companion_trip(p_token text)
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

-- 4a. Slim public.get_vault_companion_data(p_vault_id uuid)
create or replace function public.get_vault_companion_data(
  p_vault_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_vault public.trip_vaults%rowtype;
  v_bookings jsonb;
begin
  select tv.*
  into v_vault
  from public.trip_vaults as tv
  where tv.id = p_vault_id
    and tv.companion_enabled = true;

  if not found then
    return null;
  end if;

  select coalesce(
    jsonb_agg(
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
    ),
    '[]'::jsonb
  )
  into v_bookings
  from public.vault_bookings as vb
  where vb.vault_id = v_vault.id
    and vb.visibility = 'shared';

  return jsonb_build_object(
    'vault', jsonb_build_object(
      'id', v_vault.id,
      'title', v_vault.title,
      'country', v_vault.country,
      'start_date', v_vault.start_date,
      'end_date', v_vault.end_date,
      'updated_at', v_vault.updated_at
    ),
    'bookings', v_bookings
  );
end;
$$;

revoke all on function public.get_vault_companion_data(uuid)
  from public, anon, authenticated;
grant execute on function public.get_vault_companion_data(uuid)
  to service_role;

-- 4b. On-demand companion booking email RPC (unified trip companion link)
drop function if exists public.get_companion_booking_email(text, uuid);

create function public.get_companion_booking_email(
  p_token text,
  p_booking_id uuid
)
returns table (
  booking_id uuid,
  source_email_subject text,
  source_email_received_at timestamptz,
  email_text_body text,
  email_html_snapshot text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    vb.id as booking_id,
    vb.source_email_subject,
    vb.source_email_received_at,
    vb.email_text_body,
    vb.email_html_snapshot
  from public.trip_companion_links as tcl
  join public.trip_vaults as tv
    on tv.id = tcl.vault_id
   and tv.owner_id = tcl.owner_id
  join public.vault_bookings as vb
    on vb.vault_id = tv.id
   and vb.id = p_booking_id
   and vb.visibility = 'shared'
  where tcl.token = p_token
    and tcl.is_enabled = true
    and tcl.share_vault = true
  limit 1;
$$;

revoke all on function public.get_companion_booking_email(text, uuid)
  from public, anon, authenticated;
grant execute on function public.get_companion_booking_email(text, uuid)
  to service_role;

-- 4c. On-demand companion booking email RPC (single-module vault companion link)
drop function if exists public.get_vault_companion_booking_email(uuid, uuid);

create function public.get_vault_companion_booking_email(
  p_vault_id uuid,
  p_booking_id uuid
)
returns table (
  booking_id uuid,
  source_email_subject text,
  source_email_received_at timestamptz,
  email_text_body text,
  email_html_snapshot text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    vb.id as booking_id,
    vb.source_email_subject,
    vb.source_email_received_at,
    vb.email_text_body,
    vb.email_html_snapshot
  from public.trip_vaults as tv
  join public.vault_bookings as vb
    on vb.vault_id = tv.id
   and vb.id = p_booking_id
   and vb.visibility = 'shared'
  where tv.id = p_vault_id
    and tv.companion_enabled = true
  limit 1;
$$;

revoke all on function public.get_vault_companion_booking_email(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.get_vault_companion_booking_email(uuid, uuid)
  to service_role;
