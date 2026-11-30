"use client";

import * as React from "react";
import QRCode from "qrcode";
import {
  Copy,
  Check,
  Download,
  QrCode,
  RefreshCw,
  Share2,
  Trash2,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { apiFetch } from "@/lib/api-client";

interface ActiveInvitationRow {
  id: string;
  role: "editor" | "viewer";
  expires_at: string;
  created_at: string;
}

interface ShareSpaceSheetProps {
  spaceId: string;
  spaceName: string;
  trigger?: React.ReactNode;
}

export function ShareSpaceSheet({
  spaceId,
  spaceName,
  trigger,
}: ShareSpaceSheetProps) {
  const [open, setOpen] = React.useState(false);
  const [role, setRole] = React.useState<"viewer" | "editor">("viewer");
  const [creating, setCreating] = React.useState(false);
  const [generatedUrl, setGeneratedUrl] = React.useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [activeInvites, setActiveInvites] = React.useState<ActiveInvitationRow[]>(
    []
  );

  const loadActiveInvites = React.useCallback(async () => {
    try {
      const res = await apiFetch<{ invitations: ActiveInvitationRow[] }>(
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/invitations`
      );
      setActiveInvites(res.invitations ?? []);
    } catch {
      // Ignore quietly if non-owner
    }
  }, [spaceId]);

  const renderQrAndSetUrl = async (url: string) => {
    setGeneratedUrl(url);
    try {
      const dataUrl = await QRCode.toDataURL(url, {
        width: 280,
        margin: 2,
        color: {
          dark: "#182E35",
          light: "#FFFFFF",
        },
      });
      setQrDataUrl(dataUrl);
    } catch {
      setQrDataUrl(null);
    }
  };

  const handleCreateInvite = async () => {
    setCreating(true);
    try {
      const created = await apiFetch<{
        invitation: { id: string; role: string; expires_at: string };
        invite_url: string;
      }>(`/api/v1/spaces/${encodeURIComponent(spaceId)}/invitations`, {
        method: "POST",
        body: { role },
      });
      await renderQrAndSetUrl(created.invite_url);
      await loadActiveInvites();
      toast.success("Đã tạo liên kết mời dùng một lần (hiệu lực 7 ngày).");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể tạo liên kết mời."
      );
    } finally {
      setCreating(false);
    }
  };

  const handleRotateInvite = async (invitationId: string) => {
    try {
      const rotated = await apiFetch<{ invite_url: string }>(
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/invitations/${encodeURIComponent(invitationId)}/rotate`,
        { method: "POST" }
      );
      await renderQrAndSetUrl(rotated.invite_url);
      await loadActiveInvites();
      toast.success("Đã làm mới liên kết & vô hiệu hóa mã QR cũ.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể làm mới liên kết."
      );
    }
  };

  const handleRevokeInvite = async (invitationId: string) => {
    try {
      await apiFetch(
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/invitations?invitation_id=${encodeURIComponent(invitationId)}`,
        { method: "DELETE" }
      );
      await loadActiveInvites();
      toast.success("Đã thu hồi liên kết mời.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể thu hồi liên kết."
      );
    }
  };

  const handleCopy = async () => {
    if (!generatedUrl) return;
    await navigator.clipboard.writeText(generatedUrl);
    setCopied(true);
    toast.success("Đã sao chép liên kết mời.");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleNativeShare = async () => {
    if (!generatedUrl || typeof navigator.share !== "function") return;
    try {
      await navigator.share({
        title: `Tham gia chuyến đi ${spaceName} trên Voyara`,
        url: generatedUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (nextOpen) {
          void loadActiveInvites();
        }
      }}
    >
      <SheetTrigger asChild>
        {trigger ?? (
          <Button variant="secondary" className="min-h-11 gap-2">
            <Share2 className="size-4" aria-hidden="true" />
            <span>Chia sẻ</span>
          </Button>
        )}
      </SheetTrigger>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-6 overflow-y-auto sm:max-w-md"
      >
        <SheetHeader>
          <SheetTitle>Chia sẻ chuyến đi</SheetTitle>
          <SheetDescription>
            Tạo liên kết hoặc mã QR dùng 1 lần (hạn 7 ngày) cho bạn đồng hành.
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-3">
          <span className="text-sm font-medium text-foreground">
            Quyền cho người nhận liên kết
          </span>
          <ToggleGroup
            type="single"
            value={role}
            onValueChange={(v) => {
              if (v === "viewer" || v === "editor") setRole(v);
            }}
            aria-label="Chọn quyền thành viên được mời"
            className="w-full"
          >
            <ToggleGroupItem value="viewer" className="flex-1">
              Chỉ xem (Viewer)
            </ToggleGroupItem>
            <ToggleGroupItem value="editor" className="flex-1">
              Chỉnh sửa (Editor)
            </ToggleGroupItem>
          </ToggleGroup>

          <Alert className="bg-info text-info-foreground">
            <ShieldAlert className="size-4" />
            <AlertDescription className="text-xs leading-relaxed">
              Bất kỳ ai cầm liên kết này đều có thể đăng nhập Google và nhận quyền{" "}
              <strong>{role === "editor" ? "Chỉnh sửa" : "Chỉ xem"}</strong>. Mỗi link chỉ dùng được cho 1 người nhận.
            </AlertDescription>
          </Alert>

          <Button
            type="button"
            disabled={creating}
            onClick={() => void handleCreateInvite()}
            className="min-h-11 w-full gap-2"
          >
            <QrCode className="size-4" aria-hidden="true" />
            <span>{creating ? "Đang tạo liên kết..." : "Tạo liên kết & mã QR mới"}</span>
          </Button>
        </div>

        {generatedUrl && (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-muted/50 p-4">
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt="Mã QR mời tham gia chuyến đi"
                width={220}
                height={220}
                className="rounded-xl border border-border bg-card p-2"
              />
            )}

            <div className="flex w-full flex-wrap gap-2">
              <Button
                type="button"
                variant="default"
                onClick={() => void handleCopy()}
                className="min-h-11 flex-1 gap-1.5"
              >
                {copied ? (
                  <Check className="size-4" aria-hidden="true" />
                ) : (
                  <Copy className="size-4" aria-hidden="true" />
                )}
                <span>{copied ? "Đã sao chép" : "Sao chép link"}</span>
              </Button>

              {typeof navigator !== "undefined" &&
                typeof navigator.share === "function" && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => void handleNativeShare()}
                    className="min-h-11 gap-1.5"
                  >
                    <Share2 className="size-4" aria-hidden="true" />
                    <span>Gửi</span>
                  </Button>
                )}

              {qrDataUrl && (
                <Button
                  type="button"
                  variant="outline"
                  asChild
                  className="min-h-11 gap-1.5 border-input bg-card"
                >
                  <a href={qrDataUrl} download={`voyara-invite-${spaceId.slice(0, 6)}.png`}>
                    <Download className="size-4" aria-hidden="true" />
                    <span>Lưu QR</span>
                  </a>
                </Button>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <h4 className="text-sm font-semibold text-foreground">
            Liên kết đang chờ ({activeInvites.length})
          </h4>
          {activeInvites.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Chưa có liên kết nào đang mở.
            </p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {activeInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-3"
                >
                  <div className="flex flex-col gap-0.5">
                    <Badge variant="secondary" className="w-fit">
                      {inv.role === "editor" ? "Chỉnh sửa" : "Chỉ xem"}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      Hết hạn: {new Date(inv.expires_at).toLocaleDateString("vi-VN")}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Đổi mã mới"
                      onClick={() => void handleRotateInvite(inv.id)}
                      className="size-11"
                    >
                      <RefreshCw className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Thu hồi liên kết"
                      onClick={() => void handleRevokeInvite(inv.id)}
                      className="size-11 text-destructive"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
