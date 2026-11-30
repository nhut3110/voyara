# Google Sheets: kết nối và đồng bộ một chiều

Trạng thái: solution/spec có đối chiếu tài liệu chính thức ngày2026-11-30; chưa enable Google APIs, OAuth grant, queue/cron hay gọi Sheets trên dữ liệu thật. Không cần thêm spreadsheet SaaS, Apps Script do user cài hoặc service account phải share thủ công. Supabase là nguồn chính; Sheets là projection tùy chọn để user theo dõi.

## 1. Scope và UX

Owner bật tại Space settings → Integrations → Google Sheets. Chọn “Tạo file mới trong Google Drive” hoặc “Chọn file của tôi” qua Google Picker, review các fields và xác nhận backfill. Mỗi space tối đa1destination active; một spreadsheet chỉ gắn1space active trong Voyara để tránh nhầm dữ liệu. Create-file timeout có outcome unknown: persist creation intent trước gọi, gắn appProperties/marker qua Drive khi dùng create và reconcile files thuộc app trước retry; không tự tạo file mới vô hạn. Không xóa file mơ hồ. File có thể chứa tab cá nhân khác, app chỉ tạo/quản lý các tab có metadata nhận diện. Không overwrite tab có sẵn chỉ vì trùng tên.

Đồng bộ **create/read snapshot/update/delete của expense** và ảnh hưởng tới totals/space metadata; đổi title, category, payer, note opt-in, date, stage, FX đều theo latest committed state. Không nhập thay đổi từ Sheet về Voyara. User dùng filter view hoặc tab riêng để phân tích, không sửa/sort vật lý/xóa hàng trong tab managed. UI ghi rõ “Thay đổi ở đây không sửa dữ liệu trong Voyara”. Two-way sync là extension khác vì cần conflict resolution, quyền, FX validation và xử lý delete.

Màn settings có account an toàn, file title/link owner-only, include-notes defaultOFF, last synced at, pending count, sync lag và “Đồng bộ lại / Chọn lại file / Ngắt kết nối”. States: disabled, connecting, backfilling, syncing, up_to_date, retrying, needs_reauth, paused_structure_changed, capacity_reached, needs_attention, paused_archived, disconnected. Đổi file không mất ledger; old destination chỉ ngừng cập nhật. Thêm note về external copies khi bật hoặc đổi scope.

Mục tiêu khỏe mạnh: p95 expense→Sheet≤15giây khi immediate dispatch thành công; recovery từ durable sweep trong khoảng60–120giây khi không có backlog. Đây là mục tiêu phải benchmark, **không cam kết real-time tức thì/SLA**. UI chỉ báo synced khi write đã được xác nhận và watermark đã bắt kịp target, không ngay khi save expense xong.

## 2. OAuth và tối thiểu quyền

Tách **Google Sign-In (Supabase)** khỏi **Google Sheets authorization (Next server OAuth)**. V1 user đăng nhập Google; Google account kết nối Sheets có thể khác account sign-in. Future credential provider vẫn dùng cùng integration boundary, không cần rewrite. Không lấy Supabase provider_token làm refresh credential lâu dài, không yêu cầu bật Google Sign-In mới dùng integration.

Dùng Google OAuth Web client dành riêng integration; callback `https://<app-origin>/api/v1/integrations/google-sheets/callback`, khác cả Supabase callback và app sign-in callback. Request `openid email https://www.googleapis.com/auth/drive.file`, offline access để có refresh token; không xin `drive`, `drive.readonly` hoặc quyền `spreadsheets` cho toàn bộ files. drive.file là scope recommended/non-sensitive, đủ thao tác Sheets cho file được app tạo/chọn/ủy quyền. Không giả định dán URL bất kỳ sẽ có access; user phải chọn qua Picker nếu file chưa thuộc grant. Workspace administrator vẫn có thể chặn app.

Authorization start là owner-only mutation với CSRF, recent auth/MFA theo policy. State random one-use≤10phút, gắn session/user/space/action và expected connection version; authorization-code flow + PKCE S256 khi SDK/flow hỗ trợ, không dùng implicit. Callback kiểm state/session/expiry/owner hiện tại rồi exchange server-side, verify ID token issuer/audience/nonce/sub/email_verified. Không tin submitted email làm Google identity. User từ chối/đổi owner trong lúc OAuth thì không tạo connection. Redirect path cố định, không token trong app URL.

Refresh token chỉ lưu **Supabase Vault** sau xác nhận export, access token server memory/cache mã hóa giới hạn hạn sử dụng; token refresh serialize theo grant. Không ghi raw credential vào jobs/log/client/API. First consent dùng offline và prompt consent nếu cần refresh token; callback thiếu refresh token chỉ reuse grant cùng verified Google sub/client khi hợp lệ, không ghi đè token cũ bằng null hoặc reuse token account khác. invalid_grant→needs_reauth, không loop consent hoặc retry vô hạn.

**Google Picker web cần access token trong JavaScript.** Đây là ngoại lệ có chủ đích so với server-only integration execution: chỉ trả Google drive.file **access token** cho owner sau authorization, trong isolated client picker flow, giữ memory và clear khi đóng; không refresh token, Supabase token hoặc client secret. Không hứa token chỉ tồn tại60giây: expiry do Google cấp, thường khoảng1giờ; app dùng expires_at thật. Không localStorage/sessionStorage/IndexedDB/analytics capture; CSP giới hạn origins chính thức cần thiết, không third-party widget khác. Client API key của Picker là public/restricted HTTP-referrer + API restrictions, không phải OAuth secret. BFF vẫn validate spreadsheet ID, Google MIME spreadsheet, edit capability và grant bằng server API; Picker result không đủ tin cậy để gắn file.

OAuth app external ở Testing có refresh token cho drive.file thường hết hạn sau7ngày; production cần consent screen/publishing, domain/privacy/deletion policy và verification phù hợp. Không hứa non-sensitive đồng nghĩa không có review/brand requirements. Không tự tạo OAuth client/keys hoặc cấp quyền trong bước docs này.

## 3. Workbook projection

Tab managed gắn `connection_id`, `space_id`, `schema_version`, `generation_id` bằng developer metadata; row1 là header, freeze + filter view, style theo palette Voyara. Metadata không chứa token. Ví dụ tên `Voyara Expenses`, `Voyara Summary`, `Voyara Meta`; ID tab là canonical, title chỉ hiển thị. Không mutate unrelated tabs, permissions hoặc file public-sharing settings.

Expense columns v1:

`expense_id, expense_version, expense_stage, payment_date, title, category_slug, category_label, payer_kind, payer_name, original_currency, original_amount, original_amount_minor, home_currency, home_amount, home_amount_minor, fx_mode, rate_home_per_original, fx_observed_date, fx_provider, note, has_attachment, created_at, updated_at, record_status, source_sequence`.

Không có ảnh/Storage URL/signed link, email thành viên, user IDs không cần thiết, chat/draft, API key, invitation token hoặc Vault reference. Note chỉ export sau owner opt-in; tắt note clear private snapshot notes và enqueue clear note column của mọi managed live/staging/old-generation tabs; chỉ mark scope applied sau cleanup xác nhận. Payer label là dữ liệu export đã disclosure. Summary gồm exact total/home code/count, breakdown stage/category/payer và last-as-of từ server snapshot; không dùng công thức người dùng nhập làm authority. Meta ghi timezone, catalog/schema version, source watermark và cảnh báo one-way.

Mọi text không tin cậy dùng explicit `userEnteredValue.stringValue`; nếu dùng values API phải `valueInputOption=RAW`, không USER_ENTERED. Tiền canonical major/minor và rate cũng xuất dạng **exact text** để tránh Google/JS number làm mất precision, auto-date/currency formatting hoặc formula injection. Không encode title/note thành formula/hyperlink. Sheet Summary hiển thị tổng canonical; user muốn tính thêm ở tab riêng có thể convert values có hiểu giới hạn15digits. Không claim native numeric formulas bảo toàn mọi amount. Dates ISO text và timestamps UTC text, timezone space ghi riêng.

Soft delete expense clear toàn bộ financial/text fields ở slot và giữ technical ID/version/sequence + record_status=deleted; expense không còn xuất hiện trong summary. Không chỉ thêm dòng “delete event” để dữ liệu cũ vẫn nhìn như active. Restore nếu hỗ trợ ghi lại latest state. Tất cả date/stage scope được export: prep không bị bỏ do nằm ngoài trip range.

## 4. Durable outbox, worker và near-real-time

Chọn **transactional Postgres outbox + Supabase Cron** và bounded Next.js Node worker, không thêm Redis/queue SaaS. Ledger DB transaction, kể cả direct allowed RPC, ghi expense/revision + tăng `spaces.export_sequence` + outbox marker trong cùng commit; rollback không phát event. Direct table DML bị revoke, hoặc trigger bắt buộc coverage toàn write paths. UI request không gọi Google trong transaction và Google lỗi không rollback khoản chi. Marker chỉ có identifiers/version, worker đọc latest projection sau kiểm quyền/consent; không copy note/token vào queue payload.

Một counter tuần tự theo space được increment dưới row lock trong transaction: commit order không dựa global sequence có thể có gaps/out-of-order. Worker coalesce dirty expense IDs và latest summary watermark, giữ partial delivery state để stale update/delete không hồi sinh version cũ. Outbox unique(space,source_sequence) và indexed pending/next_attempt_at; retain acknowledged events7ngày cho debug tối thiểu, dead-letter identifiers30ngày, xóa theo space purge. Nếu chưa có connection, không tích lũy job vô hạn: chỉ tăng sequence, initial backfill snapshot lấy hiện trạng khi kết nối.

Sau commit BFF gửi **best-effort** authenticated kick, có thể dùng after() trong execution budget; durable outbox vẫn là bảo đảm phục hồi nếu process chết trước kick. Supabase Cron chạy mỗi phút, gọi bounded worker qua pg_net với secret trong Vault, không phụ thuộc browser mở tab. Không dùng Vercel Hobby Cron cho per-minute retry vì tài liệu hiện tại chỉ cho daily; các scheduling sản phẩm mới của Vercel cần review riêng, không giả định free/unlimited.

Worker endpoint private (không cookie auth), chỉ POST, Bearer random scheduler secret, constant-time compare, request/body cap và throttle. Secret trong Vercel server env và Supabase Vault; không đặt trong URL/query/cron SQL literal. Cron chỉ gọi origin/path cố định. Worker lấy batch qua narrow service-owned RPC, xác nhận connection active, space chưa deleted, current owner=authorized exporting owner, owner account active và consent version/generation còn khớp trước mỗi Google dispatch. Privileged worker là ngoại lệ audited, không dùng general tenant service-role query rồi tin ID job. JWT/RLS user paths vẫn nguyên vẹn.

Baseline: worker budget≤30giây mỗi invocation, batch≤200rows và JSON≤1MiB, Google timeout20giây; điều chỉnh theo measured deployment duration. Một dispatcher ở cron, không một cron job cho mỗi space. Lease per connection≥90giây, heartbeat, concurrency1, bounded global concurrency. Lock order cho ledger/export: quota rows nếu có → space row → expense/connection rows → outbox; dùng thống nhất để tránh deadlock với transfer/delete. Nếu backlog không xử lý đủ với current plan, hiển thị lag và tăng worker capacity qua ADR, không tạo recursive unbounded self-invocations. Đây là added scheduler infrastructure, phải provision/verify, không coi env là đã chạy.

## 5. Idempotency, backfill và cấu trúc bị sửa

Không dùng append() mù cho mọi retry. Mỗi expense có **slot hàng cố định** trong connection generation, mapping unique(connection,generation,expense_id) và unique row index được reserve transactionally. New entries allocate slots; updates overwrite cùng slot bằng latest state; delete clear slot, không physical delete/shift rows. Retry cùng slot+state là idempotent, không thêm expense trùng. Hidden technical columns vẫn có header/metadata; warning/protection cho managed tab không được coi là security chống chủ file sửa.

Backfill: chụp consistent DB snapshot+watermark W trong một DB transaction vào private snapshot rows rồi đóng transaction (không giữ DB transaction mở qua Google calls); snapshot content chỉ projection đã consent, TTL24giờ, backend-only và purge khi revoke/delete/transfer/noteOFF. Sau đó ghi vào hidden **staging tabs** theo chunks; chỉ publish khi snapshot hoàn chỉnh và kiểm generation/owner. Atomic Sheets batch đổi tab visibility/names/metadata để publish bộ tabs cùng generation, giữ nguyên unrelated tabs; phát lại events>W rồi mark watermark. Crash resume bằng persistent generation/cursor, không tạo file/tab mới cho mỗi retry. Rebuild cũng dùng staged generation, không clear live tab rồi bỏ trống khi API chết giữa chừng. Old managed generation cleanup idempotent sau publish; không xóa tab user chưa được app nhận diện.

Google hỗ trợ atomic **một batch request**, không distributed transaction với Postgres. Không claim exactly-once Google writes dù queue có visibility window. Mỗi batch có technical version/sequence; update per-row plus summary/meta watermark khi tất cả event≤watermark đã được áp dụng. Callback worker cũ không được advance DB watermark bằng lease cũ. Network timeout là outcome unknown: kiểm lại remote technical columns/state trước retry, giữ connection unsettled và reconcile latest state; delayed request cũ vẫn có thể gây stale remote state tạm thời. Không có Google-side fencing/CAS cho giá trị hàng: single-worker+idempotent slots+post-timeout reconciliation giảm rủi ro, **chỉ bảo đảm eventual convergence khi hết lỗi, không linearizable real-time**.

Trước mỗi batch kiểm metadata/schema, tab IDs và identity/slot positions của các rows bị sửa. Physical sort/insert/delete/header rewrite hoặc missing tab→pause_structure_changed, không ghi theo stale row index. User có lựa chọn “Dựng lại tab Voyara” được preview phạm vi/confirm; không overwrite vùng lạ. Giữa check và write vẫn có thể user sửa; khuyến nghị filter views, protection warning và periodic full technical-ID reconciliation để phát hiện rồi rebuild. Custom spreadsheet không phải storage đáng tin cậy để quyết định quyền/app ledger.

Default cap50.000active expense rows và50.000allocated slots/generation; nearing capacity trigger staged compaction, vượt active cap→capacity_reached và giữ ledger hoạt động. Payload luôn chunk theo row+byte limit; provider cell/file limits kiểm metadata thực, không hardcode free unlimited. Sweep đối chiếu technical IDs/versions và totals ít nhất mỗi24giờ cho connection active, cộng explicit Resync; quota limiter có quyền ưu tiên pending CRUD, không full read mọi phút. Old generations và content-bearing staging tabs phải cleanup sau fail/cancel; job audit không giữ nội dung expense.

## 6. Rate limits và retry

Nguồn Google hiện ghi reads/writes mỗi loại300requests/minute/project,60/minute/user/project; recommended payload≤2MB, request timeout tối đa180giây upstream. App dùng body≤1MiB và deadline ngắn hơn theo Vercel, không dựa timeout upstream. Những con số này là snapshot tài liệu, không phải quota đã cấp riêng cho Voyara.

Distributed limiter riêng read/write: default240/minute/project,48/minute/Google-sub/project, đếm mọi operation cả Picker validation, retry, backfill, reconcile; app limits ≤ live effective quota. Coalesce nhiều expense trong một batch nhưng byte/latency vẫn bounded. 429/5xx/network→exponential full-jitter backoff base2giây cap15phút, honor Retry-After; retries tối đa10lần trước needs_attention/manual retry, events không mất; token invalid không retry vô hạn. 401 refresh tối đa1lần/attempt; invalid_grant→needs_reauth;403phân biệt quota vs permission,404→file unavailable (không khẳng định file bị xóa). Invalid row/schema không block âm thầm mọi connection, quarantine riêng và báo trạng thái.

Ghi accepted sequence, last_attempt/confirmed_at, safe error code, next_retry và backlog count; không raw Google response/token/title/note trong logs. Callback lỗi không ảnh hưởng Google Sign-In session.

## 7. Quyền, vòng đời và dữ liệu đã export

Chỉ owner xem destination/account chi tiết, connect/change scope/rebuild/disconnect; editor/viewer không tự xuất liên tục cả space bằng integration. Họ vẫn có CSV theo quyền hiện tại. Owner phải xác nhận dữ liệu chung của space sẽ được sao chép sang Google và tuân theo **ACL của spreadsheet**. App không auto-share file cho partner, không bật anyone-with-link. Một người bị remove khỏi Voyara vẫn có thể đọc bản Sheet nếu owner đã share Google quyền riêng; UI cảnh báo rõ, không hứa RLS kiểm soát Google/copy/download.

Archive: pause sau flush tới sequence archive, badge paused; unarchive reconcile. Delete space/account hoặc transfer ownership: deactivate connection và invalidate generation ngay trong transaction, cancel queued jobs, detach Vault credential; không tự chuyển Google grant cho owner mới. Restore giữ disconnected. Owner mới phải connect/consent riêng. Reauth/revocation ở Google→needs_reauth. Explicit disconnect default giữ file đã export trong Drive nhưng dừng mọi future writes; thông báo bản sao còn tồn tại. Không xóa/trash file có unrelated tabs. Option “xóa dữ liệu đã export” nếu bổ sung sau phải narrow confirmed delete managed tabs, không tự nhận là toàn bộ remote copies đã xóa.

Trước outbound worker recheck current state; request đã gửi Google trước revoke có thể hoàn tất sau khi disconnect/delete/transfer. Không thể thu hồi in-flight write hoặc copies đã tải về; chờ settling/audit và ngăn dispatch mới, không hứa hard atomic cancellation. Note scope bị tắt được clear async với trạng thái pending; Google unavailable không thể hứa đã xóa note khỏi file ngay. Dừng/purge app credentials theo retention, không giữ refresh token chỉ để thực hiện cleanup remote vô hạn.

## 8. Schema và API

Private tables (không PostgREST client access):

- `google_sheet_connections`: id,space_id unique-active,exporting_owner_id,google_sub,spreadsheet_id unique-active,managed_sheet_ids,generation,state,consent_version,include_notes,last_confirmed_sequence,last_synced_at,safe_error_code,version.
- `google_oauth_grants`: connection_id,vault_refresh_secret_id,granted_scopes,google_sub,credential_version,revoked_at; một grant/connection trong v1 để isolation. Reauth replace atomically, failed consent giữ connection cũ nếu còn hợp lệ. Token revocation ở Google có thể ảnh hưởng grants khác cùng app/account; UI cảnh báo reconnect nếu cần, không hứa cách ly tuyệt đối.
- `integration_oauth_contexts`: state_hash,encrypted verifier/nonce,session/user/space,intent,expected_version,expires/consumed; dùng key ring session qua encryption context riêng, không token trong state.
- `sheet_sync_outbox`: space_id,sequence,resource_type/id,event_type,committed_at,next_attempt_at,attempts,ack_state; no raw expense contents.
- `sheet_snapshot_rows`: connection/generation, captured projection content với TTL24giờ và current-consent cleanup; đây là staging data riêng, không queue payload/log.
- `sheet_sync_runs` và `sheet_row_slots`: generation,snapshot watermark,cursor,lease/fencing version,technical state; composite same-space FKs, constraints uniqueness như mục5.

`spaces.export_sequence` là internal numeric counter. Worker private RPC đọc projection tối thiểu theo current connection consent; forbidden caller cannot enumerate queue/credential IDs. Atomic financial RPC/outbox và ownership invalidation là migration requirements trước enable integration.

Endpoints `/api/v1/spaces/:s/integrations/google-sheets`: GET safe owner status; POST `/authorize` CSRF+recent auth+idempotency; POST `/picker-token` owner CSRF, memory-only token; PUT `/destination` idempotency+expected_version+server file validation+consent; PATCH `/settings` include_notes và version; POST `/resync` rate-limited; DELETE disconnect recent auth. OAuth callback global như mục2; worker POST `/api/internal/sheets-sync` không public tenant endpoint. Nếu integration disabled, safe unavailable; ledger không cần Google env.

## 9. Service/env và rollout

Server template thêm `GOOGLE_SHEETS_ENABLED=false`, `GOOGLE_SHEETS_CLIENT_ID/CLIENT_SECRET/REDIRECT_URI`, `GOOGLE_PICKER_API_KEY/APP_ID`, `SHEETS_SYNC_WORKER_SECRET`, interval/batch/quota limits. API key/app ID được trả cho owner picker bootstrap khi cần, không đưa OAuth secret vào browser. Dedicated scheduler secret32random bytes độc lập, chỉ tạo khi provision. Google consent/provider keys nằm ở Vercel riêng integration, khác AUTH_GOOGLE_* provisioning của Supabase. Refresh keys từng user chỉ Vault, không env.

Enable Google Sheets API, Drive API, Picker API trong cùng Google Cloud project/client/app ID tương ứng; configure authorized JS origins (Picker), exact integration redirect, consent scopes/test users/publishing. Supabase Cron + pg_net + Vault phải khả dụng và endpoint execution budget được kiểm chứng; chưa bật extension/cron jobs trong docs phase. Deploy migrations and worker with flagOFF, test synthetic workbook, then owner opt-in; không gửi ledger thật trong smoke mặc định.

## 10. Acceptance — SHEET-01..12

1. OAuth Google-v1 user, Google account khác, owner change/state/code replay/CSRF, denied/expired consent và Testing7days; không leak refresh/Auth tokens.
2. drive.file chỉ truy cập file app tạo/chọn; paste unauthorized ID/foreign space/uneditable/shared drive case denied safe; no broad Drive scope. Picker memory-only token/CSP/referrer key restrictions kiểm ở browser.
3. Initial backfill+new edits concurrent, retry after crash, fixed slots, duplicate kick, update→delete và missing events→reconcile; remote reflects latest committed state sau recovery.
4. Rollback ledger→no outbox; delete expense clear financial cells; restore hợp lệ latest version; summary=ledger tất cả stages, immutable FX và totals canonical.
5.429/5xx/timeouts/outcome unknown/token revoked, concurrent workers/lease expiry và delayed old write; bounded retries, safe lag, không mark synced sớm hoặc mất job.
6. Physical sort/row insert/delete/header/tab changes, quota/cell cap và oversized payload; pause/rebuild chỉ managed tabs, không overwrite dữ liệu cá nhân.
7. Titles/notes `=IMPORTXML(...)`, `+`, `@`, newline; exact large values/minor units, ISO dates không auto-formula/rounding; noteOFF không chứa note trong bất kỳ projection.
8. Editor/viewer/non-member direct endpoints, guessed job IDs, forged worker auth, Google account mismatch và ownership transfer; worker rechecks canonical authority.
9. Disconnect/delete/transfer/archive/revoke while queued/in-flight; no new dispatch after invalidation, report in-flight/copy limitations đúng thực tế, restore không tự bật lại.
10. Google ACL không bị sửa; remove partner khỏi app không hứa revoke Sheet ACL; consent/privacy và owner-only link đúng UX.
11. Scheduler kick chết sau commit nhưng trước dispatch→cron recovery khi browser đóng; Vercel Hobby không bị yêu cầu minute cron; backpressure/daily reconcile được đo.
12. Demo workbook synthetic, p95 latency/quota/body/time limits và multi-instance evidence; không gọi static spec PASS là integration PASS.

## Nguồn đã đọc

- [Sheets scopes](https://developers.google.com/workspace/sheets/api/scopes): drive.file recommended/non-sensitive và per-file access.
- [Sheets limits](https://developers.google.com/workspace/sheets/api/limits): quotas, recommended payload, atomic per request, timeout/backoff.
- [Google OAuth web server](https://developers.google.com/identity/protocols/oauth2/web-server), [expiration](https://developers.google.com/identity/protocols/oauth2#expiration), [production policy](https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance): offline grant/refresh, Testing7days và consent readiness.
- [Picker overview](https://developers.google.com/workspace/drive/picker/guides/overview), [sample](https://developers.google.com/workspace/drive/picker/guides/sample): API key/app ID và access token trong web Picker.
- [ValueInputOption](https://developers.google.com/workspace/sheets/api/reference/rest/v4/ValueInputOption), [batch update](https://developers.google.com/workspace/sheets/api/guides/batchupdate): RAW không parse và explicit typed cell writes.
- [Supabase Cron](https://supabase.com/docs/guides/cron), [Queues](https://supabase.com/docs/guides/queues), [Cron + pg_net scheduling](https://supabase.com/docs/guides/functions/schedule-functions): Postgres scheduler và queue lựa chọn; baseline chọn outbox để tránh thêm consumer subsystem, không diễn giải queue delivery thành exactly-once Google effects.
- [Vercel cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing): Hobby daily, không dùng cho minute recovery baseline; plan/product constraints phải kiểm lại khi deploy.
