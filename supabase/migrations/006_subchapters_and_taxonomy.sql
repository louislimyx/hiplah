alter table public.chapters
  add column if not exists parent_chapter_id uuid references public.chapters(id) on delete cascade,
  add column if not exists sort_order integer not null default 0,
  add column if not exists country text,
  add column if not exists region text,
  add column if not exists city text,
  add column if not exists category text;

create index if not exists chapters_parent_sort_idx
  on public.chapters (parent_chapter_id, sort_order);
