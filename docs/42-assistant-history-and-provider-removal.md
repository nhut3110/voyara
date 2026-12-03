# Trợ lý: khôi phục hội thoại và xóa provider — 03/12/2026

## Màn trợ lý

Page-data tải hội thoại đầu tiên trong cùng request với danh sách/status, không dựng empty-state rồi mới gọi tiếp API history. Bootstrap chỉ có dữ liệu hội thoại thuộc actor đã xác thực. Query cache memory dùng key account + space + conversation, tươi 30 giây, GC 10 phút, không persist. Chọn hội thoại được nhớ trong cache account/space, không ghi localStorage. Có prefetch khi focus/hover một lịch sử; cold load/switch hiển thị skeleton, không hiển thị màn chào. Error có retry, không giả thành hội thoại rỗng. Auth/permission failure xóa cache tương ứng và khóa composer.

Latest bundle có timestamp bắt đầu snapshot để không ưu tiên snapshot đang xử lý chậm hơn một cache refresh mới. Sau gửi/commit/discard phải fetch mới và ghi cache. Đáp án đến trễ từ hội thoại khác chỉ được cập nhật cache của nó, không ghi đè hội thoại đang chọn. Caches bị xóa cùng QueryProvider khi sign-out/account switch. Private server APIs vẫn no-store và tự kiểm tra quyền.

Nav/sidebar/dock giữ nguyên. Chat có khung chiều cao ổn định; chỉ vùng tin nhắn/draft cuộn, header và composer nằm ngoài. Khôi phục/nhận phản hồi không gọi window.scrollTo nữa. Chỉ bám đáy nếu người đọc đang gần cuối; người đọc cuộn lên không bị giật xuống khi có text/steps mới. Khung chat/composer theo VisualViewport khi bàn phím mobile mở, không giữ min-height quá lớn. Composer vẫn tự tăng chiều cao, giữ IME-safe Enter và hỗ trợ paste dài. Empty-state chỉ xuất hiện khi thật sự không có tin nhắn; mẫu gợi ý ngắn, icon/minimal và dùng shadcn hiện có.

Kiểm chứng: unit tests cho cold skeleton, bootstrap không fetch trùng, warm restore, actor isolation, auth/error và race hai hội thoại. Browser UI fixture dùng component/CSS thật tại 390px/1440px: không tràn ngang, window.scrollY giữ 0 khi history resolve, tin nhắn cuộn trong feed và composer giữ vị trí. Đây không phải kiểm thử account/PIN production.

## Provider đã xóa những gì?

Owner có nút thùng rác ở Cài đặt → AI; có modal và PIN. Backend kiểm tra lại owner dưới row lock và expected version. Trong cùng transaction:

1. Xóa saved profile; trigger xóa envelope secret của profile trong Vault.
2. Nếu profile active, xóa credential active và bản secret active, xóa URL/model/registry/profile ID khỏi settings và tăng version để lượt đang chạy dừng ở boundary kiểm tra tiếp theo.
3. Ngắt job queued/running của space khi xóa bất kỳ profile, xóa sealed delegated payload/key version. Giữ job ID/hash và quota reservation để tránh replay tài chính và để worker recovery quyết toán lượt đang chạy.
4. Xóa connection proofs cho endpoint trong space.
5. Xóa consent origin nếu không còn profile khác hoặc platform default dùng origin đó. Không làm hỏng cấu hình khác đang dùng chung endpoint.
6. Xóa response_json của idempotency ai_turn trong space, giữ tombstone chống chạy lại. Thay payload event của các job trong space bằng thông báo kết thúc cố định; giữ sequence để client không chờ một khoảng trống. Không lưu lại response/model/draft payload trong replay kỹ thuật. Gửi snapshot_required qua private socket để client đang theo dõi tải trạng thái kết thúc.
7. Final assistant message và idempotency response ghi trong transaction có khóa space/settings; version đổi thì từ chối ghi, tránh lượt đang chạy tạo lại bản sao vừa dọn.
8. Sau xóa, reset query snapshots của assistant/settings trong tab hiện tại và các tab cùng browser qua BroadcastChannel; xóa plaintext form key/URL/proof cả khi gỡ profile inactive.

Không xóa chi tiêu hoặc lịch sử chat khi xóa provider; chúng là dữ liệu của người dùng. Vẫn có thể còn metadata model/hoạt động trong lịch sử và số liệu sử dụng, không phải bản cấu hình/credential. Xóa inactive profile cũng tăng version để tránh stale writes. Sai owner/version/profile làm rollback toàn bộ; không xóa lẻ secret.

Không thể hứa “không còn dấu vết ở mọi nơi”: ứng dụng không điều khiển backup/PITR/log bên Supabase/nhà cung cấp hoặc bản sao người dùng tự lưu. Request upstream đã gửi có thể hoàn tất trước boundary kế tiếp. Khóa dùng chung ở profile khác không bị tự thu hồi. Muốn làm vô hiệu các bản sao của API key, owner cần revoke/rotate key tại nhà cung cấp. Không có API revoke chung cho mọi OpenAI-compatible provider.

DB fixture tests dùng fallback secret rows cô lập để kiểm tra trigger/transaction cleanup, không bật fallback hay xóa provider thật trên production. Kiểm tra target và active secret đều không đọc được sau xóa, proof/unused consent gone, queued payload bị xóa, cấu hình khác được giữ và lỗi owner/version không làm mất secret.

## Logging và config worker

AI worker console hiện dùng thông báo cố định, không chủ động ghi base URL/API key/payload. Cấu hình Cloudflare bổ sung `observability.logs.invocation_logs=false` và `observability.traces.enabled=false`/`persist=false`; vẫn giữ diagnostic console cố định. Thay đổi này cần deploy worker mới có hiệu lực, không xóa hồi tố log nền tảng. Không có env hay migration mới.

Cleanup replay áp dụng toàn space vì schema job chưa gắn profile ID; không đoán model ID để quy thuộc lịch sử. Lịch sử chat/draft/chi tiêu vẫn giữ nguyên, bao gồm nội dung do người dùng tự gõ; đây không phải thao tác xóa hội thoại hay tìm-xóa credential người dùng đã tự dán vào nội dung. Bộ đếm quota/chống spam và ID/hash không chứa cấu hình kết nối được giữ lại. DB tests kiểm tra cả running-job fence, replay scrub, tombstone và reservation còn nguyên. Unit test kiểm tra job terminal không còn event kết thúc stream ngay.
