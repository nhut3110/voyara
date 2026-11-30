# PostgreSQL từ máy local vào Supabase cloud

Đã cấu hình ngày2026-11-30 theo yêu cầu user, đúng project Voyara `xpvdekrjktbhxjkmmbxv`. Password lấy từ nội dung user chuẩn bị trong tab Whisper và lưu trực tiếp vào ignored .env.local dưới dạng percent-encoded trong URL; không dùng clipboard hoặc đưa vào docs/templates/logs. Không đổi/reset password ở Supabase.

## Hai biến server-only

| Biến | Connection | Cách dùng |
|---|---|---|
| DATABASE_URL | Session pooler aws-0-ap-northeast-1.pooler.supabase.com:5432, database postgres, project-qualified login | Mặc định cho tools/migrations từ local qua IPv4; đã kết nối thật |
| DIRECT_URL | db.xpvdekrjktbhxjkmmbxv.supabase.co:5432, database postgres | Direct connection lấy từ dashboard; IPv6 mặc định, chỉ dùng khi mạng/client hỗ trợ. Chưa probe đường direct trong bước này |

Cả hai có sslmode=require. URL đã percent-encode password để dấu đặc biệt không làm sai userinfo/host. .env.local giữ mode0600 và ignore rule hiện có; .env.server.example chỉ thêm hai placeholders rỗng. Không thêm raw password duplicate hoặc đưa credentials vào NEXT_PUBLIC/client props. Các key Auth/API/application cũ được giữ nguyên.

Đây là **client chạy ở local kết nối DB cloud**, không tạo Supabase database local/Docker. PostgreSQL URL có quyền cao phục vụ migration/admin tooling, không thay user-JWT/RLS clients của BFF và không cần upload lên Vercel runtime chỉ để ứng dụng gọi REST/Auth. Next.js tự đọc .env.local khi scaffold; tool migration riêng phải load file này bằng dotenv loader phù hợp, không giả định shell đã export biến hoặc source file theo cú pháp shell.

## Bằng chứng kiểm tra

[Read-only connection check](evidence/postgres-local-connection-2026-11-30.json): TLS client connection có thật; current_database=postgres, current_user=postgres; explicit transaction_read_only=on; has_schema_privilege(public, CREATE)=true. Chỉ SELECT metadata trong transaction READ ONLY, không tạo bảng/user/extension, apply DDL hoặc sửa ledger.

Driver PostgreSQL được cài trong virtualenv tạm ngoài repo để probe, không scaffold app/package.json hoặc thay system Python. psql CLI chưa được cài ở máy trong bước này; khi chọn migration framework ở P1, dùng DATABASE_URL này và pinned tool dependencies. Có credentials để chạy DDL không đồng nghĩa schema/migration/RLS của Voyara đã được triển khai.

Session pooler không được assume sẽ giữ mọi startup option: test cuối dùng BEGIN/SET TRANSACTION READ ONLY và SET LOCAL timeout trong transaction. Các migration cần session features phải kiểm compatibility tool trước apply; không thay sang transaction-pooler port6543 cho migration chỉ vì đó là lựa chọn phổ biến cho serverless.
