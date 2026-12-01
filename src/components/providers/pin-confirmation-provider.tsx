"use client";
import * as React from "react";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { registerPinPrompt, type PinPromptRequest } from "@/lib/pin-prompt";
import { useAppLocale } from "@/i18n/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function PinConfirmationProvider() {
  const en = useAppLocale() === "en";
  const [request, setRequest] = React.useState<PinPromptRequest | null>(null);
  const [pin, setPin] = React.useState("");
  const pending = React.useRef<((value: string | null) => void) | null>(null);
  const finish = React.useCallback((value: string | null) => {
    const resolve = pending.current;
    pending.current = null;
    setPin(""); setRequest(null);
    resolve?.(value);
  }, []);
  React.useEffect(() => {
    const unregister = registerPinPrompt((next) => new Promise((resolve) => {
      // Never share one PIN between concurrent actions.
      if (pending.current) { resolve(null); return; }
      pending.current = resolve;
      setRequest(next); setPin("");
    }));
    return () => { unregister(); pending.current?.(null); pending.current = null; };
  }, []);
  React.useEffect(() => {
    const signal = request?.signal;
    const abort = () => finish(null);
    if (signal?.aborted) abort();
    signal?.addEventListener("abort", abort, { once: true });
    return () => signal?.removeEventListener("abort", abort);
  }, [request, finish]);
  return <Dialog open={!!request} onOpenChange={(open) => { if (!open) finish(null); }}>
    <DialogContent className="max-w-sm">
      <DialogHeader>
        <LockKeyhole className="mb-2 size-6 text-primary" aria-hidden="true" />
        <DialogTitle>{en ? "Confirm with PIN" : "Xác nhận bằng PIN"}</DialogTitle>
        <DialogDescription>{request?.setupRequired
          ? (en ? "Set up your 6-digit PIN in account security first." : "Thiết lập PIN 6 số trong Tài khoản & bảo mật trước.")
          : (en ? "Enter your 6-digit PIN for this action." : request?.message)}</DialogDescription>
      </DialogHeader>
      {request?.setupRequired ? <Button asChild><Link href="/account/security" prefetch onClick={() => finish(null)}>{en ? "Set up PIN" : "Thiết lập PIN"}</Link></Button>
      : <form onSubmit={(event) => { event.preventDefault(); if (/^[0-9]{6}$/.test(pin)) finish(pin); }} className="flex flex-col gap-4">
        <Input aria-label={en ? "6-digit PIN" : "PIN 6 số"} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, ""))} className="h-14 text-center text-xl tracking-[0.5em]" autoFocus />
        <Link href="/account/security" prefetch onClick={() => finish(null)} className="text-sm text-muted-foreground underline underline-offset-4">{en ? "Forgot PIN?" : "Quên PIN?"}</Link>
        <DialogFooter><Button type="button" variant="outline" onClick={() => finish(null)}>{en ? "Cancel" : "Hủy"}</Button><Button type="submit" disabled={pin.length !== 6}>{en ? "Confirm" : "Xác nhận"}</Button></DialogFooter>
      </form>}
    </DialogContent>
  </Dialog>;
}
