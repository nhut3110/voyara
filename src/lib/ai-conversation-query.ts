"use client";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import type { AiDraftItem } from "@/components/shared/ai-draft-card";
export type AiMessageRow = {
  id: string;
  role: "user" | "assistant" | "system_notice";
  safe_text: string;
  draft_ids: string[];
  model_id: string | null;
  created_at: string;
  tool_trace?: { name: string; status: "running" | "completed" | "error" }[];
};
export type AiConversationBundle = {
  messages: AiMessageRow[];
  drafts: AiDraftItem[];
  active_job?: { id: string } | null;
};
export type InitialAiConversation = {
  id: string;
  data: AiConversationBundle;
  loadedAt?: number;
};
/** Private memory only; cleared with the account query cache on sign-out. */
export function aiConversationOptions(
  userId: string,
  spaceId: string,
  id: string,
) {
  return {
    queryKey: ["ai-conversation", userId, spaceId, id] as const,
    queryFn: ({ signal }: { signal: AbortSignal }) =>
      apiFetch<AiConversationBundle>(
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/ai/conversations/${encodeURIComponent(id)}`,
        { signal },
      ),
    staleTime: 30000,
    gcTime: 10 * 60 * 1000,
    retry: (count: number, error: Error) =>
      !(error instanceof ClientApiError && error.status < 500) && count < 1,
  };
}
