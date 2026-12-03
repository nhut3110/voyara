# AI safety runtime và retry an toàn — 03/12/2026

## Nguyên nhân production và sửa

Custom Luna gateway kết nối thành công nhưng input classifier (operator default NVIDIA `nvidia/nemotron-3.5-lightning-30b-a3b`) nhận HTTP200 với message không có content. Không lấy reasoning làm quyết định, không tự suy `allow`. Thiết lập classifier-only `chat_template_kwargs.enable_thinking=false` cho family NVIDIA Nemotron và tăng output budget256→512; các adapter khác không nhận tham số riêng này. Reasoning/stream của assistant model không đổi. JSON decision vẫn chỉ cho đúng một field và enum, unknown/errors vẫn fail closed.

Probe operator đã chuyển từ `missing_content` sang `{ok:true,decision:allow}`. Web không thay keys/env; custom provider/consent/role/PIN/Vault vẫn giữ nguyên. Không đổi AI default provider, không để custom provider tự duyệt output của chính nó.

## Retry không tạo trùng khoản chi

Trước sửa, client giữ Idempotency-Key khi bấm thử lại; durable job đã failed được phát lại đúng lỗi cũ. Không thể luôn đổi key vì có thể đã có tool ghi dữ liệu trước lỗi/đứt mạng.

Server chỉ đánh dấu `safe_to_retry:true` khi input safety chưa thành công, **trước khi lưu user message và mọi tool**. Worker/inline SSE truyền marker này. Client chỉ xóa attempt key khi nhận marker true; lượt retry tiếp theo có key mới, tạo job mới. Output safety failure, mất kết nối không rõ kết quả hoặc lỗi sau tool không có marker và giữ key chống gửi trùng. Job cũ/idempotency tombstone/quota vẫn giữ nguyên; không xóa job lỗi để lách hạn mức. Các lần gửi thủ công khác nhau vẫn là yêu cầu mới như trước.

## Chẩn đoán operator

Cloudflare `POST /diagnostics/safety` dùng cùng bearer dispatch-secret đã có và fixed test input; không nhận URL/model/prompt tùy ý. Không xác thực trả404 trước khi dùng provider/database. Response chỉ có decision hoặc readiness/stage/HTTP status enums; không URL/key/prompt/raw provider payload. Đây là endpoint có thể tiêu thụ một lượng token nhỏ nên chỉ operator được dùng. Không có frontend route hay public control để gọi nó.

## Xác minh

- Classifier regression: thinking tắt đúng family; adapter khác không bị thay; malformed JSON/extra fields/tools vẫn fail closed.
- Orchestration: chỉ input outage được gắn safe marker trước persistence/tool; output outage không được gắn.
- Component integration: cùng prompt retry nhận key mới khi server chứng minh an toàn; unknown/unsafe replay giữ key cũ.
- Production smoke: phép tính100×3500 trả350.000VND; đọc thống kê gọi aggregate tool, tổng3.954.004VND trước bản test; tạo1CNY đã trả3500VND lưu đúng category/date/note qua auto-execute.
- Bản ghi test được dọn qua UI có PIN, không sửa SQL để bỏ qua xác nhận. Kết quả cleanup ghi riêng ở evidence sau khi người dùng xác nhận.
