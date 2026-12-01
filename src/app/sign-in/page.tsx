import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { X } from "lucide-react";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { sanitizeInternalReturnPath } from "@/server/auth/providers/google";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import {
  LocaleSwitcher,
  ThemeToggle,
} from "@/components/shared/theme-locale-controls";
import { SignInCardClient } from "@/app/sign-in/sign-in-client";
import { Button } from "@/components/ui/button";
import { getServerI18n } from "@/i18n/server";

export const metadata: Metadata = {
  title: "Đăng nhập",
  description:
    "Đăng nhập vào Voyara bằng tài khoản Google để quản lý chi tiêu chuyến đi.",
};

export default async function SignInPage(props: {
  searchParams: Promise<{
    next?: string;
    error?: string;
    expired?: string;
    reauth?: string;
  }>;
}) {
  const [sp, session, { t }] = await Promise.all([
    props.searchParams,
    getOptionalAuthenticatedSession(),
    getServerI18n("auth"),
  ]);

  if (session && !sp.reauth) {
    if (session.mfaRequired && session.aal !== "aal2") {
      redirect("/account/security?challenge=required");
    }
    const safeNext = sanitizeInternalReturnPath(sp.next);
    redirect(safeNext);
  }

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="pt-safe border-b border-border/60">
        <div className="mx-auto flex min-h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:min-h-20 sm:px-6 lg:px-8">
          <VoyaraLogo href="/" size="md" className="[&_img]:rounded-xl dark:[&_img]:bg-foreground" />
          <Button asChild variant="ghost" size="icon" className="rounded-full text-muted-foreground">
            <Link href="/" aria-label={t("backHome")}><X className="size-5" aria-hidden="true" /></Link>
          </Button>
        </div>
      </header>

      <main id="main-content" className="mx-auto grid w-full max-w-6xl flex-1 content-start items-center gap-6 px-5 pt-8 pb-10 sm:px-8 sm:pt-12 lg:grid-cols-2 lg:gap-20 lg:pt-16 lg:pb-16">
        <div aria-hidden="true" className="mx-auto w-60 sm:w-72 lg:w-full lg:max-w-lg">
          <Image src="/illustrations/travel-friends.svg" alt="" width={600} height={390} preload className="h-auto w-full lg:hidden" />
          <Image src="/illustrations/journey.svg" alt="" width={720} height={640} className="hidden h-auto w-full lg:block" />
        </div>
        <section aria-labelledby="sign-in-title" className="mx-auto w-full max-w-sm text-center animate-fade-in">
          <h1 id="sign-in-title" className="text-[1.875rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">{t("title")}</h1>
          <div className="mt-7">
            <SignInCardClient
              nextPath={sp.next ?? "/spaces"}
              errorCode={sp.error ?? null}
              sessionExpired={sp.expired === "1"}
            />
          </div>
        </section>
      </main>
      <footer className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 pb-safe pt-3 sm:px-8">
        <Link href="/privacy" className="inline-flex min-h-12 items-center text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">{t("privacy")}</Link>
        <div className="flex items-center gap-1"><LocaleSwitcher /><ThemeToggle /></div>
      </footer>
    </div>
  );
}
