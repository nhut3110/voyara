"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import {
  ShieldCheck,
  KeyRound,
  LogOut,
  Trash2,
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
import { useAppTranslations } from "@/i18n/client";

export function SecuritySettingsClient({
  initialDisplayName,
  mfaRequired,
  currentAal,
  verifiedFactorId,
}: {
  initialDisplayName: string;
  mfaRequired: boolean;
  currentAal: "aal1" | "aal2";
  verifiedFactorId: string | null;
}) {
  const router = useRouter();
  const tSec = useAppTranslations("security");
  const tCommon = useAppTranslations("common");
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
  const [factorIdInput, setFactorIdInput] = React.useState(verifiedFactorId ?? "");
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

  const handleStartMfaEnroll = async () => {
    setBusyAction(true);
    try {
      const res = await apiFetch<{
        factor_id: string;
        uri: string | null;
        secret: string | null;
      }>("/api/v1/auth/mfa/enroll", {
        method: "POST",
        body: { friendly_name: "Voyara Authenticator" },
      });
      const uri = res.uri || "";
      const qrDataUrl = uri ? await QRCode.toDataURL(uri, { width: 220 }) : "";
      setEnrollData({
        factor_id: res.factor_id,
        totp_uri: uri,
        secret: res.secret || "",
        qrDataUrl,
      });
      setFactorIdInput(res.factor_id);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Không thể bắt đầu thiết lập TOTP."
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleVerifyTotpChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      const verified = await apiFetch<{ recovery_codes: string[] | null }>("/api/v1/auth/mfa/challenge", {
        method: "POST",
        body: {
          factor_id: enrollData?.factor_id || factorIdInput,
          code: totpCode.trim(),
        },
      });
      setRecoveryCodes(verified.recovery_codes);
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

  const handleDisableMfa = async () => {
    if (!verifiedFactorId) return;
    setBusyAction(true);
    try {
      await apiFetch("/api/v1/auth/mfa/unenroll", { method: "POST", body: { factor_id: verifiedFactorId } });
      setRecoveryCodes(null);
      toast.success("Đã gỡ phương thức xác thực.");
      router.refresh();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Không thể tắt 2FA."); }
    finally { setBusyAction(false); }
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
          : "Không thể tạo mã khôi phục."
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
      await apiFetch("/api/v1/account", { method: "DELETE", body: { confirm: "DELETE_MY_ACCOUNT" } });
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
    <div className="flex flex-col gap-4 sm:gap-5">
      {/* Profile Display Name */}
      <Card elevation="glass" className="rounded-3xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            {tSec("displayName")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSaveProfile(e)} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex flex-1 flex-col gap-1.5">
              <Label htmlFor="profile-display-name" className="sr-only">
                {tSec("displayName")}
              </Label>
              <Input
                id="profile-display-name"
                value={displayName}
                maxLength={80}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              disabled={savingProfile || !displayName.trim()}
              className="w-full rounded-full px-5 sm:w-fit"
            >
              {savingProfile ? tCommon("saving") : tCommon("save")}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Two-Factor Authentication */}
      <Card elevation="glass" className="rounded-3xl">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base font-semibold">
              {tSec("totpTitle")}
            </CardTitle>
            <Badge variant={mfaRequired ? "default" : "secondary"}>
              {mfaRequired
                ? tSec("totpEnabled", { aal: currentAal.toUpperCase() })
                : tSec("totpOptional")}
            </Badge>
          </div>
          <CardDescription>{tSec("totpDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!mfaRequired && !enrollData && (
            <Button
              type="button"
              variant="outline"
              disabled={busyAction}
              onClick={() => void handleStartMfaEnroll()}
              className="w-fit gap-2 rounded-full"
            >
              <ShieldCheck className="size-4" aria-hidden="true" />
              <span>{tSec("setupTotp")}</span>
            </Button>
          )}

          {(enrollData || (mfaRequired && currentAal !== "aal2")) && (
            <form
              onSubmit={(e) => void handleVerifyTotpChallenge(e)}
              className="flex max-w-md flex-col gap-4 rounded-2xl border border-hairline bg-card/65 p-4"
            >
              {enrollData?.qrDataUrl && (
                <div className="flex flex-col items-start gap-2">
                  <img
                    src={enrollData.qrDataUrl}
                    alt="TOTP QR"
                    width={180}
                    height={180}
                    className="rounded-2xl border border-hairline bg-white p-2"
                  />
                  <p className="text-xs text-muted-foreground">
                    Secret: <code className="font-code">{enrollData.secret}</code>
                  </p>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="totp-code">{tSec("sixDigitCode")}</Label>
                <Input
                  id="totp-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="123456"
                  className="font-code"
                />
              </div>

              <Button
                type="submit"
                disabled={busyAction || !/^\d{6}$/.test(totpCode) || !(enrollData?.factor_id || factorIdInput)}
                className="w-fit rounded-full"
              >
                {tSec("verifyCode")}
              </Button>
            </form>
          )}

          {(mfaRequired || recoveryCodes) && (
            <div className="flex flex-col gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={busyAction || currentAal !== "aal2"}
                onClick={() => void handleGenerateRecoveryCodes()}
                className="w-fit gap-2 rounded-full"
              >
                <KeyRound className="size-4" aria-hidden="true" />
                <span>{tSec("generateRecovery")}</span>
              </Button>

              {mfaRequired && currentAal === "aal2" && verifiedFactorId && <AlertDialog>
                <AlertDialogTrigger asChild><Button type="button" variant="outline" disabled={busyAction} className="w-fit rounded-full">Tắt 2FA</Button></AlertDialogTrigger>
                <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Tắt xác thực hai lớp?</AlertDialogTitle><AlertDialogDescription>Bạn sẽ cần bật lại để tiếp tục bảo vệ tài khoản bằng Authenticator.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel><AlertDialogAction onClick={() => void handleDisableMfa()}>Tắt 2FA</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
              </AlertDialog>}

              {recoveryCodes && (
                <div className="rounded-2xl border border-warning-foreground/30 bg-warning p-4 text-sm text-warning-foreground">
                  <p className="font-semibold">{tSec("recoveryWarning")}</p>
                  <ul className="font-code mt-2 grid grid-cols-2 gap-2 text-xs">
                    {recoveryCodes.map((c) => (
                      <li
                        key={c}
                        className="rounded-lg bg-card px-2.5 py-1 text-foreground"
                      >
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
      <Card elevation="glass" className="rounded-3xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">
            {tSec("sessionsTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={busyAction}
            onClick={() => void handleSignOutAll()}
            className="gap-2 rounded-full"
          >
            <LogOut className="size-4" aria-hidden="true" />
            <span>{tSec("signOutAll")}</span>
          </Button>

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                type="button"
                variant="destructive"
                disabled={busyAction}
                className="gap-2 rounded-full"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                <span>{tSec("deleteAccount")}</span>
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{tSec("confirmDeleteTitle")}</AlertDialogTitle>
                <AlertDialogDescription>
                  {tSec("confirmDeleteDesc")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => void handleDeleteAccount()}
                >
                  {tSec("deleteForever")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardContent>
      </Card>
    </div>
  );
}
