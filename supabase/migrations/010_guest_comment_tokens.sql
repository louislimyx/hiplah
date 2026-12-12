alter table public.photo_notes
  add column if not exists guest_token_hash text,
  add column if not exists user_id uuid references auth.users(id) on delete set null,
  add column if not exists updated_at timestamptz;

revoke select on public.photo_notes from anon, authenticated;
grant select (id, photo_id, author_name, body, created_at, updated_at)
  on public.photo_notes to anon, authenticated;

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
      and c.visibility in ('shareable', 'profile')
  )
  and (
    (auth.uid() is not null and user_id = auth.uid() and guest_token_hash is null)
    or
    (auth.uid() is null and user_id is null and guest_token_hash is not null)
  )
);

create or replace function public.update_own_photo_note(
  p_note_id uuid,
  p_body text,
  p_guest_token_hash text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  did_update boolean;
begin
  if p_body is null or char_length(trim(p_body)) not between 1 and 400 then
    return false;
  end if;

  update public.photo_notes
  set
    body = trim(p_body),
    updated_at = now()
  where id = p_note_id
    and (
      (auth.uid() is not null and user_id = auth.uid())
      or
      (p_guest_token_hash is not null and guest_token_hash = p_guest_token_hash)
    )
  returning true into did_update;

  return coalesce(did_update, false);
end;
$$;

create or replace function public.get_photo_notes_with_permissions(
  p_photo_ids uuid[],
  p_guest_token_hash text default null
)
returns table (
  id uuid,
  photo_id uuid,
  author_name text,
  body text,
  created_at timestamptz,
  updated_at timestamptz,
  can_edit boolean,
  can_delete boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    note.id,
    note.photo_id,
    note.author_name,
    note.body,
    note.created_at,
    note.updated_at,
    (
      (auth.uid() is not null and note.user_id = auth.uid())
      or
      (p_guest_token_hash is not null and note.guest_token_hash = p_guest_token_hash)
    ) as can_edit,
    (
      (auth.uid() is not null and note.user_id = auth.uid())
      or (auth.uid() is not null and chapter.owner_id = auth.uid())
      or
      (p_guest_token_hash is not null and note.guest_token_hash = p_guest_token_hash)
    ) as can_delete
  from public.photo_notes note
  join public.photos photo on photo.id = note.photo_id
  join public.chapters chapter on chapter.id = photo.chapter_id
  where note.photo_id = any(p_photo_ids)
    and (
      chapter.visibility in ('shareable', 'profile')
      or chapter.owner_id = auth.uid()
    )
  order by note.created_at, note.id;
$$;

create or replace function public.delete_owned_photo_note(
  p_note_id uuid,
  p_guest_token_hash text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  did_delete boolean;
begin
  delete from public.photo_notes note
  using public.photos photo, public.chapters chapter
  where note.id = p_note_id
    and photo.id = note.photo_id
    and chapter.id = photo.chapter_id
    and (
      (auth.uid() is not null and note.user_id = auth.uid())
      or
      (auth.uid() is not null and chapter.owner_id = auth.uid())
      or
      (p_guest_token_hash is not null and note.guest_token_hash = p_guest_token_hash)
    )
  returning true into did_delete;

  return coalesce(did_delete, false);
end;
$$;

revoke all on function public.update_own_photo_note(uuid, text, text) from public;
revoke all on function public.get_photo_notes_with_permissions(uuid[], text) from public;
revoke all on function public.delete_owned_photo_note(uuid, text) from public;
grant execute on function public.update_own_photo_note(uuid, text, text) to anon, authenticated;
grant execute on function public.get_photo_notes_with_permissions(uuid[], text) to anon, authenticated;
grant execute on function public.delete_owned_photo_note(uuid, text) to anon, authenticated;
