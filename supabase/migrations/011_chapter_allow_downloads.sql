alter table public.chapters
  add column if not exists allow_downloads boolean not null default true;
