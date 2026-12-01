"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAppLocale } from "@/i18n/client";
import { apiFetch, createClientIdempotencyKey } from "@/lib/api-client";

export function InvitationInbox({
  invitations,
}: {
  invitations: Array<{
    id: string;
    role: "editor" | "viewer";
    space_name: string;
    expires_at: string;
  }>;
}) {
  const router = useRouter();
  const locale = useAppLocale();
  const isEn = locale === "en";
  const [busy, setBusy] = React.useState<string | null>(null);
  const keys = React.useRef(new Map<string, string>());

  const respond = async (id: string, action: "accept" | "decline") => {
    if (busy) return;
    setBusy(id);
    let key = keys.current.get(id);
    if (!key) {
      key = createClientIdempotencyKey();
      keys.current.set(id, key);
    }
    try {
      const result = await apiFetch<{ result?: { space_id: string } }>(
        "/api/v1/invitations/inbox",
        {
          method: "POST",
          body: { invitation_id: id, action },
          idempotencyKey: key,
        }
      );
      if (result.result) router.push(`/s/${result.result.space_id}/overview`);
      else router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : isEn
            ? "Unable to process invitation."
            : "Không thể xử lý lời mời."
      );
    } finally {
      setBusy(null);
    }
  };

  if (!invitations.length) return null;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="inbox-title">
      <h2 id="inbox-title" className="text-lg font-bold tracking-tight">
        {isEn ? "Trip invitations" : "Lời mời dành cho bạn"}
      </h2>
      {invitations.map((inv) => (
        <div
          key={inv.id}
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-foreground">
                {inv.space_name}
              </h3>
              <Badge variant="secondary">
                {inv.role === "editor"
                  ? isEn
                    ? "Editor"
                    : "Chỉnh sửa"
                  : isEn
                    ? "Viewer"
                    : "Chỉ xem"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {isEn ? "Expires " : "Hết hạn "}
              {new Date(inv.expires_at).toLocaleDateString(
                isEn ? "en-US" : "vi-VN"
              )}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null}
              onClick={() => void respond(inv.id, "decline")}
              className="rounded-full"
            >
              {isEn ? "Decline" : "Từ chối"}
            </Button>
            <Button
              type="button"
              disabled={busy !== null}
              onClick={() => void respond(inv.id, "accept")}
              className="rounded-full"
            >
              {busy === inv.id
                ? isEn
                  ? "Joining…"
                  : "Đang xử lý…"
                : isEn
                  ? "Join trip"
                  : "Tham gia"}
            </Button>
          </div>
        </div>
      ))}
    </section>
  );
}
