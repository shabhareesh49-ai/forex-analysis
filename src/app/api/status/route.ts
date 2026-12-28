import { NextResponse } from "next/server";
import { getAiAssistantConfig } from "@/lib/ai/assistant";
import { getActiveProviderId, getProviderMetadataList } from "@/lib/market-data";
import { getSupabasePublicConfig, isSupabaseServiceRoleConfigured } from "@/lib/supabase/config";

export async function GET() {
  const supabase = getSupabasePublicConfig();
  const providers = getProviderMetadataList();
  const activeProvider = getActiveProviderId();
  const configuredProviders = providers.filter((p) => p.configured).map((p) => p.id);
  const ai = getAiAssistantConfig();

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
    serverTimeUtc: new Date().toISOString(),
  });
}
