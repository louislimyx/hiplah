import Link from "next/link";
import { redirect } from "next/navigation";
import ChapterBuilder from "../[id]/ChapterBuilder";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { MAX_CHAPTERS_PER_USER } from "@/lib/quotas";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { generateMediaUrl } from "@/lib/r2";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];

export default async function NewChapterPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase
    .from("profiles")
    .select("username, display_name, avatar_key, favorite_countries")
    .eq("id", user.id)
    .maybeSingle();

  const quota = await getUserQuotaUsage(supabase);
  if (quota.topLevelChapterCount >= MAX_CHAPTERS_PER_USER) {
    return (
      <main className="empty-chapter-shell">
        <section className="empty-chapter">
          <p className="chapter-kicker">Friends Beta</p>
          <h1>Chapter limit reached</h1>
          <p>You have reached the {MAX_CHAPTERS_PER_USER}-chapter limit.</p>
          <Link className="builder-view-link" href="/dashboard">
            Back to Dashboard
          </Link>
        </section>
      </main>
    );
  }

  const blankChapter: ChapterRow = {
    id: "",
    owner_id: user.id,
    parent_chapter_id: null,
    sort_order: quota.topLevelChapterCount,
    country: null,
    region: null,
    city: null,
    category: null,
    title: "",
    subtitle: null,
    event_date: null,
    end_date: null,
    visibility: "shareable",
    allow_downloads: true,
    view_count: 0,
    share_token: "",
    created_at: new Date().toISOString(),
  };

  return (
    <ChapterBuilder
      chapter={blankChapter}
      photos={[]}
      parent={null}
      subchapters={[]}
      profileUsername={profile?.username ?? null}
      profileDisplayName={profile?.display_name?.trim() || null}
      profileAvatarUrl={
        profile?.avatar_key ? await generateMediaUrl(profile.avatar_key) : null
      }
      profileEmail={user.email ?? null}
      initialFavoriteCountries={profile?.favorite_countries ?? []}
      initialLinkedTripPlan={null}
      standaloneTripPlans={[]}
      draft
    />
  );
}
