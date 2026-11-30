import type { Metadata } from "next";
import Link from "next/link";
import { VoyaraLogo } from "@/components/shared/voyara-logo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Quyền riêng tư",
  description: "Thông tin về dữ liệu tài khoản, chuyến đi và quyền riêng tư trên Voyara.",
};

export default function PrivacyPage() {
  return (
    <main id="main-content" className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-8 px-4 py-10 sm:px-6">
      <VoyaraLogo href="/" />
      <div className="space-y-3">
        <h1 className="text-3xl font-semibold text-foreground">Quyền riêng tư trên Voyara</h1>
        <p className="text-sm text-muted-foreground">Cập nhật ngày 30 tháng 11 năm 2026.</p>
      </div>
      <section className="space-y-3 text-base leading-relaxed text-foreground">
        <h2 className="text-xl font-semibold">Thông tin được sử dụng</h2>
        <p>Khi bạn đăng nhập bằng Google, Voyara sử dụng mã tài khoản, địa chỉ email và tên hiển thị để xác định tài khoản và tạo hồ sơ. Voyara không yêu cầu quyền đọc Gmail, danh bạ hay Google Drive khi đăng nhập.</p>
        <p>Ứng dụng lưu thông tin bạn nhập: chuyến đi, tiền tệ, khoản chi, người chi, ghi chú và ảnh được tải lên. Cookie phiên cần thiết giúp duy trì đăng nhập và bảo vệ thao tác; thông tin phiên và yêu cầu có thể được dùng để giới hạn truy cập bất thường.</p>
      </section>
      <section className="space-y-3 text-base leading-relaxed text-foreground">
        <h2 className="text-xl font-semibold">Lưu trữ và chia sẻ</h2>
        <p>Voyara được vận hành trên Vercel và sử dụng Supabase cho xác thực, cơ sở dữ liệu và lưu trữ ảnh. Thành viên được mời vào space có thể xem dữ liệu chuyến đi theo quyền đã cấp. Chỉ chia sẻ liên kết mời với người bạn muốn cho tham gia.</p>
        <p>Đăng nhập Google không tự động cấp quyền đồng bộ Google Sheets. Nếu bạn sử dụng tính năng AI được cấu hình trong space, nội dung cần thiết cho yêu cầu sẽ được gửi tới nhà cung cấp đã chọn sau bước đồng ý; hội thoại chỉ hiển thị cho người tạo. AI chỉ đề xuất khoản chi, cần bạn xác nhận trước khi lưu.</p>
      </section>
      <section className="space-y-3 text-base leading-relaxed text-foreground">
        <h2 className="text-xl font-semibold">Chỉnh sửa, xuất và xóa dữ liệu</h2>
        <p>Bạn có thể chỉnh sửa hồ sơ, quản lý thành viên, xuất khoản chi và xóa space theo quyền của mình. Xóa space là xóa mềm; xóa tài khoản thu hồi phiên đăng nhập và ẩn danh hồ sơ, đồng thời giữ các liên kết lịch sử cần thiết của sổ chi tiêu dùng chung. Các thao tác này không đồng nghĩa xóa vật lý ngay mọi bản ghi hoặc bản sao lưu.</p>
        <p>Để yêu cầu hỗ trợ về truy cập, dữ liệu hoặc xóa dữ liệu, liên hệ <a className="font-medium text-primary underline underline-offset-4" href="mailto:vominhnhut31102002@gmail.com">vominhnhut31102002@gmail.com</a>.</p>
      </section>
      <Link href="/" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">Về trang chủ</Link>
    </main>
  );
}
