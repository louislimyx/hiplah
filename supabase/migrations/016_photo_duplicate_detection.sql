alter table public.photos
  add column if not exists file_hash text,
  add column if not exists original_filename text;

create index if not exists photos_chapter_file_hash_idx
  on public.photos (chapter_id, file_hash)
  where file_hash is not null;
