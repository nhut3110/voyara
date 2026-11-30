import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getOrBootstrapProfile } from "@/server/auth/profile";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { SecuritySettingsClient } from "@/app/account/security/security-client";

export const metadata: Metadata = {
  ...PRIVATE_ROUTE_METADATA,
  title: "Tài khoản & bảo mật",
};

export default async function AccountSecurityPage() {
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect("/sign-in?next=/account/security");
  }

  const profile = (session.mfaRequired && session.aal !== "aal2") || session.recoveryScoped || session.recoveryInProgress
    ? { display_name: "Thành viên Voyara" }
    : await getOrBootstrapProfile({
    accessToken: session.accessToken,
    fallbackDisplayName: "Thành viên Voyara",
  });

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <VoyaraLogo href="/spaces" size="sm" />
          <Link
            href="/spaces"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            <span>Về danh sách chuyến đi</span>
          </Link>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-8 sm:px-6"
      >
        <div>
          <h1 className="text-[1.75rem] leading-9 font-semibold text-foreground">
            Tài khoản &amp; bảo mật
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Quản lý tên hiển thị, phiên đăng nhập, xác thực hai lớp (TOTP) và quyền dữ liệu cá nhân.
          </p>
        </div>

        <SecuritySettingsClient
          initialDisplayName={profile.display_name}
          mfaRequired={session.mfaRequired}
          currentAal={session.aal}
          isRecentReauth={session.isRecentReauth}
        />
      </main>
    </div>
  );
}
