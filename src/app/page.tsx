import Link from "next/link";
import {
  ArrowUpRight,
  ArrowRight,
  Globe2,
  UsersRound,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { Reveal } from "@/components/motion/reveal";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";

export default async function HomePage() {
  const session = await getOptionalAuthenticatedSession();
  const href = session ? "/spaces" : "/sign-in";
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <VoyaraLogo href="/" size="md" />
        <Button
          asChild
          variant="ghost"
          className="min-h-11 gap-2 rounded-full px-4"
        >
          <Link href={href}>
            {session ? "Chuyến đi của bạn" : "Đăng nhập"}
            <ArrowUpRight className="size-4" />
          </Link>
        </Button>
      </header>
      <main id="main-content" className="flex flex-1 items-center">
        <Reveal className="mx-auto grid w-full max-w-6xl items-center gap-10 px-5 pb-10 pt-6 sm:px-8 sm:py-12 lg:grid-cols-2 lg:gap-14">
          <div className="space-y-6">
            <p
              data-reveal
              className="flex items-center gap-2 text-xs font-medium tracking-wider text-primary"
            >
              <span className="size-1.5 rounded-full bg-primary" />
              MANG THEO NHỮNG CHUYẾN ĐI
            </p>
            <h1
              data-reveal
              className="text-4xl font-bold leading-tight tracking-tight text-foreground sm:text-[2.5rem] sm:leading-[3rem]"
            >
              Đi thật xa.
              <br />
              <span className="text-primary">Ghi thật gọn.</span>
            </h1>
            <p
              data-reveal
              className="max-w-sm text-base leading-7 text-muted-foreground"
            >
              Ghi lại khoản chi, đổi tiền rõ ràng và cùng bạn đồng hành đi xa
              hơn.
            </p>
            <div data-reveal className="space-y-3 pt-1">
              <Button
                asChild
                size="lg"
                className="min-h-12 gap-3 rounded-full px-7 text-base"
              >
                <Link href={href}>
                  {session ? "Mở sổ chuyến đi" : "Bắt đầu hành trình"}
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <p className="text-xs text-muted-foreground">
                Một cuốn sổ nhỏ. Mọi nơi bạn đến.
              </p>
            </div>
            <div
              data-reveal
              className="flex flex-wrap gap-x-5 gap-y-3 border-t border-border pt-6 text-xs text-muted-foreground"
            >
              {[
                [Globe2, "Đa tiền tệ"],
                [Wallet, "Rõ từng khoản"],
                [UsersRound, "Đi cùng nhau"],
              ].map(([Icon, label]) => {
                const FeatureIcon = Icon as typeof Globe2;
                return (
                  <span key={String(label)} className="flex items-center gap-2">
                    <FeatureIcon className="size-4 text-primary" />
                    {String(label)}
                  </span>
                );
              })}
            </div>
          </div>
          <div data-reveal className="relative pb-3 lg:py-6">
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
              <img
                src="/og/voyara-og.png"
                width={1376}
                height={768}
                alt="Voyara — người bạn đồng hành trong mỗi chuyến đi"
                fetchPriority="high"
                className="h-auto w-full"
              />
              <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-4">
                <span className="text-sm font-medium text-foreground">
                  Mỗi chuyến đi, một câu chuyện.
                </span>
                <span className="flex size-8 items-center justify-center rounded-full bg-secondary text-primary">
                  <ArrowUpRight className="size-4" />
                </span>
              </div>
            </div>
          </div>
        </Reveal>
      </main>
      <footer className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 border-t border-border px-5 py-4 text-xs text-muted-foreground sm:px-8">
        <span>Voyara · Đi nhẹ. Ghi gọn.</span>
        <Link
          href="/privacy"
          className="inline-flex min-h-11 items-center hover:text-foreground"
        >
          Quyền riêng tư
        </Link>
      </footer>
    </div>
  );
}
