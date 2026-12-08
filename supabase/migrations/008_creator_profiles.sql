alter table public.chapters
  drop constraint if exists chapters_visibility_check;

update public.chapters
set visibility = 'shareable'
where visibility = 'link_only';

alter table public.chapters
  add constraint chapters_visibility_check
  check (visibility in ('private', 'shareable', 'profile'));

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text,
  bio text,
  avatar_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  drop constraint if exists profiles_username_format_check,
  drop constraint if exists profiles_display_name_length_check,
  drop constraint if exists profiles_bio_length_check;

alter table public.profiles
  add constraint profiles_username_format_check
    check (username is null or username ~ '^[a-z0-9][a-z0-9_-]{2,23}$'),
  add constraint profiles_display_name_length_check
    check (display_name is null or char_length(display_name) <= 60),
  add constraint profiles_bio_length_check
    check (bio is null or char_length(bio) <= 240);

alter table public.profiles enable row level security;

drop policy if exists "Profiles with usernames are publicly readable" on public.profiles;
create policy "Profiles with usernames are publicly readable"
on public.profiles
for select
using (username is not null);

drop policy if exists "Owners can read their profile" on public.profiles;
create policy "Owners can read their profile"
on public.profiles
for select
to authenticated
using (auth.uid() = id);

drop policy if exists "Owners can create their profile" on public.profiles;
create policy "Owners can create their profile"
on public.profiles
for insert
to authenticated
with check (auth.uid() = id);

drop policy if exists "Owners can update their profile" on public.profiles;
create policy "Owners can update their profile"
on public.profiles
for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

create index if not exists chapters_profile_bookshelf_idx
on public.chapters (owner_id, visibility, event_date desc)
where parent_chapter_id is null;

create or replace function public.set_profile_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
before update on public.profiles
for each row execute function public.set_profile_updated_at();

drop policy if exists "Link-only chapters are readable" on public.chapters;
create policy "Link-only chapters are readable"
on public.chapters
for select
using (visibility in ('shareable', 'profile'));

drop policy if exists "Chapter photos are readable" on public.photos;
create policy "Chapter photos are readable"
on public.photos
for select
using (
  exists (
    select 1
    from public.chapters c
    where c.id = chapter_id
      and (c.visibility in ('shareable', 'profile') or c.owner_id = auth.uid())
  )
);

drop policy if exists "Shared interactions are readable" on public.interactions;
create policy "Shared interactions are readable"
on public.interactions
for select
using (
  exists (
    select 1
    from public.chapters c
    where c.id = chapter_id
      and (c.visibility in ('shareable', 'profile') or c.owner_id = auth.uid())
  )
);

drop policy if exists "Shared interactions can be inserted" on public.interactions;
create policy "Shared interactions can be inserted"
on public.interactions
for insert
with check (
  exists (
    select 1
    from public.chapters c
    where c.id = chapter_id
      and (c.visibility in ('shareable', 'profile') or c.owner_id = auth.uid())
  )
  and (
    (auth.uid() is not null and user_id = auth.uid() and guest_name is null)
    or (auth.uid() is null and user_id is null and nullif(guest_name, '') is not null)
  )
);

drop policy if exists "Shared photo reactions are readable" on public.photo_reactions;
create policy "Shared photo reactions are readable"
on public.photo_reactions
for select
using (
  exists (
    select 1
    from public.photos p
    join public.chapters c on c.id = p.chapter_id
    where p.id = photo_id
      and (c.visibility in ('shareable', 'profile') or c.owner_id = auth.uid())
  )
);

drop policy if exists "Guests can react on shared photos" on public.photo_reactions;
create policy "Guests can react on shared photos"
on public.photo_reactions
for insert
with check (
  exists (
    select 1
    from public.photos p
    join public.chapters c on c.id = p.chapter_id
    where p.id = photo_id
      and (c.visibility in ('shareable', 'profile') or c.owner_id = auth.uid())
  )
);

drop policy if exists "Guests can toggle shared photo reactions" on public.photo_reactions;
create policy "Guests can toggle shared photo reactions"
on public.photo_reactions
for delete
using (
  exists (
    select 1
    from public.photos p
    join public.chapters c on c.id = p.chapter_id
    where p.id = photo_id
      and (c.visibility in ('shareable', 'profile') or c.owner_id = auth.uid())
  )
);

drop policy if exists "Shared photo notes are readable" on public.photo_notes;
create policy "Shared photo notes are readable"
on public.photo_notes
for select
using (
  exists (
    select 1
    from public.photos p
    join public.chapters c on c.id = p.chapter_id
    where p.id = photo_id
      and (c.visibility in ('shareable', 'profile') or c.owner_id = auth.uid())
  )
);

drop policy if exists "Guests can add notes to shared photos" on public.photo_notes;
create policy "Guests can add notes to shared photos"
on public.photo_notes
for insert
with check (
  exists (
    select 1
    from public.photos p
    join public.chapters c on c.id = p.chapter_id
    where p.id = photo_id
      and (c.visibility in ('shareable', 'profile') or c.owner_id = auth.uid())
  )
);
