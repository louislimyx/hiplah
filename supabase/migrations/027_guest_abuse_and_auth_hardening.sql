-- 027_guest_abuse_and_auth_hardening.sql
-- 1. R1: Drop permissive public/anon INSERT and DELETE policies on public.photo_reactions
--    and public.photo_notes and revoke direct client write privileges so all guest
--    interactions flow exclusively through rate-limited Next.js API routes (keeping
--    public SELECT and owner moderation policies intact).
-- 2. R2: Harden public.increment_chapter_view_count(uuid) to verify shareable/profile
--    visibility in SQL and restrict EXECUTE to service_role only.
-- 3. R3: Add owner_id = tcl.owner_id join predicates to public.get_unified_companion_auth(text)
--    matching get_unified_companion_trip from migration 026.

-- 1. R1: Lock down direct guest writes on photo_reactions and photo_notes
drop policy if exists "Guests can react on shared photos" on public.photo_reactions;
drop policy if exists "Guests can toggle shared photo reactions" on public.photo_reactions;
revoke insert, update, delete on public.photo_reactions from public, anon, authenticated;

drop policy if exists "Guests can add notes to shared photos" on public.photo_notes;
revoke insert, update, delete on public.photo_notes from public, anon, authenticated;

-- 2. R2: Lock down increment_chapter_view_count to service_role + visibility check
create or replace function public.increment_chapter_view_count(target_chapter_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.chapters as c
  set view_count = c.view_count + 1
  where c.id = target_chapter_id
    and c.visibility in ('shareable', 'profile');
end;
$$;

revoke all on function public.increment_chapter_view_count(uuid)
  from public, anon, authenticated;
grant execute on function public.increment_chapter_view_count(uuid)
  to service_role;

-- 3. R3: Add owner consistency predicates to get_unified_companion_auth
create or replace function public.get_unified_companion_auth(
  p_token text
)
returns table (
  link_id uuid,
  title text,
  is_enabled boolean,
  pin_hash text,
  pin_salt text,
  pin_version integer,
  share_plan boolean,
  share_finance boolean,
  share_vault boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    tcl.id as link_id,
    coalesce(tp.title, tv.title, c.title, et.title, 'Shared Trip') as title,
    tcl.is_enabled,
    tcl.pin_hash,
    tcl.pin_salt,
    tcl.pin_version,
    tcl.share_plan,
    tcl.share_finance,
    tcl.share_vault
  from public.trip_companion_links as tcl
  left join public.trip_plans as tp
    on tp.id = tcl.plan_id
   and tp.owner_id = tcl.owner_id
  left join public.trip_vaults as tv
    on tv.id = tcl.vault_id
   and tv.owner_id = tcl.owner_id
  left join public.chapters as c
    on c.id = tcl.chapter_id
   and c.owner_id = tcl.owner_id
  left join public.expense_trackers as et
    on et.id = tcl.finance_tracker_id
   and et.owner_id = tcl.owner_id
  where tcl.token = p_token
  limit 1;
$$;

revoke all on function public.get_unified_companion_auth(text)
  from public, anon, authenticated;
grant execute on function public.get_unified_companion_auth(text)
  to service_role;
