"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { RefreshCw, Radio, WifiOff } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { apiFetch, ClientApiError } from "@/lib/api-client";

interface OnlineMember { user_id: string; display_name: string; editing_expense_id: string | null }
interface RealtimeGrant { url: string; publishable_key: string; access_token: string; expires_at: number; topic: string; user_id: string }

export function SpaceCollaboration({ spaceId }: { spaceId: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const pathRef = React.useRef(pathname);
  const [connection, setConnection] = React.useState<"connecting" | "connected" | "disconnected" | "forbidden">("connecting");
  const [changedPath, setChangedPath] = React.useState<string | null>(null);
  const changed = changedPath === pathname;
  const [members, setMembers] = React.useState<OnlineMember[]>([]);
  React.useEffect(() => { pathRef.current = pathname; }, [pathname]);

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
    const denied = (error: unknown) => error instanceof ClientApiError && [401, 403, 404].includes(error.status);
    const handleError = (error: unknown) => {
      if (disposed) return;
      if (denied(error)) { forbidden = true; clearTimeout(heartbeat); clearTimeout(renewal); clearTimeout(retry); setConnection("forbidden"); setMembers([]); void client?.removeAllChannels(); }
      else setConnection("disconnected");
    };
    const readPresence = async () => {
      try {
        const data = await apiFetch<{ members: OnlineMember[] }>(endpoint);
        if (!disposed) setMembers(data.members);
      } catch (error) { handleError(error); }
    };
    const sendPresence = async () => {
      if (disposed || forbidden) return;
      if (document.visibilityState === "visible") {
        const match = pathRef.current.match(/\/expenses\/([0-9a-f-]{36})(?:\/|$)/i);
        try {
          const data = await apiFetch<{ members: OnlineMember[] }>(endpoint, { method: "PATCH", body: { editing_expense_id: match?.[1] ?? null } });
          if (!disposed) setMembers(data.members);
        } catch (error) { handleError(error); }
      }
      if (!disposed && !forbidden) heartbeat = setTimeout(() => void sendPresence(), 25000);
    };
    const invalidate = () => {
      clearTimeout(refresh);
      refresh = setTimeout(() => {
        if (disposed) return;
        window.dispatchEvent(new CustomEvent("voyara:space-changed", { detail: { spaceId } }));
        if (/\/overview$/.test(pathRef.current)) router.refresh();
        else if (!/\/(expenses|analytics)$/.test(pathRef.current)) setChangedPath(pathRef.current);
      }, 180);
    };
    const connect = async () => {
      if (disposed || forbidden) return;
      try {
        const grant = await apiFetch<RealtimeGrant>(endpoint, { method: "POST" });
        if (disposed) return;
        if (!client) {
          client = createClient(grant.url, grant.publishable_key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
          await client.realtime.setAuth(grant.access_token);
          if (disposed) { void client.removeAllChannels(); return; }
          client.channel(grant.topic, { config: { private: true, broadcast: { self: false } } })
            .on("broadcast", { event: "space_changed" }, ({ payload }) => {
              if (disposed || payload?.space_id !== spaceId) return;
              if (payload.resource === "presence") void readPresence();
              else {
                invalidate();
                if (payload.resource === "space_members" || payload.resource === "spaces") {
                  void apiFetch<RealtimeGrant>(endpoint, { method: "POST" }).catch(handleError);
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
              } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setConnection("disconnected");
            });
        } else await client.realtime.setAuth(grant.access_token);
        retryDelay = 1000;
        renewal = setTimeout(() => void connect(), Math.max(5000, grant.expires_at * 1000 - Date.now() - 60000));
      } catch (error) {
        handleError(error);
        if (!disposed && !denied(error)) { retry = setTimeout(() => void connect(), retryDelay); retryDelay = Math.min(retryDelay * 2, 30000); }
      }
    };
    const onVisible = () => { if (document.visibilityState === "visible") { invalidate(); void readPresence(); } };
    const onOnline = () => { if (client) { client.realtime.connect(); invalidate(); } };
    void connect();
    void sendPresence();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      disposed = true;
      clearTimeout(renewal); clearTimeout(retry); clearTimeout(refresh); clearTimeout(heartbeat);
      document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("online", onOnline);
      void client?.removeAllChannels().finally(() => client?.realtime.disconnect());
      // Presence expires after 60s, including crash/network loss. No unload request can delete a newer tab's heartbeat.
    };
  }, [spaceId, router]);

  const uniqueMembers = Array.from(new Map(members.map((member) => [member.user_id, member])).values());
  return <div className="mx-4 mt-2 flex flex-col gap-2 text-xs sm:mt-3 sm:text-sm sm:mx-6 lg:mx-8">
    <div className="flex min-w-0 items-center justify-between gap-2 text-muted-foreground">
      <span className="flex min-w-0 items-center gap-1.5" role="status">{connection === "connected" ? <Radio className="size-4 text-primary" aria-hidden="true" /> : <WifiOff className="size-4" aria-hidden="true" />}
        <span className="truncate sm:hidden">{connection === "connected" ? "Trực tiếp" : connection === "connecting" ? "Đang kết nối…" : connection === "forbidden" ? "Quyền đã thay đổi" : "Đang kết nối lại…"}</span>
        <span className="hidden sm:inline">{connection === "connected" ? "Đang cộng tác trực tiếp" : connection === "connecting" ? "Đang kết nối…" : connection === "forbidden" ? "Phiên hoặc quyền truy cập đã thay đổi" : "Mất kết nối · đang kết nối lại"}</span>
      </span>
      {uniqueMembers.length > 0 && <div className="flex items-center gap-2" aria-label={`${uniqueMembers.length} người đang mở chuyến đi`}>
        <div className="flex -space-x-2">{uniqueMembers.slice(0, 5).map((member) => <Avatar key={member.user_id} className="size-6 border-2 border-background text-[10px] sm:size-8 sm:text-xs" title={member.display_name + (member.editing_expense_id ? " · đang xem/sửa khoản chi" : " · đang xem")}><AvatarFallback>{member.display_name.trim().split(/\s+/).slice(-2).map((name) => name[0]).join("")}</AvatarFallback></Avatar>)}</div>
        <span className="hidden sm:inline">{uniqueMembers.length} đang online</span>
      </div>}
    </div>
    {(changed || connection === "forbidden") && <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted px-4 py-3 text-foreground">
      <span>{connection === "forbidden" ? "Không thể tiếp tục truy cập. Sao chép bản nháp trước khi rời trang." : "Có cập nhật mới. Bản đang nhập được giữ nguyên; lưu sẽ kiểm tra xung đột phiên bản."}</span>
      <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => { router.refresh(); setChangedPath(null); }}><RefreshCw className="size-4" aria-hidden="true" />Xem dữ liệu mới</Button>
    </div>}
  </div>;
}
