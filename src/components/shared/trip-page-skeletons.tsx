import { Skeleton } from "@/components/ui/skeleton";

export function TripsPageSkeleton() {
  return <div role="status" aria-label="Loading trips" aria-busy="true" className="bg-background">
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
      <div className="flex items-center justify-between gap-6"><Skeleton className="h-8 w-44 bg-border sm:w-60" /><Skeleton className="h-11 w-28 rounded-xl bg-border" /></div>
      <div className="flex justify-between"><Skeleton className="h-4 w-32" /><Skeleton className="h-4 w-10" /></div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map(i => <div key={i} aria-hidden="true" className="h-80 overflow-hidden rounded-2xl border border-border bg-card">
        <Skeleton className="h-20 w-full rounded-none bg-border" />
        <div className="flex h-60 flex-col gap-4 p-4">
          <div className="space-y-2"><Skeleton className="h-5 w-3/4 bg-border" /><Skeleton className="h-5 w-1/2" /></div>
          <div className="flex gap-2"><Skeleton className="size-4 rounded" /><Skeleton className="h-4 w-36" /></div>
          <div className="flex gap-2"><Skeleton className="size-4 rounded" /><Skeleton className="h-4 w-28" /></div>
          <Skeleton className="h-7 w-40 bg-border" />
          <div className="mt-auto space-y-2 border-t border-border pt-3"><Skeleton className="h-3 w-full rounded-full" /><Skeleton className="h-3 w-24" /></div>
        </div>
      </div>)}</div>
    </div>
  </div>;
}

export function NewTripPageSkeleton() {
  return <div role="status" aria-label="Loading trip form" aria-busy="true" className="bg-background">
    <div className="mx-auto max-w-4xl space-y-6 px-4 pt-6 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:px-8 sm:pt-10 md:pb-10">
      <Skeleton className="h-8 w-48 bg-border" />
      <div aria-hidden="true" className="flex gap-4">{[0, 1, 2].map(i => <div key={i} className="flex min-w-0 flex-1 items-center gap-2"><Skeleton className="size-8 shrink-0 rounded-full bg-border" /><Skeleton className="h-3 min-w-0 flex-1 sm:max-w-24" /></div>)}</div>
      <Skeleton className="h-7 w-3/4 max-w-80 bg-border" />
      {[0, 1, 2].map(i => <div key={i} className="space-y-2"><Skeleton className="h-4 w-28" /><div aria-hidden="true" className="flex h-12 items-center justify-between rounded-xl border border-border bg-card px-4"><Skeleton className="h-4 w-2/5" />{i > 0 && <Skeleton className="size-4 rounded" />}</div></div>)}
      <div className="space-y-3"><Skeleton className="h-4 w-36" /><div aria-hidden="true" className="flex h-16 items-center gap-4 rounded-xl border border-border bg-card px-4"><Skeleton className="size-5 rounded" /><Skeleton className="h-5 flex-1" /><Skeleton className="h-5 flex-1" /></div><div className="grid grid-cols-4 gap-2">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-10 rounded-lg" />)}</div></div>
      <Skeleton className="h-12 w-full rounded-xl" />
      <div aria-hidden="true" className="fixed inset-x-0 bottom-0 z-30 flex justify-between gap-8 border-t border-border bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:static md:px-0 md:pt-5 md:pb-0"><Skeleton className="h-12 w-24 rounded-xl" /><Skeleton className="h-12 w-36 rounded-xl bg-border" /></div>
    </div>
  </div>;
}
