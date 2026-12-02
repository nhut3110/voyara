# UI components and local catalogs

## Shared primitives

Buttons, fields, popovers, searchable Command lists, selects and collapsibles use the project's
shadcn/ui + Radix foundation. No second primitive library was added.

- Collapsible API: https://ui.shadcn.com/docs/components/collapsible ; existing `radix-ui` package,
  MIT, source-owned primitive at `src/components/ui/collapsible.tsx`.
- SearchPicker: project-owned composition of existing shadcn Popover/Command/Button/Label.
  Keyboard selection, Escape, selected indicator and a searchable empty state use Radix/cmdk.
  Search accepts Vietnamese without diacritics. City selection also permits a custom name.
- TimezonePicker: wraps SearchPicker; IANA zone + offset at the selected trip date, including DST.
- OptionalFields: project-owned composition of shadcn Collapsible/Button. Expand/collapse feedback
  uses CSS; no GSAP tween is attached to ordinary controls.
- Reveal: GSAP + `@gsap/react`, official npm packages. Scoped `useGSAP` cleanup and matchMedia;
  one-time composed page/form entrance, 240ms opacity/8px translation, 45ms stagger. It does
  not change amounts. With reduced motion, content renders immediately without translation.
- ThemeProvider: `next-themes` 0.4.6 (MIT, https://github.com/pacocoursey/next-themes) syncing `.dark` class and `color-scheme` with system preference, Light, and Dark overrides.
- Top Loader: `@bprogress/next` 3.2.12 (MIT, https://github.com/imskyleen/bprogress) App Router progress bar themed via `--primary` CSS variable without spinner.
- Localization: `next-intl` 4.16.2 (MIT, https://github.com/amannn/next-intl) cookie-backed (`VOYARA_LOCALE`, `localePrefix: "never"`) supporting `vi` and `en` across Server and Client Components.

## Destination catalog

`node scripts/generate-travel-options.mjs` regenerates `docs/contracts/travel-options.json`.
The checked-in snapshot keeps form usage independent of third-party network requests.

- countries-list 3.4.1, MIT: https://github.com/annexare/Countries
- countries-and-timezones 3.11.0, MIT: https://github.com/manuelmhtr/countries-and-timezones
- Vietnamese country names: Intl.DisplayNames / CLDR.

Only countries available in both catalogs are included: 248 countries/territories and 341 IANA
zones in this snapshot. Currency suggestions are checked against Voyara's selectable ISO4217
catalog. Popular-city suggestions are curated hints, not an exhaustive geography database;
users can enter any city name. Country selection suggests local currency and destination
zone; home currency remains the user's explicit choice. Existing data is not rewritten.

## Illustrated welcome — 2026-12-01

- Visual reference only: https://travel-spend.com/ (reviewed live). Borrowed the layout rhythm:
  split hero, alternating feature rows, generous whitespace, and a closing CTA. No source code,
  screenshots, mascot artwork or other TravelSpend assets were imported.
- Original project-owned SVG artwork at `public/illustrations/`: `journey.svg`,
  `travel-essentials.svg`, `travel-friends.svg`, `world-currencies.svg`. Illustrations are
  decorative assets; their fixed artwork colors do not introduce application theme tokens.
- `src/components/marketing/welcome-visuals.tsx`: server-rendered, non-interactive illustrative
  compositions using existing category icons, semantic chart colors, Lucide and Next Image.
  Localized example data and copy live in `welcome-copy.ts`. Figures use accessible descriptions without visible demo/illustration badges.
- Existing shadcn Button, VoyaraLogo, locale/theme controls and Reveal are reused. No additional
  libraries, remote assets, runtime tracking or external network requests are introduced.

- Welcome scroll motion: GSAP ScrollTrigger from the existing `gsap` package, official reference
  https://gsap.com/docs/v3/Plugins/ScrollTrigger/. `WelcomeMotion` scopes triggers with useGSAP,
  reverts them on cleanup/media changes, refreshes on local image loads, and respects reduced
  motion. Text and artwork trigger independently on mobile; no pinned scrolling or polling.

- Welcome footer: original `public/illustrations/camp-night.svg` and its mobile framing
  `camp-night-mobile.svg`, inspired by the full-width
  illustrated closing section on TravelSpend. No TravelSpend image or mascot source is reused.
  Text/buttons use the shared footer semantic pair; the canonical Voyara logo is unchanged.


### Trip calendar and city catalog (2026-12-01)
- Calendar composition follows https://ui.shadcn.com/docs/components/calendar and date-picker (MIT); project-owned `ui/calendar.tsx` uses react-day-picker (MIT), date-fns (MIT), existing shadcn Button and Radix Popover. No external theme or runtime tracking. Localized labels, keyboard calendar navigation and explicit Apply.
- GeoNames cities5000 snapshot: https://download.geonames.org/export/dump/cities5000.zip, downloaded 2026-12-01, 70,147 records. Source/license: https://www.geonames.org/export/, Creative Commons Attribution https://creativecommons.org/licenses/by/4.0/. Data supplied as-is; cities5000 includes administrative capitals and may contain smaller places. Attribution appears in city picker. Reproduce with `python3 scripts/generate-cities.py /path/to/cities5000.zip`. JSON is imported only by the server catalog API; not bundled in client. No paid service or API key required.

## Expense entry / grouped avatars (2026-12-01)

Shadcn Studio avatar examples (https://shadcnstudio.com/docs/components/avatar?base=base) were used only for the overlapping-avatar visual reference. No external source, installer, theme or Base UI dependency copied; project-owned AvatarGroup composes existing Radix Avatar. CSV parsing uses npm papaparse (MIT); XLSX parsing uses read-excel-file (MIT), dynamically loaded in the browser with no telemetry/provider network calls. Google Sheets uses existing Picker and drive.file authorization, no expanded scopes.

## AI chat / provider settings (2026-12-01)

Visual/interaction reference: https://ui.shadcn.com/docs/ai-elements/base/chat and the linked Reasoning/Chain of Thought/Prompt Input examples. Documentation inspected; no Base UI, outside theme, registry installer or external chat source copied. Voyara composes its existing Radix/shadcn Button, Textarea, Collapsible and AlertDialog. Provider networking adds undici (MIT) for a per-request DNS-pinned dispatcher and ipaddr.js (MIT) for address-range validation. esbuild (MIT) bundles the standalone Node worker; no secrets are bundled.

## Tabs and category charts (2026-12-02)

Visual reference: https://travel-spend.com/, observed public hero and “See where your money goes” category donut/list. No TravelSpend assets, code, images or mascot copied. Project-owned SVG donut composes existing Lucide category glyphs; existing shadcn/Radix Tabs and installed GSAP/@gsap/react handle selection animation. Existing Recharts continues to render the daily chart. No new dependencies, installers or external requests.

## Admin PIN field (2026-12-02)

Reference: https://bencho.dev/blocks/one-time-code, source https://github.com/cabralorenzo/bencho/tree/main/blocks/one-time-code (MIT). Inspected `Otp.tsx` and README: one real input with six visual cells, no network calls. `ui/pin-code-input.tsx` is a project-owned adaptation of this interaction using the existing shadcn Input and semantic theme tokens. The demo's Accept/Reject prop, timers, large spring/goo implementation and external theme were not imported. Digits are masked; no OTP autofill is requested for a reusable PIN. Real async server verification drives the form state. No new runtime dependencies or registry installer.
