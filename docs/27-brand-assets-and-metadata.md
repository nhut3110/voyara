# Logo Voyara và social metadata

Nguồn: SVG và OG image do user cung cấp ngày2026-11-30. Assets đã lưu vào project; app Next.js chưa scaffold nên metadata runtime chưa được gắn. Registry máy đọc được: [brand-assets.json](contracts/brand-assets.json).

## Assets chính thức

| Asset | File | Thông số |
|---|---|---|
| Logo mark | [voyara-logo.svg](../public/brand/voyara-logo.svg) | SVG vector, viewBox0 0 512 512, nền trong suốt, giữ mask/geometry/colors từ bản user |
| OG/social card | [voyara-og.png](../public/og/voyara-og.png) | PNG1376×768, giữ nguyên bytes ảnh đính kèm; không resize/crop hoặc vẽ lại |

SVG đã chuyển phần escaping trong chat về XML hợp lệ, chỉ chuẩn hóa whitespace. Hình V, đường bay/máy bay và ví giữ nguyên. Palette logo: ink#093D50, green#4CC355, orange#F58220, khai báo trong design token namespace brand. Logo hiển thị đúng tỷ lệ với nền sáng; brand colors là màu artwork, semantic UI tokens vẫn quyết định chữ/action/status và contrast. Green/orange không tự trở thành body text hoặc màu success/warning của app.

Logo dùng trong sign-in, header/sidebar và trang công khai; OG dùng cho link preview. Dùng fixed intrinsic dimensions hoặc aspect-ratio để tránh layout shift, object-fit contain để giữ tỷ lệ. `<img src="/brand/voyara-logo.svg" alt="Voyara" ...>` phù hợp cho asset tĩnh. Nếu inline SVG thành React component và render nhiều lần, tạo mask ID riêng bằng useId và sửa matching url-reference để tránh collision; không đổi shape/colors. Khi text “Voyara” liền kề đã cung cấp accessible name, logo có thể alt rỗng để tránh đọc lặp; link về home luôn có accessible name.

Bản512×512 có khoảng trống nội tại đáng kể. Cần xem rendered glyph thực khi chọn kích thước header/favicon; width48 của canvas không đồng nghĩa glyph48. Favicon16/32, app icon và Apple touch icon cần derivative rõ nguồn + kiểm tra kích thước nhỏ/safe-area riêng khi scaffold; chưa coi việc có SVG gốc là đã hoàn tất icon set. Master giữ nguyên để đối chiếu.

## Metadata khi scaffold Next.js

Root public metadata dùng:

- siteName Voyara; title mặc định “Voyara — Quản lý chi tiêu du lịch”; template “%s | Voyara”.
- description: “Ghi lại chi tiêu trước, trong và sau chuyến đi; theo dõi ngân sách và chia sẻ cùng bạn đồng hành.”
- OpenGraph type website, locale vi_VN, image `/og/voyara-og.png`, MIME image/png, **width1376/height768**, alt “Voyara — Quản lý chi tiêu du lịch”. Ghi đúng kích thước thật; không khai báo1200×630 cho file này.
- Twitter card summary_large_image, cùng image và alt.
- metadataBase lấy validated server APP_ORIGIN; canonical URL theo route public thực tế. Production phải dùng HTTPS origin deploy thật, không localhost hoặc hostname placeholder. Dev được dùng originlocal đã chuẩn bị.
- Assets public không cần auth/cookie hoặc signed URL. Chỉ app shell/public marketing pages được lập chỉ mục; private space/expense/AI/settings/invite routes noindex/nofollow và không đưa vào sitemap công khai. Social metadata private dùng generic Voyara, không nhúng tên chuyến đi, tiền chi, thành viên, note hoặc cover riêng tư. Robots không thay Auth/RLS.

OG gốc có tỷ lệ1.792:1, khác tỷ lệ1.905:1 của1200×630 thường dùng. Các nền tảng có thể crop/fit khác nhau; composition thương hiệu nằm giữa ảnh. Bản supplied này là canonical. Nếu cần derivative1200×630 khi kiểm preview, giữ nguyên artwork và tạo file riêng với padding/fit được review; không ghi đè file gốc hoặc khai báo dimensions sai.

Sau khi có app/public URL: verify HTTP200+Content-Type, inspect rendered head/canonical/absolute OG URL trên deployed route, test crawler request không có cookie, mobile/desktop preview và đảm bảo private metadata không leak. Hiện đã kiểm PNG header, byte equality, XML/mask references và registry; chưa có runtime head hoặc social crawler preview.

## Google OAuth branding

Logo/OG trong repo là app assets. Google consent screen có workflow Branding/verification riêng; hiện vẫn thiếu public URL/publishing gate theo docs24. Upload logo lên Google có thể kích hoạt verification bổ sung; chỉ thực hiện trong bước Google branding được review, không tự suy diễn việc user gửi asset là Google đã public-ready.
