import { apiErrorResponse } from "@/lib/apiError";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { deleteR2Objects, generateMediaUrl, r2 } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const acceptedTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized." }, { status: 401 });

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json({ error: "Invalid upload request." }, { status: 400 });
  }
  const file = formData.get("avatar");
  if (!(file instanceof File) || file.size === 0) {
    return Response.json({ error: "Choose an image to upload." }, { status: 400 });
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return Response.json(
      { error: "Avatar images must be 5 MB or smaller." },
      { status: 413 },
    );
  }
  if (
    !acceptedTypes.has(file.type.toLowerCase()) &&
    !/\.hei[cf]$/i.test(file.name)
  ) {
    return Response.json(
      { error: "Use JPEG, PNG, WebP, HEIC, or HEIF." },
      { status: 415 },
    );
  }

  const { data: currentProfile, error: profileError } = await supabase
    .from("profiles")
    .select("avatar_key")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    return apiErrorResponse("api/profile/avatar", profileError, "Request failed. Please try again.", 500);
  }

  let image: Buffer;
  try {
    image = await sharp(Buffer.from(await file.arrayBuffer()))
      .rotate()
      .resize(400, 400, { fit: "cover" })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return Response.json(
      { error: "That image could not be processed." },
      { status: 422 },
    );
  }

  const avatarKey = `avatars/${user.id}/${Date.now()}.webp`;
  try {
    await r2.send(
      new PutObjectCommand({
        Bucket: requiredEnvironmentVariable("R2_BUCKET_NAME"),
        Key: avatarKey,
        Body: image,
        ContentType: "image/webp",
      }),
    );
  } catch (error) {
    console.error("Avatar upload failed", error);
    return Response.json({ error: "Avatar upload failed." }, { status: 500 });
  }

  const { error: updateError } = await supabase
    .from("profiles")
    .upsert(
      { id: user.id, avatar_key: avatarKey },
      { onConflict: "id" },
    );
  if (updateError) {
    await deleteR2Objects([avatarKey]).catch((cleanupError) => {
      console.error("New avatar cleanup failed", cleanupError);
    });
    return apiErrorResponse("api/profile/avatar", updateError, "Request failed. Please try again.", 500);
  }

  if (currentProfile?.avatar_key) {
    try {
      await deleteR2Objects([currentProfile.avatar_key]);
    } catch (error) {
      console.error("Previous avatar deletion failed", error);
      return Response.json(
        { error: "Avatar saved, but the previous image could not be removed." },
        { status: 500 },
      );
    }
  }

  return Response.json({ avatarUrl: await generateMediaUrl(avatarKey) });
}

export async function DELETE() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized." }, { status: 401 });

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("avatar_key")
    .eq("id", user.id)
    .maybeSingle();
  if (error) return apiErrorResponse("api/profile/avatar", error, "Request failed. Please try again.", 500);
  if (!profile?.avatar_key) {
    return Response.json({ avatarUrl: null });
  }

  try {
    await deleteR2Objects([profile.avatar_key]);
  } catch (error) {
    console.error("Avatar deletion failed", error);
    return Response.json(
      { error: "The current avatar could not be removed." },
      { status: 500 },
    );
  }

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ avatar_key: null })
    .eq("id", user.id);
  if (updateError) {
    return apiErrorResponse("api/profile/avatar", updateError, "Request failed. Please try again.", 500);
  }

  return Response.json({ avatarUrl: null });
}

function requiredEnvironmentVariable(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}
