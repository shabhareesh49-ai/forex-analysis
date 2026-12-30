import { NextResponse } from "next/server";
import { getAiAssistantConfig } from "@/lib/ai/assistant";
import { getActiveProviderId, getProviderMetadataList } from "@/lib/market-data";
import { isEmailConfigured, isTelegramConfigured } from "@/lib/notifications";
import { isAdminUser } from "@/lib/supabase/admin";
import { getSupabasePublicConfig, isSupabaseServiceRoleConfigured } from "@/lib/supabase/config";
import { getAuthenticatedUser } from "@/lib/supabase/server";

export async function GET() {
  const supabase = getSupabasePublicConfig();
  const providers = getProviderMetadataList();
  const activeProvider = getActiveProviderId();
  const configuredProviders = providers.filter((p) => p.configured).map((p) => p.id);
  const ai = getAiAssistantConfig();
  const { user } = await getAuthenticatedUser();

  return NextResponse.json({
    supabaseConfigured: supabase.configured,
    supabaseServiceRoleConfigured: isSupabaseServiceRoleConfigured(),
    marketDataConfigured: configuredProviders.length > 0,
    activeProvider,
    activeProviderConfigured: providers.find((p) => p.id === activeProvider)?.configured ?? false,
    configuredProviders,
    providers,
    aiConfigured: ai.configured,
    aiProvider: ai.provider,
    aiModel: ai.model,
    telegramConfigured: isTelegramConfigured(),
    emailConfigured: isEmailConfigured(),
    isAdmin: isAdminUser(user),
    serverTimeUtc: new Date().toISOString(),
  });
}
