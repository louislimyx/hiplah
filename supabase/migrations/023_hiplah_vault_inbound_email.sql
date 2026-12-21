-- 023_hiplah_vault_inbound_email.sql
-- 1. Backfill and default trip_vaults.inbound_email_token + default inbound_email_enabled = true
-- 2. Add inbound email snapshot & review columns to vault_bookings with idempotent message-id index
-- 3. Refresh get_vault_companion_data() to keep inbound_email_token & source_email_from private while exposing sanitized shared email snapshots

-- 1. Ensure trip_vaults forwarding defaults & backfill
alter table public.trip_vaults
  alter column inbound_email_token
  set default encode(extensions.gen_random_bytes(8), 'hex');

alter table public.trip_vaults
  alter column inbound_email_enabled
  set default true;

update public.trip_vaults
set
  inbound_email_token = coalesce(
    inbound_email_token,
    encode(extensions.gen_random_bytes(8), 'hex')
  ),
  inbound_email_enabled = true
where inbound_email_token is null;

create unique index if not exists trip_vaults_inbound_email_token_unique
  on public.trip_vaults(inbound_email_token)
  where inbound_email_token is not null;

-- 2. Add email drop-box & review columns on vault_bookings
alter table public.vault_bookings
  add column if not exists source text not null default 'manual'
    check (source in ('manual', 'ai_import', 'email_forward')),
  add column if not exists needs_review boolean not null default false,
  add column if not exists source_email_message_id text,
  add column if not exists source_email_from text,
  add column if not exists source_email_subject text,
  add column if not exists source_email_received_at timestamptz,
  add column if not exists email_text_body text,
  add column if not exists email_html_snapshot text;

create unique index if not exists vault_bookings_email_msg_unique
  on public.vault_bookings(vault_id, source_email_message_id)
  where source_email_message_id is not null;

-- 3. Refresh companion read RPC (strictly service_role only; zero inbound_email_token or source_email_from leaks)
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
        'source', vb.source,
        'source_type', vb.source_type,
        'source_ref', null,
        'needs_review', false,
        'source_email_subject', vb.source_email_subject,
        'source_email_received_at', vb.source_email_received_at,
        'email_text_body', vb.email_text_body,
        'email_html_snapshot', vb.email_html_snapshot,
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
