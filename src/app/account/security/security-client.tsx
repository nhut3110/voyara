"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  ShieldCheck,
  KeyRound,
  LogOut,
  Trash2,
  RefreshCw,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { apiFetch } from "@/lib/api-client";

export function SecuritySettingsClient({
  initialDisplayName,
  mfaRequired,
  currentAal,
  isRecentReauth,
}: {
  initialDisplayName: string;
  mfaRequired: boolean;
  currentAal: "aal1" | "aal2";
  isRecentReauth: boolean;
}) {
  const router = useRouter();
  const [displayName, setDisplayName] = React.useState(initialDisplayName);
  const [savingProfile, setSavingProfile] = React.useState(false);

  // TOTP enrollment / challenge state
  const [enrollData, setEnrollData] = React.useState<{
    factor_id: string;
    totp_uri: string;
    secret: string;
    qrDataUrl: string;
  } | null>(null);
  const [totpCode, setTotpCode] = React.useState("");
  const [factorIdInput, setFactorIdInput] = React.useState("");
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(
    null
  );
  const [busyAction, setBusyAction] = React.useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch("/api/v1/account/profile", {
        method: "PATCH",
        body: { display_name: displayName.trim() },
      });
      toast.success("Đã cập nhật tên hiển thị.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Không thể lưu hồ sơ.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRecentReauth = async () => {
    setBusyAction(true);
    try {
      const res = await apiFetch<{ authorize_url: string }>(
        "/api/v1/auth/reauth",
        {
          method: "POST",
          body: { next_path: "/account/security" },
        }
      );
      window.location.assign(res.authorize_url);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể khởi tạo xác thực lại."
      );
      setBusyAction(false);
    }
  };

  const handleStartMfaEnroll = async () => {
    setBusyAction(true);
    try {
      const res = await apiFetch<{
        factor_id: string;
        totp?: { uri?: string; secret?: string };
      }>("/api/v1/auth/mfa/enroll", {
        method: "POST",
        body: { friendly_name: "Voyara Authenticator" },
      });
      const uri = res.totp?.uri || "";
      const qrDataUrl = uri ? await QRCode.toDataURL(uri, { width: 220 }) : "";
      setEnrollData({
        factor_id: res.factor_id,
        totp_uri: uri,
        secret: res.totp?.secret || "",
        qrDataUrl,
      });
      setFactorIdInput(res.factor_id);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Cần xác thực lại với Google trước khi đăng ký TOTP."
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleVerifyTotpChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      await apiFetch("/api/v1/auth/mfa/challenge", {
        method: "POST",
        body: {
          factor_id: enrollData?.factor_id || factorIdInput,
          code: totpCode.trim(),
        },
      });
      toast.success("Xác thực mã TOTP thành công!");
      setEnrollData(null);
      setTotpCode("");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Mã TOTP không đúng.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleGenerateRecoveryCodes = async () => {
    setBusyAction(true);
    try {
      const res = await apiFetch<{ recovery_codes: string[] }>(
        "/api/v1/auth/mfa/recovery-codes",
        {
          method: "POST",
          body: { action: "regenerate" },
        }
      );
      setRecoveryCodes(res.recovery_codes);
      toast.success("Đã tạo bộ mã khôi phục dùng một lần mới.");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Cần xác thực lại với Google trong 5 phút gần nhất."
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleSignOutAll = async () => {
    setBusyAction(true);
    try {
      await apiFetch("/api/v1/auth/sign-out-all", { method: "POST" });
      router.replace("/sign-in");
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể đăng xuất toàn bộ phiên."
      );
      setBusyAction(false);
    }
  };

  const handleDeleteAccount = async () => {
    setBusyAction(true);
    try {
      await apiFetch("/api/v1/account", { method: "DELETE" });
      router.replace("/?account_deleted=1");
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Không thể xóa tài khoản. Hãy chuyển quyền hoặc xóa các chuyến đi bạn sở hữu trước."
      );
      setBusyAction(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Profile Display Name */}
      <Card className="border-border bg-card shadow-none">
        <CardHeader>
          <CardTitle>Hồ sơ hiển thị</CardTitle>
          <CardDescription>
            Tên hiển thị của bạn trong danh sách thành viên và lịch sử người chi.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSaveProfile(e)} className="flex max-w-md flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="profile-display-name">Tên hiển thị</Label>
              <Input
                id="profile-display-name"
                value={displayName}
                maxLength={80}
                onChange={(e) => setDisplayName(e.target.value)}
                className="min-h-11 text-base"
              />
            </div>
            <Button
              type="submit"
              disabled={savingProfile || !displayName.trim()}
              className="min-h-11 w-fit px-5"
            >
              {savingProfile ? "Đang lưu..." : "Lưu thay đổi"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Recent Reauth Gate */}
      <Card className="border-border bg-card shadow-none">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Xác thực lại gần đây (5 phút)</CardTitle>
            {isRecentReauth ? (
              <Badge className="gap-1 bg-success text-success-foreground">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                Đang hiệu lực
              </Badge>
            ) : (
              <Badge variant="outline">Chưa xác thực lại</Badge>
            )}
          </div>
          <CardDescription>
            Các thao tác nhạy cảm (đổi khóa AI, bật/gỡ MFA, ngắt Google Sheets, xóa tài khoản) yêu cầu xác thực lại với Google trong vòng 5 phút.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            type="button"
            variant="secondary"
            disabled={busyAction}
            onClick={() => void handleRecentReauth()}
            className="min-h-11 gap-2"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            <span>Xác thực lại bằng Google</span>
          </Button>
        </CardContent>
      </Card>

      {/* Two-Factor Authentication */}
      <Card className="border-border bg-card shadow-none">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Xác thực hai lớp (TOTP)</CardTitle>
            <Badge variant={mfaRequired ? "default" : "secondary"}>
              {mfaRequired ? `Đã bật (${currentAal.toUpperCase()})` : "Tùy chọn"}
            </Badge>
          </div>
          <CardDescription>
            Bảo vệ tài khoản bằng ứng dụng tạo mã 6 chữ số (Google Authenticator, 1Password, Authy).
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!mfaRequired && !enrollData && (
            <Button
              type="button"
              variant="outline"
              disabled={busyAction}
              onClick={() => void handleStartMfaEnroll()}
              className="min-h-11 w-fit gap-2 border-input bg-card"
            >
              <ShieldCheck className="size-4" aria-hidden="true" />
              <span>Thiết lập ứng dụng xác thực TOTP</span>
            </Button>
          )}

          {(enrollData || (mfaRequired && currentAal !== "aal2")) && (
            <form
              onSubmit={(e) => void handleVerifyTotpChallenge(e)}
              className="flex max-w-md flex-col gap-4 rounded-xl border border-border bg-muted/40 p-4"
            >
              {enrollData?.qrDataUrl && (
                <div className="flex flex-col items-start gap-2">
                  <img
                    src={enrollData.qrDataUrl}
                    alt="Mã QR thiết lập ứng dụng xác thực TOTP"
                    width={180}
                    height={180}
                    className="rounded-xl border border-border bg-card p-2"
                  />
                  <p className="text-xs text-muted-foreground">
                    Mã thủ công: <code>{enrollData.secret}</code>
                  </p>
                </div>
              )}

              {!enrollData && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="mfa-factor-id">Factor ID</Label>
                  <Input
                    id="mfa-factor-id"
                    value={factorIdInput}
                    onChange={(e) => setFactorIdInput(e.target.value)}
                    placeholder="Nhập Factor ID nếu được yêu cầu"
                    className="min-h-11 text-base"
                  />
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="totp-code">Mã 6 chữ số từ ứng dụng</Label>
                <Input
                  id="totp-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456"
                  className="money-tabular min-h-11 text-base"
                />
              </div>

              <Button
                type="submit"
                disabled={busyAction || totpCode.trim().length < 6}
                className="min-h-11 w-fit"
              >
                Xác minh mã TOTP
              </Button>
            </form>
          )}

          {mfaRequired && (
            <div className="flex flex-col gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={busyAction}
                onClick={() => void handleGenerateRecoveryCodes()}
                className="min-h-11 w-fit gap-2 border-input bg-card"
              >
                <KeyRound className="size-4" aria-hidden="true" />
                <span>Tạo lại bộ mã khôi phục dùng 1 lần</span>
              </Button>

              {recoveryCodes && (
                <div className="rounded-xl border border-warning-foreground/30 bg-warning p-4 text-sm text-warning-foreground">
                  <p className="font-semibold">
                    Lưu ngay các mã khôi phục này ở nơi an toàn (chỉ hiển thị một lần):
                  </p>
                  <ul className="mt-2 grid grid-cols-2 gap-2 font-mono text-xs">
                    {recoveryCodes.map((c) => (
                      <li key={c} className="rounded bg-card px-2 py-1 text-foreground">
                        {c}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Sessions & Danger Zone */}
      <Card className="border-border bg-card shadow-none">
        <CardHeader>
          <CardTitle>Phiên hoạt động &amp; xóa tài khoản</CardTitle>
          <CardDescription>
            Thu hồi toàn bộ thiết bị đang đăng nhập hoặc xóa vĩnh viễn tài khoản Voyara.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={busyAction}
            onClick={() => void handleSignOutAll()}
            className="min-h-11 gap-2 border-input bg-card"
          >
            <LogOut className="size-4" aria-hidden="true" />
            <span>Đăng xuất khỏi mọi thiết bị</span>
          </Button>

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="destructive"
                disabled={busyAction}
                className="min-h-11 gap-2"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                <span>Xóa tài khoản</span>
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Xác nhận xóa tài khoản Voyara?</AlertDialogTitle>
                <AlertDialogDescription>
                  Thao tác này không thể hoàn tác. Bạn cần chuyển quyền hoặc xóa các chuyến đi do bạn sở hữu trước; lịch sử chi tiêu trong các chuyến đi chung của người khác sẽ được giữ ẩn danh tên người chi để không làm lệch sổ cái.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="min-h-11">Hủy</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => void handleDeleteAccount()}
                  className="min-h-11 bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  Xóa vĩnh viễn
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardContent>
      </Card>
    </div>
  );
}
