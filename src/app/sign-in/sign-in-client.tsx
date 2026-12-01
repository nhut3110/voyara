"use client";

import * as React from "react";
import { AlertCircle, Clock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useAppLocale, useAppTranslations } from "@/i18n/client";
import { apiFetch } from "@/lib/api-client";

const ERROR_MESSAGES_VI: Record<string, string> = {
  oauth_cancelled:
    "Bạn đã hủy đăng nhập Google. Bấm nút bên dưới khi muốn thử lại.",
  oauth_state_mismatch:
    "Phiên xác thực đã hết hạn hoặc mở từ tab khác. Vui lòng thử lại.",
  oauth_exchange_failed:
    "Không thể hoàn tất xác thực với Google lúc này. Vui lòng thử lại.",
  reauth_mismatch:
    "Tài khoản Google vừa chọn không khớp với tài khoản đang đăng nhập.",
};

const ERROR_MESSAGES_EN: Record<string, string> = {
  oauth_cancelled:
    "Google sign-in was cancelled. Tap below whenever you are ready to try again.",
  oauth_state_mismatch:
    "Verification state expired or opened in another tab. Please try again.",
  oauth_exchange_failed:
    "Unable to complete Google verification right now. Please try again.",
  reauth_mismatch:
    "The selected Google account does not match your signed-in account.",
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
  const locale = useAppLocale();
  const t = useAppTranslations("auth");
  const [loading, setLoading] = React.useState(false);
  const [localError, setLocalError] = React.useState<string | null>(null);

  React.useLayoutEffect(() => {
    // Welcome can be several screens long. Reset before paint so navigation
    // from its footer never restores a stale scroll position on this short page.
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, []);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setLocalError(null);
    try {
      const res = await apiFetch<{ authorize_url: string }>(
        "/api/v1/auth/google/start",
        {
          method: "POST",
          body: { return_path: nextPath },
        }
      );
      window.location.assign(res.authorize_url);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : t("oauthError"));
      setLoading(false);
    }
  };

  const errorDict = locale === "en" ? ERROR_MESSAGES_EN : ERROR_MESSAGES_VI;
  const displayError =
    localError || (errorCode ? errorDict[errorCode] || t("oauthError") : null);

  return (
    <div className="flex flex-col gap-4 text-left">
      {sessionExpired && (
        <Alert className="rounded-2xl border-hairline bg-info text-info-foreground">
          <Clock className="size-4" />
          <AlertTitle>
            {locale === "en" ? "Session expired" : "Phiên đăng nhập đã hết hạn"}
          </AlertTitle>
          <AlertDescription>{t("sessionExpired")}</AlertDescription>
        </Alert>
      )}

      {displayError && (
        <Alert variant="destructive" className="rounded-2xl">
          <AlertCircle className="size-4" />
          <AlertTitle>
            {locale === "en" ? "Unable to sign in" : "Chưa thể đăng nhập"}
          </AlertTitle>
          <AlertDescription>{displayError}</AlertDescription>
        </Alert>
      )}

      <Button
        type="button"
        size="lg"
        variant="outline"
        disabled={loading}
        aria-busy={loading}
        onClick={() => void handleGoogleSignIn()}
        className="min-h-14 w-full gap-3 rounded-2xl border-input/60 bg-card text-base font-medium shadow-card hover:bg-secondary"
      >
        {loading ? (
          <Loader2 className="size-5 animate-spin" aria-hidden="true" />
        ) : (
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-5 shrink-0"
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
        <span>{loading ? t("redirecting") : t("continueGoogle")}</span>
      </Button>

    </div>
  );
}
