-- 020_hiplah_finance_companion_rpcs.sql
-- 1. Add owner_set_finance_companion RPC (authenticated owner only) to manage PIN, enable/disable, and reset link with pin_version bump
-- 2. Add service_role-only SECURITY DEFINER RPCs for Finance companion auth, read, atomic entry upsert, and entry delete
-- 3. Revoke PUBLIC/anon/authenticated execute on all companion RPCs (matching 018_security_and_exif_hardening.sql)

-- 1. Owner companion management RPC
create or replace function public.owner_set_finance_companion(
  p_tracker_id uuid,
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
  v_tracker public.expense_trackers%rowtype;
begin
  select et.*
  into v_tracker
  from public.expense_trackers as et
  where et.id = p_tracker_id
    and et.owner_id = auth.uid();

  if not found then
    raise exception 'Expense tracker not found or unauthorized.';
  end if;

  if p_companion_enabled
     and coalesce(p_pin_hash, v_tracker.pin_hash) is null then
    raise exception 'Set a PIN before enabling companion access.';
  end if;

  update public.expense_trackers as et
  set
    companion_enabled = p_companion_enabled,
    pin_hash = coalesce(p_pin_hash, et.pin_hash),
    pin_salt = coalesce(p_pin_salt, et.pin_salt),
    share_token = coalesce(p_share_token, et.share_token),
    pin_version = et.pin_version + 1,
    updated_at = now()
  where et.id = p_tracker_id
    and et.owner_id = auth.uid()
  returning et.* into v_tracker;

  return query
  select
    v_tracker.share_token,
    v_tracker.companion_enabled,
    (v_tracker.pin_hash is not null and v_tracker.pin_salt is not null),
    v_tracker.pin_version;
end;
$$;

revoke all on function public.owner_set_finance_companion(uuid, boolean, text, text, text)
  from public, anon, authenticated;
grant execute on function public.owner_set_finance_companion(uuid, boolean, text, text, text)
  to authenticated;

-- 2. Service-only companion auth lookup RPC
create or replace function public.get_finance_companion_auth(
  p_share_token text
)
returns table (
  tracker_id uuid,
  title text,
  companion_enabled boolean,
  pin_hash text,
  pin_salt text,
  pin_version integer
)
language sql
security definer
set search_path = public
as $$
  select
    et.id as tracker_id,
    et.title,
    et.companion_enabled,
    et.pin_hash,
    et.pin_salt,
    et.pin_version
  from public.expense_trackers as et
  where et.share_token = p_share_token
  limit 1;
$$;

revoke all on function public.get_finance_companion_auth(text)
  from public, anon, authenticated;
grant execute on function public.get_finance_companion_auth(text)
  to service_role;

-- 3. Service-only companion tracker detail RPC (never returns pin_hash, pin_salt, pin_version, share_token, or owner_id)
create or replace function public.get_finance_companion_tracker(
  p_tracker_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tracker public.expense_trackers%rowtype;
  v_members jsonb;
  v_entries jsonb;
  v_plan_days jsonb;
begin
  select et.*
  into v_tracker
  from public.expense_trackers as et
  where et.id = p_tracker_id
    and et.companion_enabled = true;

  if not found then
    return null;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', etm.id,
        'tracker_id', etm.tracker_id,
        'name', etm.name,
        'sort_order', etm.sort_order,
        'created_at', etm.created_at
      )
      order by etm.sort_order asc, etm.created_at asc
    ),
    '[]'::jsonb
  )
  into v_members
  from public.expense_tracker_members as etm
  where etm.tracker_id = v_tracker.id;

  select coalesce(
    jsonb_agg(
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
                'id', ees.id,
                'entry_id', ees.entry_id,
                'member_id', ees.member_id,
                'share_value', ees.share_value,
                'amount_minor', ees.amount_minor,
                'base_amount_minor', ees.base_amount_minor
              )
            )
            from public.expense_entry_splits as ees
            where ees.entry_id = ee.id
          ),
          '[]'::jsonb
        )
      )
      order by ee.expense_date desc nulls last, ee.created_at desc
    ),
    '[]'::jsonb
  )
  into v_entries
  from public.expense_entries as ee
  where ee.tracker_id = v_tracker.id;

  if v_tracker.plan_id is not null then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', tpd.id,
          'day_number', tpd.day_number,
          'plan_date', tpd.plan_date,
          'title', tpd.title,
          'sort_order', tpd.sort_order
        )
        order by tpd.sort_order asc, tpd.day_number asc
      ),
      '[]'::jsonb
    )
    into v_plan_days
    from public.trip_plan_days as tpd
    where tpd.plan_id = v_tracker.plan_id;
  else
    v_plan_days := '[]'::jsonb;
  end if;

  return jsonb_build_object(
    'tracker', jsonb_build_object(
      'id', v_tracker.id,
      'title', v_tracker.title,
      'base_currency', v_tracker.base_currency,
      'fx_rates', v_tracker.fx_rates,
      'created_at', v_tracker.created_at,
      'updated_at', v_tracker.updated_at
    ),
    'members', v_members,
    'entries', v_entries,
    'plan_days', v_plan_days
  );
end;
$$;

revoke all on function public.get_finance_companion_tracker(uuid)
  from public, anon, authenticated;
grant execute on function public.get_finance_companion_tracker(uuid)
  to service_role;

-- 4. Service-only atomic companion entry upsert RPC
create or replace function public.upsert_finance_companion_entry(
  p_tracker_id uuid,
  p_entry_id uuid,
  p_client_tx_id text,
  p_entry_type text,
  p_title text,
  p_category text,
  p_amount_minor integer,
  p_currency text,
  p_fx_rate numeric,
  p_base_amount_minor integer,
  p_paid_by_member_id uuid,
  p_split_type text,
  p_plan_day_id uuid,
  p_expense_date date,
  p_notes text,
  p_added_by text,
  p_splits jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tracker public.expense_trackers%rowtype;
  v_entry public.expense_entries%rowtype;
  v_split jsonb;
  v_member_id uuid;
  v_split_amount integer;
  v_split_base_amount integer;
  v_share_value numeric;
  v_splits_json jsonb;
begin
  select et.*
  into v_tracker
  from public.expense_trackers as et
  where et.id = p_tracker_id
    and et.companion_enabled = true;

  if not found then
    raise exception 'Companion access is not enabled for this expense tracker.';
  end if;

  if not exists (
    select 1
    from public.expense_tracker_members as etm
    where etm.id = p_paid_by_member_id
      and etm.tracker_id = p_tracker_id
  ) then
    raise exception 'Invalid payer member for this expense tracker.';
  end if;

  if p_plan_day_id is not null then
    if v_tracker.plan_id is null or not exists (
      select 1
      from public.trip_plan_days as tpd
      where tpd.id = p_plan_day_id
        and tpd.plan_id = v_tracker.plan_id
    ) then
      raise exception 'Selected plan day does not belong to the linked plan.';
    end if;
  end if;

  if p_splits is null or jsonb_typeof(p_splits) <> 'array' or jsonb_array_length(p_splits) = 0 then
    raise exception 'At least one split row is required.';
  end if;

  for v_split in select * from jsonb_array_elements(p_splits) loop
    v_member_id := (v_split ->> 'member_id')::uuid;
    if not exists (
      select 1
      from public.expense_tracker_members as etm
      where etm.id = v_member_id
        and etm.tracker_id = p_tracker_id
    ) then
      raise exception 'Split contains a member outside this expense tracker.';
    end if;
  end loop;

  if p_entry_id is null then
    if p_client_tx_id is not null then
      select ee.*
      into v_entry
      from public.expense_entries as ee
      where ee.tracker_id = p_tracker_id
        and ee.client_tx_id = p_client_tx_id
      limit 1;
    end if;

    if v_entry.id is null then
      insert into public.expense_entries (
        tracker_id,
        client_tx_id,
        entry_type,
        title,
        category,
        amount_minor,
        currency,
        fx_rate,
        base_amount_minor,
        paid_by_member_id,
        split_type,
        plan_day_id,
        expense_date,
        notes,
        added_by
      )
      values (
        p_tracker_id,
        p_client_tx_id,
        p_entry_type,
        p_title,
        p_category,
        p_amount_minor,
        p_currency,
        p_fx_rate,
        p_base_amount_minor,
        p_paid_by_member_id,
        p_split_type,
        p_plan_day_id,
        p_expense_date,
        p_notes,
        p_added_by
      )
      returning * into v_entry;

      for v_split in select * from jsonb_array_elements(p_splits) loop
        v_member_id := (v_split ->> 'member_id')::uuid;
        v_share_value := case
          when v_split ->> 'share_value' is null then null
          else (v_split ->> 'share_value')::numeric
        end;
        v_split_amount := (v_split ->> 'amount_minor')::integer;
        v_split_base_amount := (v_split ->> 'base_amount_minor')::integer;

        insert into public.expense_entry_splits (
          entry_id,
          member_id,
          share_value,
          amount_minor,
          base_amount_minor
        )
        values (
          v_entry.id,
          v_member_id,
          v_share_value,
          v_split_amount,
          v_split_base_amount
        );
      end loop;
    end if;
  else
    update public.expense_entries as ee
    set
      entry_type = p_entry_type,
      title = p_title,
      category = p_category,
      amount_minor = p_amount_minor,
      currency = p_currency,
      fx_rate = p_fx_rate,
      base_amount_minor = p_base_amount_minor,
      paid_by_member_id = p_paid_by_member_id,
      split_type = p_split_type,
      plan_day_id = p_plan_day_id,
      expense_date = p_expense_date,
      notes = p_notes,
      updated_at = now()
    where ee.id = p_entry_id
      and ee.tracker_id = p_tracker_id
    returning ee.* into v_entry;

    if not found then
      raise exception 'Expense entry not found.';
    end if;

    delete from public.expense_entry_splits as ees
    where ees.entry_id = v_entry.id;

    for v_split in select * from jsonb_array_elements(p_splits) loop
      v_member_id := (v_split ->> 'member_id')::uuid;
      v_share_value := case
        when v_split ->> 'share_value' is null then null
        else (v_split ->> 'share_value')::numeric
      end;
      v_split_amount := (v_split ->> 'amount_minor')::integer;
      v_split_base_amount := (v_split ->> 'base_amount_minor')::integer;

      insert into public.expense_entry_splits (
        entry_id,
        member_id,
        share_value,
        amount_minor,
        base_amount_minor
      )
      values (
        v_entry.id,
        v_member_id,
        v_share_value,
        v_split_amount,
        v_split_base_amount
      );
    end loop;
  end if;

  update public.expense_trackers as et
  set updated_at = now()
  where et.id = p_tracker_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', ees.id,
        'entry_id', ees.entry_id,
        'member_id', ees.member_id,
        'share_value', ees.share_value,
        'amount_minor', ees.amount_minor,
        'base_amount_minor', ees.base_amount_minor
      )
    ),
    '[]'::jsonb
  )
  into v_splits_json
  from public.expense_entry_splits as ees
  where ees.entry_id = v_entry.id;

  return jsonb_build_object(
    'id', v_entry.id,
    'tracker_id', v_entry.tracker_id,
    'client_tx_id', v_entry.client_tx_id,
    'entry_type', v_entry.entry_type,
    'title', v_entry.title,
    'category', v_entry.category,
    'amount_minor', v_entry.amount_minor,
    'currency', v_entry.currency,
    'fx_rate', v_entry.fx_rate,
    'base_amount_minor', v_entry.base_amount_minor,
    'paid_by_member_id', v_entry.paid_by_member_id,
    'split_type', v_entry.split_type,
    'plan_day_id', v_entry.plan_day_id,
    'expense_date', v_entry.expense_date,
    'notes', v_entry.notes,
    'added_by', v_entry.added_by,
    'created_at', v_entry.created_at,
    'updated_at', v_entry.updated_at,
    'splits', v_splits_json
  );
end;
$$;

revoke all on function public.upsert_finance_companion_entry(
  uuid, uuid, text, text, text, text, integer, text, numeric, integer, uuid, text, uuid, date, text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.upsert_finance_companion_entry(
  uuid, uuid, text, text, text, text, integer, text, numeric, integer, uuid, text, uuid, date, text, text, jsonb
) to service_role;

-- 5. Service-only companion entry delete RPC
create or replace function public.delete_finance_companion_entry(
  p_tracker_id uuid,
  p_entry_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  if not exists (
    select 1
    from public.expense_trackers as et
    where et.id = p_tracker_id
      and et.companion_enabled = true
  ) then
    raise exception 'Companion access is not enabled for this expense tracker.';
  end if;

  delete from public.expense_entries as ee
  where ee.id = p_entry_id
    and ee.tracker_id = p_tracker_id;

  get diagnostics v_deleted = row_count;

  if v_deleted > 0 then
    update public.expense_trackers as et
    set updated_at = now()
    where et.id = p_tracker_id;
    return true;
  end if;

  return false;
end;
$$;

revoke all on function public.delete_finance_companion_entry(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.delete_finance_companion_entry(uuid, uuid)
  to service_role;
