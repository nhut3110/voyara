"use client";

import * as React from "react";
import QRCode from "qrcode";
import {
  Check,
  Copy,
  Download,
  QrCode,
  RefreshCw,
  Share2,
  ShieldAlert,
  Trash2,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAppLocale } from "@/i18n/client";
import { apiFetch } from "@/lib/api-client";

interface ActiveInvitationRow {
  id: string;
  role: "editor" | "viewer";
  expires_at: string;
  created_at: string;
  max_uses: number;
  used_count: number;
  target_email: string | null;
}

interface ShareSpaceSheetProps {
  spaceId: string;
  spaceName: string;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function ShareSpaceSheet({
  spaceId,
  spaceName,
  trigger,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: ShareSpaceSheetProps) {
  const locale = useAppLocale();
  const isEn = locale === "en";
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = controlledOnOpenChange ?? setUncontrolledOpen;

  const [role, setRole] = React.useState<"viewer" | "editor">("viewer");
  const [creating, setCreating] = React.useState(false);
  const [maxUses, setMaxUses] = React.useState("1");
  const [targetEmail, setTargetEmail] = React.useState("");
  const [expiresInDays, setExpiresInDays] = React.useState("7");
  const [generatedUrl, setGeneratedUrl] = React.useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [activeInvites, setActiveInvites] = React.useState<
    ActiveInvitationRow[]
  >([]);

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

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void apiFetch<{ invitations: ActiveInvitationRow[] }>(
      `/api/v1/spaces/${encodeURIComponent(spaceId)}/invitations`
    )
      .then((res) => {
        if (!cancelled) {
          setActiveInvites(res.invitations ?? []);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, spaceId]);

  const renderQrAndSetUrl = async (url: string) => {
    setGeneratedUrl(url);
    try {
      const dataUrl = await QRCode.toDataURL(url, {
        width: 280,
        margin: 2,
        color: {
          dark: "#0B1520",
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
        share_url: string;
      }>(`/api/v1/spaces/${encodeURIComponent(spaceId)}/invitations`, {
        method: "POST",
        body: {
          role,
          max_uses: targetEmail.trim() ? 1 : Number(maxUses),
          target_email: targetEmail.trim() || null,
          expires_in_days: Number(expiresInDays),
        },
      });
      await renderQrAndSetUrl(created.share_url);
      await loadActiveInvites();
      toast.success(
        isEn
          ? "Invite link and QR code created."
          : "Đã tạo liên kết và mã QR theo cài đặt đã chọn."
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Unable to create invite link."
            : "Không thể tạo liên kết mời."
      );
    } finally {
      setCreating(false);
    }
  };

  const handleRotateInvite = async (invitationId: string) => {
    try {
      const rotated = await apiFetch<{ share_url: string }>(
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/invitations/${encodeURIComponent(invitationId)}/rotate`,
        { method: "POST" }
      );
      await renderQrAndSetUrl(rotated.share_url);
      await loadActiveInvites();
      toast.success(
        isEn
          ? "Rotated link & invalidated previous QR."
          : "Đã làm mới liên kết & vô hiệu hóa mã QR cũ."
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Unable to rotate link."
            : "Không thể làm mới liên kết."
      );
    }
  };

  const handleRevokeInvite = async (invitationId: string) => {
    try {
      await apiFetch(
        `/api/v1/spaces/${encodeURIComponent(spaceId)}/invitations/${encodeURIComponent(invitationId)}/rotate`,
        { method: "DELETE" }
      );
      await loadActiveInvites();
      toast.success(
        isEn ? "Invite link revoked." : "Đã thu hồi liên kết mời."
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Unable to revoke invite."
            : "Không thể thu hồi liên kết."
      );
    }
  };

  const handleCopy = async () => {
    if (!generatedUrl) return;
    await navigator.clipboard.writeText(generatedUrl);
    setCopied(true);
    toast.success(isEn ? "Invite link copied." : "Đã sao chép liên kết mời.");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleNativeShare = async () => {
    if (!generatedUrl || typeof navigator.share !== "function") return;
    try {
      await navigator.share({
        title: isEn
          ? `Join ${spaceName} on Voyara`
          : `Tham gia chuyến đi ${spaceName} trên Voyara`,
        url: generatedUrl,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const roleLabel = (r: "editor" | "viewer") =>
    r === "editor"
      ? isEn
        ? "Editor"
        : "Chỉnh sửa"
      : isEn
        ? "Viewer"
        : "Chỉ xem";

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {controlledOpen === undefined && (
        <SheetTrigger asChild>
          {trigger ?? (
            <Button variant="secondary" className="gap-2 rounded-full">
              <Share2 className="size-4" aria-hidden="true" />
              <span>{isEn ? "Share" : "Chia sẻ"}</span>
            </Button>
          )}
        </SheetTrigger>
      )}
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-6 overflow-y-auto sm:max-w-md"
      >
        <SheetHeader>
          <SheetTitle>
            {isEn ? "Share trip" : "Chia sẻ chuyến đi"}
          </SheetTitle>
          <SheetDescription>
            {isEn
              ? "Invite companions via link or QR code with custom permissions and expiry."
              : "Mời bạn đồng hành bằng liên kết hoặc QR. Chọn quyền, số lượt và thời hạn."}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-3">
          <span className="text-sm font-medium text-foreground">
            {isEn ? "Permission role" : "Quyền cho người nhận liên kết"}
          </span>
          <ToggleGroup
            type="single"
            value={role}
            onValueChange={(v) => {
              if (v === "viewer" || v === "editor") setRole(v);
            }}
            aria-label={isEn ? "Member role" : "Chọn quyền thành viên"}
            className="w-full rounded-full bg-muted p-1"
          >
            <ToggleGroupItem value="viewer" className="flex-1 rounded-full">
              {isEn ? "Viewer" : "Chỉ xem"}
            </ToggleGroupItem>
            <ToggleGroupItem value="editor" className="flex-1 rounded-full">
              {isEn ? "Editor" : "Chỉnh sửa"}
            </ToggleGroupItem>
          </ToggleGroup>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="invite-uses">
                {isEn ? "Max uses" : "Số người dùng"}
              </Label>
              <Select
                value={targetEmail.trim() ? "1" : maxUses}
                onValueChange={setMaxUses}
                disabled={Boolean(targetEmail.trim())}
              >
                <SelectTrigger id="invite-uses">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 3, 5, 10, 20].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n === 1
                        ? isEn
                          ? "Single use"
                          : "Một lần"
                        : isEn
                          ? `${n} people`
                          : `${n} người`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="invite-expiry">
                {isEn ? "Expires in" : "Hiệu lực"}
              </Label>
              <Select value={expiresInDays} onValueChange={setExpiresInDays}>
                <SelectTrigger id="invite-expiry">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 7, 30].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {isEn ? `${n} days` : `${n} ngày`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="invite-email">
              {isEn
                ? "Target Google email (optional)"
                : "Mời tài khoản qua email (tùy chọn)"}
            </Label>
            <Input
              id="invite-email"
              type="email"
              value={targetEmail}
              onChange={(e) => setTargetEmail(e.target.value)}
              placeholder="companion@example.com"
            />
            <p className="text-xs text-muted-foreground">
              {isEn
                ? "Appears inside Voyara when they sign in with that Google email (no email sent)."
                : "Hiện trực tiếp trong ứng dụng khi người nhận đăng nhập đúng Google email (không gửi thư)."}
            </p>
          </div>

          <Alert className="rounded-2xl bg-info text-info-foreground">
            <ShieldAlert className="size-4" />
            <AlertDescription className="text-xs leading-relaxed">
              {isEn ? (
                <>
                  Holders of this link can join as{" "}
                  <strong>{roleLabel(role)}</strong>
                  {targetEmail.trim()
                    ? " using the specified Google account."
                    : ` (up to ${maxUses} people).`}
                </>
              ) : (
                <>
                  Người cầm liên kết có thể đăng nhập Google và nhận quyền{" "}
                  <strong>{roleLabel(role)}</strong>
                  {targetEmail.trim()
                    ? " với đúng email đã chỉ định."
                    : ` (tối đa ${maxUses} người).`}
                </>
              )}
            </AlertDescription>
          </Alert>

          <Button
            type="button"
            disabled={creating}
            onClick={() => void handleCreateInvite()}
            className="w-full gap-2 rounded-full"
          >
            <QrCode className="size-4" aria-hidden="true" />
            <span>
              {creating
                ? isEn
                  ? "Creating link…"
                  : "Đang tạo liên kết…"
                : isEn
                  ? "Generate link & QR"
                  : "Tạo liên kết & mã QR"}
            </span>
          </Button>
        </div>

        {generatedUrl && (
          <div className="flex flex-col items-center gap-4 rounded-2xl border border-hairline bg-muted/50 p-4">
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt="QR"
                width={220}
                height={220}
                className="rounded-2xl border border-hairline bg-white p-2"
              />
            )}

            <div className="flex w-full flex-wrap gap-2">
              <Button
                type="button"
                variant="default"
                onClick={() => void handleCopy()}
                className="flex-1 gap-1.5 rounded-full"
              >
                {copied ? (
                  <Check className="size-4" aria-hidden="true" />
                ) : (
                  <Copy className="size-4" aria-hidden="true" />
                )}
                <span>
                  {copied
                    ? isEn
                      ? "Copied"
                      : "Đã sao chép"
                    : isEn
                      ? "Copy link"
                      : "Sao chép link"}
                </span>
              </Button>

              {typeof navigator !== "undefined" &&
                typeof navigator.share === "function" && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => void handleNativeShare()}
                    className="gap-1.5 rounded-full"
                  >
                    <Share2 className="size-4" aria-hidden="true" />
                    <span>{isEn ? "Send" : "Gửi"}</span>
                  </Button>
                )}

              {qrDataUrl && (
                <Button
                  type="button"
                  variant="outline"
                  asChild
                  className="gap-1.5 rounded-full"
                >
                  <a
                    href={qrDataUrl}
                    download={`voyara-invite-${spaceId.slice(0, 6)}.png`}
                  >
                    <Download className="size-4" aria-hidden="true" />
                    <span>QR</span>
                  </a>
                </Button>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-hairline pt-4">
          <h4 className="text-sm font-semibold text-foreground">
            {isEn
              ? `Active links (${activeInvites.length})`
              : `Liên kết đang mở (${activeInvites.length})`}
          </h4>
          {activeInvites.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {isEn ? "No active invite links." : "Chưa có liên kết nào đang mở."}
            </p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {activeInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-hairline bg-card p-3"
                >
                  <div className="flex flex-col gap-0.5">
                    <Badge variant="secondary" className="w-fit">
                      {roleLabel(inv.role)}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {isEn ? "Expires: " : "Hết hạn: "}
                      {new Date(inv.expires_at).toLocaleDateString(
                        isEn ? "en-US" : "vi-VN"
                      )}
                    </span>
                    <span className="font-code text-xs text-muted-foreground">
                      {inv.used_count}/{inv.max_uses}
                      {inv.target_email ? ` · ${inv.target_email}` : ""}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={isEn ? "Rotate link" : "Đổi mã mới"}
                      onClick={() => void handleRotateInvite(inv.id)}
                      className="size-10 rounded-full"
                    >
                      <RefreshCw className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={isEn ? "Revoke link" : "Thu hồi liên kết"}
                      onClick={() => void handleRevokeInvite(inv.id)}
                      className="size-10 rounded-full text-destructive"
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
