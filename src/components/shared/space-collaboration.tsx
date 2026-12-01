"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { RefreshCw, WifiOff } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage, AvatarGroup } from "@/components/ui/avatar";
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
  avatar_url?: string | null;
  editing_expense_id: string | null;
}

interface RealtimeGrant {
  url: string;
  publishable_key: string;
  access_token: string;
  expires_at: number;
  topic: string;
  user_id: string;
  presence_topic: string;
  presence_ticket: string;
}

const PresenceContext = React.createContext<{ spaceId: string | null; members: OnlineMember[]; connection: "connecting" | "connected" | "disconnected" | "forbidden" }>({ spaceId: null, members: [], connection: "connecting" });

export function useOnlineMembers(spaceId: string) {
  const presence = React.useContext(PresenceContext);
  return presence.spaceId === spaceId ? presence.members : [];
}

export function SpaceCollaboration({ spaceId, children }: { spaceId: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const t = useAppTranslations("collab");
  const pathRef = React.useRef(pathname);
  const updatePresenceRef = React.useRef<(() => void) | null>(null);
  const [connection, setConnection] = React.useState<
    "connecting" | "connected" | "disconnected" | "forbidden"
  >("connecting");
  const [changedPath, setChangedPath] = React.useState<string | null>(null);
  const changed = changedPath === pathname;
  const [members, setMembers] = React.useState<OnlineMember[]>([]);

  React.useEffect(() => {
    pathRef.current = pathname;
    updatePresenceRef.current?.();
  }, [pathname]);

  React.useEffect(() => {
    let disposed = false;
    let client: SupabaseClient | undefined;
    let renewal: ReturnType<typeof setTimeout> | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let refresh: ReturnType<typeof setTimeout> | undefined;
    let resolveTimer: ReturnType<typeof setTimeout> | undefined;
    let presenceChannel: ReturnType<SupabaseClient["channel"]> | undefined;
    let ticket = "";
    let lastEditing: string | null | undefined;
    let resolveGeneration = 0;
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
        clearTimeout(resolveTimer);
        clearTimeout(renewal);
        clearTimeout(retry);
        setConnection("forbidden");
        setMembers([]);
        void client?.removeAllChannels();
      } else {
        setConnection("disconnected");
      }
    };

    const updatePresence = () => {
      if (!presenceChannel || !ticket || disposed || forbidden) return;
      const editing = pathRef.current.match(/\/expenses\/([0-9a-f-]{36})(?:\/|$)/i)?.[1] ?? null;
      if (editing === lastEditing) return;
      lastEditing = editing;
      void presenceChannel.track({ ticket, editing });
    };
    updatePresenceRef.current = updatePresence;
    const resolvePresence = () => {
      clearTimeout(resolveTimer);
      resolveTimer = setTimeout(async () => {
        if (!presenceChannel || disposed || forbidden) return;
        const generation = ++resolveGeneration;
        const state = presenceChannel.presenceState<{ ticket?: unknown; editing?: unknown }>();
        const entries = Object.values(state).flatMap(values => values.map(value => ({ ticket: value.ticket, editing: value.editing ?? null })))
          .filter((entry): entry is { ticket: string; editing: string | null } => typeof entry.ticket === "string" && entry.ticket.length <= 1000 && (entry.editing === null || (typeof entry.editing === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.editing))))
          .slice(0, 100);
        try {
          const result = await apiFetch<{ members: OnlineMember[] }>(`${endpoint}/presence`, { method: "POST", body: { entries } });
          if (!disposed && generation === resolveGeneration) setMembers(result.members);
        } catch (error) { if (!disposed) handleError(error); }
      }, 150);
    };

    const invalidate = () => {
      clearTimeout(refresh);
      refresh = setTimeout(() => {
        if (disposed) return;
        window.dispatchEvent(
          new CustomEvent("voyara:space-changed", { detail: { spaceId } })
        );
        if (!/\/(overview|expenses|analytics)$/.test(pathRef.current)) {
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
              if (payload.resource !== "presence") {
                invalidate();
                if (
                  payload.resource === "space_members" ||
                  payload.resource === "spaces"
                ) {
                  void apiFetch<RealtimeGrant>(endpoint, {
                    method: "POST",
                  }).catch(handleError);
                }
              }
            })
            .subscribe((status) => {
              if (disposed) return;
              if (status === "SUBSCRIBED") {
                setConnection("connected");
                if (joined) invalidate();
                joined = true;
              } else if (
                status === "CHANNEL_ERROR" ||
                status === "TIMED_OUT" ||
                status === "CLOSED"
              ) {
                setConnection("disconnected");
              }
            });
          presenceChannel = client.channel(grant.presence_topic, { config: { private: true, presence: { enabled: true } } });
          presenceChannel.on("presence", { event: "sync" }, resolvePresence).subscribe(status => {
            if (status === "SUBSCRIBED") { lastEditing = undefined; updatePresence(); }
            else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") setMembers([]);
          });
        } else {
          await client.realtime.setAuth(grant.access_token);
        }
        ticket = grant.presence_ticket;
        lastEditing = undefined;
        updatePresence();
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
      if (document.visibilityState === "visible" && client && !client.realtime.isConnected()) {
        client.realtime.connect();
        // Reconciliation is performed when the socket subscribes again.
      }
    };
    const onOnline = () => {
      if (client) {
        client.realtime.connect();
        invalidate();
      }
    };

    void connect();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      disposed = true;
      clearTimeout(renewal);
      clearTimeout(retry);
      clearTimeout(refresh);
      clearTimeout(resolveTimer);
      updatePresenceRef.current = null;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      void client
        ?.removeAllChannels()
        .finally(() => client?.realtime.disconnect());
    };
  }, [spaceId, router]);

  return (
    <PresenceContext.Provider value={{ spaceId, members, connection }}>
      {((changed && pathname.includes("/expenses")) || connection === "forbidden") && <div className="mx-auto w-full max-w-[1440px] px-4 pt-3 sm:px-6 lg:px-8">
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
      </div>}
      {children}
    </PresenceContext.Provider>
  );
}

export function SpacePresence() {
  const { members, connection } = React.useContext(PresenceContext);
  const t = useAppTranslations("collab");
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
    <div className="flex shrink-0 items-center text-xs">
      <div className="flex min-h-9 items-center justify-end gap-2">
        <span role="status" className="sr-only">{connection === "connected" ? t("liveDesktop") : connection === "connecting" ? t("connecting") : connection === "forbidden" ? t("forbiddenDesktop") : t("reconnectingDesktop")}</span>
        {connection !== "connected" && <WifiOff aria-hidden="true" className="size-4 text-warning-foreground" />}
        {uniqueMembers.length > 0 && (
          <Popover>
            <PopoverTrigger asChild>
              <Button type="button" variant="ghost" aria-label={t("onlineCount", { count: uniqueMembers.length })} className="h-10 min-h-10 gap-0 rounded-full px-1 hover:bg-muted/60">
                <AvatarGroup>
                  {uniqueMembers.slice(0, 3).map(member => {
                    const color = 1 + [...member.user_id].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0) % 8;
                    return <Avatar key={member.user_id} title={member.display_name} className="size-8 border-2 border-background shadow-none">{member.avatar_url && <AvatarImage src={member.avatar_url} alt="" referrerPolicy="no-referrer" />}<AvatarFallback className="text-[11px] text-foreground" style={{ backgroundColor: `color-mix(in srgb, var(--chart-${color}) 30%, var(--card))` }}>{initialsOf(member.display_name)}</AvatarFallback></Avatar>;
                  })}
                  {uniqueMembers.length > 3 && <span className="flex size-8 items-center justify-center rounded-full border-2 border-background bg-muted text-xs font-semibold text-foreground">+{uniqueMembers.length - 3}</span>}
                </AvatarGroup>
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 rounded-xl border-border p-2 shadow-lg">
              <p className="px-2 py-2 text-xs font-medium text-muted-foreground">{t("activeTitle")} · {uniqueMembers.length}</p>
              <ul>{uniqueMembers.map(member => {
                const color = 1 + [...member.user_id].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0) % 8;
                return <li key={member.user_id} className="flex items-center gap-3 rounded-lg px-2 py-2">
                  <Avatar className="size-9 border-0">{member.avatar_url && <AvatarImage src={member.avatar_url} alt="" referrerPolicy="no-referrer" />}<AvatarFallback className="text-foreground" style={{ backgroundColor: `color-mix(in srgb, var(--chart-${color}) 30%, var(--card))` }}>{initialsOf(member.display_name)}</AvatarFallback></Avatar>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-foreground">{member.display_name}</p><p className="text-xs text-muted-foreground">{member.editing_expense_id ? t("editingNow") : t("browsingNow")}</p></div>
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-success-foreground" />
                </li>;
              })}</ul>
            </PopoverContent>
          </Popover>
        )}
      </div>

    </div>
  );
}
