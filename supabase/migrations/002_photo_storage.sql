alter table public.photos
  add column if not exists original_key text,
  add column if not exists display_key text,
  add column if not exists thumb_key text,
  add column if not exists file_size_bytes bigint;

create index if not exists photos_chapter_sort_idx
  on public.photos (chapter_id, sort_order, created_at);
