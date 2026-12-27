import { describe, expect, it, vi } from "vitest";
import { apiErrorResponse } from "@/lib/apiError";
import { getClientIp } from "@/lib/rate-limit";
import { resolveSafeNextUrl } from "@/lib/safeRedirect";

const req = (headers: Record<string, string>) =>
  new Request("http://localhost/x", { headers });

describe("getClientIp", () => {
  it("prefers x-vercel-forwarded-for over x-forwarded-for", () => {
    expect(
      getClientIp(req({ "x-vercel-forwarded-for": "1.1.1.1", "x-forwarded-for": "9.9.9.9" })),
    ).toBe("1.1.1.1");
  });

  it("falls back to the leftmost x-forwarded-for entry", () => {
    expect(getClientIp(req({ "x-forwarded-for": "2.2.2.2, 3.3.3.3, 4.4.4.4" }))).toBe("2.2.2.2");
  });

  it("falls back to x-real-ip, then unknown", () => {
    expect(getClientIp(req({ "x-real-ip": " 5.5.5.5 " }))).toBe("5.5.5.5");
    expect(getClientIp(req({}))).toBe("unknown");
  });

  it("handles empty and malformed headers without throwing", () => {
    expect(getClientIp(req({ "x-vercel-forwarded-for": "  ", "x-forwarded-for": ",,," }))).toBe("unknown");
    expect(getClientIp(req({ "x-forwarded-for": " , 7.7.7.7" }))).toBe("unknown");
  });
});

describe("resolveSafeNextUrl (auth/callback open-redirect guard)", () => {
  const origin = "https://hiplah.com";
  const go = (p: string | null) => resolveSafeNextUrl(p, origin).toString();

  it("allows same-origin paths, query and hash", () => {
    expect(go("/dashboard")).toBe("https://hiplah.com/dashboard");
    expect(go("/trip/abc")).toBe("https://hiplah.com/trip/abc");
    expect(go("/dashboard/chapters?x=1#top")).toBe("https://hiplah.com/dashboard/chapters?x=1#top");
  });

  it.each([
    "//evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "https://evil.com",
    "http://evil.com/dashboard",
    "javascript:alert(1)",
    "/ok\r\nLocation: https://evil.com",
    "/ok\nSet-Cookie: a=b",
    "evil.com",
    "",
  ])("falls back to /dashboard for %j", (input) => {
    expect(go(input)).toBe("https://hiplah.com/dashboard");
  });

  it("falls back for null", () => {
    expect(go(null)).toBe("https://hiplah.com/dashboard");
  });
});

describe("apiErrorResponse", () => {
  it("never leaks raw Postgres/Supabase messages to the client", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const pgError = {
      message: 'duplicate key value violates unique constraint "trip_plans_share_token_key"',
      details: "Key (share_token)=(secret-token) already exists.",
      code: "23505",
    };
    const res = apiErrorResponse("test", pgError);
    const body = await res.json();
    expect(res.status).toBe(500);
    expect(JSON.stringify(body)).not.toMatch(/duplicate key|secret-token|share_token|23505/);
    expect(body).toEqual({ error: "Request failed. Please try again." });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("uses only the caller-provided public message and status", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = apiErrorResponse("t", new Error("relation \"x\" does not exist"), "Not allowed.", 403);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Not allowed." });
    spy.mockRestore();
  });
});
