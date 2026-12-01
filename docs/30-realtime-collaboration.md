# Cộng tác qua WebSocket

Supabase Realtime private Broadcast dùng WebSocket/WSS. Không có interval tải lại ledger. Sau commit, triggers trên spaces, expenses và space_members phát space_changed chỉ gồm space ID, loại đối tượng, ID, version và operation. Client gộp thông báo rồi đọc lại API với bộ lọc hiện tại; tổng quan server refresh, danh sách và thống kê giữ state bộ lọc. Reconnect/quay lại tab invalidate để bù sự kiện mất. Postgres vẫn là nguồn sự thật.

## Xác thực và thu hồi

Kênh `voyara:<space UUID>:<Auth session UUID>` là private. SELECT policy kiểm tra đúng session JWT, membership, live Auth session, opaque web session, MFA và trạng thái revoked/deleted. Không cấp INSERT policy cho client tự phát sự kiện ứng dụng. Server chỉ gửi tới phiên web còn hiệu lực của thành viên hiện hành. Khi gỡ thành viên, gửi thông báo thu hồi cuối tới phiên đó rồi ngừng gửi sự kiện tiếp theo; không dựa hoàn toàn vào authorization cache lúc join.

POST `/api/v1/spaces/:id/realtime` có CSRF protection cấp cấu hình kênh và Supabase user access JWT hiện hành cho SDK **chỉ trong memory**. Đây là thay đổi có chủ đích so với thiết kế token chỉ ở server: JWT có quyền Supabase/RLS thông thường của chính user, không phải token chỉ dành cho Realtime. Không trả refresh token, encryption keys hay elevated key; không lưu JWT vào localStorage/sessionStorage/cookie JS/logs. SDK tắt auth persistence. BFF xác thực lại và refresh trước expiry. CSP chỉ mở HTTPS/WSS đúng Supabase project đã cấu hình. Direct user JWT vẫn phải vượt RPC/RLS và các test authorization.

## Hiện diện và bản nháp

Presence sử dụng Supabase Realtime Presence trên private topic `voyara-presence:<space-id>`, cùng kết nối WebSocket với channel broadcast; không có HTTP heartbeat hoặc polling định kỳ. Policy riêng chỉ cho phép thành viên với session hợp lệ nhận/gửi extension `presence`; channel broadcast session-scoped và kiểm tra thu hồi quyền vẫn giữ nguyên. Khi socket đồng bộ join/leave hoặc người dùng đổi khoản đang xem, client gửi danh sách ticket đã mã hóa đến BFF để xác minh session, membership, profile và expense thuộc space; không tin tên hoặc user ID do client tự khai. Ticket chỉ là tín hiệu UI và có thể được thành viên khác quan sát/phát lại trong thời hạn token: presence và “đang xem/sửa” không bao giờ là khóa cứng, bằng chứng danh tính hay quyền. UI ẩn presence khi channel lỗi. Token Realtime được gia hạn theo hạn token, reconnect có exponential backoff; các request này không phải polling. Migration `20261201000200_socket_presence.sql` là additive, giữ endpoint cũ cho client trước khi rollout. Cần xác minh đa người dùng và thu hồi quyền trên môi trường realtime thật khi phát hành.

Form không bị tự thay khi đang nhập. Trang edit/settings báo có bản mới, giữ state local. Expense/metadata PATCH có expected version; transaction từ chối bản cũ. UI giữ bản nháp và cho xem phiên bản mới trước khi chủ động áp dụng lại; race tiếp theo vẫn được kiểm version. Delete/archive/revoke kiểm ở server/RPC.

Create expense/space và nhận mời dùng idempotency key ổn định khi retry. Nhận mời serialize cùng user/key bằng transaction advisory lock, kiểm payload hash, lock space trước invitation. Link nhiều lượt có claim duy nhất theo invitation/user và bộ đếm atomic. Link không nâng quyền thành viên đang có; người đã nhận rồi bị gỡ không dùng lại cùng link để tự quay vào.

## Bằng chứng và giới hạn

SQL tests kiểm đúng session/member, sai session/nonmember, ngừng gửi sau remove/revoke và payload không chứa tài chính/secret. Manual local đã xác nhận Google login localhost:3100, chủ và jatsu3110@gmail.com cùng space, hai avatar online, partner thêm38.000VND, phía chủ nhận frame WebSocket nhị phân space_changed resource expenses/INSERT và tổng thống kê3.724.000VND.

Còn kiểm manual conflict hai người lưu cùng bản ghi, offline/reconnect, token expiry dài hạn và tải lớn. Không coi unit tests là bằng chứng các mục này đã hoàn tất.
