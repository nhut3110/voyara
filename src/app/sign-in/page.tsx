import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { sanitizeInternalReturnPath } from "@/server/auth/providers/google";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { SignInCardClient } from "@/app/sign-in/sign-in-client";

export const metadata: Metadata = {
  title: "Đăng nhập",
  description: "Đăng nhập vào Voyara bằng tài khoản Google để quản lý chi tiêu chuyến đi.",
};

export default async function SignInPage(props: {
  searchParams: Promise<{
    next?: string;
    error?: string;
    expired?: string;
    reauth?: string;
  }>;
}) {
  const sp = await props.searchParams;
  const session = await getOptionalAuthenticatedSession();

  if (session && !sp.reauth) {
    if (session.mfaRequired && session.aal !== "aal2") {
      redirect("/account/security?challenge=required");
    }
    const safeNext = sanitizeInternalReturnPath(sp.next);
    redirect(safeNext);
  }

  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-4 py-12"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <VoyaraLogo href="/" size="lg" showWordmark={false} />
        <h1 className="text-[1.75rem] leading-9 font-semibold text-foreground">
          Chào mừng đến với Voyara
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Sổ chi tiêu du lịch gọn nhẹ, rõ tỉ giá và chia sẻ an toàn cùng bạn đồng hành.
        </p>
      </div>

      <SignInCardClient
        nextPath={sp.next ?? "/spaces"}
        errorCode={sp.error ?? null}
        sessionExpired={sp.expired === "1"}
      />
    </main>
  );
}
