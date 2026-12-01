# Voyara project rules

## Design system (mandatory)

- Before implementing or changing UI, read `docs/21-design-system.md`, `docs/02-ux.md` and `docs/contracts/design-tokens.json`.
- Use shadcn/ui for every basic UI component. Keep a single consistent Radix-based foundation and project-owned primitives in `src/components/ui/`.
- Reuse existing components first. New domain components compose shadcn primitives; follow their typed APIs, accessibility, CVA variants and `cn()` style conventions. Do not hand-roll basic buttons, inputs, dialogs or selects.
- Use semantic theme tokens for colors, typography, spacing, radii and motion. Do not introduce per-page palettes/fonts, raw feature-level colors or a second basic UI library.
- Prefer official shadcn components/registry when researching external components, then compatible community sources. Inspect source, license, dependencies, network behavior and accessibility before running an installer; record actual imports in `docs/component-sources.md`. Adapt to Voyara tokens instead of importing an external global theme.
- Voyara Design System v2 uses the **Spatial Frosted Bento** language across **Light, Dark, and System** themes (`next-themes` + CSS `color-scheme: light dark`), paired with **`Geist` + `Geist Mono`** (`next/font/google`) and cookie-based **i18n (`vi` + `en`)** via `next-intl`. Build mobile-first from 360px; controls have 44px touch targets on mobile and mobile inputs are at least 16px. Keep currency labels explicit, tabular numbers readable and long amounts complete.
- Verify actual browser UI, keyboard/focus, loading/error/empty states, responsive layout and contrast. Follow the parent AGENTS.md browser workflow. Document-only validation is not runtime evidence.
- Synchronize design docs, token contract, theme implementation and OpenSpec when foundation rules change. Do not mark implementation tasks done before implementation and verification.

## Existing boundaries

Keep credentials private and preserve financial/authorization contracts. No client-only permission enforcement. The Next.js app is implemented and deployed. UI rules alone do not authorize deploying, enabling providers or exposing private data; follow the active user request and the readiness gates in docs/29-security-review-and-deployment.md.

## Authentication scope (mandatory)

- V1 login is Google-only. Read docs/20-auth-google-username.md and docs/25-auth-extensibility-and-roadmap.md; the former filename is historical.
- Username/email/password, OTP/magic link, other providers and manual linking are future work. Do not implement or enable dormant routes, mandatory usernames, credential mappings or SMTP requirements in v1.
- Isolate provider adapters in a typed server registry, use canonical verified Auth UUID and shared session/profile services, and keep Google-specific fields out of tenant authorization/ledger logic.
- Do not claim public readiness while Google audience is Testing or Publish app is blocked by Branding.

## Supplied brand assets

- Use public/brand/voyara-logo.svg and public/og/voyara-og.png as the canonical user-supplied brand assets. Read docs/27-brand-assets-and-metadata.md and docs/contracts/brand-assets.json before integrating them.
- Preserve logo geometry/colors and the original OG image. Store any reviewed derivative as a separate file, with accurate intrinsic dimensions.
- Keep social metadata generic for private routes; do not expose tenant names, expenses, notes, members or private covers.

## Navigation performance (mandatory)

- Every new or changed route/data-loading flow MUST implement prefetch, an explicit cache policy, and a layout-matched skeleton. Treat all three as acceptance criteria, not optional polish.
- Use Next Link prefetch for safe internal read routes; explicitly prefetch dynamic destinations on primary navigation and return paths. Never prefetch mutations, logout, OAuth starts, one-time invite redemption, or expensive side effects.
- Specify cache scope, key, lifetime and invalidation. Cache public catalogs/assets; use request deduplication or user-scoped client/router cache for authenticated data where safe. Session/authorization, credentials and private financial/media APIs retain private/no-store; never put tenant data in a shared cache. Document any required no-store exception rather than blindly force-caching. Refresh/invalidate affected data after mutations, permission changes and sign-out.
- Add loading.tsx/Suspense and shadcn Skeleton matching actual header, content, card/field and action-bar geometry. Keep placeholders clearly visible in both themes, aria-hidden shapes under one accessible loading status, reduced-motion support, and mobile safe areas. Preserve existing content for background refresh. Never add artificial delays just to show a skeleton.
- Verify cold/warm navigation on a production build, loading/empty/error states and 360px mobile layout. Dev compilation timing is not a production performance benchmark. Report measured results separately from expected improvements.

## Shared layouts and loading boundaries (mandatory)

- Before building routes, map the stable shell (navbar, sidebar, persistent controls) and route-specific content. Put genuinely shared shells in the nearest common App Router layout; do not duplicate them in sibling pages or key the shared layout by pathname. Preserve component identity, focus and interactive state during sibling navigation.
- Put loading.tsx/Suspense boundaries below the shared shell so only pending page sections show skeletons. For an initial full-page load, a shell fallback may appear only while the shell itself is unavailable; sibling navigation must not replace an already displayed navbar with a skeleton. Keep skeleton geometry matched to the section actually pending.
- Classify data by ownership: session/security and permission-sensitive operations are revalidated at their required boundaries; route-specific data reloads when relevant; stable shell data is refreshed on explicit profile/account/session changes. Shared layout persistence is not authorization or permission caching; server mutations and sensitive reads continue to authorize independently. Prevent stale user data after sign-out/account switch.
- Verify forward/back sibling navigation with the real shared shell: check DOM identity or mount count, unchanged navbar controls, correct content/loading, and proper redirects/session transitions. Inspect mobile and desktop; measure production cold/warm navigation separately.

- Use TanStack Query for interactive authenticated client data that benefits from reuse; key private queries by verified account/tenant, define freshness and garbage collection, handle session/permission failures, invalidate affected queries on successful writes including cross-tab changes, and clear on sign-out. Realtime changes require explicit subscription/invalidation where promised; do not describe stale-time polling as realtime. Never persist sensitive caches or expose them to shared server caches.

- For persistent dock/sidebar navigation, give immediate intent feedback on normal internal link activation, animate one shared indicator with transform and reduced-motion fallback, and show the target section's skeleton inside the shell. Synchronize optimistic active state with committed URL, browser Back/Forward and failed or interrupted navigation. Keep actual links, keyboard support and server authorization intact.
