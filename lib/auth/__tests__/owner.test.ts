import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: vi.fn(),
}));

import {
  getConfiguredOwnerEmail,
  getConfiguredOwnerEmails,
  isBosqueOwnerEmail,
  matchesOwnerEmail,
  parseOwnerEmails,
} from "../owner";

describe("Bosque owner access lockdown", () => {
  const originalEmail = process.env.BOSQUE_OWNER_EMAIL;
  const originalEmails = process.env.BOSQUE_OWNER_EMAILS;

  beforeEach(() => {
    delete process.env.BOSQUE_OWNER_EMAIL;
    delete process.env.BOSQUE_OWNER_EMAILS;
  });

  afterEach(() => {
    if (originalEmail === undefined) delete process.env.BOSQUE_OWNER_EMAIL;
    else process.env.BOSQUE_OWNER_EMAIL = originalEmail;
    if (originalEmails === undefined) delete process.env.BOSQUE_OWNER_EMAILS;
    else process.env.BOSQUE_OWNER_EMAILS = originalEmails;
  });

  it("parses multiple owner emails from comma/semicolon-separated values and deduplicates", () => {
    expect(
      parseOwnerEmails([
        "Ludin@Example.com, admin@bosque.app ; ludin@example.com",
        "backup@bosque.app, not-an-email",
      ])
    ).toEqual([
      "ludin@example.com",
      "admin@bosque.app",
      "backup@bosque.app",
    ]);
  });

  it("supports BOSQUE_OWNER_EMAIL and BOSQUE_OWNER_EMAILS together while preserving primary email", () => {
    process.env.BOSQUE_OWNER_EMAIL = "primary@bosque.app";
    process.env.BOSQUE_OWNER_EMAILS = "secondary@bosque.app, third@bosque.app";

    expect(getConfiguredOwnerEmail()).toBe("primary@bosque.app");
    expect(getConfiguredOwnerEmails()).toEqual([
      "primary@bosque.app",
      "secondary@bosque.app",
      "third@bosque.app",
    ]);

    expect(isBosqueOwnerEmail("PRIMARY@bosque.app")).toBe(true);
    expect(isBosqueOwnerEmail("secondary@bosque.app")).toBe(true);
    expect(isBosqueOwnerEmail("third@bosque.app")).toBe(true);
    expect(isBosqueOwnerEmail("customer@gmail.com")).toBe(false);
    expect(isBosqueOwnerEmail(null)).toBe(false);
  });

  it("strictly fails closed in production when unconfigured, even with allowWhenUnconfigured", () => {
    expect(
      matchesOwnerEmail("stranger@gmail.com", null, {
        allowWhenUnconfigured: true,
        nodeEnv: "production",
      })
    ).toBe(false);

    expect(
      isBosqueOwnerEmail("stranger@gmail.com", {
        allowWhenUnconfigured: true,
        nodeEnv: "production",
      })
    ).toBe(false);
  });

  it("allows unconfigured local development fallback only outside production when opted in", () => {
    expect(
      matchesOwnerEmail("dev@localhost.test", null, {
        allowWhenUnconfigured: true,
        nodeEnv: "development",
      })
    ).toBe(true);

    expect(
      matchesOwnerEmail("dev@localhost.test", null, {
        allowWhenUnconfigured: false,
        nodeEnv: "development",
      })
    ).toBe(false);
  });
});
