import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { resolveServerLocale } from "@/i18n/request";

export default async function NotFound() {
  const locale = await resolveServerLocale();
  const isEn = locale === "en";

  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-6 px-4 py-16 text-center"
    >
      <VoyaraLogo href="/" size="md" />
      <div className="liquid-pill flex size-14 items-center justify-center rounded-2xl text-primary">
        <Compass className="size-7" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl leading-8 font-bold tracking-tight text-foreground sm:text-3xl">
          {isEn
            ? "Page not found or access unavailable"
            : "Không tìm thấy trang hoặc bạn không có quyền truy cập"}
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground">
          {isEn
            ? "This link may have changed, the trip was removed, or your account hasn't joined this trip yet."
            : "Liên kết này có thể đã thay đổi, chuyến đi đã bị xóa, hoặc tài khoản hiện tại chưa tham gia space."}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button asChild className="rounded-full px-5">
          <Link href="/spaces">
            {isEn ? "Go to your trips" : "Về danh sách chuyến đi"}
          </Link>
        </Button>
        <Button asChild variant="outline" className="rounded-full px-5">
          <Link href="/">{isEn ? "Voyara Home" : "Trang chủ Voyara"}</Link>
        </Button>
      </div>
    </main>
  );
}
