"use server";

import { revalidatePath } from "next/cache";
import { MAX_CHAPTERS_PER_USER } from "@/lib/quotas";
import { createClient } from "@/lib/supabase/server";

export type ChapterActionState = {
  message: string;
  shareToken?: string;
};

export async function createChapter(
  _previousState: ChapterActionState,
  formData: FormData,
): Promise<ChapterActionState> {
  const title = String(formData.get("title") ?? "").trim();
  const subtitle = String(formData.get("subtitle") ?? "").trim();
  const eventDate = String(formData.get("eventDate") ?? "").trim();
  const visibility = String(formData.get("visibility") ?? "private");

  if (!title) return { message: "A chapter title is required." };
  if (visibility !== "link_only" && visibility !== "private") {
    return { message: "Choose a valid visibility." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { message: "Sign in before creating a chapter." };

  const { count, error: countError } = await supabase
    .from("chapters")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", user.id);
  if (countError) return { message: countError.message };
  if ((count ?? 0) >= MAX_CHAPTERS_PER_USER) {
    return {
      message: `Friends Beta is limited to ${MAX_CHAPTERS_PER_USER} chapters per account.`,
    };
  }

  const { data, error } = await supabase
    .from("chapters")
    .insert({
      owner_id: user.id,
      title,
      subtitle: subtitle || null,
      event_date: eventDate || null,
      visibility,
    })
    .select("share_token")
    .single();

  if (error) return { message: error.message };

  revalidatePath("/dashboard");
  return { message: "Chapter created.", shareToken: data.share_token };
}
