"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";

export function SpaceTrash({ spaces }: { spaces: Array<{ id: string; name: string; restore_until: string }> }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  if (!spaces.length) return null;
  const restore = async (id: string) => {
    if (busy) return;
    setBusy(id);
    try {
      await apiFetch(`/api/v1/spaces/${encodeURIComponent(id)}/restore`, { method: "POST" });
      toast.success("Đã khôi phục chuyến đi.");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Không thể khôi phục chuyến đi.");
    } finally { setBusy(null); }
  };
  return <section aria-labelledby="space-trash-title" className="space-y-3">
    <h2 id="space-trash-title" className="text-xl font-semibold">Đã xóa gần đây</h2>
    <p className="text-sm text-muted-foreground">Khôi phục trong 30 ngày khi còn suất sở hữu chuyến đi.</p>
    {spaces.map(space => <div key={space.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4">
      <div><h3 className="font-medium">{space.name}</h3><p className="text-sm text-muted-foreground">Khôi phục trước {new Date(space.restore_until).toLocaleDateString("vi-VN")}</p></div>
      <Button variant="outline" disabled={busy !== null} onClick={() => void restore(space.id)}>{busy === space.id ? "Đang khôi phục…" : "Khôi phục"}</Button>
    </div>)}
  </section>;
}
