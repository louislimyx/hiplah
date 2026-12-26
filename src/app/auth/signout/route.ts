import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";

export async function POST(request: NextRequest) {
  let response = NextResponse.json({ ok: true });
  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers).forEach(([name, value]) =>
            response.headers.set(name, value),
          );
        },
      },
    },
  );

  const { error } = await supabase.auth.signOut();
  if (error) {
    console.error("[auth/signout] Sign-out failed:", error);
    const errorResponse = NextResponse.json(
      { ok: false, error: "Unable to sign out." },
      { status: 500 },
    );
    response.headers.getSetCookie().forEach((cookie) => {
      errorResponse.headers.append("Set-Cookie", cookie);
    });
    ["Cache-Control", "Expires", "Pragma"].forEach((name) => {
      const value = response.headers.get(name);
      if (value) errorResponse.headers.set(name, value);
    });
    response = errorResponse;
  }

  return response;
}
