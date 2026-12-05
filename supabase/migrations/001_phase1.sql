create extension if not exists pgcrypto;

create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.chapters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  title text not null,
  subtitle text,
  event_date date,
  visibility text not null default 'private' check (visibility in ('link_only', 'private')),
  share_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);

create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  src text not null,
  alt text not null default '',
  aspect_ratio text not null default '16 / 9',
  orientation text not null default 'landscape' check (orientation in ('landscape', 'portrait')),
  caption text,
  camera text,
  lens text,
  aperture text,
  iso integer,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.interactions (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references public.chapters(id) on delete cascade,
  photo_id uuid references public.photos(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  guest_name text,
  kind text not null check (kind in ('note', 'reaction')),
  body text,
  emoji text,
  created_at timestamptz not null default now()
);

alter table public.users enable row level security;
alter table public.chapters enable row level security;
alter table public.photos enable row level security;
alter table public.interactions enable row level security;

create policy "Users can manage their profile" on public.users
for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "Owners manage chapters" on public.chapters
for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "Link-only chapters are readable" on public.chapters
for select using (visibility = 'link_only');

create policy "Chapter photos are readable" on public.photos
for select using (
  exists (
    select 1 from public.chapters c
    where c.id = chapter_id
      and (c.visibility = 'link_only' or c.owner_id = auth.uid())
  )
);

create policy "Owners manage photos" on public.photos
for all using (
  exists (
    select 1 from public.chapters c
    where c.id = chapter_id and c.owner_id = auth.uid()
  )
) with check (
  exists (
    select 1 from public.chapters c
    where c.id = chapter_id and c.owner_id = auth.uid()
  )
);

create policy "Shared interactions are readable" on public.interactions
for select using (
  exists (
    select 1 from public.chapters c
    where c.id = chapter_id
      and (c.visibility = 'link_only' or c.owner_id = auth.uid())
  )
);

create policy "Shared interactions can be inserted" on public.interactions
for insert with check (
  exists (
    select 1 from public.chapters c
    where c.id = chapter_id
      and (c.visibility = 'link_only' or c.owner_id = auth.uid())
  )
  and (
    (auth.uid() is not null and user_id = auth.uid() and guest_name is null)
    or (auth.uid() is null and user_id is null and nullif(guest_name, '') is not null)
  )
);

create or replace function public.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();
