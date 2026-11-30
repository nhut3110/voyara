# Memory image và cover — Supabase Storage

## Quyết định

Chọn Supabase Storage private, chung tenant/membership với ledger; không dùng Cloudinary ở bản đầu. Tối đa **một memory image/expense** và một cover/space, có replace/remove. Android/iOS dùng `<input type=file accept=image/*>` và tùy chọn capture environment; luôn có chọn thư viện vì browser không bảo đảm mở camera. Không xin quyền camera khi chưa có thao tác user. Cover metadata chỉ owner sửa.

## Upload pipeline

1. BFF xác thực session/CSRF/member, quyền sửa parent hoặc uploader draft; reserve attachment ID và quota pending.
2. File gốc chọn trên device tối đa10MiB. Client có thể resize/reencode raster hợp lệ để upload **≤3MiB** bằng binary/multipart (không base64 JSON). Next.js BFF giới hạn bytes thực và Content-Length ở3MiB cho file, có budget multipart nhỏ để tổng dưới Vercel default4,5MB. Nếu client không xử lý được, báo chọn/chụp ảnh nhỏ hơn; không hứa gửi thẳng10MiB. Server không tin kết quả client: vẫn sniff/decode/validate lại.
3. Chấp nhận JPEG, PNG, WebP raster; reject SVG/GIF animation/PDF/executable/polyglot không decode hợp lệ. HEIC/HEIF chưa nằm trong baseline decoder: thông báo chuyển sang JPG/PNG hoặc chụp ảnh mới; không hứa mọi ảnh iPhone đều xử lý được. Nghiên cứu HEIC conversion có thể bổ sung sau khi kiểm chứng bộ decode/license/performance.
4. Chặn decompression bomb trước cấp phát vượt budget; giới hạn 20 megapixels, dimensions mỗi cạnh≤10k. Bật CPU/memory deadline, processing timeout15s; chạy Node.js decoder như sharp với resource limits; nếu function budget không đủ phải chọn safe worker deployment trước release, không bỏ qua kiểm tra để upload được.
5. Auto-orient theo EXIF rồi strip EXIF/GPS/metadata; reencode WebP hoặc JPEG, longest side≤2048, target≤2MiB; thumbnail320 px/≤100KiB. Không giữ original ngoài quarantine ngắn hạn.
6. Private object keys do server sinh: `<space_uuid>/<attachment_uuid>/image.webp` và `thumb.webp`, không dùng filename client. Mark ready cùng hash kích thước/MIME sau validate.
7. Link ready image vào expense/cover qua same-space FK và parent mutation version; pending/failed ảnh không được publish. Nếu user chọn lưu khoản trước, attachment retry/link là thao tác riêng có recheck quyền.

## Access control

Buckets private, **không có policy SELECT/INSERT/UPDATE/DELETE cho anon/authenticated trực tiếp**; browser không được list/download/createSignedUrl dù biết key. BFF đầu tiên đọc attachment+parent qua user-JWT RLS và authorize, sau đó dùng backend-only Storage client để lấy/ghi bytes. Đường elevated media được test riêng vì service-role bypass Storage RLS. Không trả signed Storage URLs cho browser: tránh link còn dùng được sau kick; `/api/.../content` proxy kiểm tra membership mỗi request và trả private/no-store với MIME server xác định + nosniff. Thumbnail cũng cùng quyền, không public CDN.

Gỡ member/xóa space làm request ảnh tiếp theo bị từ chối; không thể thu hồi bytes người dùng đã tải hoặc một response đã được authorize trước revocation. Filename/path không được tự ghép từ user input; mọi endpoint dùng attachment UUID rồi resolve object key server-side. Attachment được gắn ở space B không hợp lệ dù uploader là cùng user của space A.

## Quota và lifecycle

Mặc định200MiB processed+pending bytes/space; pending reservation tối đa20MiB/user/space để tránh bỏ upload; 20 uploads/giờ/user. Replace giữ ảnh cũ đến khi ảnh mới ready+link commit, rồi enqueue delete old. Failed replace không làm mất ảnh hiện tại. Attachment không dùng hết hạn24h; deleted expense unlink+queued cleanup; soft-deleted space chặn reads ngay và media purge trong30 ngày. Cleanup idempotent theo attachment record, không delete prefix user cung cấp. Không lưu GPS, OCR, face embedding hoặc AI image payload v1.

Image quota là lựa chọn vận hành ban đầu, có thể tune trong server config nhưng UI phải phản ánh quota thật. Mục tiêu privacy không đồng nghĩa “ảnh không rời Supabase project”: ảnh tới hosting/backup theo hạ tầng thực tế và phải có thông báo riêng nếu thêm image AI provider sau này.

## Next.js delivery

Private image/thumbnail qua same-origin Route Handler có auth; dùng img hoặc next/image unoptimized để browser gửi cookie tới proxy. Không cho default public image optimizer fetch/cache ảnh riêng tư vì optimizer không tự mang session của user và có thể tạo cache ngoài policy. Processed image≤2MiB và thumbnail≤100KiB nằm dưới response limit mặc định. Beta large-body của Vercel chưa được enable/assume; muốn direct10MiB cần change/deployment validation riêng.
