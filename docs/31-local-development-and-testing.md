# Dev và test local

Node >=22, npm và ignored `.env.local` có khóa server đã chuẩn bị. Chạy:

```sh
npm ci
npm run dev:doctor
npm run dev
```

Mở **http://localhost:3100**. Script cố định origin/cổng và đặt APP_ENV development trong tiến trình con; không sửa env Vercel/Git. Nếu cổng bận, script dừng thay vì tự chuyển cổng làm hỏng OAuth. Cổng3000 hiện thuộc dự án khác nên không dừng nó. Khi cần cổng khác: `VOYARA_DEV_PORT=3101 npm run dev` và đăng ký callback đúng cổng trước.

## Google login

Supabase Auth URL allowlist đã thêm `http://localhost:3100/auth/callback` và `https://localhost:3100/auth/callback`, giữ Site URL production. Callback Google Cloud vẫn là `https://xpvdekrjktbhxjkmmbxv.supabase.co/auth/v1/callback`. App callback không khớp allowlist sẽ bị Supabase đưa về Site URL; đây là nguyên nhân local từng quay sang Vercel. HTTP loopback dùng cookie không Secure; HTTPS dùng __Host/Secure. Giữ PKCE/state/CSRF và JWT signature verification.

`npm run dev:https` là tùy chọn khi certificate local được máy tin cậy. Không bỏ qua cảnh báo certificate. Mặc định HTTP localhost tránh yêu cầu này. Đã kiểm Google login local bằng cả chủ và jatsu3110@gmail.com.

## Phạm vi môi trường

Chế độ trên chạy UI/BFF **ở local nhưng Auth/database/Storage/Realtime ở cloud đã cấu hình**. Dùng space tên rõ [TEST] và dữ liệu giả. Không gọi đây là database cô lập; không chạy fixture TRUNCATE trên cloud. Doctor chỉ đọc env/migration/broker, không tạo user/migration hoặc in credential. `npm run db:migrate` là bước riêng thay schema, cần review trước chạy.

Kiểm thử SQL cô lập:

```sh
npm run test:db:up
npm run test:db
```

Postgres15 riêng bind127.0.0.1:55439, DB voyara_test; credentials fixture trong compose không dùng cho cloud. Bootstrap có guard exact loopback+tên voyara_test. DB này mô phỏng Auth/Storage/Vault cho SQL tests, không cung cấp Google OAuth/WebSocket. Test quyền broker dùng stub. Kiểm WebSocket thật qua app local ở trên hoặc full Supabase stack được provision riêng.

## Build và manual test

```sh
npm run lint
npm run typecheck
npm run build
npm run test
npm run verify:bundle
```

Build dùng webpack đã kiểm chứng trên máy này; test production HTTP tự mở cổng3499. Dừng dev khi build/test production để tránh xung đột output .next. Sau build: `APP_ORIGIN=http://localhost:3100 npm start -- -p 3100 -H localhost`. Typecheck sau thêm/xóa route có thể cần build/typegen để cập nhật Next generated types.

Manual hai tài khoản dùng hai Chrome profiles độc lập: chủ vominhnhut31102002@gmail.com và partner jatsu3110@gmail.com, cùng localhost:3100. Tạo/nhận mời từ UI, không Admin createUser, giả Google identity hoặc copy cookie giữa profiles. Kiểm CRUD, stage/category/currency filters, tổng, link một/nhiều lần/email-bound, revoke/archive và conflict. Ghi rõ fixture, bản code đang chạy và bước thực sự quan sát được.

## Google Sheets retry worker

`npm run dev:sheets-worker` chạy sweeper local mỗi 5 giây, xác thực bằng `SHEETS_SYNC_WORKER_SECRET`; không phải polling dữ liệu cộng tác. CRUD thường dispatch sau response qua Next `after()`. Production dùng `scripts/configure-sheets-scheduler.mjs` với `SHEETS_SCHEDULER_ORIGIN=https://voyara-nhut3110.vercel.app` sau khi deploy worker/env: pg_cron mỗi phút gọi pg_net, bearer lấy từ Vault. Script không in secret; chưa chạy script không đồng nghĩa đã có scheduler production. Không chạy cron trước khi cùng worker secret có trên production.

Đã quan sát 5 khoản trên Sheet thật, khoản AI 38 CNY = 144400 VND và bản sửa owner v2 tại cùng row slot; pending=0, state=up_to_date. Model mặc định local hiện là `mistralai/mistral-large-4-1t-a52b`; production chưa thay env. Cần người dùng đồng ý gửi nội dung tới provider trước khi chat.

## Chọn Google Sheet có sẵn

Code sử dụng Google Picker với quyền `drive.file` và yêu cầu owner xác thực lại. Cần bật Google Picker API trong project OAuth, tạo **browser API key riêng** giới hạn API Picker và HTTP referrer chính xác cho `localhost:3100` và domain production; điền `GOOGLE_PICKER_API_KEY` và `GOOGLE_PICKER_APP_ID` (project number). App ID local được lấy từ tiền tố số của OAuth client ID nếu có. Không dùng secret server làm browser key. Token Google Picker chỉ tồn tại trong memory, refresh token vẫn ở Vault. Chưa có key thì nút chọn file không hiện; tạo bảng mới vẫn hoạt động.

`node scripts/configure-sheets-scheduler.mjs` chỉ chạy sau khi production có cùng worker secret, và thêm job dọn presence cũ. Cron và API key cần được provision riêng cho từng môi trường. Chưa thực hiện cấu hình trên Vercel/Google Cloud trong lần cập nhật code này.

`npm run env:prepare-integrations` chuẩn bị tệp env mode0600 trong `/private/tmp` từ `.env.local`, không in giá trị và không đụng Vercel/Git global. Script từ chối ghi đè tệp đã có để không vô tình đổi secret đang được scheduler dùng. Import đúng môi trường Production; Picker chỉ được đưa vào khi đủ cả browser key và project number.

Trạng thái setup: Picker API và browser key giới hạn đã tạo; key và project number đã được lưu vào Vercel Production. Env local vẫn cần `GOOGLE_PICKER_API_KEY`. Job retry production đã được tạo ở trạng thái paused và chỉ bật sau khi deploy worker; job dọn presence chạy 15 phút/lần.
