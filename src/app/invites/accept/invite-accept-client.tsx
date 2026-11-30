"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Users, Check, X, AlertCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
  const [token, setToken] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<InvitationPreview | null>(null);
  const [loading, setLoading] = React.useState(isAuthenticated);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const tokenRef = React.useRef<string | null>(null);
  const acceptKeyRef = React.useRef(createClientIdempotencyKey());

  // Immediately extract #token=... and scrub URL fragment before any external navigation!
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
  }, [isAuthenticated]);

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
      toast.success("Đã tham gia chuyến đi thành công!");
      router.push(`/s/${encodeURIComponent(out.result.space_id)}/overview`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Không thể xác nhận lời mời."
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
      toast.message("Đã từ chối lời mời.");
      router.push("/spaces");
    } catch {
      router.push("/spaces");
    }
  };

  return (
    <Card className="border-border bg-card shadow-card">
      <CardContent className="flex flex-col gap-5 p-6">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            <span>Đang kiểm tra thông tin lời mời...</span>
          </div>
        ) : errorMsg ? (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertTitle>Liên kết mời không còn khả dụng</AlertTitle>
            <AlertDescription>
              {errorMsg} Hãy nhờ chủ sở hữu chuyến đi tạo liên kết mời mới.
            </AlertDescription>
          </Alert>
        ) : !isAuthenticated ? (
          <div className="flex flex-col gap-4 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-secondary text-secondary-foreground">
              <Users className="size-6" aria-hidden="true" />
            </div>
            <p className="text-base text-foreground">
              Đăng nhập bằng Google để xem chi tiết chuyến đi và xác nhận tham gia.
            </p>
            <Button
              type="button"
              size="lg"
              disabled={submitting || !token}
              onClick={() => void handleSignInAndContinue()}
              className="min-h-12 w-full text-base"
            >
              {submitting ? "Đang chuyển tới Google..." : "Tiếp tục với Google"}
            </Button>
            {!token && (
              <p className="text-xs text-destructive">
                Thiếu mã mời trên liên kết. Vui lòng mở lại đúng đường dẫn hoặc mã QR từ người mời.
              </p>
            )}
          </div>
        ) : preview ? (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col items-center gap-2 rounded-xl bg-secondary/60 p-5 text-center">
              <Badge variant="default">
                Quyền {preview.role === "editor" ? "Chỉnh sửa (Editor)" : "Chỉ xem (Viewer)"}
              </Badge>
              <h2 className="text-xl font-semibold text-foreground">
                {preview.space_name}
              </h2>
              <p className="text-xs text-muted-foreground">
                Hết hạn: {new Date(preview.expires_at).toLocaleString("vi-VN")}
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => void handleDecline()}
                className="min-h-11 flex-1 gap-1.5 border-input bg-card"
              >
                <X className="size-4" aria-hidden="true" />
                <span>Từ chối</span>
              </Button>
              <Button
                type="button"
                disabled={submitting}
                onClick={() => void handleAccept()}
                className="min-h-11 flex-1 gap-1.5"
              >
                {submitting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="size-4" aria-hidden="true" />
                )}
                <span>Tham gia chuyến đi</span>
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
