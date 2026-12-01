"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAppLocale } from "@/i18n/client";
import { apiFetch } from "@/lib/api-client";

export function SpaceTrash({
  spaces,
}: {
  spaces: Array<{ id: string; name: string; restore_until: string }>;
}) {
  const router = useRouter();
  const locale = useAppLocale();
  const isEn = locale === "en";
  const [busy, setBusy] = React.useState<string | null>(null);
  if (!spaces.length) return null;

  const restore = async (id: string) => {
    if (busy) return;
    setBusy(id);
    try {
      await apiFetch(`/api/v1/spaces/${encodeURIComponent(id)}/restore`, {
        method: "POST",
      });
      toast.success(
        isEn ? "Trip restored." : "Đã khôi phục chuyến đi."
      );
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : isEn
            ? "Unable to restore trip."
            : "Không thể khôi phục chuyến đi."
      );
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="space-trash-title" className="space-y-3">
      <h2 id="space-trash-title" className="text-base font-semibold">
        {isEn ? "Recently deleted" : "Đã xóa gần đây"}
      </h2>
      {spaces.map((space) => (
        <div
          key={space.id}
          className="liquid-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4"
        >
          <div>
            <h3 className="font-medium text-foreground">{space.name}</h3>
            <p className="text-xs text-muted-foreground">
              {isEn ? "Restorable until " : "Khôi phục trước "}
              {new Date(space.restore_until).toLocaleDateString(
                isEn ? "en-US" : "vi-VN"
              )}
            </p>
          </div>
          <Button
            variant="outline"
            disabled={busy !== null}
            onClick={() => void restore(space.id)}
            className="rounded-full"
          >
            {busy === space.id
              ? isEn
                ? "Restoring…"
                : "Đang khôi phục…"
              : isEn
                ? "Restore"
                : "Khôi phục"}
          </Button>
        </div>
      ))}
    </section>
  );
}
