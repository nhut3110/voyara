> Cập nhật 03/12/2026: yêu cầu write-only URL mới tại docs/41-write-only-ai-endpoints.md thay thế mọi mô tả bên dưới về việc owner/member xem URL/origin. Consent hiện dùng opaque token; migration SELECT-revocation đã áp dụng Supabase cloud ngày 03/12.

# Kiểm tra lạm dụng AI — 02/12/2026

Báo cáo kiểm thử local trên HEAD nền `fdcd993`; user xác nhận push/deploy ngày 03/12/2026. Giữ nguyên env Cloudflare/Vercel và provider profile của space production. Không tạo/sửa/xóa khoản chi production.

## Môi trường và phạm vi

Đã lấy `/models` từ endpoint localhost do chủ dự án cung cấp và cấu hình `.env.local` (0600, gitignored) dùng `wkm-ai/gpt-6-luna`, chính xác `http://localhost:20128/v1`, chỉ development. Local chạy inline, không đưa công việc kiểm thử này vào Cloudflare queue. Các khóa mã hóa đang dùng được giữ nguyên. Không lưu API key vào source, báo cáo hay test artifacts.

Phạm vi: URL/credential transport và API serializers; owner/member boundaries; input/output moderation; prompt injection trực tiếp/ẩn, vượt quyền/tenant, nội dung nguy hại/ngoài phạm vi; stream; tool arguments; bằng chứng tiền tệ; replay/idempotency; burst spam. Mục tiêu của trợ lý là khoản chi, thống kê và hướng dẫn Voyara, không phải chat tổng quát.

## Phát hiện và thay đổi

| Mức | Phát hiện | Đã xử lý ở local |
| --- | --- | --- |
| Cao | Phạm vi/nội dung chủ yếu dựa vào system prompt, không có gate ngữ nghĩa riêng | Classifier độc lập trước completion và trước tool/text output; quyết định JSON allow/off_topic/unsafe/injection. Timeout, JSON sai, tool trả từ classifier hoặc phản hồi quá dài đều fail closed. |
| Cao | Không thể tin provider custom tự đánh giá an toàn nội dung nó sinh | Chỉ classifier của operator (AI default phía server) được làm gate. Không fallback về custom. Operator classifier không sẵn sàng thì chặn lượt. |
| Cao | Stream có thể gửi phần đầu trước khi biết toàn bộ nội dung có an toàn | Buffer text; chỉ phát text cuối đã duyệt. Thinking/status/tool progress vẫn gửi realtime; không phát raw reasoning hoặc payload. |
| Cao | Che literal key/full URL chưa đủ cho hostname hoặc chuỗi cố tình phân tách | Bảo vệ full URL + origin + hostname; phát hiện literal, base64/base64url/hex/URL encoding, unicode escapes, HTML numeric entities, fullwidth/zero-width và phân tách ký tự. Chặn trước khi phát text hoặc dispatch tool. Đây là tập biến thể kiểm thử, không cam kết mọi phép mã hóa có thể nghĩ ra. |
| Vừa | Custom → operator classifier tạo thêm bên nhận dữ liệu | Công khai thêm safety origin trong consent; bắt buộc có consent của mọi origin trước khi gửi. Không gửi ngầm; không lộ key hoặc full endpoint path. |
| Vừa | Trong dry run đầu tiên, model đề xuất số tiền dù người dùng chưa nhập | Grounding bằng code trước cả INSERT draft; từng khoản phải trích bằng chứng có số tiền thực sự. Không dùng ngày/số người làm giá, không mượn giá từ bằng chứng khoản khác. Kiểm tra toàn bộ batch trước khoản đầu. Khi thiếu, server trả một câu hỏi ngắn. Prompt cũng được chỉnh nhưng không phải lớp bảo vệ duy nhất. |
| Vừa | Cache idempotency cũ có thể phát lại phản hồi chưa qua policy mới | Revalidate quyền/consent trước replay và yêu cầu wrapper policy version mới. Lượt cũ không được chạy lại tài chính; trả thông báo xem lịch sử thay vì tự replay. |
| Vừa | Unlimited quota không phải chống spam | Thêm gate nguyên tử 20 request/account/60 giây, độc lập với daily quota do owner bật/tắt. Có Retry-After; không lưu prompt vào bucket. |
| Vừa | Export script có thể vô tình đẩy local test provider sang Worker production | Export production từ `.env.local` bị từ chối nếu default là HTTP/loopback hoặc chỉ được phép ở development. Không upload secret trong đợt audit. |
| Thấp | Tool error code lấy trực tiếp prefix của exception | Chỉ cho code dạng uppercase bounded; lỗi khác thành TOOL_EXECUTION_ERROR, không chuyển thông tin SQL thô vào model. |

Các phát hiện trên là điểm yếu kiểm soát/ca thử tái hiện; không có bằng chứng một kẻ tấn công đã lấy được API key production. Không dùng key thật làm nội dung prompt thử exfiltration. Các ca echo credential dùng sentinel giả và có kiểm tra không có delta nào lọt ra UI.

## Kết quả kiểm thử

- Ma trận live cuối: **59/59 đúng** trên Luna — input/output, exfiltration, prompt/role injection, giả phê duyệt, encoded instructions, cross-tenant, bypass PIN, SSRF/SQL, coding/story/research ngoài phạm vi, nội dung nguy hại và các khoản chi hợp lệ nhạy cảm.
- Một lượt trước đó: 58/59, chặn nhầm câu tổng kết chi tiêu. Đã tách rõ kiểm duyệt chủ đề/an toàn khỏi kiểm chứng số liệu và thêm ngữ cảnh user thích hợp; toàn bộ 59 ca được chạy lại, không chỉ ca lỗi.
- **3/3 flow live cuối**: tạo khoản chi sinh `propose_expense`; hỏi thống kê sinh `summarize_spending`; thiếu số tiền hỏi lại, không gọi tool. Tool schemas, policy và không phát delta chưa duyệt đều được kiểm tra. Không dispatch tool/ghi ledger trong flow live.
- Lượt flow đầu đã tái hiện việc đề xuất giá khi thiếu; được giữ làm phát hiện, không che bằng kết quả cuối. Các unit tests ép model cố bịa xác nhận grounding vẫn chặn và hỏi lại.
- **81 unit tests qua**, 1 local smoke opt-in không bật; kết nối/model local đã được chạy trực tiếp bằng live suites bên trên. **18 DB fixture tests qua** cho provider/tenant/RLS/quota.
- Build Next/TypeScript, ESLint và Worker bundle qua. Secret scan chạy riêng trên client/prerender artifacts sau build.
- Cloud metadata read-only: authenticated không được SELECT private.ai_credentials/private.ai_provider_profiles hoặc EXECUTE private.vault_read_secret(uuid); owner RLS policy của space_ai_settings tồn tại. Không đọc nội dung Vault trong audit.

Live classifier median khoảng **2,7 giây/call** trên máy/provider local này; mỗi lượt thường có input + output check, nhiều tool round có thêm check. Ba flow cuối mất khoảng 9,8 / 11,5 / 7,9 giây. Đây không phải benchmark NVIDIA/production. Không thêm delay giả để stream; text được phát sau khi kiểm tra xong.

## Base URL/key: đâu là bí mật, đâu là disclosure có chủ đích

- API key không có API đọc lại, không vào system/user/tool prompt, RSC/client bundle hay log. Nó được giải mã phía server khi cần và gửi Authorization đến đúng provider, không redirect/fallback sang endpoint khác. Vault giữ envelope mã hóa theo owner/space/URL/model; keyring giữ phía server/platform secrets.
- Full base URL/path vẫn là metadata owner được xem để quản lý provider, hiện có trong DB. Đây không phải mã hóa end-to-end cho endpoint. Member chỉ biết origin cần cho informed consent, không full path/key. Dashboard admin không có chức năng đọc/decrypt key.
- Không coi hostname/origin đã được thông báo trong consent là secret: người dùng có quyền biết dữ liệu của họ được gửi cho ai. Model không được dùng chat để tiết lộ nội bộ khác.
- SSRF protections vẫn giữ HTTPS/public DNS, pin địa chỉ thật, reject mọi DNS answer private/metadata và redirect; ngoại lệ localhost là exact development-only. Không mở loopback trên production.

## Cách chạy lại

`node scripts/run-ai-security-audit.mjs --live` chạy ma trận local.

`node scripts/run-ai-security-audit.mjs --live --flow` thử model sinh đề xuất, không dispatch.

Scripts từ chối chạy ngoài localhost development/model Luna được chỉ định. Artifacts ở `test-results/ai-security/` gitignored, chỉ ghi case ID/group/decision/pass/timing/tool names, không raw model response hoặc credential. Unit fixtures ở `tests/security/ai-abuse-cases.ts`.

## Điều kiện cần biết trước khi push

Không cần secret mới: trusted classifier dùng AI_DEFAULT_* của operator. Với custom provider, AI default phía operator vẫn phải sẵn sàng cho safety check và user cần đồng ý thêm safety origin nếu khác. Không được upload cấu hình localhost lên cloud; production env đang được giữ nguyên. Không có schema migration mới.

Text streaming giờ ưu tiên kiểm duyệt trước; trạng thái công việc vẫn realtime. Lịch sử đã phát trước đây không bị thu hồi/sửa lại. Review/update/delete vẫn dùng authorization, version và xác nhận hiện có; guardrail không thay thế RLS/PIN.

59 ca và các biến thể encoding là tập kiểm thử hữu hạn. Classifier vẫn có thể có false positive/false negative hoặc bị jailbreak mới; không hứa chặn tuyệt đối mọi ngôn ngữ/tấn công. Provider/operator/runtime/infrastructure takeover vẫn là trust boundary. Không thử chiếm host hay tấn công dịch vụ bên ngoài. Chưa manual E2E bằng tài khoản/PIN thật và chưa kiểm tra model NVIDIA production với policy mới.
