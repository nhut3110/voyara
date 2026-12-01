import { getConfirmationPinStatus } from "@/server/auth/confirmation-pin";
import { PinSettings } from "./pin-settings";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getOrBootstrapProfile } from "@/server/auth/profile";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import {
  LocaleSwitcher,
  ThemeToggle,
} from "@/components/shared/theme-locale-controls";
import { SecuritySettingsClient } from "@/app/account/security/security-client";
import { getVerifiedTotpFactorId } from "@/server/auth/mfa";
import { getServerI18n } from "@/i18n/server";

export const metadata: Metadata = {
  ...PRIVATE_ROUTE_METADATA,
  title: "Tài khoản & bảo mật",
};

export default async function AccountSecurityPage() {
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect("/sign-in?next=/account/security");
  }

  const [profile, { t }, verifiedFactorId, pinStatus] = await Promise.all([
    (session.mfaRequired && session.aal !== "aal2") ||
    session.recoveryScoped ||
    session.recoveryInProgress
      ? Promise.resolve({ display_name: "Thành viên Voyara" })
      : getOrBootstrapProfile({
          accessToken: session.accessToken,
          fallbackDisplayName: "Thành viên Voyara",
        }),
    getServerI18n("security"),
    session.mfaRequired ? getVerifiedTotpFactorId(session) : Promise.resolve(null),
    getConfirmationPinStatus(session.userId),
  ]);

  return (
    <div className="min-h-dvh">
      <header className="pt-safe liquid-bar sticky top-0 z-20">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <VoyaraLogo href="/spaces" size="sm" />
          <div className="flex items-center gap-1">
            <LocaleSwitcher compact />
            <ThemeToggle />
            <Link
              href="/spaces"
              className="liquid-card ml-1 inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-xs sm:text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span>{t("backTrips")}</span>
            </Link>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-8"
      >
        <h1 className="text-xl leading-7 font-bold tracking-tight text-foreground sm:text-2xl sm:leading-8">
          {t("title")}
        </h1>

        {!session.recoveryScoped && !session.recoveryInProgress && (!session.mfaRequired || session.aal === "aal2") && <PinSettings configured={pinStatus.configured} recentReauth={session.isRecentReauth} />}

        <SecuritySettingsClient
          initialDisplayName={profile.display_name}
          mfaRequired={session.mfaRequired}
          currentAal={session.aal}
          verifiedFactorId={verifiedFactorId}
        />
      </main>
    </div>
  );
}
