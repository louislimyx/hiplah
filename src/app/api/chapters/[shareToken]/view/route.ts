import { apiErrorResponse } from "@/lib/apiError";
import { apiError, getAccessibleChapter } from "@/lib/chapter-interactions";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { createServiceClient } from "@/lib/supabase/service";
import { isLinkAccessible } from "@/lib/visibility";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ shareToken: string }> },
) {
  const { shareToken } = await params;
  const limit = await rateLimit("view", getClientIp(request));
  if (!limit.allowed) {
    return apiError(
      "Too many chapter views from this device.",
      429,
      limit.retryAfterSeconds,
    );
  }

  const { supabase, chapter, user } = await getAccessibleChapter(shareToken);
  if (!chapter) return apiError("Chapter not found.", 404);
  if (user?.id === chapter.owner_id) return Response.json({ counted: false });

  const { data: visibility, error: visibilityError } = await supabase
    .from("chapters")
    .select("visibility")
    .eq("id", chapter.id)
    .single();
  if (visibilityError) {
    return apiErrorResponse(
      "api/chapters/[shareToken]/view",
      visibilityError,
      "Unable to record view.",
      500,
    );
  }
  if (!isLinkAccessible(visibility.visibility)) {
    return apiError("Chapter not found.", 404);
  }

  const service = createServiceClient();
  const { error } = await service.rpc("increment_chapter_view_count", {
    target_chapter_id: chapter.id,
  });
  if (error) {
    return apiErrorResponse(
      "api/chapters/[shareToken]/view",
      error,
      "Unable to record view.",
      500,
    );
  }

  return Response.json({ counted: true });
}
