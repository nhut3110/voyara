import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { TripsListClient } from "@/app/spaces/trips-list-client";
export const metadata: Metadata = { ...PRIVATE_ROUTE_METADATA, title: "Chuyến đi của bạn" };
export default async function SpacesListPage() {
  const session = await getOptionalAuthenticatedSession();
  if (!session) redirect("/sign-in?next=/spaces");
  if (session.mfaRequired && session.aal !== "aal2") redirect("/account/security?challenge=required");
  return <TripsListClient userId={session.userId} />;
}
