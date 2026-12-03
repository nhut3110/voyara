import { Skeleton } from "@/components/ui/skeleton";
export function AssistantHistorySkeleton({
  announce = true,
}: {
  announce?: boolean;
}) {
  return (
    <div
      role={announce ? "status" : undefined}
      aria-label={
        announce ? "Đang tải hội thoại / Loading conversation" : undefined
      }
      aria-hidden={!announce || undefined}
      className="flex flex-col gap-6 py-5"
    >
      <div
        className="ml-auto w-3/4 space-y-2 rounded-2xl bg-muted/40 p-4"
        aria-hidden="true"
      >
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-3/5" />
      </div>
      <div className="flex gap-3" aria-hidden="true">
        <Skeleton className="size-8 shrink-0 rounded-xl" />
        <div className="flex-1 space-y-3 pt-1">
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      </div>
    </div>
  );
}
