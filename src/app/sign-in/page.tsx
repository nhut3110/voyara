import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { sanitizeInternalReturnPath } from "@/server/auth/providers/google";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { SignInCardClient } from "@/app/sign-in/sign-in-client";
import { Reveal } from "@/components/motion/reveal";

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
      className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-5 py-12"
    >
      <Reveal className="space-y-8">
        <div
          data-reveal
          className="flex flex-col items-center gap-4 text-center"
        >
          <VoyaraLogo href="/" size="lg" showWordmark={false} />
          <h1 className="text-[1.75rem] leading-9 font-semibold text-foreground">
            Chuyến đi tiếp theo
            <br />
            bắt đầu từ đây.
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Đăng nhập để mang cuốn sổ của bạn đi mọi nơi.
          </p>
        </div>

        <div data-reveal>
          <SignInCardClient
            nextPath={sp.next ?? "/spaces"}
            errorCode={sp.error ?? null}
            sessionExpired={sp.expired === "1"}
          />
        </div>
      </Reveal>
    </main>
  );
}
