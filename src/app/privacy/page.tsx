import type { Metadata } from "next";
import Link from "next/link";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { resolveServerLocale } from "@/i18n/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Information about account data, shared trip spaces, and privacy on Voyara.",
};

export default async function PrivacyPage() {
  const locale = await resolveServerLocale();
  const isEn = locale === "en";

  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-8 px-4 py-10 sm:px-6"
    >
      <VoyaraLogo href="/" />
      <div className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">
          {isEn ? "Privacy on Voyara" : "Quyền riêng tư trên Voyara"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isEn ? "Updated November 30, 2026." : "Cập nhật ngày 30 tháng 11 năm 2026."}
        </p>
      </div>
      <section className="space-y-3 text-base leading-relaxed text-foreground">
        <h2 className="text-xl font-semibold">
          {isEn ? "Information we use" : "Thông tin được sử dụng"}
        </h2>
        <p>
          {isEn
            ? "When you sign in with Google, Voyara uses your account identifier, email address, and display name to authenticate you and create your profile. Voyara never requests access to Gmail, Contacts, or Google Drive during sign-in."
            : "Khi bạn đăng nhập bằng Google, Voyara sử dụng mã tài khoản, địa chỉ email và tên hiển thị để xác định tài khoản và tạo hồ sơ. Voyara không yêu cầu quyền đọc Gmail, danh bạ hay Google Drive khi đăng nhập."}
        </p>
        <p>
          {isEn
            ? "The app stores the trip data you enter: spaces, currencies, expenses, payers, notes, and uploaded receipt or cover photos. Essential session cookies keep you signed in and protect mutations; session and request metadata may be used for abuse rate-limiting."
            : "Ứng dụng lưu thông tin bạn nhập: chuyến đi, tiền tệ, khoản chi, người chi, ghi chú và ảnh được tải lên. Cookie phiên cần thiết giúp duy trì đăng nhập và bảo vệ thao tác; thông tin phiên và yêu cầu có thể được dùng để giới hạn truy cập bất thường."}
        </p>
      </section>
      <section className="space-y-3 text-base leading-relaxed text-foreground">
        <h2 className="text-xl font-semibold">
          {isEn ? "Storage & sharing" : "Lưu trữ và chia sẻ"}
        </h2>
        <p>
          {isEn
            ? "Voyara runs on Vercel and uses Supabase for authentication, Postgres storage, and private image storage. Invited space members can view trip data according to their assigned role. Only share invite links with people you trust."
            : "Voyara được vận hành trên Vercel và sử dụng Supabase cho xác thực, cơ sở dữ liệu và lưu trữ ảnh. Thành viên được mời vào space có thể xem dữ liệu chuyến đi theo quyền đã cấp. Chỉ chia sẻ liên kết mời với người bạn muốn cho tham gia."}
        </p>
        <p>
          {isEn
            ? "Google sign-in does not automatically grant Google Sheets sync permissions. If you use AI Copilot in a space, your prompt context is sent to the configured provider only after explicit consent, and conversations remain private to each member. AI drafts require confirmation unless auto-execute is enabled by the owner."
            : "Đăng nhập Google không tự động cấp quyền đồng bộ Google Sheets. Nếu bạn sử dụng tính năng AI được cấu hình trong space, nội dung cần thiết cho yêu cầu sẽ được gửi tới nhà cung cấp đã chọn sau bước đồng ý; hội thoại chỉ hiển thị cho người tạo. AI chỉ đề xuất khoản chi, cần bạn xác nhận trước khi lưu."}
        </p>
      </section>
      <section className="space-y-3 text-base leading-relaxed text-foreground">
        <h2 className="text-xl font-semibold">
          {isEn
            ? "Editing, exporting & deleting data"
            : "Chỉnh sửa, xuất và xóa dữ liệu"}
        </h2>
        <p>
          {isEn
            ? "You can update your profile, manage members, export CSV ledgers, and soft-delete spaces according to your role. Deleting a space soft-deletes it with a recovery window; deleting your account revokes sessions and anonymizes your profile while preserving shared ledger integrity."
            : "Bạn có thể chỉnh sửa hồ sơ, quản lý thành viên, xuất khoản chi và xóa space theo quyền của mình. Xóa space là xóa mềm; xóa tài khoản thu hồi phiên đăng nhập và ẩn danh hồ sơ, đồng thời giữ các liên kết lịch sử cần thiết của sổ chi tiêu dùng chung. Các thao tác này không đồng nghĩa xóa vật lý ngay mọi bản ghi hoặc bản sao lưu."}
        </p>
        <p>
          {isEn ? "For data access or deletion support, contact " : "Để yêu cầu hỗ trợ về truy cập, dữ liệu hoặc xóa dữ liệu, liên hệ "}
          <a
            className="font-medium text-primary underline underline-offset-4"
            href="mailto:vominhnhut31102002@gmail.com"
          >
            vominhnhut31102002@gmail.com
          </a>
          .
        </p>
      </section>
      <Link
        href="/"
        className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
      >
        {isEn ? "Back to home" : "Về trang chủ"}
      </Link>
    </main>
  );
}
