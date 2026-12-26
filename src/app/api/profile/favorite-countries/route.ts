import { apiErrorResponse } from "@/lib/apiError";
import { createClient } from "@/lib/supabase/server";
import { COUNTRIES } from "@/lib/taxonomy";

const COUNTRY_NAMES = new Set(COUNTRIES.map((country) => country.name));

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const input = (await request.json().catch(() => null)) as {
    favoriteCountries?: unknown;
  } | null;
  if (
    !input ||
    !Array.isArray(input.favoriteCountries) ||
    !input.favoriteCountries.every(
      (country) =>
        typeof country === "string" && COUNTRY_NAMES.has(country),
    )
  ) {
    return Response.json(
      { error: "Choose valid countries." },
      { status: 400 },
    );
  }

  const favoriteCountries = [...new Set(input.favoriteCountries)] as string[];
  const { data: profile, error } = await supabase
    .from("profiles")
    .update({ favorite_countries: favoriteCountries })
    .eq("id", user.id)
    .select("favorite_countries")
    .maybeSingle();
  if (error) {
    return apiErrorResponse("api/profile/favorite-countries", error, "Request failed. Please try again.", 500);
  }
  if (!profile) {
    return Response.json({ error: "Profile not found." }, { status: 404 });
  }

  return Response.json({ favoriteCountries: profile.favorite_countries });
}
