alter table public.chapters
  add column if not exists view_count integer not null default 0;

create or replace function public.increment_chapter_view_count(target_chapter_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.chapters
  set view_count = view_count + 1
  where id = target_chapter_id;
end;
$$;

revoke all on function public.increment_chapter_view_count(uuid) from public;
grant execute on function public.increment_chapter_view_count(uuid) to anon, authenticated;
