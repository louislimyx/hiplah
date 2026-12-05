import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import DashboardClient, { type DashboardChapter } from "./DashboardClient";

export default function DashboardPage() {
  return (
    <Suspense fallback={<main className="route-loading">Loading your chapters...</main>}>
      <DashboardContent />
    </Suspense>
  );
}

async function DashboardContent() {
  await connection();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: chapters, error } = await supabase
    .from("chapters")
    .select("*")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  if (error) throw new Error(`Unable to load chapters: ${error.message}`);

  const dashboardChapters: DashboardChapter[] = await Promise.all(
    (chapters ?? []).map(async (chapter) => {
      const [
        { count, error: countError },
        { data: firstPhoto, error: coverError },
      ] = await Promise.all([
        supabase
          .from("photos")
          .select("id", { count: "exact", head: true })
          .eq("chapter_id", chapter.id),
        supabase
          .from("photos")
          .select("thumb_key, src")
          .eq("chapter_id", chapter.id)
          .order("sort_order", { ascending: true })
          .limit(1)
          .maybeSingle(),
      ]);
      if (countError) throw new Error(`Unable to count chapter photos: ${countError.message}`);
      if (coverError) throw new Error(`Unable to load chapter cover: ${coverError.message}`);

      const coverUrl = firstPhoto?.thumb_key
        ? await generateMediaUrl(firstPhoto.thumb_key)
        : firstPhoto?.src ?? null;

      return {
        ...chapter,
        photoCount: count ?? 0,
        coverUrl,
      } satisfies DashboardChapter;
    }),
  );

  return <DashboardClient chapters={dashboardChapters} />;
}
