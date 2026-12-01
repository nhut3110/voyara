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
