alter table public.profiles
  add column if not exists favorite_countries text[] not null default '{}';
