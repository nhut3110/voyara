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
