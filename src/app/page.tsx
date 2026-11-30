import Link from "next/link";
import { ArrowRight, Check, ReceiptText, ShieldCheck, CalendarRange } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { CategoryIcon } from "@/components/shared/category-icon";
import { MoneyDisplay } from "@/components/shared/money-display";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";

export default async function HomePage() {
  const session = await getOptionalAuthenticatedSession();

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="border-b border-border bg-card/85 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <VoyaraLogo href="/" size="md" subtitle="Sổ chi tiêu du lịch" />
          <nav aria-label="Điều hướng đầu trang" className="flex items-center gap-3">
            {session ? (
              <Button asChild className="min-h-11 px-5">
                <Link href="/spaces">
                  <span>Mở sổ chuyến đi</span>
                  <ArrowRight className="ml-1.5 size-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <Button asChild className="min-h-11 px-5">
                <Link href="/sign-in">Đăng nhập</Link>
              </Button>
            )}
          </nav>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        {/* Asymmetric Editorial Hero */}
        <section className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 md:py-20 lg:px-8">
          <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="flex flex-col gap-6 lg:col-span-7 lg:pt-4">
              <div className="flex items-center gap-2 text-sm font-medium text-secondary-foreground">
                <span className="inline-block size-2 rounded-full bg-primary" aria-hidden="true" />
                <span>Sổ chi tiêu đa tiền tệ cho hành trình cá nhân & nhóm bạn</span>
              </div>

              <h1 className="text-[2rem] leading-10 font-bold tracking-tight text-foreground md:text-[2.5rem] md:leading-[3rem]">
                Ghi trọn mọi khoản chi trước, trong và sau chuyến đi — rõ từng đồng quy đổi.
              </h1>

              <p className="max-w-[62ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
                Từ vé máy bay, visa đặt trước bằng VND đến bữa lẩu tại Thành Đô hay vé tàu tại Kyoto. Voyara lưu chính xác số tiền gốc, tỉ giá tham khảo Frankfurter hoặc số tiền thực tế ngân hàng đã trừ mà không bao giờ tự làm tròn sai lệch.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {session ? (
                  <Button asChild size="lg" className="min-h-12 px-6 text-base">
                    <Link href="/spaces">
                      <span>Vào danh sách chuyến đi</span>
                      <ArrowRight className="ml-2 size-4" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : (
                  <Button asChild size="lg" className="min-h-12 px-6 text-base">
                    <Link href="/sign-in">
                      <span>Tiếp tục với Google</span>
                      <ArrowRight className="ml-2 size-4" aria-hidden="true" />
                    </Link>
                  </Button>
                )}
              </div>

              <ul className="grid gap-2.5 pt-3 text-sm text-muted-foreground sm:grid-cols-2">
                <li className="flex items-center gap-2">
                  <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>156 mã tiền tệ ISO 4217 & đối soát nguyên mẫu</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>Chia sẻ qua link & mã QR dùng một lần</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>Ghi nhanh bằng lời kèm bước duyệt thẻ nháp</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>Ảnh hóa đơn tự động xóa sạch dữ liệu vị trí GPS</span>
                </li>
              </ul>
            </div>

            {/* Live Travel Journal Specimen */}
            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
                <div className="flex items-center justify-between border-b border-border bg-secondary/60 px-5 py-4">
                  <div>
                    <p className="text-xs font-semibold tracking-wider text-secondary-foreground uppercase">
                       Thành Đô · Mùa thu
                    </p>
                    <h2 className="text-lg font-semibold text-foreground">
                      25/11 → 02/12 · VND &amp; CNY
                    </h2>
                  </div>
                  <Badge>Ngân sách 25tr</Badge>
                </div>

                <div className="flex flex-col gap-4 p-5">
                  <div className="flex flex-col gap-1 border-b border-border pb-4">
                    <span className="text-xs font-medium text-muted-foreground">
                      Tổng chi toàn hành trình (cả chuẩn bị)
                    </span>
                    <MoneyDisplay
                      minor="14680000"
                      currencyCode="VND"
                      variant="hero"
                    />
                    <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                      <div className="rounded-lg bg-muted p-2.5">
                        <span className="block text-muted-foreground">Chuẩn bị</span>
                        <MoneyDisplay
                          minor="8450000"
                          currencyCode="VND"
                          variant="subtle"
                          className="text-foreground font-semibold"
                        />
                      </div>
                      <div className="rounded-lg bg-muted p-2.5">
                        <span className="block text-muted-foreground">Trong chuyến</span>
                        <MoneyDisplay
                          minor="6230000"
                          currencyCode="VND"
                          variant="subtle"
                          className="text-foreground font-semibold"
                        />
                      </div>
                      <div className="rounded-lg bg-muted p-2.5">
                        <span className="block text-muted-foreground">Còn lại</span>
                        <MoneyDisplay
                          minor="10320000"
                          currencyCode="VND"
                          variant="subtle"
                          className="text-success-foreground font-semibold"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
                      <div className="flex items-center gap-3">
                        <CategoryIcon categorySlug="flights" size="sm" />
                        <div>
                          <p className="text-sm font-semibold text-foreground">
                            Vé khứ hồi SGN – TFU
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Chuẩn bị · Đã ghi trực tiếp VND
                          </p>
                        </div>
                      </div>
                      <MoneyDisplay minor="7250000" currencyCode="VND" />
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
                      <div className="flex items-center gap-3">
                        <CategoryIcon categorySlug="restaurants" size="sm" />
                        <div>
                          <p className="text-sm font-semibold text-foreground">
                            Lẩu Tứ Xuyên đường Xuân Hy
                          </p>
                          <p className="text-xs text-muted-foreground">
                            1 CNY = 3.550 VND · Thực trả thẻ
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <MoneyDisplay minor="42000" currencyCode="CNY" />
                        <div>
                          <MoneyDisplay
                            minor="1491000"
                            currencyCode="VND"
                            variant="subtle"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Asymmetric Editorial Pillars (avoiding generic 3-equal-card template) */}
        <section className="border-t border-border bg-card py-14">
          <div className="mx-auto grid max-w-[1440px] gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
            <div className="flex flex-col gap-3 lg:col-span-4">
              <span className="text-xs font-semibold tracking-wider text-primary uppercase">
                Thiết kế cho thực tế chuyến đi
              </span>
              <h2 className="text-[1.375rem] leading-[1.875rem] font-semibold text-foreground">
                Ba giai đoạn độc lập, một con số tổng trung thực.
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Không ép chi phí mua bảo hiểm hay đặt phòng từ tháng trước vào trung bình chi mỗi ngày khi đi chơi.
              </p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2 lg:col-span-8">
              <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-background p-6">
                <CalendarRange className="size-5 text-primary" aria-hidden="true" />
                <h3 className="text-lg font-semibold text-foreground">
                  Chuẩn bị · Trong chuyến · Sau chuyến
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Khoản chi chuẩn bị mặc định dùng tiền gốc (VND) không cần tỉ giá; bước sang ngày khởi hành, biểu mẫu tự chuyển sang ngoại tệ điểm đến.
                </p>
              </div>

              <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-background p-6">
                <ReceiptText className="size-5 text-primary" aria-hidden="true" />
                <h3 className="text-lg font-semibold text-foreground">
                  Hai dòng quy đổi rõ nguồn gốc
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Nhập số tiền ngân hàng thực trừ để tự suy ra tỉ giá, nhập tỉ giá quầy đổi tiền, hoặc dùng tỉ giá tham khảo Frankfurter kèm ngày niêm yết rõ ràng.
                </p>
              </div>

              <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-background p-6 sm:col-span-2">
                <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
                <h3 className="text-lg font-semibold text-foreground">
                  Quyền riêng tư theo từng chuyến đi & xác nhận con người cho AI
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Mỗi hội thoại trợ lý AI là riêng tư của người tạo; AI chỉ đề xuất thẻ nháp và không bao giờ tự ghi vào sổ cái nếu bạn chưa bấm Lưu khoản chi.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-background py-8">
        <div className="mx-auto flex max-w-[1440px] flex-col items-start justify-between gap-4 px-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <VoyaraLogo size="sm" />
          <Link href="/privacy" className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">Quyền riêng tư</Link>
          <p>
            Voyara v1 · Phông chữ Be Vietnam Pro (SIL Open Font License 1.1) · Dữ liệu tỉ giá tham khảo từ ECB/Frankfurter.
          </p>
        </div>
      </footer>
    </div>
  );
}
