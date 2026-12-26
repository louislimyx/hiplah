import { apiErrorResponse } from "@/lib/apiError";
import { createClient } from "@/lib/supabase/server";
import { readJson } from "@/lib/plans";
import { normalizeCurrencyCode } from "@/lib/financeMath";

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const updates: {
    preferred_currency?: string;
    quick_converter_currency?: string | null;
    updated_at: string;
  } = {
    updated_at: new Date().toISOString(),
  };

  if (input.preferred_currency !== undefined) {
    const code = normalizeCurrencyCode(input.preferred_currency);
    if (!code) {
      return Response.json(
        { error: "Unsupported preferred currency code." },
        { status: 400 },
      );
    }
    updates.preferred_currency = code;
  }

  if (input.quick_converter_currency !== undefined) {
    if (input.quick_converter_currency === null || input.quick_converter_currency === "") {
      updates.quick_converter_currency = null;
    } else {
      const code = normalizeCurrencyCode(input.quick_converter_currency);
      if (!code) {
        return Response.json(
          { error: "Unsupported quick converter currency code." },
          { status: 400 },
        );
      }
      updates.quick_converter_currency = code;
    }
  }

  if (
    updates.preferred_currency === undefined &&
    updates.quick_converter_currency === undefined
  ) {
    return Response.json(
      { error: "No currency preferences provided." },
      { status: 400 },
    );
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", user.id)
    .select("preferred_currency, quick_converter_currency")
    .maybeSingle();

  if (error) {
    return apiErrorResponse("api/finance/preferences", error, "Request failed. Please try again.", 500);
  }

  return Response.json({
    preferred_currency: profile?.preferred_currency ?? updates.preferred_currency ?? "USD",
    quick_converter_currency:
      profile?.quick_converter_currency ?? updates.quick_converter_currency ?? null,
  });
}
