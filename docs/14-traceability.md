# Requirement traceability

Mỗi hàng ánh xạ yêu cầu sản phẩm sang tài liệu chi tiết, capability OpenSpec, kiểm thử và phase. Các test ID là kế hoạch thực hiện, không phải kết quả runtime.

| Yêu cầu | Tài liệu | OpenSpec capability | Acceptance coverage | Phase |
|---|---|---|---|---|
| Tên app, web ưu tiên mobile và responsive | 01, 02 | responsive-web | Browser/device/AA/keyboard/viewport | P1,P5 |
| Nhiều space, tên/ngày/range/điểm đến | 01, 02, 05 | spaces-quota | Setup valid/invalid range, dates retained | P1,P3 |
| Home/trip/default currencies | 01, 03 | spaces-quota,currency-fx | CNY/VND/JPY/KWD, frozen home | P2 |
| Fixed currency list chuẩn | 03, 12,contracts/currencies.json | currency-fx | Catalog version, selectable policy, scale snapshot | P2 |
| FX API mặc định | 03, 12 | currency-fx | Historical/outage/stale/pair/grant tests | P2 |
| Nhập foreign+home → suy ra rate | 03 | currency-fx | MONEY-01, 08, 18; actual debit authoritative | P2 |
| Nhập foreign+rate → suy ra home | 03 | currency-fx | MONEY-02..06; HALF_UP, no intermediate rounding | P2 |
| Không nhập hai optional fields → API | 02, 03 | currency-fx | API quote source labels, expiry and review | P2 |
| Categories đa dạng kèm icon | 13,contracts/categories.json | categories | 44 slugs/aliases, icon allowlist and licenses | P2 |
| Upload hoặc chụp memory image | 08 | private-media | MEDIA-01..03, physical Android/iOS | P2,P5 |
| Space settings/cover/metadata | 01, 02, 04, 05 | spaces-quota | Owner-only, version checks, used currency retention | P3 |
| OpenAI-compatible URL/key/models | 07 | ai-assistant | AI-05, 07; registry/SSRF/model probing | P4 |
| Vault encryption và key write-only | 04, 05, 07 | ai-assistant | AUTHZ-05, AI-06, key/log/browser isolation | P1,P4 |
| Prompt/tool suite và scope hardening | 07,prompts/,contracts/ai-tools.json | ai-assistant | AI-01..07; nineteen tools; no ledger commit tool | P4 |
| Natural language ghi chi, hiểu VND/rate | 07,prompts/expense-extraction.md | ai-assistant,expense-ledger | Missing/conflicting amounts, draft review, batch atomicity | P4 |
| Bộ chart và CSV | 09 | analytics | Exact total/filter reconciliation, formula injection | P3 |
| Google login/bootstrap/session/MFA; credential providers deferred | 04,06,20,25 | account-auth | AUTHV1-01..07, SESSION-01,02; direct JWT revocation | P1,P5 |
| Partner invite và phân quyền | 04, 05 | collaboration | AUTHZ-01..06, INVITE-01, 02 | P1,P3 |
| Tối đa mười owned spaces | 04, 05 | spaces-quota,collaboration | QUOTA-01, 02; create/restore/transfer races | P1,P3 |
| Cấm cố tình truy cập space khác | 04, 05, 06, 08, 07 | collaboration,private-media,ai-assistant,analytics | Real IDs/direct REST/RPC/Storage/AI/export denial | P1–P5 |
| Docs/OpenSpec trước code | README, 11 | launch-voyara change | Strict document validation, all implementation tasks unchecked | P0 |

## Nguyên tắc rà soát

Nếu thay quyền, quota, công thức FX hoặc cách commit AI, phải cập nhật scenario, contract, QA và docs cùng thay đổi. Khi thêm endpoint/resource mới, bổ sung denial tests vào cùng ma trận tenant thay vì mặc định service-role query đã an toàn.

## Yêu cầu bổ sung

| Yêu cầu | Tài liệu | Capability | QA | Phase |
|---|---|---|---|---|
| Bộ env và danh sách service | 16, ba env templates | environment-config | ENV-01..03 | P1,P5 |
| Default AI khi chưa settings | 07,16 | ai-assistant | AI-08 | P4 |
| Free một request mỗi5giây | 07,16 | ai-assistant | AI-09,10 | P4 |
| Chọn member hoặc nhập tên người chi | 17,05,06,tool contract | expense-ledger,analytics | PAYER-01..04 | P2,P3 |
| Note optional | 17,02,tool contract | expense-ledger | NOTE-01,02 | P2,P4 |

## Next.js/Vercel update

| Yêu cầu | Tài liệu | Capability | QA | Phase |
|---|---|---|---|---|
| Next.js server calls và Vercel deployment | 06,16,19 | environment-config | ENV-04,05 | P1,P5 |
| Upload không vượt function body limit | 08,19 | private-media | MEDIA-04 | P2,P5 |

Invite đã đổi sang link/QR: không có recipient email binding hoặc app mail sender; Auth email verification/reset là requirement riêng không bị bỏ. QA bổ sung INVITE-03,04.

## Auth hiện hành và roadmap

| Yêu cầu | Tài liệu | Capability | QA | Phase |
|---|---|---|---|---|
| Google-only, trusted UUID bootstrap không required username | 04,05,20,25 | account-auth | AUTHV1-01..05 | P1,P5 |
| Typed adapter registry và domain/session contract dùng chung | 06,25 | account-auth | AUTHV1-06 | P1 |
| External/In production trước public; không thay bằng testers | 24,25 | account-auth | AUTHV1-07 | P5 |
| Username/email/password/provider khác | future/auth-providers,25 | Deferred; separate future change | Không là v1 release gate | Future |

## Design system

| Yêu cầu | Tài liệu | Capability | QA | Phase |
|---|---|---|---|---|
| Design system: palette/typo/layout và shadcn components nhất quán | 21,contracts/design-tokens.json,AGENTS.md | responsive-web | DS-01..04 | P1,P5 |

## Trip preparation và Google Sheets

| Yêu cầu | Tài liệu | Capability | QA | Phase |
|---|---|---|---|---|
| Chuẩn bị/trong/sau chuyến đi, ngày thực trả độc lập | 22,05,06 | expense-ledger | PREP-01,03,04,07 | P1,P2 |
| Home-only hoặc currency linh hoạt, giữ FX invariants | 22,03 | currency-fx | PREP-01,02,04 | P2 |
| Stage totals/budget/AI/CSV nhất quán | 22,07,09 | analytics,ai-assistant | PREP-05,06 | P3,P4 |
| Google Sheets OAuth per-file, owner consent và privacy | 23,04 | google-sheets-sync | SHEET-01,02,07..10 | P3-S,P5 |
| Near-real-time CRUD outbox/retry/rebuild/quota | 23,05,06 | google-sheets-sync | SHEET-03..06,11,12 | P3-S,P5 |
