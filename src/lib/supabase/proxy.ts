import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicConfig } from "./config";

const PROTECTED_API_PREFIXES = [
  "/api/admin",
  "/api/profile",
  "/api/watchlist",
  "/api/strategies",
  "/api/backtests",
  "/api/journal",
  "/api/alerts",
  "/api/analysis/history",
];

export async function updateSession(request: NextRequest) {
  const { url, publishableKey, configured } = getSupabasePublicConfig();
  if (!configured) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  // /api/alerts/cron authenticates with its own CRON_SECRET Bearer token, not browser cookies
  const isCronEndpoint = pathname === "/api/alerts/cron";

  if (
    !user &&
    !isCronEndpoint &&
    PROTECTED_API_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  ) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  return supabaseResponse;
}
