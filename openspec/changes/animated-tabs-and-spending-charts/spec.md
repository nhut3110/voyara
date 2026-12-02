# Animated tabs and category spending charts

## Shared tabs
- Keep the existing shadcn/Radix Tabs API, controlled/uncontrolled selection, roles, focus and disabled handling.
- A single decorative, non-interactive liquid-glass indicator moves to the selected trigger. Selection/content updates immediately; the indicator animates for 420ms, interruptible from its current position.
- Measure on active state, trigger/list resize, dynamic children and localization. Move/resize via transform; do not animate layout. Revert GSAP contexts, cancel animation frames and disconnect observers on unmount.
- Respect live prefers-reduced-motion changes. Keep a static active background before hydration or when observation APIs are unavailable. No network request or navigation is caused by indicator animation.

## Spending analytics
- Visual reference: TravelSpend public website's category chart. Original Voyara implementation; do not copy TravelSpend illustrations or brand assets.
- Replace the horizontal category plot with a responsive SVG donut, category glyph callouts/percentages and a list showing category, complete home-currency amount and proportional bar.
- Geometry is calculated from exact minor-unit amounts, never rounded display percentages. Floating point is used only for visual coordinates. Single-category, zero/empty, large integer and tiny-share data must remain valid. Show at most six collision-separated callouts; retain every row in the accessible list/table.
- Touch/Enter/Space selects a slice and reveals its percentage/category in the center. Legend links open the category expense filter, safely prefetched. Table view remains available.
- Keep category colors stable across sorting/filtering and light/dark themes using shared semantic chart tokens. Preferred category assignments are in the token contract; other categories retain stable hashing.
- Mobile stacks donut and rows; desktop places them side by side. Full labels/amounts wrap instead of truncating. Daily chart gains subtle grid lines, rounded bars and readable date ticks.

## Loading / caching
- No new API, data collection, migration or env. Keep existing account/space-scoped TanStack section cache, authorization and private/no-store financial API policies. Switching local tabs or selecting donut slices performs no fetch.
- Update the analytics section skeleton to match filter, KPI strip, tabs and donut/list composition beneath the persistent navbar/dock.
- Test geometry, Radix selection/disabled state, keyboard slice interaction and exact money links. Verify mobile/desktop live UI, theme and absence of console errors before release.
