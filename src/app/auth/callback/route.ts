import { NextResponse, type NextRequest } from "next/server";
import { isProfileComplete } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const requestedPath = request.nextUrl.searchParams.get("next") ?? "/dashboard";
  const next = requestedPath.startsWith("/") && !requestedPath.startsWith("//")
    ? requestedPath
    : "/dashboard";
  const host =
    request.headers.get("x-forwarded-host") ??
    request.headers.get("host") ??
    "localhost:3000";
  const forwardedProtocol = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    .trim();
  const protocol =
    forwardedProtocol ?? (host.startsWith("localhost") ? "http" : "https");
  const redirectOrigin = `${protocol}://${host}`;

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=auth", redirectOrigin));
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.exchangeCodeForSession(code);
  if (authError || !user) {
    return NextResponse.redirect(new URL("/login?error=auth", redirectOrigin));
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("username, display_name")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    throw new Error(`Unable to load profile: ${profileError.message}`);
  }
  if (!isProfileComplete(profile)) {
    return NextResponse.redirect(
      new URL("/dashboard/profile?onboarding=1", redirectOrigin),
    );
  }

  return NextResponse.redirect(new URL(next, redirectOrigin));
}
