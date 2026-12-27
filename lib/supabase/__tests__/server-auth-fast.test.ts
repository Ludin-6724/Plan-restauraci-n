import { describe, expect, it } from "vitest";
import { hasSupabaseAuthCookie } from "../server-auth-fast";

describe("hasSupabaseAuthCookie", () => {
  it("returns false when no Supabase auth cookie is present", () => {
    expect(hasSupabaseAuthCookie([])).toBe(false);
    expect(hasSupabaseAuthCookie([{ name: "theme", value: "grafito" }])).toBe(false);
    expect(
      hasSupabaseAuthCookie([{ name: "sb-wkkafsdnhdytenyrquur-auth-token", value: "   " }])
    ).toBe(false);
  });

  it("detects single and chunked Supabase SSR auth cookies", () => {
    expect(
      hasSupabaseAuthCookie([{ name: "sb-wkkafsdnhdytenyrquur-auth-token", value: "abc" }])
    ).toBe(true);
    expect(
      hasSupabaseAuthCookie([{ name: "sb-wkkafsdnhdytenyrquur-auth-token.0", value: "chunk0" }])
    ).toBe(true);
  });
});
