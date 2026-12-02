import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getOrBootstrapProfile } from "@/server/auth/profile";
import { SUPER_ADMIN } from "@/server/admin/identity";
import { TripsHeader } from "@/components/shared/trips-header";

/** Shared shell persists across /spaces and /spaces/new client navigation. */
export default async function SpacesLayout({ children }: { children: React.ReactNode }) {
  const session = await getOptionalAuthenticatedSession();
  // The page handles its own redirect, including the correct return URL.
  if (!session || (session.mfaRequired && session.aal !== "aal2")) return children;
  const profile = await getOrBootstrapProfile({
    accessToken: session.accessToken,
    userId: session.userId,
    fallbackDisplayName: "Thành viên Voyara",
  });
  return <div className="min-h-dvh bg-background"><TripsHeader displayName={profile.display_name} showAdmin={session.userId === SUPER_ADMIN.userId} />{children}</div>;
}
