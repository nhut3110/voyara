"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Edit3, Eye, RefreshCw, WifiOff } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAppTranslations } from "@/i18n/client";
import { apiFetch, ClientApiError } from "@/lib/api-client";

export interface OnlineMember {
  user_id: string;
  display_name: string;
  editing_expense_id: string | null;
}

interface RealtimeGrant {
  url: string;
  publishable_key: string;
  access_token: string;
  expires_at: number;
  topic: string;
  user_id: string;
}

export function SpaceCollaboration({ spaceId }: { spaceId: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const t = useAppTranslations("collab");
  const pathRef = React.useRef(pathname);
  const [connection, setConnection] = React.useState<
    "connecting" | "connected" | "disconnected" | "forbidden"
  >("connecting");
  const [changedPath, setChangedPath] = React.useState<string | null>(null);
  const changed = changedPath === pathname;
  const [members, setMembers] = React.useState<OnlineMember[]>([]);

  React.useEffect(() => {
    pathRef.current = pathname;
  }, [pathname]);

  // Broadcast live presence to ExpenseRow & ExpenseDetailClient so companions see active editors inline
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent("voyara:presence", {
        detail: { spaceId, members },
      })
    );
  }, [spaceId, members]);

  React.useEffect(() => {
    let disposed = false;
    let client: SupabaseClient | undefined;
    let renewal: ReturnType<typeof setTimeout> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let refresh: ReturnType<typeof setTimeout> | undefined;
    let heartbeat: ReturnType<typeof setTimeout> | undefined;
    let retryDelay = 1000;
    let joined = false;
    let forbidden = false;
    const endpoint = `/api/v1/spaces/${encodeURIComponent(spaceId)}/realtime`;
    const denied = (error: unknown) =>
      error instanceof ClientApiError && [401, 403, 404].includes(error.status);

    const handleError = (error: unknown) => {
      if (disposed) return;
      if (denied(error)) {
        forbidden = true;
        clearTimeout(heartbeat);
        clearTimeout(renewal);
        clearTimeout(retry);
        setConnection("forbidden");
        setMembers([]);
        void client?.removeAllChannels();
      } else {
        setConnection("disconnected");
      }
    };

    const readPresence = async () => {
      try {
        const data = await apiFetch<{ members: OnlineMember[] }>(endpoint);
        if (!disposed) setMembers(data.members);
      } catch (error) {
        handleError(error);
      }
    };

    const sendPresence = async () => {
      if (disposed || forbidden) return;
      if (document.visibilityState === "visible") {
        const match = pathRef.current.match(
          /\/expenses\/([0-9a-f-]{36})(?:\/|$)/i
        );
        try {
          const data = await apiFetch<{ members: OnlineMember[] }>(endpoint, {
            method: "PATCH",
            body: { editing_expense_id: match?.[1] ?? null },
          });
          if (!disposed) setMembers(data.members);
        } catch (error) {
          handleError(error);
        }
      }
      if (!disposed && !forbidden) {
        heartbeat = setTimeout(() => void sendPresence(), 25000);
      }
    };

    const invalidate = () => {
      clearTimeout(refresh);
      refresh = setTimeout(() => {
        if (disposed) return;
        window.dispatchEvent(
          new CustomEvent("voyara:space-changed", { detail: { spaceId } })
        );
        if (/\/overview$/.test(pathRef.current)) router.refresh();
        else if (!/\/(expenses|analytics)$/.test(pathRef.current)) {
          setChangedPath(pathRef.current);
        }
      }, 180);
    };

    const connect = async () => {
      if (disposed || forbidden) return;
      try {
        const grant = await apiFetch<RealtimeGrant>(endpoint, {
          method: "POST",
        });
        if (disposed) return;
        if (!client) {
          client = createClient(grant.url, grant.publishable_key, {
            auth: {
              persistSession: false,
              autoRefreshToken: false,
              detectSessionInUrl: false,
            },
          });
          await client.realtime.setAuth(grant.access_token);
          if (disposed) {
            void client.removeAllChannels();
            return;
          }
          client
            .channel(grant.topic, {
              config: { private: true, broadcast: { self: false } },
            })
            .on("broadcast", { event: "space_changed" }, ({ payload }) => {
              if (disposed || payload?.space_id !== spaceId) return;
              if (payload.resource === "presence") void readPresence();
              else {
                invalidate();
                if (
                  payload.resource === "space_members" ||
                  payload.resource === "spaces"
                ) {
                  void apiFetch<RealtimeGrant>(endpoint, {
                    method: "POST",
                  }).catch(handleError);
                  void readPresence();
                }
              }
            })
            .subscribe((status) => {
              if (disposed) return;
              if (status === "SUBSCRIBED") {
                setConnection("connected");
                if (joined) invalidate();
                joined = true;
                void readPresence();
              } else if (
                status === "CHANNEL_ERROR" ||
                status === "TIMED_OUT" ||
                status === "CLOSED"
              ) {
                setConnection("disconnected");
              }
            });
        } else {
          await client.realtime.setAuth(grant.access_token);
        }
        retryDelay = 1000;
        renewal = setTimeout(
          () => void connect(),
          Math.max(5000, grant.expires_at * 1000 - Date.now() - 60000)
        );
      } catch (error) {
        handleError(error);
        if (!disposed && !denied(error)) {
          retry = setTimeout(() => void connect(), retryDelay);
          retryDelay = Math.min(retryDelay * 2, 30000);
        }
      }
    };

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        invalidate();
        void readPresence();
      }
    };
    const onOnline = () => {
      if (client) {
        client.realtime.connect();
        invalidate();
      }
    };

    void connect();
    void sendPresence();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      disposed = true;
      clearTimeout(renewal);
      clearTimeout(retry);
      clearTimeout(refresh);
      clearTimeout(heartbeat);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      void client
        ?.removeAllChannels()
        .finally(() => client?.realtime.disconnect());
    };
  }, [spaceId, router]);

  const uniqueMembers = Array.from(
    new Map(members.map((m) => [m.user_id, m])).values()
  );

  const initialsOf = (name: string) =>
    name
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((part) => part[0])
      .join("")
      .toUpperCase();

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-2 px-4 pt-2.5 text-xs sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center justify-between gap-2">
        {/* Live Connection Capsule */}
        <span
          role="status"
          className="liquid-card inline-flex min-w-0 items-center gap-2 rounded-full px-3 py-1 text-xs font-medium text-muted-foreground"
        >
          {connection === "connected" ? (
            <span
              aria-hidden="true"
              className="animate-pulse-dot size-2 shrink-0 rounded-full bg-success-foreground"
            />
          ) : (
            <WifiOff
              className="size-3.5 shrink-0 text-warning-foreground"
              aria-hidden="true"
            />
          )}
          <span className="truncate sm:hidden">
            {connection === "connected"
              ? t("live")
              : connection === "connecting"
                ? t("connecting")
                : connection === "forbidden"
                  ? t("forbidden")
                  : t("reconnecting")}
          </span>
          <span className="hidden sm:inline">
            {connection === "connected"
              ? t("liveDesktop")
              : connection === "connecting"
                ? t("connecting")
                : connection === "forbidden"
                  ? t("forbiddenDesktop")
                  : t("reconnectingDesktop")}
          </span>
        </span>

        {/* Interactive Multi-User Presence Stack */}
        {uniqueMembers.length > 0 && (
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={t("onlineCount", { count: uniqueMembers.length })}
                className="liquid-card inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full py-1 pr-3 pl-1.5 transition-transform active:scale-[0.98]"
              >
                <span className="flex -space-x-2">
                  {uniqueMembers.slice(0, 4).map((member) => (
                    <span key={member.user_id} className="relative inline-flex">
                      <Avatar className="size-6 border-2 border-card text-[10px] font-semibold">
                        <AvatarFallback className="bg-secondary text-secondary-foreground">
                          {initialsOf(member.display_name)}
                        </AvatarFallback>
                      </Avatar>
                      {member.editing_expense_id && (
                        <span
                          aria-hidden="true"
                          className="absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border border-card bg-primary"
                        />
                      )}
                    </span>
                  ))}
                  {uniqueMembers.length > 4 && (
                    <span className="font-code inline-flex size-6 items-center justify-center rounded-full border-2 border-card bg-muted text-[10px] font-semibold text-foreground">
                      +{uniqueMembers.length - 4}
                    </span>
                  )}
                </span>
                <span className="text-xs font-medium text-foreground">
                  {t("onlineCount", { count: uniqueMembers.length })}
                </span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="liquid-glass w-72 p-3">
              <p className="mb-2 text-xs font-semibold text-muted-foreground">
                {t("activeTitle")} ({uniqueMembers.length})
              </p>
              <ul className="divide-y divide-hairline">
                {uniqueMembers.map((member) => (
                  <li
                    key={member.user_id}
                    className="flex items-center justify-between gap-2.5 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar className="size-7 text-[11px] font-semibold">
                        <AvatarFallback className="bg-secondary text-secondary-foreground">
                          {initialsOf(member.display_name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {member.display_name}
                        </p>
                        <p className="flex items-center gap-1 text-xs text-muted-foreground">
                          {member.editing_expense_id ? (
                            <>
                              <Edit3
                                className="size-3 text-primary"
                                aria-hidden="true"
                              />
                              <span>{t("editingNow")}</span>
                            </>
                          ) : (
                            <>
                              <Eye className="size-3" aria-hidden="true" />
                              <span>{t("browsingNow")}</span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className="size-2 shrink-0 rounded-full bg-success-foreground"
                    />
                  </li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
        )}
      </div>

      {/* Live Sync Update Banner */}
      {(changed || connection === "forbidden") && (
        <div
          role="status"
          className="liquid-glass animate-fade-up flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5 text-xs sm:text-sm text-foreground"
        >
          <span>
            {connection === "forbidden"
              ? t("forbiddenBanner")
              : t("updatedBanner")}
          </span>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="rounded-full"
            onClick={() => {
              router.refresh();
              setChangedPath(null);
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>{t("refreshData")}</span>
          </Button>
        </div>
      )}
    </div>
  );
}
