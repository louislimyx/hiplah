import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isProfileComplete } from "@/lib/profile";
import type { Database } from "@/types/database";

export async function proxy(request: NextRequest) {
  if (
    request.nextUrl.pathname === "/auth" ||
    request.nextUrl.pathname.startsWith("/auth/")
  ) {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  if (!request.nextUrl.pathname.startsWith("/dashboard")) {
    // Public routes only need the session refreshed (cookies written here);
    // getClaims() does that and verifies the ES256 JWT locally, no Auth round trip.
    await supabase.auth.getClaims();
    return response;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && request.nextUrl.pathname.startsWith("/dashboard")) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  const isProfileSettings =
    request.nextUrl.pathname === "/dashboard/profile" ||
    request.nextUrl.pathname.startsWith("/dashboard/profile/");
  if (
    user &&
    request.nextUrl.pathname.startsWith("/dashboard") &&
    !isProfileSettings
  ) {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("username, display_name")
      .eq("id", user.id)
      .maybeSingle();
    if (error) {
      console.error("[proxy] Unable to load profile:", error);
      return NextResponse.json(
        { error: "Unable to load profile." },
        { status: 500 },
      );
    }
    if (!isProfileComplete(profile)) {
      const onboardingUrl = request.nextUrl.clone();
      onboardingUrl.pathname = "/dashboard/profile";
      onboardingUrl.search = "";
      onboardingUrl.searchParams.set("onboarding", "1");
      return NextResponse.redirect(onboardingUrl);
    }
  }

  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/login", "/c/:path*", "/auth/:path*"],
};
