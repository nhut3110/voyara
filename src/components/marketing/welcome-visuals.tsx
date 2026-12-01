import Image from "next/image";
import { ArrowDown, ArrowLeft, ArrowRightLeft, Check, CheckCheck, ChevronRight, Globe2, Link2, MapPin, MoreHorizontal, Plane, Plus, QrCode, Sparkles, Users } from "lucide-react";
import { CategoryIcon } from "@/components/shared/category-icon";
import type { WelcomeCopy } from "./welcome-copy";

function ExpensePreview({ expense }: { expense: WelcomeCopy["expenses"][number] }) {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl border border-border/70 bg-card p-3 shadow-card sm:p-4">
      <CategoryIcon categorySlug={expense.slug} size="md" className="shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-xs sm:text-sm font-semibold text-foreground">{expense.title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{expense.payer}</p>
      </div>
      <div className="shrink-0 text-right tabular-nums">
        <p className="text-xs font-semibold text-foreground sm:text-sm">{expense.amount}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{expense.home}</p>
      </div>
    </div>
  );
}

export function JourneyPreview({ c }: { c: WelcomeCopy }) {
  return (
    <figure className="relative isolate mx-auto w-full max-w-[500px] pt-4 pb-2 sm:pt-6" aria-label={c.illustration}>
      <Image src="/illustrations/journey.svg" alt="" width={720} height={640} preload className="absolute inset-0 size-full object-contain" />
      <div className="relative ml-auto w-[76%] max-w-[290px] rounded-[32px] border-[6px] border-card bg-card p-3 shadow-overlay sm:p-4">
        <div aria-hidden="true" className="mx-auto mb-4 h-1.5 w-14 rounded-full bg-border" />
        <div className="flex items-center justify-between text-muted-foreground" aria-hidden="true"><ArrowLeft className="size-4" /><MoreHorizontal className="size-5" /></div>
        <div className="mt-4 flex items-center gap-2 text-primary"><MapPin className="size-4 shrink-0" aria-hidden="true" /><p className="text-sm font-semibold">{c.trip}</p></div>
        <p className="mt-1 text-xs text-muted-foreground">{c.dates}</p>
        <div className="mt-4 rounded-2xl bg-secondary/70 p-3 sm:p-4">
          <p className="text-xs text-muted-foreground">{c.spent}</p>
          <p className="mt-1 text-[26px] leading-tight font-semibold tracking-tight tabular-nums">{c.numbers.spent}<span className="ml-1 text-xs font-medium tracking-normal text-muted-foreground">VND</span></p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-primary/15" aria-hidden="true"><div className="h-full w-[33.6%] rounded-full bg-primary" /></div>
          <div className="mt-2 flex justify-between gap-2 text-xs text-muted-foreground"><span>{c.budget}</span><span className="tabular-nums">{c.numbers.budget} VND</span></div>
        </div>
        <div className="mt-5 flex items-center justify-between"><p className="text-xs font-semibold">{c.today}</p><span className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden="true"><Plus className="size-3.5" /></span></div>
        <div className="mt-2 divide-y divide-border/70">
          {c.expenses.slice(0, 2).map((expense) => <div key={expense.slug} className="flex items-center gap-2 py-3"><CategoryIcon categorySlug={expense.slug} size="sm" /><div className="min-w-0 flex-1"><p className="text-xs font-medium">{expense.title}</p><p className="mt-0.5 text-xs tabular-nums text-muted-foreground">{expense.amount}</p></div></div>)}
        </div>
      </div>
      <div className="relative mt-4 mr-2 ml-auto flex w-fit items-center gap-2 rounded-2xl border border-border bg-card px-4 py-3 shadow-float"><span className="flex size-8 items-center justify-center rounded-full bg-success text-success-foreground"><CheckCheck className="size-4" aria-hidden="true" /></span><div><p className="text-xs text-muted-foreground">{c.remaining}</p><p className="text-sm font-semibold tabular-nums">{c.numbers.remaining} VND</p></div></div>
    </figure>
  );
}

export function QuickLogIllustration({ c }: { c: WelcomeCopy }) {
  return (
    <figure className="relative mx-auto w-full max-w-[520px] pt-2 pb-28 sm:pb-32" aria-label={c.illustration}>
      <Image src="/illustrations/travel-essentials.svg" alt="" width={600} height={400} className="absolute inset-x-0 bottom-0 w-full" loading="lazy" />
      <div className="relative z-10 space-y-3">
        {c.expenses.map((expense, i) => <div data-art-item key={expense.slug} className={i === 1 ? "mr-3 ml-2 sm:mr-10 sm:ml-5" : i === 2 ? "mr-6 ml-4 sm:mr-16 sm:ml-8" : ""}><ExpensePreview expense={expense} /></div>)}
      </div>
    </figure>
  );
}

const CHART_SEGMENTS = [
  { slug: "hotels", pct: 45, color: "var(--chart-1)", dash: "135.72 301.59", offset: 0 },
  { slug: "restaurants", pct: 30, color: "var(--chart-3)", dash: "90.48 301.59", offset: -135.72 },
  { slug: "metro", pct: 15, color: "var(--chart-2)", dash: "45.24 301.59", offset: -226.2 },
  { slug: "attractions", pct: 10, color: "var(--chart-6)", dash: "30.16 301.59", offset: -271.44 },
] as const;

export function BudgetIllustration({ c }: { c: WelcomeCopy }) {
  return (
    <figure className="relative mx-auto w-full max-w-[400px]" aria-label={c.illustration}>
      <div aria-hidden="true" className="absolute -inset-x-4 top-8 bottom-8 rotate-[-5deg] rounded-[48px] bg-accent sm:-inset-x-8" />
      <div className="relative rounded-3xl border border-border bg-card p-5 shadow-float sm:p-6">
        <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">{c.chartTitle}</p></div>
        <div className="relative mx-auto my-5 size-48">
          <svg viewBox="0 0 128 128" className="size-full -rotate-90" aria-hidden="true">
            {CHART_SEGMENTS.map(s => <circle key={s.slug} cx="64" cy="64" r="48" fill="none" stroke={s.color} strokeWidth="17" strokeDasharray={s.dash} strokeDashoffset={s.offset} />)}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center"><span className="max-w-28 text-xs leading-tight text-muted-foreground">{c.chartNote}</span><span className="mt-1 text-lg font-semibold tabular-nums">{c.numbers.spent}</span><span className="text-xs text-muted-foreground">VND</span></div>
        </div>
        <div className="space-y-4">{CHART_SEGMENTS.map((s, i) => <div data-art-item key={s.slug} className="flex items-center gap-3"><CategoryIcon categorySlug={s.slug} size="sm" /><div className="min-w-0 flex-1"><div className="mb-1.5 flex justify-between gap-2 text-xs"><span className="font-medium">{c.categories[i]}</span><span className="tabular-nums text-muted-foreground">{s.pct}%</span></div><div className="h-1.5 rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full" style={{ width: `${s.pct}%`, backgroundColor: s.color }} /></div></div><span className="min-w-20 text-right text-xs font-medium tabular-nums">{c.chartValues[i]}<span className="block font-normal text-muted-foreground">VND</span></span></div>)}</div>
      </div>
    </figure>
  );
}

export function GroupIllustration({ c }: { c: WelcomeCopy }) {
  return (
    <figure className="relative mx-auto w-full max-w-[500px]" aria-label={c.illustration}>
      <Image src="/illustrations/travel-friends.svg" alt="" width={600} height={390} className="relative z-10 mx-auto -mb-10 w-[94%]" loading="lazy" />
      <div className="relative rounded-3xl border border-border bg-card p-5 pt-8 shadow-float sm:p-6 sm:pt-8">
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-semibold">{c.groupTitle}</p><span className="flex items-center gap-1.5 text-xs text-success-foreground"><span className="size-1.5 rounded-full bg-success-foreground" />{c.groupLive}</span></div>
        <div className="mt-4 flex gap-2">{["Minh", "Lan", "Alex"].map((name, i) => <div data-art-item key={name} className="flex flex-1 flex-col items-center rounded-2xl bg-secondary/60 px-2 py-3"><span className="mb-2 flex size-9 items-center justify-center rounded-full bg-card text-xs font-semibold text-primary">{name.slice(0, 1)}</span><p className="text-sm font-medium">{name}</p><p className="mt-0.5 text-center text-xs text-muted-foreground">{c.groupRole[i]}</p></div>)}</div>
        <div className="mt-4 flex items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground"><CheckCheck className="size-4 shrink-0 text-primary" aria-hidden="true" /><span className="flex-1">{c.groupNote}</span><Link2 className="size-4" aria-hidden="true" /><QrCode className="size-4" aria-hidden="true" /></div>
      </div>
    </figure>
  );
}

export function CurrencyIllustration({ c }: { c: WelcomeCopy }) {
  return (
    <figure className="relative mx-auto w-full max-w-[500px]" aria-label={c.illustration}>
      <Image src="/illustrations/world-currencies.svg" alt="" width={600} height={400} className="mx-auto -mb-16 w-full" loading="lazy" />
      <div className="relative rounded-3xl border border-border bg-card p-5 shadow-float sm:p-6">
        <div className="flex items-center gap-2 text-sm font-medium"><Globe2 className="size-4 text-primary" aria-hidden="true" />{c.fxTitle}</div>
        <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3"><div><p className="text-xs text-muted-foreground">{c.fxLocal}</p><p className="mt-1 text-xl font-semibold tabular-nums sm:text-2xl">500 <span className="text-xs font-medium text-muted-foreground">CNY</span></p></div><ArrowRightLeft className="size-5 text-primary" aria-hidden="true" /><div className="text-right"><p className="text-xs text-muted-foreground">{c.fxHome}</p><p className="mt-1 text-xl font-semibold tabular-nums sm:text-2xl">{c.numbers.homePayment}</p><p className="text-xs text-muted-foreground">VND</p></div></div>
        <div className="mt-4 rounded-xl bg-accent px-3 py-2.5 text-accent-foreground"><p className="text-sm font-medium tabular-nums">{c.fxRate}</p><p className="mt-0.5 text-xs">{c.fxNote}</p></div>
      </div>
    </figure>
  );
}

export function AssistantIllustration({ c }: { c: WelcomeCopy }) {
  return (
    <figure className="relative mx-auto w-full max-w-[460px]" aria-label={c.illustration}>
      <div aria-hidden="true" className="absolute -inset-x-4 -inset-y-6 rotate-3 rounded-[48px] bg-info/60" />
      <div className="relative rounded-3xl border border-border bg-card p-5 shadow-float sm:p-6">
        <div className="mb-6 flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-2xl bg-accent text-accent-foreground"><Sparkles className="size-5" aria-hidden="true" /></span><span className="flex-1 text-sm font-semibold">Voyara</span></div>
        <div className="ml-8 rounded-2xl rounded-tr-sm bg-primary px-4 py-3 text-sm leading-relaxed text-primary-foreground">{c.aiPrompt}</div>
        <div className="mt-5 flex items-center gap-2 text-xs text-muted-foreground"><Check className="size-3.5 text-success-foreground" aria-hidden="true" />{c.aiTool}<ChevronRight className="ml-auto size-3.5" aria-hidden="true" /></div>
        <div className="mt-3 rounded-2xl border border-border p-4"><div className="flex items-center gap-2 text-xs font-medium text-success-foreground"><CheckCheck className="size-4" aria-hidden="true" />{c.aiDone}</div><div className="mt-4 flex items-center gap-3"><CategoryIcon categorySlug="restaurants" size="md" /><div><p className="text-sm font-semibold">{c.aiTitle}</p><p className="mt-1 text-xs tabular-nums text-muted-foreground">{c.aiNote}</p></div></div></div>
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{c.aiReply}</p>
        <div aria-hidden="true" className="mt-6 flex items-center justify-between rounded-full border border-border bg-background px-4 py-3"><span className="h-1.5 w-28 rounded-full bg-border" /><span className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground"><ArrowDown className="size-3.5 rotate-180" /></span></div>
      </div>
    </figure>
  );
}

export function JourneyMarks() {
  return <div className="flex items-center justify-center gap-5 text-primary/60" aria-hidden="true"><MapPin className="size-5" /><span className="w-12 border-t border-dashed border-primary/30" /><Plane className="size-5 -rotate-12" /><span className="w-12 border-t border-dashed border-primary/30" /><Users className="size-5" /></div>;
}
