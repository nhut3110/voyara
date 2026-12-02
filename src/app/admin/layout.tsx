import { TripsHeader } from "@/components/shared/trips-header";
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-background">
      <TripsHeader displayName="Quản trị" />
      {children}
    </div>
  );
}
