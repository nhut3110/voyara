"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Loader2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useAppLocale } from "@/i18n/client";
import { apiFetch, createClientIdempotencyKey } from "@/lib/api-client";

interface InvitationPreview {
  space_id: string;
  space_name: string;
  role: "editor" | "viewer";
  expires_at: string;
  already_member?: boolean;
}

export function InviteAcceptClient({
  isAuthenticated,
}: {
  isAuthenticated: boolean;
}) {
  const router = useRouter();
  const locale = useAppLocale();
  const isEn = locale === "en";
  const [token, setToken] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<InvitationPreview | null>(null);
  const [loading, setLoading] = React.useState(isAuthenticated);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const tokenRef = React.useRef<string | null>(null);
  const acceptKeyRef = React.useRef(createClientIdempotencyKey());

  React.useEffect(() => {
    let cancelled = false;
    let requestSequence = 0;
    const inspect = async () => {
      const sequence = ++requestSequence;
      let parsedToken: string | null = tokenRef.current;
      if (typeof window !== "undefined" && window.location.hash) {
        const hashParams = new URLSearchParams(
          window.location.hash.replace(/^#/, "")
        );
        parsedToken = hashParams.get("token")?.trim() || null;
        tokenRef.current = parsedToken;
        window.history.replaceState(null, "", "/invites/accept");
      }
      await Promise.resolve();
      if (cancelled || sequence !== requestSequence) return;
      setToken(parsedToken);
      setErrorMsg(null);

      if (!isAuthenticated) {
        return;
      }
      setLoading(true);

      try {
        const res = await apiFetch<{ preview: InvitationPreview }>(
          "/api/v1/invitations/inspect",
          {
            method: "POST",
            body: parsedToken ? { token: parsedToken } : {},
          }
        );
        if (!cancelled && sequence === requestSequence) setPreview(res.preview);
      } catch (err) {
        if (!cancelled && sequence === requestSequence) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : isEn
                ? "This invite link is invalid, already used, or expired."
                : "Liên kết mời không hợp lệ, đã dùng hoặc đã hết hạn."
          );
        }
      } finally {
        if (!cancelled && sequence === requestSequence) setLoading(false);
      }
    };
    void inspect();
    const onHashChange = () => void inspect();
    window.addEventListener("hashchange", onHashChange);

    return () => {
      cancelled = true;
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [isAuthenticated, isEn]);

  const handleSignInAndContinue = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (token) {
        await apiFetch("/api/v1/invitations/context", {
          method: "POST",
          body: { token },
        });
      }
      const start = await apiFetch<{ authorize_url: string }>(
        "/api/v1/auth/google/start",
        {
          method: "POST",
          body: { return_path: "/invites/accept" },
        }
      );
      window.location.assign(start.authorize_url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isEn
            ? "Unable to save invite context before signing in."
            : "Không thể lưu ngữ cảnh lời mời trước đăng nhập."
      );
      setSubmitting(false);
    }
  };

  const handleAccept = async () => {
    setSubmitting(true);
    try {
      const out = await apiFetch<{ result: { space_id: string } }>(
        "/api/v1/invitations/accept",
        {
          method: "POST",
          idempotencyKey: acceptKeyRef.current,
          body: token ? { token } : {},
        }
      );
      toast.success(
        isEn ? "Joined trip!" : "Đã tham gia chuyến đi thành công!"
      );
      router.push(`/s/${encodeURIComponent(out.result.space_id)}/overview`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isEn
            ? "Unable to accept invitation."
            : "Không thể xác nhận lời mời."
      );
      setSubmitting(false);
    }
  };

  const handleDecline = async () => {
    setSubmitting(true);
    try {
      await apiFetch("/api/v1/invitations/decline", {
        method: "POST",
        body: token ? { token } : {},
      });
      toast.message(isEn ? "Invitation declined." : "Đã từ chối lời mời.");
      router.push("/spaces");
    } catch {
      router.push("/spaces");
    }
  };

  return (
    <Card elevation="glass" className="rounded-3xl">
      <CardContent className="flex flex-col gap-5 p-6">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            <span>
              {isEn ? "Checking invitation…" : "Đang kiểm tra thông tin lời mời…"}
            </span>
          </div>
        ) : errorMsg ? (
          <Alert variant="destructive" className="rounded-2xl">
            <AlertCircle className="size-4" />
            <AlertTitle>
              {isEn
                ? "Invitation link unavailable"
                : "Liên kết mời không còn khả dụng"}
            </AlertTitle>
            <AlertDescription>
              {errorMsg}{" "}
              {isEn
                ? "Ask the trip owner to generate a fresh invite link."
                : "Hãy nhờ chủ sở hữu chuyến đi tạo liên kết mời mới."}
            </AlertDescription>
          </Alert>
        ) : !isAuthenticated ? (
          <div className="flex flex-col gap-4 text-center">
            <div className="liquid-pill mx-auto flex size-12 items-center justify-center rounded-2xl text-primary">
              <Users className="size-6" aria-hidden="true" />
            </div>
            <p className="text-base text-foreground">
              {isEn
                ? "Sign in with Google to preview this trip and confirm joining."
                : "Đăng nhập bằng Google để xem chi tiết chuyến đi và xác nhận tham gia."}
            </p>
            <Button
              type="button"
              size="lg"
              disabled={submitting || !token}
              onClick={() => void handleSignInAndContinue()}
              className="min-h-12 w-full rounded-full text-base"
            >
              {submitting
                ? isEn
                  ? "Redirecting to Google…"
                  : "Đang chuyển tới Google…"
                : isEn
                  ? "Continue with Google"
                  : "Tiếp tục với Google"}
            </Button>
            {!token && (
              <p className="text-xs text-destructive">
                {isEn
                  ? "Invite token missing. Re-open the exact invite link or QR code."
                  : "Thiếu mã mời trên liên kết. Vui lòng mở lại đúng đường dẫn hoặc mã QR từ người mời."}
              </p>
            )}
          </div>
        ) : preview ? (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col items-center gap-2 rounded-2xl bg-secondary/60 p-5 text-center">
              <Badge variant="default">
                {preview.role === "editor"
                  ? isEn
                    ? "Editor access"
                    : "Quyền Chỉnh sửa (Editor)"
                  : isEn
                    ? "Viewer access"
                    : "Quyền Chỉ xem (Viewer)"}
              </Badge>
              <h2 className="text-xl font-bold text-foreground">
                {preview.space_name}
              </h2>
              <p className="text-xs text-muted-foreground">
                {isEn ? "Expires: " : "Hết hạn: "}
                {new Date(preview.expires_at).toLocaleString(
                  isEn ? "en-US" : "vi-VN"
                )}
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => void handleDecline()}
                className="flex-1 gap-1.5 rounded-full"
              >
                <X className="size-4" aria-hidden="true" />
                <span>{isEn ? "Decline" : "Từ chối"}</span>
              </Button>
              <Button
                type="button"
                disabled={submitting}
                onClick={() => void handleAccept()}
                className="flex-1 gap-1.5 rounded-full"
              >
                {submitting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="size-4" aria-hidden="true" />
                )}
                <span>{isEn ? "Join trip" : "Tham gia chuyến đi"}</span>
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
