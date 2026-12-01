"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, ClientApiError } from "@/lib/api-client";
import { useAppLocale } from "@/i18n/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

export function PinSettings({ configured, recentReauth }: { configured: boolean; recentReauth: boolean }) {
  const en = useAppLocale() === "en";
  const router = useRouter();
  const [pin, setPin] = React.useState("");
  const [repeat, setRepeat] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [proofConsumed, setProofConsumed] = React.useState(false);
  const needsReauth = proofConsumed || (configured && !recentReauth);
  async function reauth() {
    setBusy(true);
    try {
      const result = await apiFetch<{ authorize_url: string }>("/api/v1/auth/reauth", { method: "POST", body: { return_path: "/account/security#confirmation-pin" } });
      window.location.assign(result.authorize_url);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Không thể xác thực Google."); setBusy(false); }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!/^[0-9]{6}$/.test(pin) || pin !== repeat) return;
    setBusy(true);
    try {
      await apiFetch("/api/v1/account/pin", { method: "PUT", body: { pin } });
      setPin(""); setRepeat(""); setProofConsumed(true);
      toast.success(en ? "PIN saved." : "Đã lưu mã PIN."); router.refresh();
    } catch (error) {
      if (error instanceof ClientApiError && error.code === "REAUTH_REQUIRED") setProofConsumed(true);
      toast.error(error instanceof Error ? error.message : "Không thể lưu PIN.");
    } finally { setBusy(false); }
  }
  return <Card id="confirmation-pin" elevation="glass" className="scroll-mt-24 rounded-3xl">
    <CardHeader className="pb-3"><div className="flex items-center justify-between gap-2"><CardTitle className="flex items-center gap-2 text-base"><LockKeyhole className="size-4" aria-hidden="true" />{en ? "Confirmation PIN" : "PIN xác nhận"}</CardTitle><Badge variant={configured ? "default" : "secondary"}>{configured ? (en ? "Enabled" : "Đã thiết lập") : (en ? "Not set" : "Chưa thiết lập")}</Badge></div><CardDescription>{en ? "Your own 6-digit code for sensitive actions." : "Mã 6 số do bạn đặt để xác nhận thao tác quan trọng."}</CardDescription></CardHeader>
    <CardContent>{needsReauth ? <div className="flex flex-col items-start gap-3"><p className="text-sm text-muted-foreground">{en ? "Verify with Google to change or reset your PIN." : "Xác thực lại Google để đổi hoặc đặt lại PIN."}</p><Button disabled={busy} onClick={() => void reauth()}>{en ? "Verify with Google" : "Xác thực Google"}</Button></div>
    : <form onSubmit={(event) => void save(event)} className="flex max-w-md flex-col gap-4">
      <div className="flex flex-col gap-1.5"><Label htmlFor="new-pin">{en ? "New PIN" : "PIN mới"}</Label><Input id="new-pin" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} className="tracking-[0.4em]" /></div>
      <div className="flex flex-col gap-1.5"><Label htmlFor="repeat-pin">{en ? "Repeat PIN" : "Nhập lại PIN"}</Label><Input id="repeat-pin" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={repeat} onChange={(event) => setRepeat(event.target.value.replace(/\D/g, ""))} className="tracking-[0.4em]" aria-invalid={repeat.length === 6 && repeat !== pin} />{repeat.length === 6 && repeat !== pin && <p className="text-sm text-destructive">{en ? "PINs do not match." : "Hai mã PIN chưa khớp."}</p>}</div>
      <Button type="submit" className="w-full sm:w-fit" disabled={busy || !/^[0-9]{6}$/.test(pin) || pin !== repeat}>{busy ? (en ? "Saving…" : "Đang lưu…") : (en ? "Save PIN" : "Lưu PIN")}</Button>
    </form>}</CardContent>
  </Card>;
}
