import { apiErrorResponse } from "@/lib/apiError";
import { apiError, getAccessibleChapter } from "@/lib/chapter-interactions";
import {
  GUEST_TOKEN_COOKIE,
  hashGuestToken,
} from "@/lib/guestToken";
import { normalizeNoteBody } from "@/lib/photo-notes";
import { cookies } from "next/headers";

type RouteContext = {
  params: Promise<{ shareToken: string; noteId: string }>;
};

async function getOwnedNoteContext(
  shareToken: string,
  noteId: string,
) {
  const { supabase, chapter, chapterIds } =
    await getAccessibleChapter(shareToken);
  if (!chapter) return { error: apiError("Chapter not found.", 404) };

  const { data: note, error: noteError } = await supabase
    .from("photo_notes")
    .select("id, photo_id")
    .eq("id", noteId)
    .maybeSingle();
  if (noteError) {
    return {
      error: apiErrorResponse(
        "api/chapters/[shareToken]/notes/[noteId]",
        noteError,
        "Unable to load note.",
        500,
      ),
    };
  }
  if (!note) return { error: apiError("Note not found.", 404) };

  const { data: photo, error: photoError } = await supabase
    .from("photos")
    .select("id")
    .eq("id", note.photo_id)
    .in("chapter_id", chapterIds)
    .maybeSingle();
  if (photoError) {
    return {
      error: apiErrorResponse(
        "api/chapters/[shareToken]/notes/[noteId]",
        photoError,
        "Unable to load note.",
        500,
      ),
    };
  }
  if (!photo) return { error: apiError("Note not found.", 404) };

  const guestToken = (await cookies()).get(GUEST_TOKEN_COOKIE)?.value;
  const { data: permissions, error: permissionError } = await supabase.rpc(
    "get_photo_notes_with_permissions",
    {
      p_photo_ids: [note.photo_id],
      p_guest_token_hash: guestToken ? hashGuestToken(guestToken) : null,
    },
  );
  if (permissionError) {
    return {
      error: apiErrorResponse(
        "api/chapters/[shareToken]/notes/[noteId]",
        permissionError,
        "Unable to verify note permissions.",
        500,
      ),
    };
  }
  const permission = permissions?.find((item) => item.id === noteId);
  if (!permission) return { error: apiError("Note not found.", 404) };

  return {
    supabase,
    note,
    guestToken,
    canEdit: permission.can_edit,
    canDelete: permission.can_delete,
  };
}

export async function PATCH(request: Request, { params }: RouteContext) {
  let input: { body?: unknown };
  try {
    input = (await request.json()) as { body?: unknown };
  } catch {
    return apiError("Invalid request body.", 400);
  }

  const body = normalizeNoteBody(input.body);
  if (!body) {
    return apiError("Write a note (1-400 characters).", 400);
  }

  const { shareToken, noteId } = await params;
  const context = await getOwnedNoteContext(shareToken, noteId);
  if ("error" in context) return context.error;
  if (!context.canEdit) {
    return apiError("You cannot edit this note.", 403);
  }

  const { data: updated, error: updateError } = await context.supabase.rpc(
    "update_own_photo_note",
    {
      p_note_id: noteId,
      p_body: body,
      p_guest_token_hash: context.guestToken
        ? hashGuestToken(context.guestToken)
        : null,
    },
  );
  if (updateError) {
    return apiErrorResponse(
      "api/chapters/[shareToken]/notes/[noteId]",
      updateError,
      "Unable to update note.",
      500,
    );
  }
  if (!updated) return apiError("You cannot edit this note.", 403);

  const { data: note, error: noteError } = await context.supabase
    .from("photo_notes")
    .select("id, photo_id, author_name, body, created_at, updated_at")
    .eq("id", noteId)
    .single();
  if (noteError) {
    return apiErrorResponse(
      "api/chapters/[shareToken]/notes/[noteId]",
      noteError,
      "Unable to load updated note.",
      500,
    );
  }

  return Response.json({ note: { ...note, canEdit: true, canDelete: true } });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const { shareToken, noteId } = await params;
  const context = await getOwnedNoteContext(shareToken, noteId);
  if ("error" in context) return context.error;

  if (!context.canDelete) {
    return apiError("You cannot delete this note.", 403);
  }

  const { data: deleted, error } = await context.supabase.rpc(
    "delete_owned_photo_note",
    {
      p_note_id: noteId,
      p_guest_token_hash: context.guestToken
        ? hashGuestToken(context.guestToken)
        : null,
    },
  );
  if (error) {
    return apiErrorResponse(
      "api/chapters/[shareToken]/notes/[noteId]",
      error,
      "Unable to delete note.",
      500,
    );
  }
  if (!deleted) return apiError("You cannot delete this note.", 403);

  return Response.json({ deleted: true });
}
