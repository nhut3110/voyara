import "server-only";
import { createUserSupabaseClient } from "@/server/db/supabase";

export interface UserProfileDto {
  user_id: string;
  display_name: string;
  locale: string;
  onboarding_complete: boolean;
}

export async function bootstrapUserProfile(params: {
  accessToken: string;
  displayNameCandidate: string;
  locale?: string;
}): Promise<UserProfileDto> {
  const supabase = createUserSupabaseClient(params.accessToken);
  const { data, error } = await supabase.rpc("rpc_bootstrap_profile", {
    p_display_name: params.displayNameCandidate,
    p_locale: params.locale ?? "vi-VN",
  });
  if (error || !data) {
    throw new Error(error?.message || "PROFILE_BOOTSTRAP_FAILED");
  }
  return data as UserProfileDto;
}

export async function getOwnProfile(
  accessToken: string,
  userId: string
): Promise<UserProfileDto | null> {
  const supabase = createUserSupabaseClient(accessToken);
  const { data, error } = await supabase
    .from("profiles")
    .select("user_id, display_name, locale, onboarding_complete")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return null;
  return data as UserProfileDto;
}

export async function getOrBootstrapProfile(params: {
  accessToken: string;
  userId?: string;
  fallbackDisplayName: string;
}): Promise<UserProfileDto> {
  if (params.userId) {
    const existing = await getOwnProfile(params.accessToken, params.userId);
    if (existing) return existing;
  }
  return bootstrapUserProfile({
    accessToken: params.accessToken,
    displayNameCandidate: params.fallbackDisplayName,
  });
}

export async function updateOwnProfile(params: {
  accessToken: string;
  displayName: string;
  locale?: string;
}): Promise<UserProfileDto> {
  const supabase = createUserSupabaseClient(params.accessToken);
  const { data, error } = await supabase.rpc("rpc_update_profile", {
    p_display_name: params.displayName,
    p_locale: params.locale ?? null,
  });
  if (error || !data) {
    throw new Error(error?.message || "PROFILE_UPDATE_FAILED");
  }
  return data as UserProfileDto;
}
