# Voyara design system — v2 (Spatial Frosted Bento)

Đây là chuẩn bắt buộc khi implement. Token máy đọc được ở [design-tokens.json](contracts/design-tokens.json); quy tắc cho coding agent ở [AGENTS.md](../AGENTS.md). Mọi thay đổi foundation phải cập nhật cả hai cùng spec và component gallery. Không tự chọn palette/font/radius riêng cho từng màn.

## 1. Hướng hình ảnh & Đa chế độ Sáng/Tối

Ngôn ngữ **Spatial Frosted Bento** (cảm hứng Apple Wallet × Polarsteps × Mercury): nền Cool Spatial Mist (`#F2F5F8`) ở Light mode và Deep Spatial Obsidian (`#080C12`) ở Dark mode; thẻ Bento bo mềm (`20px`) và thanh điều hướng kính mờ có cạnh khúc xạ 1px (`.glass-surface`), tự hạ về nền đặc trên thiết bị yếu (`data-perf="lite"`) hoặc `prefers-reduced-transparency: reduce`.

Hỗ trợ đầy đủ **Light / Dark / System mode** qua `next-themes` và CSS `color-scheme: light dark`, kiểm định tương phản tự động WCAG AA cho cả `colors` và `colorsDark` trong `design-tokens.json`. Đa ngôn ngữ **`vi` + `en`** qua `next-intl` (cookie `VOYARA_LOCALE`, không thêm tiền tố URL để bảo toàn OAuth callbacks và link mời).

## 2. Nền tảng shadcn/ui

- Tất cả component cơ bản dùng **shadcn/ui**, cấu hình Tailwind CSS variables, style `new-york`, neutral base và **Radix primitives** nhất quán. Khi scaffold kiểm tra CLI chính thức để chọn cấu hình tương ứng, lưu `components.json` và lockfile; không mix Radix/Base UI giữa các bản sao của cùng primitive.
- Source primitives ở `src/components/ui/`; dùng registry/CLI chính thức thay vì tự vẽ lại Button/Input/Dialog. Source được sở hữu trong repo, không coi như dependency bất biến. Không ghi đè patch accessibility khi cập nhật.
- Bắt buộc dùng các semantic classes như `bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `ring-ring`; không hardcode hex/OKLCH/RGB trong feature components. File theme là nơi duy nhất map token sang CSS variables phù hợp phiên bản Tailwind/shadcn thực tế.
- Biến thể dùng `class-variance-authority` (CVA); merge class bằng `cn()` của shadcn (`clsx` + `tailwind-merge`). Typed props, ref theo API React hiện dùng, composition/slot khi primitive hỗ trợ. Không thêm một wrapper có props xung đột với primitive.
- Tailwind utility được dùng cho layout; cấm CSS override selector sâu hoặc `!important` để sửa style component import. Thêm variant/size hoặc wrapper có ý nghĩa thay vì copy component rồi đổi vài màu.
- Không mix MUI, Ant Design, Bootstrap, Chakra hoặc một bộ primitive thứ hai. Widget chuyên dụng ngoài shadcn chỉ dùng khi không có lựa chọn phù hợp, được bọc bằng tokens và kiểm tra accessibility/license; ghi lý do vào decision log. Không dùng ngoại lệ để thay Button/Input nền tảng.

## 3. Color semantics

| Token | Giá trị light | Cách dùng |
|---|---|---|
| background / foreground | #F7F5EF / #182E35 | Nền trang / nội dung chính |
| card, popover / foreground | #FFFFFF / #182E35 | Surface nâng lên, menu |
| primary / foreground | #176B63 / #FFFFFF | CTA, selected control |
| primary-hover / active | #12594F / #0F4942 | Hover / pressed của primary |
| secondary / foreground | #E7EEEA / #24483F | Action phụ |
| muted / foreground | #EEEDE6 / #56645F | Vùng dịu / nội dung phụ vẫn đọc được |
| accent / foreground | #F4E6DD / #8A402B | Highlight ấm, không thay màu CTA |
| destructive / foreground | #B42318 / #FFFFFF | Xóa, lỗi nghiêm trọng |
| success surface / text | #E7F3EB / #22643D | Lưu thành công, trạng thái tích cực |
| warning surface / text | #FFF2D6 / #805500 | Quote cũ, gần/vượt budget; luôn có nhãn |
| info surface / text | #EAF1FA / #28588D | Hướng dẫn, thông tin |
| border / input / ring | #D9DFD8 / #7A8981 / #176B63 | Separator / control outline / focus |

`border` nhạt chỉ dùng phân tách trang/card. Control cần ranh giới để nhận biết dùng `input`, không dùng separator nhạt thay thế. `ring` focus 2px + offset 2px, phải thấy trên mọi surface; selected state thêm icon/check/text, không chỉ màu. Không dùng opacity thấp để tạo body text. Disabled là trạng thái riêng, có giải thích khi cần và không dùng thay read-only.

Bất kỳ cặp màu mới nào đều đo WCAG: chữ thường ≥4.5:1; chữ lớn ≥3:1; non-text control/focus ≥3:1 so với nền kề. Token được kiểm tra số học không thay visual/browser audit. Không đặt chữ trực tiếp trên cover ảnh: dùng surface đặc hoặc scrim đã kiểm chứng. Terracotta gốc #B55D42 chỉ là decorative brand color, không dùng body text mặc định.

## 4. Typography và tiền tệ

Font chính: **Be Vietnam Pro**, self-host bằng `next/font/google` lúc build; chỉ lấy Latin + Vietnamese, weights 400/500/600/700, `display: swap`. Fallback `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`; font tải lỗi vẫn không tràn layout. Giữ license OFL của font trong notices khi phân phối; không import runtime từ Google CDN. Không thêm font serif/display cho từng trang. Code/technical value nếu cần dùng system monospace, không dùng cho toàn bộ số tiền.

| Role | Size / line height | Weight | Dùng cho |
|---|---|---|---|
| display | 32 / 40px; desktop 40 / 48px | 700 | Landing/hero, không dùng mọi card |
| h1 | 28 / 36px; desktop 32 / 40px | 600 | Một page title |
| h2 | 22 / 30px | 600 | Section title |
| h3 | 18 / 26px | 600 | Card/dialog title |
| body | 16 / 24px | 400 | Nội dung và input |
| body-small | 14 / 20px | 400 | Nội dung phụ/table |
| label / button | 14 / 20px | 500 | Field label/action |
| caption | 12 / 18px | 400 | Metadata không quan trọng |
| amount-hero | 32 / 40px; desktop 40 / 48px | 600 | Tổng chi chính |
| amount-row | 16 / 24px | 600 | Giá trị từng khoản |

Không dùng chữ dưới12px. Input luôn ≥16px trên mobile để tránh iOS auto-zoom. Tiền dùng `tabular-nums`, căn phải trong list/table, không letter spacing âm; currency code kèm số và giữ cùng nhóm. Dùng formatter locale/currency chuẩn theo money contract; `¥` không đứng một mình. Foreign amount là primary ở item khoản chi, home amount là secondary; overview/chart dùng home amount chính và ghi code rõ. Số lớn được wrap/đổi layout, không cắt mất chữ số bằng ellipsis. Caption không chứa thông tin duy nhất cần thiết để hiểu tỉ giá hoặc lỗi.

## 5. Spacing, layout, shape và elevation

- Spacing scale: 0,4,8,12,16,20,24,32,40,48,64px; khoảng cách chính theo bội4. Hairline1px, focus2px và optical alignment có thể ngoài scale; không dùng tọa độ ngẫu nhiên để vá layout.
- Page padding mobile16px, tablet24px, desktop32px; section gap24px mobile/32px desktop; card padding16/24px; form field gap20px, label-to-control8px, control-to-help6px (ngoại lệ typography cố định).
- Breakpoints theo Tailwind: sm640, md768, lg1024, xl1280, 2xl1536px. Thiết kế từ360px. Sidebar từ lg; mobile bottom nav ở dưới lg. Main max1440px; reading max768px; form max640px. Không ép full-width form trên desktop.
- Mobile navbar min-height64px cộng safe-area bottom; nội dung có bottom padding đủ navbar/action và safe-area. Form CTA không bị bàn phím che. Header/action sticky phải kiểm tra viewport động, scroll và focus.
- Radius nền tảng10px: control10, card16, large dialog/sheet20, badge/avatar pill. Shadow chỉ cho card nổi nhẹ hoặc popover/dialog; card danh sách mặc định border và không shadow. Không stack nhiều shadow lên nội dung. Z-index: base0, sticky20, navigation30, overlay50, toast60, tooltip70; nested portals phải kiểm tra thực tế để focus/tooltip không nằm sau dialog.
- Control min-height44px; primary mobile/full form48px; textarea min-height96px; icon-only hit target44×44px dù icon18–20px. Compact32px chỉ dùng cho desktop pointer chính xác với hành vi tương đương qua keyboard; không dùng trên phone/coarse pointer.
- Icon thống nhất Lucide, stroke2, size20px mặc định,16px metadata,24px nav. Tên icon category từ catalog hiện có; icon-only có accessible name, tooltip không thay tên. Không trộn emoji/filled icon vào cùng hệ control.

## 6. Component mapping và contract

| Nhu cầu | Nền tảng shadcn | Rule |
|---|---|---|
| Actions | Button | default/secondary/outline/ghost/destructive; loading giữ width và aria-busy |
| Fields | Input, Textarea, Label, field composition theo bản CLI | Label thật, helper/error ID, aria-invalid/describedby; không placeholder-only |
| Chọn currency/category/payer/model | Popover + Command, Select | Searchable combobox khi nhiều mục; keyboard và selected label rõ |
| Date/range | Calendar + Popover + Input | Nhập tay được, locale vi-VN, thông báo ngày lỗi |
| Confirmation | AlertDialog | destructive confirm, focus quay về trigger |
| Detail/edit surface | Sheet/Dialog | Mobile full-height hoặc page cho expense; desktop dialog khi phù hợp |
| Settings/navigation | Tabs, Sidebar, DropdownMenu | Bottom nav custom compose tokens; không lạm dụng tabs cho route dài |
| Status/feedback | Badge, Alert, Skeleton, Sonner | Lỗi field inline; lỗi cần hành động không chỉ toast |
| People/data | Avatar, Card, Table, Separator | Amount alignment và quyền được biểu diễn bằng nhãn |
| Charts | shadcn Chart trên Recharts | Custom tooltip/legend theo tokens, table tương đương, không chỉ dựa màu |

Custom components dự kiến: `MoneyInput`, `CurrencyCombobox`, `FxConversionFields`, `PayerPicker`, `ExpenseRow`, `SpaceCard`, `MetricCard`, `AiDraftCard`, `ShareSpaceSheet`, `MobileBottomNav`. Đặt ở `src/components/shared/` nếu dùng đa feature, hoặc `src/features/<feature>/components/` nếu chứa business logic. Chúng compose primitive từ `ui/`, không tái tạo Button/Dialog/Select. Component `ui/` không gọi API, biết role/space hoặc xử lý tiền; feature layer kiểm soát các quy tắc đó.

Mỗi component mới định nghĩa: purpose, typed API, sizes/variants (CVA khi có variants), semantic tokens, responsive layout, keyboard/focus/ARIA, đầy đủ states và usage example. Trạng thái cần review: default, hover, focus-visible, pressed/selected, disabled, read-only, loading, empty, error, success khi có ý nghĩa. Không bắt một component vô nghĩa có tất cả states; ghi N/A với lý do trong gallery. Preserve user draft khi request lỗi; announce save/result vừa đủ, không đọc lại cả form.

## 7. Charts và category colors

Dùng chart series cố định: #176B63, #28588D, #8A402B, #71528B, #22643D, #805500, #9F4567, #56645F. Map series/category bằng slug ổn định, không theo vị trí sau filter và không random mỗi lần render. Khi >8 category hoặc màu khó phân biệt, dùng label, pattern/shape và bảng thay vì giả định màu đủ phân biệt. Tooltip có tên, amount, code và phần trăm với precision nhất quán; legend toggle dùng được bằng keyboard. Không dùng green/red đơn độc để biểu diễn tăng/giảm. Category icon có nền tint và glyph tương phản; không lấy hex tùy ý từ API/model.

## 8. Motion

Welcome footer uses the shared `footer` / `footer-foreground` semantic pair (#093D50 / #F1F5F9)
in both themes, keeping the illustrated night scene and closing CTA visually continuous.
Use the inverse pair for its primary button. This pair is included in the token contrast checks;
illustration colors stay inside the project-owned SVG asset.

Feedback ngắn120ms, transition chuẩn180ms, sheet/dialog240ms; easing `cubic-bezier(0.2, 0, 0, 1)`. Ưu tiên opacity/transform, không animate amount tạo số tiền trung gian sai hoặc layout shift. `prefers-reduced-motion` bỏ translate/scale và skeleton shimmer; trạng thái vẫn rõ. Không thêm GSAP/framer-motion chỉ để animate button/modal đã có primitive CSS.

## 9. Tìm và nhập component ngoài mạng

Ưu tiên theo thứ tự: component đã có trong repo → registry/docs **shadcn/ui chính thức** → community registry tương thích shadcn → tự compose primitive shadcn. Animation/demo đẹp không đủ lý do thêm dependency. Nguồn tham khảo: [shadcn/ui](https://ui.shadcn.com/), [theming](https://ui.shadcn.com/docs/theming), [registry](https://ui.shadcn.com/docs/registry), [Lucide](https://lucide.dev/).

Trước import: đọc source và registry manifest, kiểm tra license/attribution, dependency/version, runtime network/analytics/remote script, accessibility, SSR/hydration và mobile behavior. Không chạy registry/CLI URL lạ trước khi xem nội dung. Không lấy full theme/globals.css từ demo đè lên Voyara. Loại bỏ hardcoded palette/font, remap vào tokens và dùng ui primitives của repo; tránh bundle cả bộ UI mới. Ghi nguồn URL, version/revision, license, modifications và dependency footprint vào `docs/component-sources.md` khi có import thật. Nếu không có license rõ, không nhập source đó. Chưa có import bên ngoài trong phase tài liệu này.

## 10. Implementation và review gate

P1: pin shadcn/Tailwind/Radix compatible versions; init components.json; map JSON tokens vào CSS theme; load font; dựng private dev component gallery tại `/dev/design-system`. Gallery chỉ local/development, không chứa dữ liệu thật/secret và production trả404. Gallery có primitives, form errors, domain cards, chart samples và các states; route này là kế hoạch, chưa tồn tại.

Mỗi feature phải qua gallery và runtime review ở360/390/430/768/1024/1440px, keyboard, zoom200%, reduced-motion, tên tiếng Việt dài và số tiền lớn. Kiểm tra contrast các cặp thực tế, hit area, portal z-index, focus trap/restore, iOS keyboard và safe areas. Screenshot cùng viewport trước/sau khi đổi token. Chạy a11y checks thích hợp nhưng vẫn manual keyboard và nhìn trực tiếp. Không mark hoàn thành chỉ vì component compile hoặc screenshot desktop đẹp.

Thay token phải sửa nguồn JSON + theme mapping + doc đồng thời, review tác động toàn app. Chưa cần tạo test snapshot cho từng class Tailwind; ưu tiên tests hành vi form, dialog, keyboard và regression có giá trị.

## Components bổ sung cho stage và integrations

`ExpenseStageFilter`, `IntegrationStatusCard`, `GoogleSheetsConnectFlow` và consent/rebuild confirmation compose shadcn Tabs/ToggleGroup, Select, Card, Alert, Dialog/AlertDialog; không nhập theme Google demo vào app. Google Picker là external specialized widget, tách isolated flow với CSP và memory-only access-token boundary theo docs23; project-owned surrounding UI vẫn tuân token system.

## Brand assets do user cung cấp

Logo SVG chính thức ở public/brand/voyara-logo.svg và OG PNG gốc ở public/og/voyara-og.png; usage/metadata contract trong [docs27](27-brand-assets-and-metadata.md). Brand ink#093D50/green#4CC355/orange#F58220 nằm trong token namespace brand, dành cho artwork/identity. UI component tiếp tục dùng semantic tokens với contrast checks, typography Be Vietnam Pro và shadcn conventions. Dùng đúng supplied geometry/mask/colors và giữ nguyên OG master; derivative icon/social variants cần file riêng và review.

### Composed entrances and option fields

The implemented `Reveal` composition uses the existing 240ms duration for a one-time opacity /
8px entrance (45ms child stagger), with scoped GSAP React cleanup. Primitive button/popover/
collapsible feedback continues to use CSS at the existing durations. Reduced-motion users see
static content immediately. Searchable country, city and timezone fields compose the existing
shadcn primitives; see [component sources](component-sources.md). No palette/type token changes.

### Mobile refinement 2026-11-30

Header64px, actions44px icon-first; bottom navigation5items gồm Settings và active icon pill. Settings tabs4columns với icon20px/short label, không wrap. Input, date, Radix Select và search/currency picker cùng48px; chevron20px cố định right14px/vertical center, reserved right44px. Khoảng cách label-control8px, field20px; optional cover/note dùng shadcn Collapsible. Retain16px mobile inputs and44px minimum targets.


## Navigation performance contract
Every route/data-loading change must include prefetch for safe navigation, an explicit scoped cache/invalidation policy and layout-matched skeleton loading. See AGENTS.md Navigation performance. Private authorization/credential/financial APIs remain no-store; public catalogs use explicit TTLs. Router/client caching must be scoped to the current session and refreshed after mutations/sign-out. Never prefetch state-changing routes. Skeletons use the existing shadcn primitive, semantic border/muted fills, one loading status, reduced motion, and no fake delay. Retain existing data during background refresh.

### Tabs and spending charts (2026-12-02)

Shared Radix Tabs use one decorative liquid-glass indicator, with the same motion family as the dock (`motion.selectionMs = 420`). Content changes immediately; motion uses transforms and respects reduced-motion live changes. Selection remains visible before hydration and without ResizeObserver. Observers and GSAP contexts are cleaned up when removed.

Category donut charts use `chartCategoryAssignments` from the token contract for common categories, then stable slug hashing for the rest. Keep hues consistent across filters/themes, SVG glyph callouts, proportional bars and legend rows. Use exact minor units for slice ratios; never truncate exact amounts or rely on color alone. The analytics layout stacks at mobile sizes and places chart/list side by side on desktop.
