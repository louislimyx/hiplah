-- 024_unified_categories_and_subchapter_tags.sql
-- 1. Backfill legacy chapters.category values into the 5 broad categories
--    ('Trip', 'Day Trip', 'Food & Cafe', 'Event', 'Everyday') or NULL, and
--    enforce via a validated CHECK constraint.
-- 2. Add optional chapters.tag column for subchapters (subchapters are stored
--    in public.chapters with parent_chapter_id IS NOT NULL) with a validated
--    CHECK constraint for the 8 low-friction tag values or NULL.

-- 1. Standardize chapters.category
alter table public.chapters
  drop constraint if exists chapters_category_check;

update public.chapters
set category = case category
  when 'City Break' then 'Trip'
  when 'Road Trip' then 'Trip'
  when 'Nature & Outdoors' then 'Trip'
  when 'Beach & Diving' then 'Trip'
  when 'Milestone & Event' then 'Event'
  when 'Other' then null
  else null
end
where category is not null
  and category not in ('Trip', 'Day Trip', 'Food & Cafe', 'Event', 'Everyday');

alter table public.chapters
  add constraint chapters_category_check
  check (
    category is null
    or category in (
      'Trip',
      'Day Trip',
      'Food & Cafe',
      'Event',
      'Everyday'
    )
  ) not valid;

alter table public.chapters
  validate constraint chapters_category_check;

-- 2. Add optional subchapter tag column on public.chapters
alter table public.chapters
  add column if not exists tag text null;

alter table public.chapters
  drop constraint if exists chapters_tag_check;

alter table public.chapters
  add constraint chapters_tag_check
  check (
    tag is null
    or tag in (
      'City',
      'Nature',
      'Food & Cafe',
      'Culture',
      'Road & Transit',
      'Stay',
      'Active',
      'People'
    )
  ) not valid;

alter table public.chapters
  validate constraint chapters_tag_check;
