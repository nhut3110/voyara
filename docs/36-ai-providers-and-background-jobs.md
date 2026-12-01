# AI providers, chat và xử lý nền

## Phạm vi bản này

Trợ lý ưu tiên ghi chi phí và trả lời câu hỏi đơn giản về app, phép tính hoặc sổ chi tiêu. Không làm lập lịch, gợi ý địa điểm hay nghiên cứu du lịch. Thông tin rõ thì gọi tool ngay; dùng ngày/tiền tệ/người chi mặc định đáng tin cậy. Chỉ hỏi một câu khi thiếu dữ kiện bắt buộc hoặc số tiền mâu thuẫn. Auto-execute mặc định cho cấu hình mới; giữ lựa chọn tắt đã có của owner. Backend vẫn kiểm tra evidence, FX, quyền và idempotency; prompt không thay thế validation.

## Provider

Owner lưu tối đa 10 hồ sơ/space: tên, base URL, model và API key write-only. Cần Google reauthentication trong 5 phút gần nhất để kiểm tra, thêm, chuyển hoặc xóa key. Tải `/models`, chọn model, probe tool calling rồi mới lưu; proof có hạn 10 phút và gắn actor/space/URL/model/fingerprint. Probe gửi `stream:false` rõ ràng và có timeout 30 giây.

Chuyển giữa tắt, mặc định và provider đã lưu không cần nhập lại key. Tắt không xóa hồ sơ. Xóa hồ sơ đang dùng xóa cả credential runtime, chuyển về mặc định; xóa space/đổi owner dọn hồ sơ và Vault secret. Owner mới không thừa hưởng key owner cũ. Conflict dùng settings version, ghi cấu hình được khóa theo space để tránh đua ownership/version/quota profile.

Custom endpoint production chỉ HTTPS/443, không userinfo/query/fragment/path traversal/IP literal. Transport resolve toàn bộ DNS, chặn mọi IP private/reserved/metadata/link-local kể cả IPv4-mapped IPv6, pin DNS vào connection thật và không theo redirect. Kiểm tra này áp dụng cả `/models`, probe và completion. Ngoại lệ development chỉ đúng `http://localhost:20128/v1`, đồng thời NODE_ENV và APP_ENV phải là development và AI_DEV_PROVIDER_BASE_URL phải khớp chính xác. Không mở ngoại lệ trên Vercel/production.

## Mã hóa và giới hạn của cam kết

Key được AES-256-GCM trước khi đưa vào Supabase Vault. Mỗi envelope có salt HKDF và nonce ngẫu nhiên; derivation/AAD gắn owner UUID, space UUID, base URL và model. Root keyring độc lập ở môi trường server, ngoài database/Vault. Sửa ciphertext hoặc tráo key sang owner/space/provider khác làm xác thực GCM thất bại. Có version để quay vòng key, giữ version cũ đến khi rewrap hết.

Database + Vault dump riêng lẻ không đủ giải mã. UUID owner không phải bí mật; bảo vệ nằm ở root key ngoài DB và authenticated encryption. Đây KHÔNG phải zero knowledge: người kiểm soát server/worker cùng môi trường có thể lấy plaintext khi app gọi provider. Muốn cả operator cũng không đọc được cần owner mở khóa phía client bằng bí mật không lưu server, hoặc mô hình client/KMS khác; khi đó không thể hứa worker chạy tự động lúc owner offline theo thiết kế hiện tại. Không cam kết “không thể hack”.

Khóa legacy chỉ nằm trong Vault mà chưa có application envelope sẽ bị từ chối khi đọc. Owner phải kiểm tra và lưu lại key bằng giao diện mới trước khi dùng. Đã kiểm tra project hiện tại không còn active credential plaintext trong đợt triển khai này. Không trả key/envelope về client, không ghi key vào log hay prompt. Stream text được bounded/redact, kể cả key bị chia qua nhiều chunk. Tên tool phải thuộc allowlist trước khi gửi event; tool arguments echo credential đang dùng sẽ bị từ chối, không ghi vào draft.

## Chat UI

Tham khảo Chat/Reasoning/Chain of Thought/Prompt Input của shadcn AI Elements, nhưng giữ nền Radix/shadcn hiện hữu; không trộn Base UI. Composer cao 44px khi ngắn, tự tăng tối đa 160px, Enter gửi, Shift+Enter xuống dòng và tôn trọng IME. Không thêm nút microphone/upload khi chưa có chức năng tương ứng.

Hiển thị các bước thực tế: queued, đang chờ model, đang gọi tool, hoàn tất/lỗi. Chỉ hiện tiến trình dễ hiểu từ trạng thái thực tế và tool: đọc yêu cầu, kiểm tra khoản chi/tỷ giá, lưu khoản chi, chuẩn bị câu trả lời. Không stream, render hoặc lưu mới raw reasoning/payload của provider; field reasoning cũ không được trả trong history mới, replay event cũ được đổi thành status. Không tạo chain-of-thought giả. Người dùng có thể mở lịch sử các bước sau reload. Assistant text không bọc card, input và dock không tràn ngang. Theo dõi cuối hội thoại khi đang ở gần cuối; không kéo người dùng xuống khi họ chủ động đọc phía trên.

## Vì sao tách worker

When AI_BACKGROUND_JOBS_ENABLED=true, the messages endpoint validates and durably enqueues, returning HTTP202. Production compute is Cloudflare Workers + Queues Free with a Hyperdrive binding to Supabase. Queue UUIDs invoke the shared AI/ledger engine outside Vercel. The standalone Node entry remains a local development alternative.

Production queue delivery owns the invocation until the turn ends; a minute cron only recovers leases and wakes queued IDs. The optional local Node worker uses LISTEN/NOTIFY, a five-second server DB fallback sweep and a fifteen-second heartbeat. Neither mode uses client HTTP polling. Claims use FOR UPDATE SKIP LOCKED and a sixty-second lease.

Delegated user JWT cùng payload được mã hóa trong job bằng keyring AI_JOB riêng (không chia sẻ khóa login/session), AAD gắn job/user/space; không lưu refresh token vào queue. Token bị xóa ngay khi job terminal; queued job hết hạn sau 30 phút. Worker tiếp tục dùng user JWT/RLS, re-authorize tool và xác nhận settings/lease trước các bước; không biến tool ledger thành service-role bypass. Provider đổi hoặc tắt giữa lượt sẽ chặn bước tiếp theo.

## WebSocket và resume

Events được ghi trước vào private.ai_job_events theo sequence rồi broadcast riêng trên `voyara-ai:<spaceId>:<actorId>`. Policy yêu cầu actor trùng auth.uid và live session/membership. Client không có INSERT/broadcast-write policy. Trước khi gửi nội dung worker kiểm tra lại session; nếu không còn hợp lệ chỉ gửi metadata yêu cầu snapshot, endpoint snapshot sẽ kiểm tra quyền hiện tại. Owner space không đọc được job/chat riêng của partner.

Client subscribe trước, đọc snapshot và dedup sequence; thiếu sequence hoặc WebSocket reconnect thì tải phần còn thiếu. Không dùng interval HTTP để giả realtime. Rời trang chỉ ngắt theo dõi, không hủy worker. Mở lại hội thoại sẽ phát hiện job active và tiếp tục theo dõi; job đã xong đọc từ lịch sử. Cache riêng theo user/space như shell hiện tại; mutations invalidate, snapshot/event APIs private/no-store, không prefetch enqueue hoặc model calls.

Provider I/O được retry ngầm trước khi execute tool. Retry request enqueue cùng key/payload trả cùng job; thay payload bị từ chối với key cũ. Chống double tap ở client và giới hạn active job ở database. Worker chết sau khi có thể ghi ledger KHÔNG tự chạy lại toàn bộ job: lease recovery đánh dấu interrupted, giải phóng reservation, giữ kết quả đã lưu và báo kiểm tra sổ trước khi yêu cầu lại. Không hứa exactly-once bằng cách replay toàn bộ workflow không có checkpoint. Ledger commit theo draft vẫn idempotent.

Job/event terminal được dọn sau 24 giờ bởi worker; lịch sử hội thoại giữ retention hiện hữu. Expired queued/running job được scrub payload. Nếu không có worker heartbeat mới trong 60 giây, enqueue trả 503 rõ ràng, không tạo spinner vô hạn và không âm thầm rơi lại vào request dài trên Vercel.

## Chạy local và production

1. `node scripts/prepare-ai-key-env.mjs`: tạo AI_CREDENTIAL_KEYS_JSON/ACTIVE_KEY_VERSION độc lập trong .env.local, không in key; giữ giá trị cũ và chmod 600.
2. `node scripts/run-migrations.mjs`: gồm profiles và durable jobs.
3. `npm run ai:worker:build` rồi `npm run ai:worker` trong terminal riêng.
4. Bật AI_BACKGROUND_JOBS_ENABLED=true cho web sau khi worker khỏe. Local đã chuẩn bị worker timeout 180s/lần gọi, 900s/lượt. Budget chỉ là an toàn tài nguyên, không phải giới hạn Vercel.
5. Production: build/deploy with deploy/cloudflare/wrangler.toml. AI_DATABASE is Hyperdrive Free, query cache disabled, origin verify-full against the verified Supabase CA, origin connection limit5 (platform minimum). Application secrets stay in Cloudflare Secrets; origin DB credentials stay encrypted inside Hyperdrive. Do not copy .env into a bundle/image. Docker/Node remains optional for local or separately hosted deployments.
6. Không deploy worker local hay localhost endpoint lên production. Trên production NODE_ENV=production và AI_DEV_PROVIDER_BASE_URL trống. Bật background flag trên Vercel chỉ khi host worker đã được cấu hình/kiểm tra. Không có worker production tự xuất hiện chỉ nhờ deploy Next.js.

Supabase provides database/realtime; production AI compute is Cloudflare Workers + Queues + Hyperdrive within their Free allowances. This deployment uses neither a VPS nor paid Containers. It retains platform CPU, operation and fifteen-minute queue invocation ceilings.


## Cloudflare Workers + Queues (2026-12-01)

Production target: `voyara-ai`, queue `voyara-ai-jobs`, runtime Workers + Queues Free. No Containers/VPS. Web acknowledges a durable DB row then calls authenticated `/wake`; the queue carries only a UUID. `queue()` awaits one bounded turn before ack, rather than detaching AI into HTTP `waitUntil`. Minute cron only reaps leases, scrubs stale jobs and wakes queued UUIDs. Duplicate deliveries cannot claim running/terminal jobs. The existing Node entry remains available for local development.

Workers bundle static prompt/skills and precompiled Ajv validators (no runtime eval/fs). Node compatibility supports pg; a request-scoped AsyncLocalStorage pool closes on event completion, so sockets are never shared across invocations. Provider transport uses native fetch with `global_fetch_strictly_public`, strict HTTPS URL rules and refused redirects, replacing the Node DNS-pinned dispatcher. Localhost exception is not deployed. Tool authorization/evidence/FX/idempotency remain in the shared engine.

Worker turn budget is 720s, below the Queue consumer 15-minute wall-time ceiling; provider call timeout180s. Network wait does not count as CPU time, but Free CPU/subrequest/operations budgets still apply. Deployment success alone does not prove the whole engine fits those budgets; a live queued turn is required before enabling background mode. Normal queue traffic does not depend on a browser staying open. Sheets writes remain in the existing transactional outbox and deployed scheduler; worker does not receive Google OAuth secrets.

Required new web env: `AI_CREDENTIAL_ACTIVE_KEY_VERSION`, `AI_CREDENTIAL_KEYS_JSON`, `AI_JOB_ACTIVE_KEY_VERSION`, `AI_JOB_KEYS_JSON`, `AI_WORKER_URL`, `AI_WORKER_DISPATCH_SECRET`, `AI_BACKGROUND_JOBS_ENABLED`. The two AI keyrings and dispatch secret match the Worker. Worker also needs Supabase URL/publishable key, database URL, cursor signing key and current default AI config/key. It does not receive auth/invite/MFA roots, Supabase service keys or provisioning credentials. Current DB URL is administrative; a future DB role restriction requires a separate reviewed privilege migration.

Prepare an owner-only minimal file with `npm run env:prepare-ai-worker`; review before upload, and remove the temporary file afterwards. Provision: `npm run ai:cloudflare:build`, create queue once, `wrangler secret bulk <owner-only-json> --config deploy/cloudflare/wrangler.toml`, then `wrangler deploy --config deploy/cloudflare/wrangler.toml --keep-vars`. Authenticated GET `/health` must pass and an actual queue turn must finish before setting web background flag true. Production assets/secrets must not enter Git; `.ai-worker`, `.dev.vars`, `.wrangler`, `.env*` remain ignored.

Workflow `.github/workflows/deploy-cloudflare-ai.yml` watches worker adapters, shared server/lib code, prompts/contracts, CA/build scripts and dependencies on main, plus workflow_dispatch. It installs locked dependencies, runs focused contracts, builds/static-validates and deploys using `CLOUDFLARE_VOYARA_AI_TOKEN`. Deploys serialize without cancelling an active release. `--keep-vars` retains runtime configuration; changing keyrings is an explicit operator operation, never an automatic random generation in CI. UI-only changes outside those paths do not deploy the worker.

References verified 2026-12-01: https://developers.cloudflare.com/workers/platform/limits/ ; https://developers.cloudflare.com/queues/platform/pricing/ . The earlier statement that paid Containers are required applies only to the unmodified always-on Node process, not this queue runtime.

### Hyperdrive origin TLS

Live socket checks found that the Supabase pooler uses its dedicated Supabase Root 2021 CA. Do not disable certificate validation to work around STARTTLS failures. The Cloudflare adapter uses a per-invocation AI_DATABASE Hyperdrive binding, with verify-full origin TLS, the independently verified public Supabase CA, caching disabled and origin connection limit 5. Hyperdrive origin credentials are encrypted by Cloudflare and never returned in plaintext to the Worker/browser. Remove DATABASE_URL from Worker Secrets after the binding is provisioned. Node local/Vercel DSNs remain separate.

Uploading the public CA requires ssl_certs:write for the provisioning Wrangler session. Do not add this permission to the CI token. CI only deploys Workers/Queues. Background mode stays false until authenticated health and a real queued turn pass.
