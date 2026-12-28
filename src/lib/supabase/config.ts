export function getSupabasePublicConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    "";

  const configured = Boolean(
    url &&
      publishableKey &&
      (url.startsWith("https://") || url.startsWith("http://"))
  );

  return {
    url,
    publishableKey,
    configured,
  };
}

export function isSupabaseServiceRoleConfigured(): boolean {
  const { configured } = getSupabasePublicConfig();
  return configured && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}
