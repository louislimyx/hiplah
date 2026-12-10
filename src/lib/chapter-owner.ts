import { createClient } from "@/lib/supabase/server";

export async function getOwnedChapter(chapterId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { supabase, chapter: null, user: null };

  const { data: chapter, error } = await supabase
    .from("chapters")
    .select("id, owner_id, parent_chapter_id, event_date, end_date")
    .eq("id", chapterId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (error) throw new Error(`Unable to load chapter: ${error.message}`);

  return { supabase, chapter, user };
}

export function ownerErrorResponse(authenticated: boolean) {
  return Response.json(
    { error: authenticated ? "You cannot edit this chapter." : "Unauthorized." },
    { status: authenticated ? 403 : 401 },
  );
}
