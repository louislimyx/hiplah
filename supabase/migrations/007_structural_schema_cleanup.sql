alter table public.photos
  add column if not exists is_cover boolean not null default false;

update public.photos p
set is_cover = true
from public.chapters c
where c.cover_photo_id = p.id
  and p.chapter_id = c.id;

create unique index if not exists idx_photos_one_cover_per_chapter
  on public.photos (chapter_id)
  where is_cover = true;

alter table public.chapters
  drop column if exists cover_photo_id;

create or replace function public.set_chapter_cover(
  p_chapter_id uuid,
  p_photo_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.chapters c
    where c.id = p_chapter_id
      and c.owner_id = auth.uid()
  ) then
    raise exception 'Chapter not found or not owned by the current user';
  end if;

  if not exists (
    select 1
    from public.photos p
    where p.id = p_photo_id
      and p.chapter_id = p_chapter_id
  ) then
    raise exception 'Photo does not belong to the chapter';
  end if;

  update public.photos
  set is_cover = false
  where chapter_id = p_chapter_id
    and is_cover = true;

  update public.photos
  set is_cover = true
  where id = p_photo_id
    and chapter_id = p_chapter_id;
end;
$$;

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
      from public.chapters c
      where c.owner_id = auth.uid()
        and c.parent_chapter_id is null
    ), 0)::bigint as top_level_chapter_count,
    coalesce((
      select sum(p.file_size_bytes)::bigint
      from public.photos p
      join public.chapters c on c.id = p.chapter_id
      where c.owner_id = auth.uid()
    ), 0)::bigint as total_storage_bytes;
$$;

revoke all on function public.set_chapter_cover(uuid, uuid) from public;
revoke all on function public.get_user_quota_usage() from public;
grant execute on function public.set_chapter_cover(uuid, uuid) to authenticated;
grant execute on function public.get_user_quota_usage() to authenticated;
