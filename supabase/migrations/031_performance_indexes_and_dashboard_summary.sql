-- 031_performance_indexes_and_dashboard_summary.sql
-- 1. Add missing covering indexes for 9 foreign keys flagged by Supabase Performance Advisor.
-- 2. Add stored generated boolean columns (has_email_body, has_email_html) on vault_bookings
--    so owner list queries never transfer raw email HTML/text blobs while keeping exact flags.
-- 3. Add SECURITY INVOKER RPC public.get_dashboard_summary_counts() to aggregate /dashboard
--    chapter counts/covers, plan day counts, and vault booking counts in SQL instead of
--    transferring every photo, subchapter, plan day, and booking row to Node.js.
-- 4. Wrap auth.uid() as (select auth.uid()) across 56 RLS policies to eliminate per-row
--    auth_rls_initplan re-evaluation without changing any policy predicate or security boundary.

-- ============================================================================
-- 1. Missing foreign-key covering indexes
-- ============================================================================
create index if not exists idx_expense_entries_paid_by_member_id
  on public.expense_entries (paid_by_member_id);

create index if not exists idx_interactions_chapter_id
  on public.interactions (chapter_id);

create index if not exists idx_interactions_photo_id
  on public.interactions (photo_id);

create index if not exists idx_interactions_user_id
  on public.interactions (user_id);

create index if not exists idx_photo_notes_user_id
  on public.photo_notes (user_id);

create index if not exists idx_trip_plan_days_linked_subchapter_id
  on public.trip_plan_days (linked_subchapter_id);

create index if not exists idx_trip_plan_stops_plan_id
  on public.trip_plan_stops (plan_id);

create index if not exists idx_vault_bookings_pushed_finance_entry_id
  on public.vault_bookings (pushed_finance_entry_id);

create index if not exists idx_vault_bookings_pushed_plan_stop_id
  on public.vault_bookings (pushed_plan_stop_id);

-- ============================================================================
-- 2. Exact generated boolean flags on vault_bookings for list loads
-- ============================================================================
alter table public.vault_bookings
  add column if not exists has_email_body boolean
  generated always as (email_text_body is not null and btrim(email_text_body) <> '') stored;

alter table public.vault_bookings
  add column if not exists has_email_html boolean
  generated always as (email_html_snapshot is not null and btrim(email_html_snapshot) <> '') stored;

grant select (has_email_body, has_email_html) on public.vault_bookings to authenticated;

-- ============================================================================
-- 3. Lean SQL aggregation RPC for /dashboard (SECURITY INVOKER, respects RLS)
-- ============================================================================
create or replace function public.get_dashboard_summary_counts()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with owner_ctx as (
    select (select auth.uid()) as uid
  ),
  top_chapters as (
    select c.id
    from public.chapters as c
    cross join owner_ctx as o
    where c.owner_id = o.uid
      and c.parent_chapter_id is null
  ),
  subchapters as (
    select sc.id, sc.parent_chapter_id, sc.sort_order, sc.created_at
    from public.chapters as sc
    inner join top_chapters as tc on tc.id = sc.parent_chapter_id
    cross join owner_ctx as o
    where sc.owner_id = o.uid
  ),
  subchapter_counts as (
    select sc.parent_chapter_id as chapter_id, count(*)::int as subchapter_count
    from subchapters as sc
    group by sc.parent_chapter_id
  ),
  chapter_photo_scope as (
    select
      tc.id as root_chapter_id,
      0 as is_subchapter,
      0 as sub_sort_order,
      '1970-01-01 00:00:00+00'::timestamptz as sub_created_at,
      p.id as photo_id,
      p.is_cover,
      p.sort_order as photo_sort_order,
      p.created_at as photo_created_at,
      p.thumb_key,
      p.display_key,
      p.src
    from top_chapters as tc
    inner join public.photos as p on p.chapter_id = tc.id
    union all
    select
      sc.parent_chapter_id as root_chapter_id,
      1 as is_subchapter,
      sc.sort_order as sub_sort_order,
      sc.created_at as sub_created_at,
      p.id as photo_id,
      p.is_cover,
      p.sort_order as photo_sort_order,
      p.created_at as photo_created_at,
      p.thumb_key,
      p.display_key,
      p.src
    from subchapters as sc
    inner join public.photos as p on p.chapter_id = sc.id
  ),
  photo_counts as (
    select cps.root_chapter_id as chapter_id, count(*)::int as photo_count
    from chapter_photo_scope as cps
    group by cps.root_chapter_id
  ),
  chapter_covers as (
    select distinct on (cps.root_chapter_id)
      cps.root_chapter_id as chapter_id,
      cps.thumb_key,
      cps.display_key,
      cps.src
    from chapter_photo_scope as cps
    order by
      cps.root_chapter_id,
      (case when cps.is_cover then 0 else 1 end) asc,
      cps.is_subchapter asc,
      cps.sub_sort_order asc,
      cps.sub_created_at asc,
      cps.photo_sort_order asc,
      cps.photo_created_at asc,
      cps.photo_id asc
  ),
  chapter_media as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'chapter_id', tc.id,
          'photo_count', coalesce(pc.photo_count, 0),
          'subchapter_count', coalesce(sc.subchapter_count, 0),
          'cover_thumb_key', cc.thumb_key,
          'cover_display_key', cc.display_key,
          'cover_src', cc.src
        )
      ),
      '[]'::jsonb
    ) as items
    from top_chapters as tc
    left join photo_counts as pc on pc.chapter_id = tc.id
    left join subchapter_counts as sc on sc.chapter_id = tc.id
    left join chapter_covers as cc on cc.chapter_id = tc.id
  ),
  plan_day_counts as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'plan_id', agg.plan_id,
          'day_count', agg.day_count
        )
      ),
      '[]'::jsonb
    ) as items
    from (
      select d.plan_id, count(*)::int as day_count
      from public.trip_plan_days as d
      inner join public.trip_plans as tp on tp.id = d.plan_id
      cross join owner_ctx as o
      where tp.owner_id = o.uid
      group by d.plan_id
    ) as agg
  ),
  vault_booking_counts as (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'vault_id', agg.vault_id,
          'booking_count', agg.booking_count,
          'review_count', agg.review_count
        )
      ),
      '[]'::jsonb
    ) as items
    from (
      select
        vb.vault_id,
        count(*)::int as booking_count,
        count(*) filter (where vb.needs_review)::int as review_count
      from public.vault_bookings as vb
      inner join public.trip_vaults as tv on tv.id = vb.vault_id
      cross join owner_ctx as o
      where tv.owner_id = o.uid
      group by vb.vault_id
    ) as agg
  )
  select jsonb_build_object(
    'chapter_media', (select cm.items from chapter_media as cm),
    'plan_day_counts', (select pdc.items from plan_day_counts as pdc),
    'vault_booking_counts', (select vbc.items from vault_booking_counts as vbc)
  );
$$;

revoke all on function public.get_dashboard_summary_counts() from public, anon, authenticated;
grant execute on function public.get_dashboard_summary_counts() to authenticated;

-- ============================================================================
-- 4. RLS auth_rls_initplan optimizations (56 policies)
-- ============================================================================
drop policy if exists "Owners manage chapters" on public.chapters;
create policy "Owners manage chapters" on public.chapters
  as permissive for all
  to public
  using (((select auth.uid()) = owner_id))
  with check (((select auth.uid()) = owner_id));

drop policy if exists "Expense tracker owners can create entries" on public.expense_entries;
create policy "Expense tracker owners can create entries" on public.expense_entries
  as permissive for insert
  to authenticated
  with check (((EXISTS ( SELECT 1
   FROM expense_trackers et
  WHERE ((et.id = expense_entries.tracker_id) AND (et.owner_id = (select auth.uid()))))) AND (EXISTS ( SELECT 1
   FROM expense_tracker_members etm
  WHERE ((etm.id = expense_entries.paid_by_member_id) AND (etm.tracker_id = expense_entries.tracker_id))))));

drop policy if exists "Expense tracker owners can delete entries" on public.expense_entries;
create policy "Expense tracker owners can delete entries" on public.expense_entries
  as permissive for delete
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM expense_trackers et
  WHERE ((et.id = expense_entries.tracker_id) AND (et.owner_id = (select auth.uid()))))));

drop policy if exists "Expense tracker owners can read entries" on public.expense_entries;
create policy "Expense tracker owners can read entries" on public.expense_entries
  as permissive for select
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM expense_trackers et
  WHERE ((et.id = expense_entries.tracker_id) AND (et.owner_id = (select auth.uid()))))));

drop policy if exists "Expense tracker owners can update entries" on public.expense_entries;
create policy "Expense tracker owners can update entries" on public.expense_entries
  as permissive for update
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM expense_trackers et
  WHERE ((et.id = expense_entries.tracker_id) AND (et.owner_id = (select auth.uid()))))))
  with check (((EXISTS ( SELECT 1
   FROM expense_trackers et
  WHERE ((et.id = expense_entries.tracker_id) AND (et.owner_id = (select auth.uid()))))) AND (EXISTS ( SELECT 1
   FROM expense_tracker_members etm
  WHERE ((etm.id = expense_entries.paid_by_member_id) AND (etm.tracker_id = expense_entries.tracker_id))))));

drop policy if exists "Expense tracker owners can create splits" on public.expense_entry_splits;
create policy "Expense tracker owners can create splits" on public.expense_entry_splits
  as permissive for insert
  to authenticated
  with check ((EXISTS ( SELECT 1
   FROM ((expense_entries ee
     JOIN expense_trackers et ON ((et.id = ee.tracker_id)))
     JOIN expense_tracker_members etm ON (((etm.id = expense_entry_splits.member_id) AND (etm.tracker_id = ee.tracker_id))))
  WHERE ((ee.id = expense_entry_splits.entry_id) AND (et.owner_id = (select auth.uid()))))));

drop policy if exists "Expense tracker owners can delete splits" on public.expense_entry_splits;
create policy "Expense tracker owners can delete splits" on public.expense_entry_splits
  as permissive for delete
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM (expense_entries ee
     JOIN expense_trackers et ON ((et.id = ee.tracker_id)))
  WHERE ((ee.id = expense_entry_splits.entry_id) AND (et.owner_id = (select auth.uid()))))));

drop policy if exists "Expense tracker owners can read splits" on public.expense_entry_splits;
create policy "Expense tracker owners can read splits" on public.expense_entry_splits
  as permissive for select
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM (expense_entries ee
     JOIN expense_trackers et ON ((et.id = ee.tracker_id)))
  WHERE ((ee.id = expense_entry_splits.entry_id) AND (et.owner_id = (select auth.uid()))))));

drop policy if exists "Expense tracker owners can update splits" on public.expense_entry_splits;
create policy "Expense tracker owners can update splits" on public.expense_entry_splits
  as permissive for update
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM (expense_entries ee
     JOIN expense_trackers et ON ((et.id = ee.tracker_id)))
  WHERE ((ee.id = expense_entry_splits.entry_id) AND (et.owner_id = (select auth.uid()))))))
  with check ((EXISTS ( SELECT 1
   FROM ((expense_entries ee
     JOIN expense_trackers et ON ((et.id = ee.tracker_id)))
     JOIN expense_tracker_members etm ON (((etm.id = expense_entry_splits.member_id) AND (etm.tracker_id = ee.tracker_id))))
  WHERE ((ee.id = expense_entry_splits.entry_id) AND (et.owner_id = (select auth.uid()))))));

drop policy if exists "Expense tracker owners can create members" on public.expense_tracker_members;
create policy "Expense tracker owners can create members" on public.expense_tracker_members
  as permissive for insert
  to authenticated
  with check ((EXISTS ( SELECT 1
   FROM expense_trackers et
  WHERE ((et.id = expense_tracker_members.tracker_id) AND (et.owner_id = (select auth.uid()))))));

drop policy if exists "Expense tracker owners can delete members" on public.expense_tracker_members;
create policy "Expense tracker owners can delete members" on public.expense_tracker_members
  as permissive for delete
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM expense_trackers et
  WHERE ((et.id = expense_tracker_members.tracker_id) AND (et.owner_id = (select auth.uid()))))));

drop policy if exists "Expense tracker owners can read members" on public.expense_tracker_members;
create policy "Expense tracker owners can read members" on public.expense_tracker_members
  as permissive for select
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM expense_trackers et
  WHERE ((et.id = expense_tracker_members.tracker_id) AND (et.owner_id = (select auth.uid()))))));

drop policy if exists "Expense tracker owners can update members" on public.expense_tracker_members;
create policy "Expense tracker owners can update members" on public.expense_tracker_members
  as permissive for update
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM expense_trackers et
  WHERE ((et.id = expense_tracker_members.tracker_id) AND (et.owner_id = (select auth.uid()))))))
  with check ((EXISTS ( SELECT 1
   FROM expense_trackers et
  WHERE ((et.id = expense_tracker_members.tracker_id) AND (et.owner_id = (select auth.uid()))))));

drop policy if exists "Expense tracker owners can create trackers" on public.expense_trackers;
create policy "Expense tracker owners can create trackers" on public.expense_trackers
  as permissive for insert
  to authenticated
  with check (((owner_id = (select auth.uid())) AND ((chapter_id IS NULL) OR (EXISTS ( SELECT 1
   FROM chapters ch
  WHERE ((ch.id = expense_trackers.chapter_id) AND (ch.owner_id = (select auth.uid())) AND (ch.parent_chapter_id IS NULL))))) AND ((plan_id IS NULL) OR (EXISTS ( SELECT 1
   FROM trip_plans tp
  WHERE ((tp.id = expense_trackers.plan_id) AND (tp.owner_id = (select auth.uid()))))))));

drop policy if exists "Expense tracker owners can delete trackers" on public.expense_trackers;
create policy "Expense tracker owners can delete trackers" on public.expense_trackers
  as permissive for delete
  to authenticated
  using ((owner_id = (select auth.uid())));

drop policy if exists "Expense tracker owners can read trackers" on public.expense_trackers;
create policy "Expense tracker owners can read trackers" on public.expense_trackers
  as permissive for select
  to authenticated
  using ((owner_id = (select auth.uid())));

drop policy if exists "Expense tracker owners can update trackers" on public.expense_trackers;
create policy "Expense tracker owners can update trackers" on public.expense_trackers
  as permissive for update
  to authenticated
  using ((owner_id = (select auth.uid())))
  with check (((owner_id = (select auth.uid())) AND ((chapter_id IS NULL) OR (EXISTS ( SELECT 1
   FROM chapters ch
  WHERE ((ch.id = expense_trackers.chapter_id) AND (ch.owner_id = (select auth.uid())) AND (ch.parent_chapter_id IS NULL))))) AND ((plan_id IS NULL) OR (EXISTS ( SELECT 1
   FROM trip_plans tp
  WHERE ((tp.id = expense_trackers.plan_id) AND (tp.owner_id = (select auth.uid()))))))));

drop policy if exists "Shared interactions are readable" on public.interactions;
create policy "Shared interactions are readable" on public.interactions
  as permissive for select
  to public
  using ((EXISTS ( SELECT 1
   FROM chapters c
  WHERE ((c.id = interactions.chapter_id) AND ((c.visibility = ANY (ARRAY['shareable'::text, 'profile'::text])) OR (c.owner_id = (select auth.uid())))))));

drop policy if exists "Shared interactions can be inserted" on public.interactions;
create policy "Shared interactions can be inserted" on public.interactions
  as permissive for insert
  to public
  with check (((EXISTS ( SELECT 1
   FROM chapters c
  WHERE ((c.id = interactions.chapter_id) AND ((c.visibility = ANY (ARRAY['shareable'::text, 'profile'::text])) OR (c.owner_id = (select auth.uid())))))) AND ((((select auth.uid()) IS NOT NULL) AND (user_id = (select auth.uid())) AND (guest_name IS NULL)) OR (((select auth.uid()) IS NULL) AND (user_id IS NULL) AND (NULLIF(guest_name, ''::text) IS NOT NULL)))));

drop policy if exists "Owners can delete shared photo notes" on public.photo_notes;
create policy "Owners can delete shared photo notes" on public.photo_notes
  as permissive for delete
  to public
  using ((EXISTS ( SELECT 1
   FROM (photos p
     JOIN chapters c ON ((c.id = p.chapter_id)))
  WHERE ((p.id = photo_notes.photo_id) AND (c.owner_id = (select auth.uid()))))));

drop policy if exists "Shared photo notes are readable" on public.photo_notes;
create policy "Shared photo notes are readable" on public.photo_notes
  as permissive for select
  to public
  using ((EXISTS ( SELECT 1
   FROM (photos p
     JOIN chapters c ON ((c.id = p.chapter_id)))
  WHERE ((p.id = photo_notes.photo_id) AND ((c.visibility = ANY (ARRAY['shareable'::text, 'profile'::text])) OR (c.owner_id = (select auth.uid())))))));

drop policy if exists "Shared photo reactions are readable" on public.photo_reactions;
create policy "Shared photo reactions are readable" on public.photo_reactions
  as permissive for select
  to public
  using ((EXISTS ( SELECT 1
   FROM (photos p
     JOIN chapters c ON ((c.id = p.chapter_id)))
  WHERE ((p.id = photo_reactions.photo_id) AND ((c.visibility = ANY (ARRAY['shareable'::text, 'profile'::text])) OR (c.owner_id = (select auth.uid())))))));

drop policy if exists "Chapter photos are readable" on public.photos;
create policy "Chapter photos are readable" on public.photos
  as permissive for select
  to public
  using ((EXISTS ( SELECT 1
   FROM chapters c
  WHERE ((c.id = photos.chapter_id) AND ((c.visibility = ANY (ARRAY['shareable'::text, 'profile'::text])) OR (c.owner_id = (select auth.uid())))))));

drop policy if exists "Owners manage photos" on public.photos;
create policy "Owners manage photos" on public.photos
  as permissive for all
  to public
  using ((EXISTS ( SELECT 1
   FROM chapters c
  WHERE ((c.id = photos.chapter_id) AND (c.owner_id = (select auth.uid()))))))
  with check ((EXISTS ( SELECT 1
   FROM chapters c
  WHERE ((c.id = photos.chapter_id) AND (c.owner_id = (select auth.uid()))))));

drop policy if exists "Owners can create their profile" on public.profiles;
create policy "Owners can create their profile" on public.profiles
  as permissive for insert
  to authenticated
  with check (((select auth.uid()) = id));

drop policy if exists "Owners can read their profile" on public.profiles;
create policy "Owners can read their profile" on public.profiles
  as permissive for select
  to authenticated
  using (((select auth.uid()) = id));

drop policy if exists "Owners can update their profile" on public.profiles;
create policy "Owners can update their profile" on public.profiles
  as permissive for update
  to authenticated
  using (((select auth.uid()) = id))
  with check (((select auth.uid()) = id));

drop policy if exists "trip_companion_links_owner_delete" on public.trip_companion_links;
create policy "trip_companion_links_owner_delete" on public.trip_companion_links
  as permissive for delete
  to authenticated
  using ((owner_id = (select auth.uid())));

drop policy if exists "trip_companion_links_owner_insert" on public.trip_companion_links;
create policy "trip_companion_links_owner_insert" on public.trip_companion_links
  as permissive for insert
  to authenticated
  with check ((owner_id = (select auth.uid())));

drop policy if exists "trip_companion_links_owner_select" on public.trip_companion_links;
create policy "trip_companion_links_owner_select" on public.trip_companion_links
  as permissive for select
  to authenticated
  using ((owner_id = (select auth.uid())));

drop policy if exists "trip_companion_links_owner_update" on public.trip_companion_links;
create policy "trip_companion_links_owner_update" on public.trip_companion_links
  as permissive for update
  to authenticated
  using ((owner_id = (select auth.uid())))
  with check ((owner_id = (select auth.uid())));

drop policy if exists "Trip plan owners can create days" on public.trip_plan_days;
create policy "Trip plan owners can create days" on public.trip_plan_days
  as permissive for insert
  to authenticated
  with check (((EXISTS ( SELECT 1
   FROM trip_plans plan
  WHERE ((plan.id = trip_plan_days.plan_id) AND (plan.owner_id = (select auth.uid()))))) AND ((linked_subchapter_id IS NULL) OR (EXISTS ( SELECT 1
   FROM (trip_plans plan
     JOIN chapters subchapter ON ((subchapter.parent_chapter_id = plan.chapter_id)))
  WHERE ((plan.id = trip_plan_days.plan_id) AND (subchapter.id = trip_plan_days.linked_subchapter_id) AND (plan.owner_id = (select auth.uid())) AND (subchapter.owner_id = (select auth.uid()))))))));

drop policy if exists "Trip plan owners can delete days" on public.trip_plan_days;
create policy "Trip plan owners can delete days" on public.trip_plan_days
  as permissive for delete
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM trip_plans plan
  WHERE ((plan.id = trip_plan_days.plan_id) AND (plan.owner_id = (select auth.uid()))))));

drop policy if exists "Trip plan owners can read days" on public.trip_plan_days;
create policy "Trip plan owners can read days" on public.trip_plan_days
  as permissive for select
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM trip_plans plan
  WHERE ((plan.id = trip_plan_days.plan_id) AND (plan.owner_id = (select auth.uid()))))));

drop policy if exists "Trip plan owners can update days" on public.trip_plan_days;
create policy "Trip plan owners can update days" on public.trip_plan_days
  as permissive for update
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM trip_plans plan
  WHERE ((plan.id = trip_plan_days.plan_id) AND (plan.owner_id = (select auth.uid()))))))
  with check (((EXISTS ( SELECT 1
   FROM trip_plans plan
  WHERE ((plan.id = trip_plan_days.plan_id) AND (plan.owner_id = (select auth.uid()))))) AND ((linked_subchapter_id IS NULL) OR (EXISTS ( SELECT 1
   FROM (trip_plans plan
     JOIN chapters subchapter ON ((subchapter.parent_chapter_id = plan.chapter_id)))
  WHERE ((plan.id = trip_plan_days.plan_id) AND (subchapter.id = trip_plan_days.linked_subchapter_id) AND (plan.owner_id = (select auth.uid())) AND (subchapter.owner_id = (select auth.uid()))))))));

drop policy if exists "Trip plan owners can create stops" on public.trip_plan_stops;
create policy "Trip plan owners can create stops" on public.trip_plan_stops
  as permissive for insert
  to authenticated
  with check ((EXISTS ( SELECT 1
   FROM (trip_plans plan
     JOIN trip_plan_days day ON ((day.plan_id = plan.id)))
  WHERE ((plan.id = trip_plan_stops.plan_id) AND (day.id = trip_plan_stops.day_id) AND (plan.owner_id = (select auth.uid()))))));

drop policy if exists "Trip plan owners can delete stops" on public.trip_plan_stops;
create policy "Trip plan owners can delete stops" on public.trip_plan_stops
  as permissive for delete
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM trip_plans plan
  WHERE ((plan.id = trip_plan_stops.plan_id) AND (plan.owner_id = (select auth.uid()))))));

drop policy if exists "Trip plan owners can read stops" on public.trip_plan_stops;
create policy "Trip plan owners can read stops" on public.trip_plan_stops
  as permissive for select
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM trip_plans plan
  WHERE ((plan.id = trip_plan_stops.plan_id) AND (plan.owner_id = (select auth.uid()))))));

drop policy if exists "Trip plan owners can update stops" on public.trip_plan_stops;
create policy "Trip plan owners can update stops" on public.trip_plan_stops
  as permissive for update
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM trip_plans plan
  WHERE ((plan.id = trip_plan_stops.plan_id) AND (plan.owner_id = (select auth.uid()))))))
  with check ((EXISTS ( SELECT 1
   FROM (trip_plans plan
     JOIN trip_plan_days day ON ((day.plan_id = plan.id)))
  WHERE ((plan.id = trip_plan_stops.plan_id) AND (day.id = trip_plan_stops.day_id) AND (plan.owner_id = (select auth.uid()))))));

drop policy if exists "Trip plan owners can create plans" on public.trip_plans;
create policy "Trip plan owners can create plans" on public.trip_plans
  as permissive for insert
  to authenticated
  with check (((owner_id = (select auth.uid())) AND ((chapter_id IS NULL) OR (EXISTS ( SELECT 1
   FROM chapters chapter
  WHERE ((chapter.id = trip_plans.chapter_id) AND (chapter.owner_id = (select auth.uid())) AND (chapter.parent_chapter_id IS NULL)))))));

drop policy if exists "Trip plan owners can delete plans" on public.trip_plans;
create policy "Trip plan owners can delete plans" on public.trip_plans
  as permissive for delete
  to authenticated
  using ((owner_id = (select auth.uid())));

drop policy if exists "Trip plan owners can read plans" on public.trip_plans;
create policy "Trip plan owners can read plans" on public.trip_plans
  as permissive for select
  to authenticated
  using ((owner_id = (select auth.uid())));

drop policy if exists "Trip plan owners can update plans" on public.trip_plans;
create policy "Trip plan owners can update plans" on public.trip_plans
  as permissive for update
  to authenticated
  using ((owner_id = (select auth.uid())))
  with check (((owner_id = (select auth.uid())) AND ((chapter_id IS NULL) OR (EXISTS ( SELECT 1
   FROM chapters chapter
  WHERE ((chapter.id = trip_plans.chapter_id) AND (chapter.owner_id = (select auth.uid())) AND (chapter.parent_chapter_id IS NULL)))))));

drop policy if exists "Vault owners can create vaults" on public.trip_vaults;
create policy "Vault owners can create vaults" on public.trip_vaults
  as permissive for insert
  to authenticated
  with check (((owner_id = (select auth.uid())) AND ((chapter_id IS NULL) OR (EXISTS ( SELECT 1
   FROM chapters ch
  WHERE ((ch.id = trip_vaults.chapter_id) AND (ch.owner_id = (select auth.uid())) AND (ch.parent_chapter_id IS NULL))))) AND ((plan_id IS NULL) OR (EXISTS ( SELECT 1
   FROM trip_plans tp
  WHERE ((tp.id = trip_vaults.plan_id) AND (tp.owner_id = (select auth.uid())))))) AND ((finance_tracker_id IS NULL) OR (EXISTS ( SELECT 1
   FROM expense_trackers et
  WHERE ((et.id = trip_vaults.finance_tracker_id) AND (et.owner_id = (select auth.uid()))))))));

drop policy if exists "Vault owners can delete vaults" on public.trip_vaults;
create policy "Vault owners can delete vaults" on public.trip_vaults
  as permissive for delete
  to authenticated
  using ((owner_id = (select auth.uid())));

drop policy if exists "Vault owners can read vaults" on public.trip_vaults;
create policy "Vault owners can read vaults" on public.trip_vaults
  as permissive for select
  to authenticated
  using ((owner_id = (select auth.uid())));

drop policy if exists "Vault owners can update vaults" on public.trip_vaults;
create policy "Vault owners can update vaults" on public.trip_vaults
  as permissive for update
  to authenticated
  using ((owner_id = (select auth.uid())))
  with check (((owner_id = (select auth.uid())) AND ((chapter_id IS NULL) OR (EXISTS ( SELECT 1
   FROM chapters ch
  WHERE ((ch.id = trip_vaults.chapter_id) AND (ch.owner_id = (select auth.uid())) AND (ch.parent_chapter_id IS NULL))))) AND ((plan_id IS NULL) OR (EXISTS ( SELECT 1
   FROM trip_plans tp
  WHERE ((tp.id = trip_vaults.plan_id) AND (tp.owner_id = (select auth.uid())))))) AND ((finance_tracker_id IS NULL) OR (EXISTS ( SELECT 1
   FROM expense_trackers et
  WHERE ((et.id = trip_vaults.finance_tracker_id) AND (et.owner_id = (select auth.uid()))))))));

drop policy if exists "Users can manage their profile" on public.users;
create policy "Users can manage their profile" on public.users
  as permissive for all
  to public
  using (((select auth.uid()) = id))
  with check (((select auth.uid()) = id));

drop policy if exists "Vault owners can create attachments" on public.vault_attachments;
create policy "Vault owners can create attachments" on public.vault_attachments
  as permissive for insert
  to authenticated
  with check (((owner_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM (vault_bookings vb
     JOIN trip_vaults tv ON ((tv.id = vb.vault_id)))
  WHERE ((vb.id = vault_attachments.booking_id) AND (vb.vault_id = vault_attachments.vault_id) AND (tv.owner_id = (select auth.uid())))))));

drop policy if exists "Vault owners can delete attachments" on public.vault_attachments;
create policy "Vault owners can delete attachments" on public.vault_attachments
  as permissive for delete
  to authenticated
  using (((owner_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM trip_vaults tv
  WHERE ((tv.id = vault_attachments.vault_id) AND (tv.owner_id = (select auth.uid())))))));

drop policy if exists "Vault owners can read attachments" on public.vault_attachments;
create policy "Vault owners can read attachments" on public.vault_attachments
  as permissive for select
  to authenticated
  using (((owner_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM trip_vaults tv
  WHERE ((tv.id = vault_attachments.vault_id) AND (tv.owner_id = (select auth.uid())))))));

drop policy if exists "Vault owners can update attachments" on public.vault_attachments;
create policy "Vault owners can update attachments" on public.vault_attachments
  as permissive for update
  to authenticated
  using (((owner_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM trip_vaults tv
  WHERE ((tv.id = vault_attachments.vault_id) AND (tv.owner_id = (select auth.uid())))))))
  with check (((owner_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM (vault_bookings vb
     JOIN trip_vaults tv ON ((tv.id = vb.vault_id)))
  WHERE ((vb.id = vault_attachments.booking_id) AND (vb.vault_id = vault_attachments.vault_id) AND (tv.owner_id = (select auth.uid())))))));

drop policy if exists "Vault owners can create bookings" on public.vault_bookings;
create policy "Vault owners can create bookings" on public.vault_bookings
  as permissive for insert
  to authenticated
  with check ((EXISTS ( SELECT 1
   FROM trip_vaults tv
  WHERE ((tv.id = vault_bookings.vault_id) AND (tv.owner_id = (select auth.uid()))))));

drop policy if exists "Vault owners can delete bookings" on public.vault_bookings;
create policy "Vault owners can delete bookings" on public.vault_bookings
  as permissive for delete
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM trip_vaults tv
  WHERE ((tv.id = vault_bookings.vault_id) AND (tv.owner_id = (select auth.uid()))))));

drop policy if exists "Vault owners can read bookings" on public.vault_bookings;
create policy "Vault owners can read bookings" on public.vault_bookings
  as permissive for select
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM trip_vaults tv
  WHERE ((tv.id = vault_bookings.vault_id) AND (tv.owner_id = (select auth.uid()))))));

drop policy if exists "Vault owners can update bookings" on public.vault_bookings;
create policy "Vault owners can update bookings" on public.vault_bookings
  as permissive for update
  to authenticated
  using ((EXISTS ( SELECT 1
   FROM trip_vaults tv
  WHERE ((tv.id = vault_bookings.vault_id) AND (tv.owner_id = (select auth.uid()))))))
  with check ((EXISTS ( SELECT 1
   FROM trip_vaults tv
  WHERE ((tv.id = vault_bookings.vault_id) AND (tv.owner_id = (select auth.uid()))))));
