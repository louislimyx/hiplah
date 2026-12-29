import { apiErrorResponse } from "@/lib/apiError";
import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import { normalizeUsername, validateUsername } from "@/lib/username";

const USERNAME_TAKEN_ERROR =
  "That username is already taken. Please pick another one.";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized." }, { status: 401 });

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("username, display_name, bio, avatar_key")
    .eq("id", user.id)
    .maybeSingle();
  if (error) return apiErrorResponse("api/profile", error, "Request failed. Please try again.", 500);

  return Response.json(await serializeProfile(profile));
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized." }, { status: 401 });

  const input = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const { data: existingProfile, error: existingError } = await supabase
    .from("profiles")
    .select("username, display_name, bio")
    .eq("id", user.id)
    .maybeSingle();
  if (existingError) {
    return apiErrorResponse("api/profile", existingError, "Request failed. Please try again.", 500);
  }

  const usernameValue =
    typeof input.username === "string"
      ? normalizeUsername(input.username)
      : input.username === undefined
        ? existingProfile?.username ?? ""
        : null;
  if (input.username !== undefined && input.username !== null && typeof input.username !== "string") {
    return Response.json({ error: "Invalid username." }, { status: 400 });
  }
  if (usernameValue) {
    const usernameError = validateUsername(usernameValue);
    if (usernameError) {
      return Response.json(
        { error: usernameError, field: "username" },
        { status: 400 },
      );
    }
  }
  if (
    input.displayName !== undefined &&
    typeof input.displayName !== "string"
  ) {
    return Response.json({ error: "Invalid display name." }, { status: 400 });
  }
  if (input.bio !== undefined && typeof input.bio !== "string") {
    return Response.json({ error: "Invalid bio." }, { status: 400 });
  }

  const displayName =
    typeof input.displayName === "string"
      ? input.displayName.trim() || null
      : existingProfile?.display_name ?? null;
  const bio =
    typeof input.bio === "string"
      ? input.bio.trim() || null
      : existingProfile?.bio ?? null;
  if (!usernameValue) {
    return Response.json({ error: "Enter a username." }, { status: 400 });
  }
  if (!displayName) {
    return Response.json({ error: "Enter a display name." }, { status: 400 });
  }
  if (displayName && displayName.length > 60) {
    return Response.json(
      { error: "Display name must be 60 characters or fewer." },
      { status: 400 },
    );
  }
  if (bio && bio.length > 240) {
    return Response.json(
      { error: "Bio must be 240 characters or fewer." },
      { status: 400 },
    );
  }

  const { data: usernameOwner, error: usernameLookupError } = await supabase
    .from("profiles")
    .select("id")
    .ilike("username", usernameValue)
    .neq("id", user.id)
    .limit(1)
    .maybeSingle();
  if (usernameLookupError) {
    return apiErrorResponse("api/profile", usernameLookupError, "Request failed. Please try again.", 500);
  }
  if (usernameOwner) {
    return Response.json(
      { error: USERNAME_TAKEN_ERROR, field: "username" },
      { status: 409 },
    );
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        username: usernameValue,
        display_name: displayName,
        bio,
      },
      { onConflict: "id" },
    )
    .select("username, display_name, bio, avatar_key")
    .single();
  if (error) {
    if (error.code === "23505") {
      return Response.json(
        { error: USERNAME_TAKEN_ERROR, field: "username" },
        { status: 409 },
      );
    }
    return apiErrorResponse("api/profile", error, "Request failed. Please try again.", 500);
  }

  return Response.json(await serializeProfile(profile));
}

async function serializeProfile(
  profile: {
    username: string | null;
    display_name: string | null;
    bio: string | null;
    avatar_key: string | null;
  } | null,
) {
  return {
    profile: {
      username: profile?.username ?? null,
      displayName: profile?.display_name ?? "",
      bio: profile?.bio ?? "",
      avatarUrl: profile?.avatar_key
        ? await generateMediaUrl(profile.avatar_key)
        : null,
    },
  };
}
