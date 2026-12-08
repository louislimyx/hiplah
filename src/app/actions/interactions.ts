"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { HEART_REACTION } from "@/lib/reactions";

interface InteractionInput {
  chapterId: string;
  photoId: string | null;
  kind: "note" | "reaction";
  body?: string;
  emoji?: string;
  guestName?: string;
  sharePath: string;
}

export async function addInteraction(input: InteractionInput) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const guestName = input.guestName?.trim() || null;
  const body = input.body?.trim() || null;
  const emoji = input.emoji?.trim() || null;

  if (!user && !guestName) return { error: "Add your name to leave a note or reaction." };
  if (input.kind === "note" && !body) return { error: "Write a margin note first." };
  if (input.kind === "reaction" && emoji !== HEART_REACTION) {
    return { error: "Only heart reactions are available." };
  }

  const { error } = await supabase.from("interactions").insert({
    chapter_id: input.chapterId,
    photo_id: input.photoId,
    user_id: user?.id ?? null,
    guest_name: user ? null : guestName,
    kind: input.kind,
    body: input.kind === "note" ? body : null,
    emoji: input.kind === "reaction" ? HEART_REACTION : null,
  });

  if (error) return { error: error.message };
  revalidatePath(input.sharePath);
  return { error: null };
}
