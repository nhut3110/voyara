# Chuyến đi, nhập khoản chi và trợ lý AI

## Giao diện và điều hướng

- Navbar và dock/sidebar được giữ khi đổi màn; active chuyển ngay, skeleton chỉ nằm ở phần nội dung chờ dữ liệu.
- Cache TanStack Query theo tài khoản/space, prefetch và invalidation sau ghi dữ liệu, sự kiện WebSocket và thay đổi giữa các tab.
- Card chuyến đi đồng đều chiều cao. Form tạo chuyến đi rộng hơn, chọn nhiều thành phố, date range picker, required marker và thanh action cố định trên mobile.
- Tăng giới hạn tạo space lên 10/tài khoản.
- Presence tập trung ở trang khoản chi, avatar group chồng ảnh và danh sách người xem; không heartbeat HTTP theo interval ở client.

## Khoản chi

- Nhập lẻ, lưu và thêm tiếp; nhập nhiều khoản một lần; import CSV UTF-8/XLSX hoặc đọc Google Sheet được cấp quyền.
- Có template và preview trước khi lưu; tối đa25 khoản/lần, file2MB. Batch ghi nguyên tử và idempotent, giữ phân quyền ledger hiện hữu.
- Category thống nhất icon-only, viền chọn mảnh và gợi ý nhóm thường dùng.

## AI và bảo mật

- Tối đa10 provider profile/space; chọn model, kiểm tra tool calling, lưu/chuyển/tắt/xóa provider.
- Key write-only, AES-256-GCM trước Vault; khóa độc lập ngoài database, gắn owner/space/provider/model. Không tuyên bố zero knowledge đối với người kiểm soát compute.
- Chat ưu tiên nhập chi phí, hỏi lại khi thực sự thiếu dữ kiện bắt buộc. Stream câu trả lời và hiện các bước dễ hiểu; không lộ payload/tool JSON hay raw reasoning.
- Composer mobile gọn, tự tăng chiều cao; giữ vị trí khi đọc lịch sử.
- AI nền dùng Cloudflare Workers + Queues và Supabase private job/event log + WebSocket. Queue chỉ mang UUID; lease chặn xử lý trùng, không replay toàn bộ lượt ghi tiền khi kết quả không chắc chắn.
- Job có keyring riêng, không đưa khóa login/invite/MFA sang worker. Provider production chặn địa chỉ nội bộ và redirect; localhost test không triển khai.
- GitHub Actions tự build/test/deploy worker khi backend/worker/prompt/config liên quan thay đổi; giữ runtime secrets trên platform.

## Migration và cấu hình

- Bốn migration bổ sung: quota10, socket presence, provider profiles, durable AI jobs. Đã áp dụng cloud trước bản phát hành này; không chạy DDL trong web build.
- Server template bổ sung AI_CREDENTIAL keyring, AI_JOB keyring, worker URL/dispatch secret, background flag và worker timeout. Không có secret mới trong public template.
- Gói miễn phí Cloudflare có giới hạn CPU/Queue operations; thời gian đợi mạng khác CPU time. Không cần Containers hay nâng gói trả phí.

## Kiểm tra và trạng thái triển khai

- Các kiểm tra UI/ledger/AI trước release được ghi trong docs35/36. Release có thêm lint, TypeScript, Worker build/dry-run, queue boundary regression và production build/secret scan.
- Worker/Queue đã tạo; cấp secret, kiểm tra live và bật background web chỉ thực hiện sau readiness gate. Bằng chứng phát hành cuối cùng được ghi riêng sau khi hoàn tất.
- Google Sheets import với file của người dùng chưa được kiểm thử lại đầy đủ trong lượt phát hành này.

## Production AI background rollout

Cloudflare Worker and Queue now use Hyperdrive Free, query caching disabled and verify-full TLS with the verified public Supabase CA. Origin connection limit is the platform minimum5. DATABASE_URL was removed from Worker Secrets; origin credentials stay encrypted in Hyperdrive. Login/invite/MFA roots and Supabase service keys are not provisioned to compute.

Live local-to-cloud checks completed: 17+25 returned42; one expense was created as2CNY with8000VND paid and derived rate4000, survived page reload, displayed readable tool steps without raw payloads, then was soft-deleted using the normal UI. Both jobs completed and scrubbed delegated tokens. Authenticated health200; public health404.

The repository deploy token is installed and GitHub Actions has completed successfully. The final Hyperdrive binding release is checked again by CI. AI_BACKGROUND_JOBS_ENABLED is true in Vercel Production; the final web deployment and production UI check are recorded in docs/evidence/production-deployment-2026-12-01.json after verification.

Final release: Vercel production dpl_CQJDp32i8FCcbDsAVTvyugFy4kkH is READY with AI background enabled. GitHub workflow46654419062 succeeded for19d4040. Worker Secrets metadata and origin verify-full TLS were reviewed; production delegated tokens are scrubbed on completion. Further functional testing was stopped at the user request; no additional functional tests were run afterwards. See release evidence JSON.

## Xác nhận thao tác

Bỏ yêu cầu xác thực lại Google trong 5 phút tại API và các RPC liên quan; các thay đổi vẫn cần phiên hợp lệ và quyền phù hợp. Giữ hộp xác nhận cho các thao tác nhạy cảm, thêm xác nhận khi lưu cấu hình AI. Xác thực bổ sung qua OTP/email được đưa vào roadmap, chưa triển khai. Google Sheets vẫn có thể yêu cầu cấp lại quyền Google nếu grant hết hạn.
