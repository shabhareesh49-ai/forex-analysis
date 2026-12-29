/**
 * Strict server-side admin check controlled by ADMIN_EMAIL env var.
 * Fails closed when ADMIN_EMAIL is unset or the user's email is unconfirmed.
 */
export function getAdminAllowlist(): string[] {
  const raw = process.env.ADMIN_EMAIL?.trim() || "";
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminUser(
  user: { email?: string | null; email_confirmed_at?: string | null } | null
): boolean {
  if (!user?.email || !user.email_confirmed_at) return false;
  const allowlist = getAdminAllowlist();
  if (allowlist.length === 0) return false;
  return allowlist.includes(user.email.trim().toLowerCase());
}
