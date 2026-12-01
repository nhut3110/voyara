import { Skeleton } from "@/components/ui/skeleton";
export default function Loading() {
  return <div role="status" aria-label="Đang tải bảo mật tài khoản" className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-8"><span className="sr-only">Đang tải…</span><Skeleton className="h-8 w-56" />{[0, 1, 2].map((key) => <div key={key} aria-hidden="true" className="space-y-4 rounded-3xl border p-5"><Skeleton className="h-6 w-40" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /><Skeleton className="h-11 w-32" /></div>)}</div>;
}
