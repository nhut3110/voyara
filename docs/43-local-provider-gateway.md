# Local provider gateway — 03/12/2026

## Luồng gọi và phạm vi

Voyara production → HTTPS Quick Tunnel → gateway `127.0.0.1:20129` → provider `127.0.0.1:20128/v1`.
Monitor chỉ bind `127.0.0.1:20130`; tuyệt đối không tunnel cổng monitor hoặc cổng provider gốc.

Đây là gateway tạm thời trên máy owner; không thay AI default, key hay env Vercel/Cloudflare worker. Owner thêm connection như custom provider của space. Chưa tự thay provider của bất kỳ space production nào.

## Chính sách cổng public

- Chỉ `GET /v1/models`, `POST /v1/chat/completions`; mọi route đều cần gateway Bearer key. Query/path khác trả 404. Không passthrough API quản trị, files, embeddings, responses hay proxy URL.
- Model duy nhất `wkm-ai/gpt-6-luna`; sai model trả 403 trước upstream. Không alias tên model đắt hơn, không fallback model. Kiểm tra cả model envelope upstream; chấp nhận đúng canonical ID hoặc `gpt-6-luna`, còn lại từ chối.
- Body JSON tối đa 512KiB, 200 messages, allowlist top-level fields để ngăn override tuyến gọi; output token tối đa 8192, mặc định 4096. Tối đa 3 lượt đồng thời, 60 completion/phút, tổng 600 request/phút. Đây là lớp giới hạn gateway, không phải hạn mức thanh toán của provider.
- Gateway thay key riêng bằng upstream key chỉ khi gọi địa chỉ loopback cố định. Không chuyển redirect, không forward client headers/cookies hay upstream headers/debug/errors. Lỗi chỉ có code cố định. Nếu response chứa literal key hoặc upstream URL, fail closed.
- SSE yêu cầu `[DONE]`; thiếu frame kết thúc được báo lỗi thay vì giả thành thành công. Lấy `usage` nếu provider báo; không ước lượng token từ độ dài chuỗi. Trên tunnel thử ngày03/12, JSON và SSE đều hoạt động; Quick Tunnel là công cụ thử nghiệm, không SLA cho streaming lâu dài.

## Monitor và dữ liệu

Mở <http://127.0.0.1:20130>. Dùng React + shadcn primitives, theme token hiện có; font hệ thống cho bundle standalone, không tải CDN.

Có tổng request/lỗi/đang chạy, input/output/total token đã báo trong24giờ, biểu đồ request theo giờ và150 request gần nhất. Cập nhật qua SSE **local**, không polling API. Poll500ms bên server chỉ kiểm tra file thu hồi key/pause; không gọi provider.

SQLite lưu tối đa3ngày/20.000 lượt, cleanup mỗi phút. Trường lưu: request ID gateway, thời gian, API enum, model allowed/blocked, HTTP status, lỗi enum, duration, token counts và HMAC nguồn IP. Không lưu key, raw IP, prompt, response, tool arguments, authorization, user-agent hay raw URL. Token thiếu được đánh dấu unknown; số tổng chỉ là phần provider đã báo, không phải đối soát hóa đơn chính thức. Burst vượt600/phút không ghi từng dòng để tránh làm đầy đĩa.

`source` là mã nguồn băm có salt, không phải danh tính người dùng; IP egress/IPv6 có thể thay đổi. 401/403 hoặc nguồn lạ là dấu hiệu cần kiểm tra, không tự chứng minh bị lộ key. Chưa có cảnh báo ngoài máy hay cơ chế phát hiện mọi hành vi lạm dụng. Người giữ gateway key vẫn có thể dùng Luna trong giới hạn gateway; giám sát không thay thế thu hồi.

## Credentials và vận hành

Tất cả state ở `.provider-gateway/` (gitignored), directory0700 và credential/connection/db files0600. Upstream key lấy từ cấu hình local hiện có; key mới ngẫu nhiên256bit dành riêng gateway. Không gửi key vào chat, git hay bundle monitor.

```sh
npm run gateway:init       # chỉ chạy lần đầu, không ghi đè key đang dùng
npm run gateway:build
npm run gateway:start     # gateway + quick tunnel + caffeinate cho gateway
npm run gateway:probe     # chờ tunnel có URL, test thật và ghi connection.private.json
npm run gateway:status
npm run gateway:pause     # ngừng nhận mới, abort active trong khoảng0,5s
npm run gateway:resume
npm run gateway:rotate    # vô hiệu key cũ, abort active; cập nhật connection file
npm run gateway:restart   # chỉ restart gateway, giữ tunnel URL
npm run gateway:stop      # tắt gateway/tunnel/caffeinate của chính dự án
```

Dùng `.provider-gateway/connection.private.json` để điền Base URL/API key/model vào provider production; file không phải endpoint public. Sau rotate phải thay key của saved provider (xóa/thêm lại nếu giao diện chỉ hỗ trợ write-only), không thể tiếp tục dùng key cũ. Pause/stop giữ log metadata để xem lại, không xóa lịch sử theo dõi.

Tunnel hiện chạy background tạm thời, không cài global service/LaunchAgent, không tự khởi động sau reboot. `caffeinate -i` ngăn idle sleep khi gateway chạy; không bảo đảm khi đóng nắp, máy tắt, mất điện/mạng hay provider local dừng. Khởi động lại tunnel có thể đổi URL; cần ghi connection mới và cập nhật custom provider. Muốn URL ổn định lâu dài cần named tunnel/hostname cố định. Chỉ track traffic đi qua gateway này, không quan sát những client gọi provider gốc hoặc một key khác trực tiếp.

## Kiểm chứng

- Integration fixtures: auth/models, route isolation, model/field blocking, upstream key substitution, safe errors/secret echo, JSON/SSE usage, missing token status, pause/rotation, monitor Host/Origin fencing, abort active và local push.
- Public smoke: `/models` trả đúng một Luna; thiếu key401, model khác403, monitor404. JSON/SSE thật đều200 và báo usage2724input+5output=2729token/lượt ở lần đầu. Các401/403 trong monitor ban đầu là probe có chủ đích.
- Monitor390px/1440px, không tràn trang hoặc browser errors. Không tự suy từ smoke này rằng toàn bộ AI production của space đã được test.
