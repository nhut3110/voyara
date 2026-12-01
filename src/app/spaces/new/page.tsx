import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { WizardShellClient } from "@/app/spaces/new/wizard-shell-client";
import { resolveServerLocale } from "@/i18n/request";

export const metadata: Metadata = {
  ...PRIVATE_ROUTE_METADATA,
  title: "Tạo chuyến đi mới",
};

export default async function CreateSpacePage() {
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect("/sign-in?next=/spaces/new");
  }

  if (session.mfaRequired && session.aal !== "aal2") {
    redirect("/account/security?challenge=required");
  }

  const locale = await resolveServerLocale();
  const isEn = locale === "en";

  return (
      <main
        id="main-content"
        className="mx-auto flex max-w-4xl flex-col gap-5 px-4 py-6 sm:px-8 sm:py-10"
      >
        <h1 className="text-2xl leading-8 font-bold tracking-tight text-foreground">
          {isEn ? "New trip" : "Chuyến đi mới"}
        </h1>

        <WizardShellClient userId={session.userId} />
      </main>
  );
}
