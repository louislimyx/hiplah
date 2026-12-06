alter table public.chapters
  add column if not exists cover_photo_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'chapters_cover_photo_id_fkey'
  ) then
    alter table public.chapters
      add constraint chapters_cover_photo_id_fkey
      foreign key (cover_photo_id)
      references public.photos(id)
      on delete set null;
  end if;
end
$$;
