import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

export async function getUserQuotaUsage(
  supabase: SupabaseClient<Database>,
) {
  const { data, error } = await supabase.rpc("get_user_quota_usage");
  if (error) throw new Error(`Unable to load quota usage: ${error.message}`);
  const usage = Array.isArray(data) ? data[0] : data;

  return {
    topLevelChapterCount: Number(usage?.top_level_chapter_count ?? 0),
    totalStorageBytes: Number(usage?.total_storage_bytes ?? 0),
  };
}
