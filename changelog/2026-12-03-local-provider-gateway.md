# 2026-12-03 — Local provider gateway (local only)

- Tunnel tạm thời qua gateway có key riêng, chỉ cho model GPT6Luna và2endpoint OpenAI-compatible cần thiết; không expose API gốc/monitor.
- Monitor local shadcn: request/status/model, token đã báo, biểu đồ theo giờ, nhật ký metadata3ngày; push SSE local, không ghi prompt/key/raw IP.
- Thêm lệnh start/stop/restart/status/pause/resume/rotate, giới hạn gateway và test bảo mật/runtime.
- Không có migration/env cloud mới; không thay provider hay secrets production. Runtime credentials/URL/SQLite/bundle gitignored.
