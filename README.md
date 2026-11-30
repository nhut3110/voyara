# Voyara

**Every journey, beautifully accounted for.**

Ứng dụng web quản lý chi tiêu du lịch theo space, ưu tiên mobile và responsive cho tablet/desktop. Tên Voyara là tên làm việc; chưa xác nhận nhãn hiệu hay tên miền.

Trạng thái: ứng dụng Next.js App Router + TypeScript + Supabase đã triển khai. Chạy `npm run dev:doctor` rồi `npm run dev`, mở **http://localhost:3100**. Xem [dev/test local](docs/31-local-development-and-testing.md) và [cộng tác WebSocket](docs/30-realtime-collaboration.md).

## Đọc từ đâu

1. [Product brief và phạm vi](docs/01-product.md)
2. [Luồng và thiết kế trải nghiệm](docs/02-ux.md)
3. [Tiền tệ và phép tính](docs/03-money-and-fx.md) — đọc trước khi implement form khoản chi.
4. [Quyền, auth và giới hạn hai space](docs/04-security-and-permissions.md)
5. [Dữ liệu và ràng buộc database](docs/05-data-model.md)
6. [Kiến trúc và API](docs/06-architecture-and-api.md)
7. [AI, vault và chống lạm dụng](docs/07-ai.md)
8. [Ảnh và Supabase Storage](docs/08-media.md)
9. [Biểu đồ và thống kê](docs/09-analytics.md)
10. [QA và tiêu chí nghiệm thu](docs/10-quality.md)
11. [Kế hoạch triển khai theo phase](docs/11-delivery.md)
12. [Nguồn nghiên cứu và quyết định](docs/12-research-and-decisions.md)
13. [Danh mục category/icon](docs/13-categories.md)
14. [Ánh xạ yêu cầu → spec → QA → phase](docs/14-traceability.md)
15. [Kết quả kiểm tra bộ tài liệu](docs/15-spec-validation.md)
16. [Environment và các service cần chuẩn bị](docs/16-environment-and-services.md)
17. [Người chi dạng member/tên tự do và note](docs/17-expense-payer-and-note.md)
18. [Trạng thái cấu hình Supabase và NVIDIA](docs/18-service-readiness.md)
19. [Thiết kế Next.js và deploy Vercel](docs/19-nextjs-vercel.md)
20. [Google Login v1 và auth mở rộng](docs/20-auth-google-username.md)
21. [Design system và quy tắc shadcn/ui](docs/21-design-system.md) — token màu/typo/layout và quy tắc import component; coding rules ở [AGENTS.md](AGENTS.md).

22. [Chi phí chuẩn bị và các giai đoạn chuyến đi](docs/22-trip-stages-and-preparation.md)
23. [Google Sheets: OAuth, đồng bộ CRUD và vận hành](docs/23-google-sheets-sync.md)

24. [Cấu hình Auth thực tế và Google Login public](docs/24-auth-provisioning-and-public-launch.md)

25. [Auth foundation và roadmap provider/credential](docs/25-auth-extensibility-and-roadmap.md)

26. [Review trước implementation: gaps và thứ tự xử lý](docs/26-pre-implementation-review.md)

27. [Logo, OG image và metadata](docs/27-brand-assets-and-metadata.md)

28. [Kết nối PostgreSQL từ local vào Supabase cloud](docs/28-local-postgres-connection.md)

Env templates: [frontend](.env.example), [server/Vercel](.env.server.example), [service provisioning](.env.services.example). Không có credential thật. Space chưa cấu hình AI sẽ inherit provider mặc định nếu operator bật; free có cooldown tối thiểu5giây/account. Default AI key nằm ở server secrets; key riêng của space nằm trong Vault.

Các hợp đồng máy đọc được nằm trong [contracts/](docs/contracts/): currency catalog ISO 4217, category catalog, tool schemas và test vectors tài chính. Prompt nằm trong [prompts/](docs/prompts/).

## OpenSpec

Thay đổi đầu tiên: [launch-voyara](openspec/changes/launch-voyara/proposal.md). `proposal.md` mô tả phạm vi; `design.md` ghi quyết định kỹ thuật; các delta spec trong `specs/` quy định SHALL và scenario; `tasks.md` là checklist triển khai chưa hoàn thành. `openspec/specs/` chưa có baseline vì sản phẩm chưa implement; chỉ archive change sau khi code và kiểm thử đạt yêu cầu.

```sh
openspec status --change launch-voyara
openspec validate launch-voyara --strict --no-interactive
```

Tài liệu diễn giải viết tiếng Việt; requirement/scenario OpenSpec và JSON contract dùng tiếng Anh để giữ định dạng kiểm chứng nhất quán. Nếu có mâu thuẫn: requirement OpenSpec và contract đã version hóa là đầu vào để xử lý; phải sửa đồng bộ tài liệu trước khi code, không tự chọn hành vi trái nhau.
