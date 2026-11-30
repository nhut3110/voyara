"use client";

import * as React from "react";
import { AlertCircle, Clock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { apiFetch } from "@/lib/api-client";

const ERROR_MESSAGES: Record<string, string> = {
  oauth_cancelled: "Bạn đã hủy đăng nhập Google. Bấm nút bên dưới khi muốn thử lại.",
  oauth_state_mismatch:
    "Phiên xác thực đã hết hạn hoặc mở từ tab khác. Vui lòng thử lại.",
  oauth_exchange_failed:
    "Không thể hoàn tất xác thực với Google lúc này. Vui lòng thử lại.",
  reauth_mismatch:
    "Tài khoản Google vừa chọn không khớp với tài khoản đang đăng nhập.",
};

export function SignInCardClient({
  nextPath,
  errorCode,
  sessionExpired,
}: {
  nextPath: string;
  errorCode: string | null;
  sessionExpired: boolean;
}) {
  const [loading, setLoading] = React.useState(false);
  const [localError, setLocalError] = React.useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setLocalError(null);
    try {
      const res = await apiFetch<{ authorize_url: string }>(
        "/api/v1/auth/google/start",
        {
          method: "POST",
          body: { next_path: nextPath },
        }
      );
      window.location.assign(res.authorize_url);
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : "Không thể khởi tạo đăng nhập Google."
      );
      setLoading(false);
    }
  };

  const displayError =
    localError ||
    (errorCode
      ? ERROR_MESSAGES[errorCode] ||
        "Đăng nhập chưa thành công. Vui lòng thử lại."
      : null);

  return (
    <Card className="border-border bg-card shadow-card">
      <CardContent className="flex flex-col gap-5 p-6">
        {sessionExpired && (
          <Alert className="bg-info text-info-foreground">
            <Clock className="size-4" />
            <AlertTitle>Phiên đăng nhập đã hết hạn</AlertTitle>
            <AlertDescription>
              Vui lòng đăng nhập lại bằng Google để tiếp tục vào chuyến đi của bạn.
            </AlertDescription>
          </Alert>
        )}

        {displayError && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertTitle>Chưa thể đăng nhập</AlertTitle>
            <AlertDescription>{displayError}</AlertDescription>
          </Alert>
        )}

        <Button
          type="button"
          size="lg"
          disabled={loading}
          aria-busy={loading}
          onClick={() => void handleGoogleSignIn()}
          className="min-h-12 w-full gap-3 text-base font-semibold"
        >
          {loading ? (
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-5 shrink-0 rounded-full bg-white p-0.5"
            >
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.13-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z"
              />
            </svg>
          )}
          <span>Tiếp tục với Google</span>
        </Button>

        <p className="text-center text-xs leading-relaxed text-muted-foreground">
          Phiên bản v1 sử dụng duy nhất xác thực Google OAuth bảo mật (PKCE). Tự động tạo hồ sơ cho người mới hoặc đăng nhập lại vào tài khoản hiện có.
        </p>
      </CardContent>
    </Card>
  );
}
