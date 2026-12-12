import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

type ChapterDownloadRow = Pick<
  Database["public"]["Tables"]["chapters"]["Row"],
  "owner_id" | "parent_chapter_id" | "allow_downloads"
>;

export async function resolveChapterDownloadAccess(
  supabase: SupabaseClient<Database>,
  chapter: ChapterDownloadRow,
  userId?: string,
) {
  let effectiveAllowDownloads = chapter.allow_downloads;

  if (chapter.parent_chapter_id) {
    const { data: parent, error } = await supabase
      .from("chapters")
      .select("allow_downloads")
      .eq("id", chapter.parent_chapter_id)
      .maybeSingle();
    if (error) {
      throw new Error(`Unable to load chapter download setting: ${error.message}`);
    }
    if (!parent) {
      return {
        isOwner: chapter.owner_id === userId,
        canDownload: chapter.owner_id === userId,
      };
    }
    effectiveAllowDownloads = parent.allow_downloads;
  }

  return {
    isOwner: chapter.owner_id === userId,
    canDownload:
      chapter.owner_id === userId || Boolean(effectiveAllowDownloads),
  };
}
