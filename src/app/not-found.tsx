import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { VoyaraLogo } from "@/components/shared/voyara-logo";

export default function NotFound() {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-6 px-4 py-16 text-center"
    >
      <VoyaraLogo href="/" size="md" />
      <div className="flex size-14 items-center justify-center rounded-2xl bg-secondary text-secondary-foreground">
        <Compass className="size-7" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-2">
        <h1 className="text-[1.75rem] leading-9 font-semibold text-foreground">
          Không tìm thấy trang hoặc bạn không có quyền truy cập
        </h1>
        <p className="text-base text-muted-foreground">
          Liên kết này có thể đã thay đổi, chuyến đi đã bị xóa, hoặc tài khoản hiện tại chưa tham gia space.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button asChild className="min-h-11 px-5">
          <Link href="/spaces">Về danh sách chuyến đi</Link>
        </Button>
        <Button asChild variant="outline" className="min-h-11 px-5 border-input bg-card">
          <Link href="/">Trang chủ Voyara</Link>
        </Button>
      </div>
    </main>
  );
}
