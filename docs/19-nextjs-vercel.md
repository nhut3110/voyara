# Next.js App Router + Supabase + Vercel

Quyết định thay stack theo user,2026-11-30. Đây là cập nhật spec/env, chưa scaffold hay deploy ứng dụng.

## Runtime và module boundaries

- Next.js App Router + TypeScript; pin Next/React/Node versions khi scaffold và kiểm chứng Vercel hỗ trợ. Không coi runtime Edge và Node.js là tương đương.
- Server Components đọc session + dữ liệu ban đầu qua server domain services; tránh self-fetch `/api` làm thêm network hop hoặc mất cookie context. Authenticated pages dynamic/no-store.
- Client Components chỉ cho form, chart, chat và tương tác; App Router thay React Router. Chỉ gửi DTO đã được phép, không gửi server clients, tokens hoặc secret qua props/RSC serialization.
- Route Handlers tại `app/api/v1/**/route.ts`, Node.js runtime, xử lý BFF/session/AI/FX/media. Các module env/Vault/credential dùng `server-only`; service-role client tách user-JWT client. Tạo user client theo request, không dùng mutable global Auth session.
- Giữ opaque HttpOnly cookie và server session store như spec hiện tại. Mỗi handler/domain read tự authorize; layout/middleware chỉ hỗ trợ điều hướng. Nếu bổ sung Server Actions, mọi action vẫn verify actor/input/role/version và không trở thành đường bypass.

## Cache và dữ liệu riêng tư

Không ISR, public CDN cache hoặc shared `use cache` cho space, expenses, charts, chats, session và media. Set private/no-store ở response và fetch phù hợp pinned Next version. Không dựa vào default caching đang thay đổi giữa Next versions. Public category/currency catalog và normalized FX snapshots không chứa user data có thể cache riêng; grants/permission checks luôn request-scoped. Test user A rồi B trên cùng deployment, RSC prefetch/navigation và stale session để bắt cross-tenant cache leaks.

Không bỏ key vào `next.config` env, `NEXT_PUBLIC_*`, error page, HTML hoặc Flight payload. NEXT_PUBLIC values inline lúc build; server values đi qua Vercel environment secrets. Dùng môi trường Preview riêng với test data, không tự cấp production keys cho mọi branch.

## Vercel limits đã đối chiếu

[Vercel function limitations](https://vercel.com/docs/functions/limitations), đọc2026-11-30: request body mặc định4,5MB;20MiB là opt-in Public Beta cho một số runtime, không được assume đã bật. Response body mặc định4,5MB trừ streamed response. Spec dùng Node.js, upload file≤3MiB sau optional client resize (original≤10MiB), server decode/reencode lại; processed image≤2MiB. Không chỉ đổi runtime rồi tiếp tục gửi nguyên10MiB qua route.

Giữ app AI deadline60s; configure function duration có headroom (target90s khi plan hỗ trợ), bounded upstream calls và durable usage reservations. Duration/billing/concurrency phải kiểm tra trên actual Vercel plan, không hứa có unlimited capacity. Stream CSV lớn sau authorization hoặc bounded job download, không gửi một buffered response vượt limit. Không dùng server memory/filesystem làm durable cooldown, queue, session hoặc ảnh; chúng vẫn nằm ở Postgres/Storage.

Private images không chạy qua public optimizer cache. Same-origin authorized image proxy dùng browser cookie; chọn img/next/image unoptimized. Original ảnh không được gửi tới AI mặc định.

## Background work

Invite-context expiry, media purge và retention có durable DB state/retries. Không fire-and-forget sau response rồi giả định Vercel giữ process sống. Scheduler/worker có server authentication, idempotency và bounded batches; chọn tần suất theo actual plan hoặc Supabase scheduler khi triển khai. Không cho biết URL là đủ để gọi admin job. Chưa provision scheduler trong bước đổi stack.

## Env migration

Next.js tự đọc root `.env.local`, không tự đọc `.env.server.local`. Public và server values đã hợp nhất vào file600 này; credential/key rings giữ nguyên. Bản cũ backup ngoài project trong `.personal-tools/env-backups/voyara/`. `.env.services.local` tiếp tục là provisioning checklist. Hosted Vercel không có Supabase Edge built-ins: cấu hình project keys và app secrets tường minh trong từng scope Development/Preview/Production. Local origin dự kiến `https://localhost:3000`; chưa đổi redirect settings trên Supabase cloud.

[Next.js environment guide](https://nextjs.org/docs/app/guides/environment-variables) xác nhận NEXT_PUBLIC values được bundle lúc build; unprefixed values ở server. Test chạy NODE_ENV=test không tự load `.env.local`: dùng isolated test env/fixture secrets, không đọc production/local credentials vào CI.

## Acceptance bổ sung

Bundle/sourcemap/HTML/RSC không có secrets; private data không cache chéo user; direct route/action calls không bypass quyền; Supabase config thiếu thì fail closed; no-role client không nhận elevated key; ảnh original lớn được xử lý/reject đúng trước platform limit; AI timeout/retry không mất budget hoặc vượt free cooldown. Không deploy hoặc bật default AI chỉ vì migration env đã xong.
