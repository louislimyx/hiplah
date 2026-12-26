import { NextResponse, type NextRequest } from "next/server";
import { isProfileComplete } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

function resolveSafeNextUrl(
  requestedPath: string | null,
  redirectOrigin: string,
): URL {
  const fallback = new URL("/dashboard", redirectOrigin);
  if (!requestedPath) return fallback;
  if (
    !requestedPath.startsWith("/") ||
    requestedPath.startsWith("//") ||
    requestedPath.includes("\\") ||
    /[\r\n]/.test(requestedPath)
  ) {
    return fallback;
  }
  try {
    const target = new URL(requestedPath, redirectOrigin);
    if (target.origin !== redirectOrigin) {
      return fallback;
    }
    return target;
  } catch {
    return fallback;
  }
}

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const requestedPath = request.nextUrl.searchParams.get("next");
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
  const safeNextUrl = resolveSafeNextUrl(requestedPath, redirectOrigin);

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
    console.error("[auth/callback] Unable to load profile:", profileError);
    return NextResponse.redirect(new URL("/login?error=auth", redirectOrigin));
  }
  if (!isProfileComplete(profile)) {
    return NextResponse.redirect(
      new URL("/dashboard/profile?onboarding=1", redirectOrigin),
    );
  }

  return NextResponse.redirect(safeNextUrl);
}
