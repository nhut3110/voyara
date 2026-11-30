# Cộng tác qua WebSocket

Supabase Realtime private Broadcast dùng WebSocket/WSS. Không có interval tải lại ledger. Sau commit, triggers trên spaces, expenses và space_members phát space_changed chỉ gồm space ID, loại đối tượng, ID, version và operation. Client gộp thông báo rồi đọc lại API với bộ lọc hiện tại; tổng quan server refresh, danh sách và thống kê giữ state bộ lọc. Reconnect/quay lại tab invalidate để bù sự kiện mất. Postgres vẫn là nguồn sự thật.

## Xác thực và thu hồi

Kênh `voyara:<space UUID>:<Auth session UUID>` là private. SELECT policy kiểm tra đúng session JWT, membership, live Auth session, opaque web session, MFA và trạng thái revoked/deleted. Không cấp INSERT policy cho client tự phát sự kiện ứng dụng. Server chỉ gửi tới phiên web còn hiệu lực của thành viên hiện hành. Khi gỡ thành viên, gửi thông báo thu hồi cuối tới phiên đó rồi ngừng gửi sự kiện tiếp theo; không dựa hoàn toàn vào authorization cache lúc join.

POST `/api/v1/spaces/:id/realtime` có CSRF protection cấp cấu hình kênh và Supabase user access JWT hiện hành cho SDK **chỉ trong memory**. Đây là thay đổi có chủ đích so với thiết kế token chỉ ở server: JWT có quyền Supabase/RLS thông thường của chính user, không phải token chỉ dành cho Realtime. Không trả refresh token, encryption keys hay elevated key; không lưu JWT vào localStorage/sessionStorage/cookie JS/logs. SDK tắt auth persistence. BFF xác thực lại và refresh trước expiry. CSP chỉ mở HTTPS/WSS đúng Supabase project đã cấu hình. Direct user JWT vẫn phải vượt RPC/RLS và các test authorization.

## Hiện diện và bản nháp

Presence ở schema private do BFF gán canonical user/session, không tin user ID/tên client gửi. Heartbeat 25 giây khi tab visible gia hạn hiện diện, **không polling khoản chi**. Thay đổi presence báo qua WebSocket, roster đọc lại qua API đã phân quyền; tên lấy từ profile. UI hiện initials, số người online, trạng thái kết nối; trạng thái quá60giây hết hiệu lực. Không dùng presence hoặc “đang xem/sửa” làm khóa cứng hay quyền. Cần job dọn hàng presence cũ cho vận hành lâu dài.

Form không bị tự thay khi đang nhập. Trang edit/settings báo có bản mới, giữ state local. Expense/metadata PATCH có expected version; transaction từ chối bản cũ. UI giữ bản nháp và cho xem phiên bản mới trước khi chủ động áp dụng lại; race tiếp theo vẫn được kiểm version. Delete/archive/revoke kiểm ở server/RPC.

Create expense/space và nhận mời dùng idempotency key ổn định khi retry. Nhận mời serialize cùng user/key bằng transaction advisory lock, kiểm payload hash, lock space trước invitation. Link nhiều lượt có claim duy nhất theo invitation/user và bộ đếm atomic. Link không nâng quyền thành viên đang có; người đã nhận rồi bị gỡ không dùng lại cùng link để tự quay vào.

## Bằng chứng và giới hạn

SQL tests kiểm đúng session/member, sai session/nonmember, ngừng gửi sau remove/revoke và payload không chứa tài chính/secret. Manual local đã xác nhận Google login localhost:3100, chủ và jatsu3110@gmail.com cùng space, hai avatar online, partner thêm38.000VND, phía chủ nhận frame WebSocket nhị phân space_changed resource expenses/INSERT và tổng thống kê3.724.000VND.

Còn kiểm manual conflict hai người lưu cùng bản ghi, offline/reconnect, token expiry dài hạn và tải lớn. Không coi unit tests là bằng chứng các mục này đã hoàn tất.
