-- 028_chapter_video_support.sql
-- 1. Extend public.photos with additive video metadata columns (media_type, video_key, video_mime_type, video_duration_seconds, video_size_bytes).
-- 2. Update public.get_user_quota_usage() and public.get_owner_storage_bytes(uuid) to include COALESCE(video_size_bytes, 0) in total storage bytes.

-- 1. Additive video columns on public.photos
alter table public.photos
  add column if not exists media_type text not null default 'photo';

alter table public.photos
  drop constraint if exists photos_media_type_check;

alter table public.photos
  add constraint photos_media_type_check
  check (media_type in ('photo', 'video'));

alter table public.photos
  add column if not exists video_key text;

alter table public.photos
  add column if not exists video_mime_type text;

alter table public.photos
  add column if not exists video_duration_seconds numeric(8,2);

alter table public.photos
  add column if not exists video_size_bytes bigint;

-- 2. Update unified account storage quota RPC to include video_size_bytes
create or replace function public.get_user_quota_usage()
returns table (
  top_level_chapter_count bigint,
  total_storage_bytes bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce((
      select count(*)::bigint
      from public.chapters as c
      where c.owner_id = auth.uid()
        and c.parent_chapter_id is null
    ), 0)::bigint as top_level_chapter_count,
    (
      coalesce((
        select sum(coalesce(p.file_size_bytes, 0) + coalesce(p.video_size_bytes, 0))::bigint
        from public.photos as p
        join public.chapters as c on c.id = p.chapter_id
        where c.owner_id = auth.uid()
      ), 0)::bigint
      +
      coalesce((
        select sum(va.file_size_bytes)::bigint
        from public.vault_attachments as va
        where va.owner_id = auth.uid()
      ), 0)::bigint
    )::bigint as total_storage_bytes;
$$;

revoke all on function public.get_user_quota_usage() from public, anon, authenticated;
grant execute on function public.get_user_quota_usage() to authenticated;

-- 3. Update service-role-only owner storage bytes RPC to include video_size_bytes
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
      select sum(coalesce(p.file_size_bytes, 0) + coalesce(p.video_size_bytes, 0))::bigint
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
