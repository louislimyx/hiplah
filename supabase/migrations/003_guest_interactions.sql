create table if not exists public.photo_reactions (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references public.photos(id) on delete cascade,
  emoji text not null check (emoji in ('❤️', '🔥', '✨', '👏')),
  visitor_id text not null check (char_length(visitor_id) between 1 and 128),
  created_at timestamptz not null default now(),
  unique (photo_id, emoji, visitor_id)
);

create table if not exists public.photo_notes (
  id uuid primary key default gen_random_uuid(),
  photo_id uuid not null references public.photos(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 40),
  body text not null check (char_length(body) between 1 and 400),
  created_at timestamptz not null default now()
);

create index if not exists photo_reactions_photo_id_idx
  on public.photo_reactions (photo_id);
create index if not exists photo_notes_photo_id_created_at_idx
  on public.photo_notes (photo_id, created_at);

alter table public.photo_reactions enable row level security;
alter table public.photo_notes enable row level security;

create policy "Shared photo reactions are readable" on public.photo_reactions
for select using (
  exists (
    select 1
    from public.photos p
    join public.chapters c on c.id = p.chapter_id
    where p.id = photo_id
      and (c.visibility = 'link_only' or c.owner_id = auth.uid())
  )
);

create policy "Guests can react on shared photos" on public.photo_reactions
for insert with check (
  exists (
    select 1
    from public.photos p
    join public.chapters c on c.id = p.chapter_id
    where p.id = photo_id
      and (c.visibility = 'link_only' or c.owner_id = auth.uid())
  )
);

create policy "Guests can toggle shared photo reactions" on public.photo_reactions
for delete using (
  exists (
    select 1
    from public.photos p
    join public.chapters c on c.id = p.chapter_id
    where p.id = photo_id
      and (c.visibility = 'link_only' or c.owner_id = auth.uid())
  )
);

create policy "Shared photo notes are readable" on public.photo_notes
for select using (
  exists (
    select 1
    from public.photos p
    join public.chapters c on c.id = p.chapter_id
    where p.id = photo_id
      and (c.visibility = 'link_only' or c.owner_id = auth.uid())
  )
);

create policy "Guests can add notes to shared photos" on public.photo_notes
for insert with check (
  exists (
    select 1
    from public.photos p
    join public.chapters c on c.id = p.chapter_id
    where p.id = photo_id
      and (c.visibility = 'link_only' or c.owner_id = auth.uid())
  )
);

create policy "Owners can delete shared photo notes" on public.photo_notes
for delete using (
  exists (
    select 1
    from public.photos p
    join public.chapters c on c.id = p.chapter_id
    where p.id = photo_id and c.owner_id = auth.uid()
  )
);
