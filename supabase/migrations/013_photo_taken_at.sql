alter table public.photos
  add column if not exists taken_at timestamptz;

create index if not exists photos_chapter_taken_at_idx
on public.photos (chapter_id, taken_at);
