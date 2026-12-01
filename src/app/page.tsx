import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowRight, Check, Globe2, ReceiptText, ChartNoAxesCombined, Users, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { LocaleSwitcher, ThemeToggle } from "@/components/shared/theme-locale-controls";
import { Reveal } from "@/components/motion/reveal";
import { WelcomeMotion } from "@/components/marketing/welcome-motion";
import styles from "@/components/marketing/welcome.module.css";
import { WELCOME_COPY } from "@/components/marketing/welcome-copy";
import {
  AssistantIllustration,
  BudgetIllustration,
  CurrencyIllustration,
  GroupIllustration,
  JourneyMarks,
  JourneyPreview,
  QuickLogIllustration,
} from "@/components/marketing/welcome-visuals";
import { resolveServerLocale } from "@/i18n/request";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { cn } from "@/lib/utils";

export default async function HomePage() {
  const [session, locale] = await Promise.all([
    getOptionalAuthenticatedSession(),
    resolveServerLocale(),
  ]);
  const c = WELCOME_COPY[locale];
  const href = session ? "/spaces" : "/sign-in";
  const cta = session ? c.openTrips : c.start;
  const markerIcons = [ReceiptText, ChartNoAxesCombined, Users, Globe2, Sparkles];
  const illustrations = [
    <QuickLogIllustration key="quick-log" c={c} />,
    <BudgetIllustration key="budget" c={c} />,
    <GroupIllustration key="group" c={c} />,
    <CurrencyIllustration key="currency" c={c} />,
    <AssistantIllustration key="assistant" c={c} />,
  ];

  return (
    <div className="relative min-h-dvh bg-background">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/95 pt-safe backdrop-blur-md">
        <div className="mx-auto flex min-h-16 max-w-6xl sm:min-h-20 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <VoyaraLogo href="/" size="md" className="[&_img]:rounded-xl dark:[&_img]:bg-foreground" />
          <nav aria-label={c.footerNav} className="hidden items-center gap-8 text-sm font-medium text-muted-foreground md:flex">
            <a href="#features" className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">{c.nav}</a>
            <a href="#groups" className="inline-flex min-h-11 items-center transition-colors hover:text-foreground">{c.navGroup}</a>
          </nav>
          <Button asChild className="min-h-11 rounded-full px-5">
            <Link href={href}>{session ? c.openTrips : c.signIn}<ArrowRight aria-hidden="true" /></Link>
          </Button>
        </div>
      </header>

      <main id="main-content">
        <WelcomeMotion>
        <section aria-labelledby="welcome-title" className="mx-auto max-w-6xl px-4 pt-9 pb-12 sm:px-6 sm:pt-12 sm:pb-16 lg:px-8 lg:pt-14">
          <Reveal className="grid items-center gap-8 md:grid-cols-2 md:gap-6 lg:gap-12">
            <div className="relative z-10">
              <p data-reveal className="mb-5 flex items-center gap-2 text-xs font-semibold tracking-wide text-primary sm:text-sm"><span className="h-px w-6 shrink-0 bg-primary" aria-hidden="true" />{c.eyebrow}</p>
              <h1 data-reveal id="welcome-title" className="max-w-xl text-[clamp(2.25rem,9.8vw,3.5rem)] leading-[1.08] font-bold tracking-[-0.045em] text-balance md:text-[2.5rem] lg:text-[3.5rem] xl:text-[4rem]">{c.title}<br /><span className="text-primary">{c.titleAccent}</span></h1>
              <p data-reveal className="mt-5 max-w-md text-base leading-relaxed text-muted-foreground lg:text-lg">{c.description}</p>
              <div data-reveal className="mt-6 flex flex-wrap items-center gap-2">
                <Button asChild size="lg" className="min-h-12 rounded-full px-5"><Link href={href}>{cta}<ArrowRight aria-hidden="true" /></Link></Button>
                <Button asChild variant="ghost" className="min-h-12 rounded-full px-3"><a href="#features">{c.nav}<ArrowDown aria-hidden="true" /></a></Button>
              </div>
              {!session && <p data-reveal className="mt-3 text-xs text-muted-foreground">{c.webNote}</p>}
            </div>
            <div data-reveal className="min-w-0"><JourneyPreview c={c} /></div>
          </Reveal>
        </section>

        <section data-scroll-reveal aria-labelledby="journey-title" className="mx-auto max-w-3xl px-4 pt-8 pb-4 text-center sm:px-6 sm:pt-12 sm:pb-6">
          <JourneyMarks />
          <p className="mt-5 text-xs font-semibold tracking-wide text-primary sm:text-sm">{c.journeyLabel}</p>
          <h2 id="journey-title" className="mx-auto mt-3 max-w-xl text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-3xl">{c.journeyTitle}</h2>
        </section>

        <div data-journey className={styles.journey}>
          <div aria-hidden="true" className={styles.rail}>
            <div data-journey-progress className={styles.progress} />
          </div>
          {c.sections.map((section, i) => {
            const MarkerIcon = markerIcons[i] ?? ReceiptText;
            return (
              <section key={section.id} data-welcome-step id={section.id} aria-labelledby={`${section.id}-title`} className={styles.step}>
                <div className="relative mx-auto grid max-w-6xl items-center gap-6 px-4 py-10 sm:gap-8 sm:px-6 sm:py-14 md:grid-cols-2 md:gap-10 lg:gap-32 lg:px-8 lg:py-20">
                  <span aria-hidden="true" className={cn(styles.marker, styles.desktopMarker)}><MarkerIcon /></span>
                  <div data-scroll-reveal className={cn("min-w-0", i % 2 === 1 && "md:col-start-2 md:row-start-1")}>
                    <div className="mb-5 flex items-center gap-4 lg:mb-4">
                      <span aria-hidden="true" className={cn(styles.marker, styles.mobileMarker)}><MarkerIcon /></span>
                      <p className="flex items-center gap-3 text-xs font-semibold tracking-wide text-primary sm:text-sm">
                        <span className="font-mono tabular-nums">0{i + 1}</span>
                        <span className="h-px w-5 bg-primary/40" aria-hidden="true" />
                        <span>{section.label}</span>
                      </p>
                    </div>
                    <h2 id={`${section.id}-title`} className="max-w-lg text-[1.875rem] leading-[1.15] font-bold tracking-[-0.035em] text-balance sm:text-[2rem] lg:text-4xl">{section.title}</h2>
                    <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">{section.description}</p>
                    <ul className="mt-5 space-y-3">{section.bullets.map(bullet => <li key={bullet} className="flex items-start gap-2.5 text-sm leading-relaxed"><Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" /><span>{bullet}</span></li>)}</ul>
                  </div>
                  <div data-scroll-reveal className={cn("min-w-0 px-1 py-3 sm:px-3 md:px-0 lg:px-3", i % 2 === 1 && "md:col-start-1 md:row-start-1")}>{illustrations[i]}</div>
                </div>
              </section>
            );
          })}
        </div>

        <section aria-labelledby="start-title" className="relative isolate mt-12 overflow-hidden bg-footer text-footer-foreground sm:mt-16">
          <div className="relative mx-auto max-w-6xl px-5 pt-14 sm:px-8 sm:pt-20 lg:min-h-[560px] lg:py-24">
            <div data-scroll-reveal className="relative z-10 max-w-md lg:max-w-[46%]">
              <p className="mb-5 text-xs font-semibold tracking-wide text-footer-foreground">{c.closingEyebrow}</p>
              <h2 id="start-title" className="text-4xl leading-[1.08] font-bold tracking-tight text-balance sm:text-5xl lg:text-[3.5rem]">{c.closingTitle}</h2>
              <p className="mt-5 max-w-sm text-base leading-relaxed text-footer-foreground">{c.closingDesc}</p>
              <Button asChild size="lg" variant="secondary" className="mt-7 min-h-13 w-full rounded-full bg-footer-foreground text-footer hover:bg-footer-foreground/90 sm:w-auto"><Link href={href}>{cta}<ArrowRight aria-hidden="true" /></Link></Button>
            </div>
          </div>
          <div aria-hidden="true" className="relative mt-4 ml-auto w-full max-w-3xl lg:absolute lg:right-0 lg:bottom-0 lg:-z-10 lg:mt-0 lg:w-[68%] lg:max-w-[900px]">
            <Image src="/illustrations/camp-night-mobile.svg" alt="" width={700} height={600} className="h-auto w-full sm:hidden" loading="lazy" />
            <Image src="/illustrations/camp-night.svg" alt="" width={1000} height={600} className="hidden h-auto w-full sm:block" loading="lazy" />
            <div data-footer-sky className={styles.sky}>
              <span className={styles.meteor} />
              <span className={styles.meteor} />
              <span className={styles.meteor} />
            </div>
          </div>
        </section>
        </WelcomeMotion>
      </main>

      <footer className="bg-footer text-footer-foreground">
        <div className="mx-auto max-w-6xl px-5 pb-6 sm:px-8 sm:pb-8">
          <div className="flex flex-col gap-6 border-t border-footer-foreground/20 pt-7 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
            <Link href="/" className="inline-flex min-h-11 w-fit items-center gap-2.5 rounded-lg text-xl font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-footer-foreground">
              <span className="flex size-10 items-center justify-center rounded-xl bg-footer-foreground"><Image src="/brand/voyara-logo.svg" alt="" width={40} height={40} /></span>
              Voyara
            </Link>
            <nav aria-label={c.footerNav} className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <a href="#features" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">{c.nav}</a>
              <a href="#groups" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">{c.navGroup}</a>
              <Link href="/privacy" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">{c.privacy}</Link>
            </nav>
          </div>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed">© {new Date().getFullYear()} Voyara · {c.footer}</p>
            <div role="group" aria-label={c.preferences} className="flex items-center gap-1">
              <LocaleSwitcher className="text-footer-foreground hover:bg-footer-foreground/10 hover:text-footer-foreground" />
              <ThemeToggle className="text-footer-foreground hover:bg-footer-foreground/10 hover:text-footer-foreground" />
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
