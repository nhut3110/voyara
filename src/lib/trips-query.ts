"use client";
import { useQuery } from "@tanstack/react-query";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import type { SpaceSummaryDto } from "@/server/spaces/service";

export interface TripsDashboard {
  userId: string;
  owned: SpaceSummaryDto[];
  shared: SpaceSummaryDto[];
  ownedCount: number;
  ownedLimit: number;
  restorable: Array<{ id: string; name: string; restore_until: string }>;
  invitations: Array<{ id: string; role: "editor" | "viewer"; space_name: string; expires_at: string }>;
}
export const tripsQueryKey = (userId: string) => ["trips-dashboard", userId] as const;
export function useTripsDashboard(userId: string) {
  return useQuery({
    queryKey: tripsQueryKey(userId),
    queryFn: async ({ signal }) => {
      const result = await apiFetch<TripsDashboard>("/api/v1/spaces/dashboard", { signal });
      if (result.userId !== userId) throw new ClientApiError({ code: "SESSION_CHANGED", status: 401, message: "Session changed" });
      return result;
    },
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    retry: (count, error) => !(error instanceof ClientApiError && error.status < 500) && count < 2,
    refetchOnWindowFocus: true,
  });
}
