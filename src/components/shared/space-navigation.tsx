"use client";
import {AssistantHistorySkeleton} from "@/components/shared/assistant-history-skeleton";

import * as React from "react";
import { usePathname } from "next/navigation";
import { SpaceSections } from "@/components/shared/space-sections";
import { Skeleton } from "@/components/ui/skeleton";

const SpaceNavigationContext = React.createContext<{
  pendingHref: string | null;
  navigate: (href: string) => void;
}>({ pendingHref: null, navigate: () => {} });

/** The shell remains mounted while route contents are replaced. */
export function SpaceNavigationProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [pending, setPending] = React.useState<{ href: string; from: string } | null>(null);
  // Discard an optimistic destination once navigation commits. Keeping it would
  // revive a stale loading state if browser Back later returns to `from`.
  if (pending && pending.from !== pathname) setPending(null);
  const pendingHref = pending && pending.from === pathname ? pending.href : null;
  React.useEffect(() => {
    if (!pendingHref) return;
    const timeout = window.setTimeout(() => setPending(null), 15_000);
    return () => window.clearTimeout(timeout);
  }, [pendingHref]);
  const navigate = React.useCallback((href: string) => {
    if (href !== pathname) setPending({ href, from: pathname });
    else setPending(null);
  }, [pathname]);
  return <SpaceNavigationContext.Provider value={{ pendingHref, navigate }}>{children}</SpaceNavigationContext.Provider>;
}

export function useSpaceNavigation() {
  const pathname = usePathname();
  const { pendingHref, navigate } = React.useContext(SpaceNavigationContext);
  return { pathname, activePath: pendingHref ?? pathname, pendingHref, navigate };
}

export function SpaceRouteContent({ children, userId, spaceId }: { children: React.ReactNode; userId: string; spaceId: string }) {
  const { pathname, pendingHref } = useSpaceNavigation();
  const base = `/s/${encodeURIComponent(spaceId)}/`;
  const part = pathname.startsWith(base) ? pathname.slice(base.length) : "";
  if (part === "expenses/new") return <SpaceSections userId={userId} spaceId={spaceId} section="expense-new" />;
  const expenseMatch = part.match(/^expenses\/([0-9a-f-]{36})$/i);
  if (expenseMatch) return <SpaceSections userId={userId} spaceId={spaceId} section="expense-detail" expenseId={expenseMatch[1]} />;
  if (["overview", "expenses", "analytics", "assistant", "settings"].includes(part)) {
    return <SpaceSections userId={userId} spaceId={spaceId} section={part as "overview" | "expenses" | "analytics" | "assistant" | "settings"} />;
  }
  return pendingHref ? <SpaceContentSkeleton kind={pendingHref.split("/").pop()} /> : children;
}

type Section = "overview" | "expenses" | "analytics" | "assistant" | "settings";
export function SpaceContentSkeleton({ kind }: { kind?: string }) {
  const section: Section = (["overview", "expenses", "analytics", "assistant", "settings"] as string[]).includes(kind ?? "") ? kind as Section : "overview";
  if(section==="assistant")return <div role="status" aria-label="Đang tải trợ lý / Loading assistant" className="mx-auto flex h-[calc(100dvh-12rem-env(safe-area-inset-bottom,0px))] min-h-[24rem] max-w-3xl flex-col gap-3 lg:h-[calc(100dvh-8rem)]"><div className="flex items-center gap-3" aria-hidden="true"><Skeleton className="size-10 rounded-2xl"/><div className="space-y-2"><Skeleton className="h-4 w-32"/><Skeleton className="h-3 w-44"/></div><Skeleton className="ml-auto size-11 rounded-full"/></div><div className="min-h-0 flex-1"><AssistantHistorySkeleton announce={false}/></div><Skeleton className="h-14 shrink-0 rounded-3xl" aria-hidden="true"/></div>;
  return <div role="status" aria-label="Loading section / Đang tải nội dung" aria-busy="true" className="mx-auto w-full max-w-4xl space-y-5">
    {section === "overview" ? <>
      <Skeleton className="h-8 w-3/5 max-w-80 rounded-lg bg-border" />
      <div className="h-52 rounded-2xl border border-border bg-card p-5"><Skeleton className="h-4 w-32" /><Skeleton className="mt-5 h-10 w-48 bg-border" /><Skeleton className="mt-8 h-3 w-full rounded-full" /></div>
      <Skeleton className="h-5 w-40 bg-border" />
      {[0,1,2].map(i => <Skeleton key={i} className="h-16 rounded-xl" />)}
    </> : section === "expenses" ? <>
      <div className="flex items-center justify-between gap-3"><Skeleton className="h-7 w-32 rounded-lg bg-border" /><div className="flex items-center gap-2"><Skeleton className="size-8 rounded-full" /><Skeleton className="h-10 w-24 rounded-xl" /></div></div>
      <div className="flex gap-2"><Skeleton className="h-12 flex-1 rounded-xl" /><Skeleton className="h-12 w-20 rounded-xl" /></div>
      <Skeleton className="h-4 w-28" />
      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">{[0,1,2,3,4].map(i => <div key={i} className="flex items-center gap-3 p-3"><Skeleton className="size-10 rounded-full bg-border" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-3/5" /><Skeleton className="h-3 w-2/5" /></div><Skeleton className="h-5 w-20" /></div>)}</div>
    </> : section === "analytics" ? <>
      <Skeleton className="h-7 w-36 bg-border" />
      <div className="flex justify-between gap-3"><Skeleton className="h-11 w-40 rounded-full" /><Skeleton className="h-11 w-20 rounded-full" /></div>
      <Skeleton className="h-20 rounded-3xl" /><Skeleton className="h-14 rounded-full" />
      <div className="space-y-5 rounded-3xl border border-border p-4"><Skeleton className="h-6 w-36" /><div className="mx-auto flex h-64 items-center justify-center"><Skeleton className="size-44 rounded-full border-[30px] border-border bg-transparent" /></div>{[0,1,2].map(i => <div key={i} className="flex items-center gap-3"><Skeleton className="size-9 rounded-full" /><div className="flex-1 space-y-3"><Skeleton className="h-4 w-full" /><Skeleton className="h-1.5 w-full rounded-full" /></div></div>)}</div>
      <Skeleton className="h-72 rounded-3xl" />
    </> : <><Skeleton className="h-7 w-32 bg-border" />{[0,1,2].map(i => <div key={i} className="space-y-3 rounded-2xl border border-border bg-card p-4"><Skeleton className="h-5 w-36" /><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>)}</>}
  </div>;
}
