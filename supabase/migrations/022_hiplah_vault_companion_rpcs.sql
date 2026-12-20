-- 022_hiplah_vault_companion_rpcs.sql
-- 1. Add owner_set_vault_companion RPC (authenticated owner only) to manage PIN, enable/disable, and reset link with pin_version bump
-- 2. Add service_role-only SECURITY DEFINER RPCs for Vault companion auth, shared-only read, and shared-only attachment lookup
-- 3. Enforce vb.visibility = 'shared' directly in SQL and revoke PUBLIC/anon/authenticated execute on all companion RPCs

-- 1. Owner companion management RPC
create or replace function public.owner_set_vault_companion(
  p_vault_id uuid,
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
  v_vault public.trip_vaults%rowtype;
begin
  select tv.*
  into v_vault
  from public.trip_vaults as tv
  where tv.id = p_vault_id
    and tv.owner_id = auth.uid();

  if not found then
    raise exception 'Vault not found or unauthorized.';
  end if;

  if p_companion_enabled
     and coalesce(p_pin_hash, v_vault.pin_hash) is null then
    raise exception 'Set a PIN before enabling companion access.';
  end if;

  update public.trip_vaults as tv
  set
    companion_enabled = p_companion_enabled,
    pin_hash = coalesce(p_pin_hash, tv.pin_hash),
    pin_salt = coalesce(p_pin_salt, tv.pin_salt),
    share_token = coalesce(p_share_token, tv.share_token),
    pin_version = tv.pin_version + 1,
    updated_at = now()
  where tv.id = p_vault_id
    and tv.owner_id = auth.uid()
  returning tv.* into v_vault;

  return query
  select
    v_vault.share_token,
    v_vault.companion_enabled,
    (v_vault.pin_hash is not null and v_vault.pin_salt is not null),
    v_vault.pin_version;
end;
$$;

revoke all on function public.owner_set_vault_companion(uuid, boolean, text, text, text)
  from public, anon, authenticated;
grant execute on function public.owner_set_vault_companion(uuid, boolean, text, text, text)
  to authenticated;

-- 2. Service-only companion auth lookup RPC
create or replace function public.get_vault_companion_auth(
  p_share_token text
)
returns table (
  vault_id uuid,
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
    tv.id as vault_id,
    tv.title,
    tv.companion_enabled,
    tv.pin_hash,
    tv.pin_salt,
    tv.pin_version
  from public.trip_vaults as tv
  where tv.share_token = p_share_token
  limit 1;
$$;

revoke all on function public.get_vault_companion_auth(text)
  from public, anon, authenticated;
grant execute on function public.get_vault_companion_auth(text)
  to service_role;

-- 3. Service-only companion shared-only data RPC
-- Enforces vb.visibility = 'shared' directly in SQL; never returns owner_id, share_token,
-- inbound_email_token, pin_hash, pin_salt, pin_version, internal link FKs, or r2_key.
create or replace function public.get_vault_companion_data(
  p_vault_id uuid
)
returns jsonb
language plpgsql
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
        'source_type', vb.source_type,
        'source_ref', null,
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

-- 4. Service-only companion attachment lookup RPC
-- Returns 0 rows for personal bookings, cross-vault attachment IDs, or disabled companion access.
create or replace function public.get_vault_companion_attachment(
  p_vault_id uuid,
  p_attachment_id uuid
)
returns table (
  r2_key text,
  original_filename text,
  mime_type text,
  file_size_bytes bigint
)
language sql
security definer
set search_path = public
as $$
  select
    va.r2_key,
    va.original_filename,
    va.mime_type,
    va.file_size_bytes
  from public.vault_attachments as va
  join public.vault_bookings as vb
    on vb.id = va.booking_id
   and vb.vault_id = va.vault_id
  join public.trip_vaults as tv
    on tv.id = vb.vault_id
  where va.id = p_attachment_id
    and va.vault_id = p_vault_id
    and vb.visibility = 'shared'
    and tv.companion_enabled = true
  limit 1;
$$;

revoke all on function public.get_vault_companion_attachment(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.get_vault_companion_attachment(uuid, uuid)
  to service_role;
