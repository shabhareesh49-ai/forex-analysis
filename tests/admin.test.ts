import { afterEach, describe, expect, it } from "vitest";
import { getAdminAllowlist, isAdminUser } from "@/lib/supabase/admin";

describe("Admin allowlist access control", () => {
  const originalAdminEmail = process.env.ADMIN_EMAIL;

  afterEach(() => {
    if (originalAdminEmail === undefined) {
      delete process.env.ADMIN_EMAIL;
    } else {
      process.env.ADMIN_EMAIL = originalAdminEmail;
    }
  });

  it("fails closed when ADMIN_EMAIL is unset or blank", () => {
    delete process.env.ADMIN_EMAIL;
    expect(getAdminAllowlist()).toEqual([]);
    expect(
      isAdminUser({ email: "owner@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" })
    ).toBe(false);

    process.env.ADMIN_EMAIL = "   ";
    expect(
      isAdminUser({ email: "owner@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" })
    ).toBe(false);
  });

  it("rejects unconfirmed emails and non-allowlisted users", () => {
    process.env.ADMIN_EMAIL = "Owner@Example.com, second@example.com";
    expect(isAdminUser({ email: "owner@example.com", email_confirmed_at: null })).toBe(false);
    expect(
      isAdminUser({ email: "other@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" })
    ).toBe(false);
    expect(isAdminUser(null)).toBe(false);
  });

  it("allows confirmed allowlisted emails case-insensitively", () => {
    process.env.ADMIN_EMAIL = "Owner@Example.com, second@example.com";
    expect(
      isAdminUser({ email: "owner@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" })
    ).toBe(true);
    expect(
      isAdminUser({ email: "SECOND@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" })
    ).toBe(true);
  });
});
