import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { requireSuperAdminIdentity } from "@/server/admin/access";
import { AppError } from "@/server/http/api-response";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { AdminDashboard } from "./dashboard";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  ...PRIVATE_ROUTE_METADATA,
  title: "Quản trị Voyara",
};
export default async function AdminPage() {
  try {
    const s = await requireAuthenticatedSession();
    await requireSuperAdminIdentity(s);
  } catch (e) {
    if (e instanceof AppError && e.status === 401)
      redirect("/sign-in?next=/admin");
    if (e instanceof AppError && e.code === "MFA_CHALLENGE_REQUIRED")
      redirect("/account/security");
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }
  // Always start behind PIN on entry; no admin metrics or unlock grant in RSC payload.
  return <AdminDashboard />;
}
