# Research và decision log

Tra cứu ngày **2026-11-30**. Session này không có web-search connector; nghiên cứu lấy trực tiếp trang và tài liệu chính thức qua HTTPS. Không đăng nhập TravelSpend hoặc xác nhận UX native app chỉ từ homepage.

## Sources đã đọc

| Source | Điều xác nhận và giới hạn |
|---|---|
| [TravelSpend](https://travel-spend.com/) | Website mô tả quick entry, offline, day/category/country charts, shared expenses và currencies; không copy brand/assets. |
| [SIX ISO 4217 current XML](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml) | Publication 2026-09-17; 178 unique current codes. Catalog lưu facts và minor digits; selectable là policy riêng của Voyara. |
| [Frankfurter docs](https://frankfurter.dev/) | V2 không cần API key theo tài liệu hiện tại; có blended reference rates và provider-specific feeds; recheck terms/availability trước launch. |
| [V2 currencies](https://api.frankfurter.dev/v2/currencies) | Đã thấy VND/CNY; response còn crypto, metals và historical units nên không dùng nguyên làm currency selector. |
| [CNY/VND sample](https://api.frankfurter.dev/v2/rates?base=CNY&quotes=VND&expand=providers) | Response nghiên cứu ngày 2026-11-30: 3887.27 VND/CNY. Đây là ví dụ tại thời điểm lấy, không hardcode default rate. |
| [ExchangeRate-API open docs](https://www.exchangerate-api.com/docs/free) | No API key, cho cache, yêu cầu attribution và cấm redistribution; live USD feed có CNY/VND. Không bật fallback ngầm. |
| [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) | Database enforcement là cần thiết; service-role bypass đòi hỏi tách đường privileged rõ ràng. |
| [Supabase password security](https://supabase.com/docs/guides/auth/password-security) | Password policy/leaked protection cần cấu hình và kiểm tra plan; không mặc định đã bật. |
| [Supabase Vault](https://supabase.com/docs/guides/database/vault) | Có authenticated encryption trên disk và decrypted view; grants/restricted decrypt routes vẫn bắt buộc. |
| [Supabase Storage](https://supabase.com/docs/guides/storage/security/access-control) | Private bucket cần authorization; object key không thay permission. |
| [Lucide license](https://lucide.dev/license), [official icons](https://github.com/lucide-icons/lucide/tree/main/icons) | Lucide ISC; phần kế thừa Feather MIT khi áp dụng. Giữ notices; icon mapping đã đối chiếu repository chính thức. |
| [OWASP SSRF](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html) | Allowlist, redirects, DNS/private IP và egress là boundary; prompt không thay network security. |
| [OpenSpec](https://github.com/Fission-AI/OpenSpec) | CLI cục bộ 1.13.1; spec-driven change. Validator kiểm tra structure, không chứng minh code đúng. |

## ADRs

| ID | Decision | Lý do và hệ quả |
|---|---|---|
| ADR-001 | Tên làm việc Voyara, giữ folder travel-spend-web | Chưa xác nhận nhãn hiệu/tên miền. |
| ADR-002 | Next.js App Router + React + TypeScript, Supabase, same-origin BFF | Next.js full-stack trên Vercel; giữ RLS/user-JWT, cookies/CSRF và private-cache isolation. |
| ADR-003 | Integer amounts và immutable saved-home ledger | Giữ số thực trả và chart không bị thay bởi API rate mới. |
| ADR-004 | Frankfurter v2 mặc định | CNY/VND đã kiểm chứng; cache có consent hoặc nhập tay khi outage. |
| ADR-005 | Supabase Storage private proxy | Cùng tenant, không public image URL; phải đo chi phí và processing budget. |
| ADR-006 | Supabase Vault write-only credentials | Encryption và controlled decryption; không expose decrypted view. |
| ADR-007 | Owner/editor/viewer; editor sửa khoản mình tạo | Payer không phải creator; owner có quyền sửa toàn space. |
| ADR-008 | Tối đa hai owned non-deleted spaces | Archived vẫn tính; create/restore/transfer khóa quota ở DB. |
| ADR-009 | AI đề xuất, người dùng xác nhận | Model không có ledger commit tool. |
| ADR-010 | Registry endpoint được duyệt | server fetch không tự chống DNS rebinding/SSRF; custom endpoint có deployment gate. |
| ADR-011 | 44 categories, Lucide icons | Đa dạng nhưng thống nhất style/license và không nhận SVG tùy ý. |
| ADR-012 | Không offline writes/vision/debt settlement trong v1 | Mở rộng bằng contract/change riêng; không hứa capability chưa có. |

## Phạm vi bằng chứng

Currency source và FX response được fetch thật. Icon names đã kiểm chứng từ official repository; một tên không tồn tại đã được thay bằng icon có sẵn. JSON và financial vectors được kiểm tra độc lập khi chuẩn bị; OpenSpec strict validation và liên kết local được kiểm tra sau khi viết.

Chưa có auth/DB/provider AI runtime hoặc physical-device/usability test vì chưa code ứng dụng. Không dùng kết quả validation tài liệu để claim hệ thống đã secure hay production-ready.

## Cập nhật quyết định stack

Theo yêu cầu user ngày2026-11-30, ADR-002 chuyển từ client SPA/Edge BFF sang Next.js App Router + Node.js Route Handlers trên Vercel. Hai nguồn owning docs đã đối chiếu: [Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables) và [Vercel function limits](https://vercel.com/docs/functions/limitations). Vì body mặc định4,5MB, baseline media dùng file upload≤3MiB sau client preparation, không dựa vào20MiB Public Beta. Chi tiết và các acceptance mới ở docs19.

ADR-013: Theo user, partner invitation dùng link + QR, không gửi email. Role mặc định viewer, token7ngày/dùng1lần/hash-only, verified login và explicit join. Bỏ Resend API dependency của app; Auth verification/reset sender vẫn cần kiểm chứng riêng.

ADR-014: Giữ native Cloudflare Turnstile của Supabase theo quyết định mới nhất của user; không triển khai reCAPTCHA v2 tự verify ở BFF. Supabase Auth consume captchaToken một lần, native protection phải bao phủ direct public credential endpoints. Native rate limits và distributed app limits bổ sung cho CAPTCHA; không cam kết chống spam tuyệt đối. Nguồn: [Supabase CAPTCHA](https://supabase.com/docs/guides/auth/auth-captcha).

ADR-015: Hỗ trợ Google OAuth qua server-managed PKCE và username/password qua canonical email mapping private. Email vẫn cần cho credential verification/recovery; Google-only không phải tạo password. Identity là Auth UUID, linking/reauth dựa verified provider proof. [Supabase Google Auth](https://supabase.com/docs/guides/auth/social-login/auth-google); chi tiết docs20. Các nguồn xác nhận phương thức tích hợp, chưa chứng minh cấu hình project hoặc runtime đã hoàn tất.

ADR-016: shadcn/ui là nền tảng bắt buộc cho basic UI, dùng Radix nhất quán; custom/domain components compose primitives theo typed APIs/CVA/cn. Light theme ivory/teal, Be Vietnam Pro và semantic tokens là nguồn chuẩn; component ngoài ưu tiên shadcn-compatible, kiểm tra source/license và remap tokens trước dùng. Chi tiết docs21; chưa scaffold dependency hoặc xác nhận runtime UI.

ADR-017: Expense stage explicit preparation/during_trip/after_trip, ngày thực trả độc lập với stage; home luôn valid, bất kỳ selectable currency được ghi usage mà không đổi trip default. Một ledger/budget chung, không tạo sổ chuẩn bị tách biệt. Stage-only edits không reprice; xem docs22.

ADR-018: Sheets là optional owner-authorized one-way projection, drive.file+Picker hoặc app-created file, dedicated integration OAuth, Vault refresh token, exact-text projection và Google ACL disclosure. Transactional Postgres outbox, fixed row slots, staged generations, bounded Next worker và Supabase Cron recovery; không dựa Vercel Hobby minute cron hoặc queue delivery để claim exactly-once Google effects. Nguồn chính thức đã fetch: Google scopes/limits/OAuth/expiration/Picker/RAW và Supabase Cron/Queues, Vercel cron limits, liên kết/evidence scope ở docs23. Chưa tạo file hoặc API grant thật.

ADR-019 (supersedes credential launch scope in ADR-014/015): theo user chỉ Google Login trong v1, không SMTP/username/password/emailOTP/other login providers hoặc account-linking UI. Giữ thiết kế cũ ở docs/future/auth-providers.md và activation gates docs25. Code phải dùng typed server provider registry, trusted Auth UUID và shared session/profile services, không Google-specific fields ở tenant/business logic. Public rollout vẫn yêu cầu External/In production thực sự; current Cloud Audience Testing/Publish disabled là gap có evidence, không giải quyết bằng tester list.
