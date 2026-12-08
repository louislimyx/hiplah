import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import { normalizeUsername, validateUsername } from "@/lib/username";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized." }, { status: 401 });

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (error) return Response.json({ error: error.message }, { status: 500 });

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
    return Response.json({ error: existingError.message }, { status: 500 });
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
      return Response.json({ error: usernameError }, { status: 400 });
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

  const { data: profile, error } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        username: usernameValue || null,
        display_name: displayName,
        bio,
      },
      { onConflict: "id" },
    )
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") {
      return Response.json(
        { error: "That username is already taken" },
        { status: 409 },
      );
    }
    return Response.json({ error: error.message }, { status: 500 });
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
