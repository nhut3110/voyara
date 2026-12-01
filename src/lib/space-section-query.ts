"use client";
import { apiFetch, ClientApiError } from "@/lib/api-client";

/** Memory-only cache scoped to a verified account, space, section and filters. */
export function spaceSectionOptions<T extends { userId: string }>(userId: string, spaceId: string, section: string, filter = "") {
  return {
    queryKey: ["space-section", userId, spaceId, section, filter] as const,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const data = await apiFetch<T>(`/api/v1/spaces/${encodeURIComponent(spaceId)}/page-data?section=${section}${filter ? `&${filter}` : ""}`, { signal });
      if (data.userId !== userId) throw new ClientApiError({ code: "SESSION_CHANGED", status: 401, message: "Session changed" });
      return data;
    },
    staleTime: 30_000,
    gcTime: 10 * 60_000,
    retry: (count: number, error: Error) => !(error instanceof ClientApiError && error.status < 500) && count < 2,
  };
}
