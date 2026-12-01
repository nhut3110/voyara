"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, Trash2 } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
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
    <Collapsible>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" className="group -ml-2 min-h-11 gap-2 rounded-lg px-2 text-muted-foreground">
          <Trash2 className="size-4" aria-hidden="true" />
          <span>{isEn ? "Recently deleted" : "Đã xóa gần đây"}</span>
          <span className="text-xs tabular-nums">({spaces.length})</span>
          <ChevronDown className="ml-1 size-4 transition-transform group-data-[state=open]:rotate-180" aria-hidden="true" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-3">
      <section aria-label={isEn ? "Recently deleted" : "Đã xóa gần đây"} className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      {spaces.map((space) => (
        <div
          key={space.id}
          className="flex flex-wrap items-center justify-between gap-3 p-4"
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
            className="min-h-11 rounded-lg"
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
      </CollapsibleContent>
    </Collapsible>
  );
}
