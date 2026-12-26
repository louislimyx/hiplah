import "server-only";

import { NextResponse } from "next/server";

/**
 * Logs the full server-side error (including Supabase/Postgres details) and
 * returns a concise, safe generic JSON error response to clients.
 */
export function apiErrorResponse(
  scope: string,
  error: unknown,
  publicMessage = "Request failed. Please try again.",
  status = 500,
) {
  console.error(`[${scope}]`, error);
  return NextResponse.json({ error: publicMessage }, { status });
}
