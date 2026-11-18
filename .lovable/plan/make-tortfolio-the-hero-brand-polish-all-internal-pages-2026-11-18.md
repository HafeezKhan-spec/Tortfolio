# Make "Tortfolio" the hero brand + polish all internal pages

## 1. Tortfolio product brand
A simple, professional product logo for "Tortfolio", in the style of US financial software (Bloomberg, Carta, Addepar):
- **Tortfolio mark**: a small green hexagon icon (matching the CAMG hexagon) with a rising line inside, next to "Tortfolio" in bold Outfit with tight letter spacing. Built in code, so it stays sharp at any size.
- **Endorsement line**: "by Consumer Attorney Marketing Group" in small gray capitals, so CAMG is credited without taking over.
- **Sign-in page**: Tortfolio becomes the first and largest thing you see (top-left, large size) with the endorsement line under it. The big CAMG logo moves into a small "Powered by CAMG" mark in the footer. Headline and sign-in box stay the same.
- **Sidebar**: the Tortfolio mark and name sit at the top; the CAMG logo moves to a small chip in the sidebar footer. When the sidebar is collapsed, only the hexagon icon shows.
- **Browser tab**: the title reads "Tortfolio | CAMG"; the tab icon stays the CAMG hexagon.

## 2. Internal pages polish (same look everywhere)
Most screens share a handful of building blocks, so these changes reach every page:
- **Sidebar**: deep charcoal with a faint hexagon texture; the active item gets a green bar on the left and a soft highlight; section labels in small capitals.
- **Top bar**: slightly see-through white with a soft blur, a fine bottom line, clearer page-path links, a search box styled like a ⌘K command bar, and a user avatar chip.
- **Page headers**: a small green label above (e.g. "TORT LIBRARY"), a large Outfit title, a gray description, actions on the right, and a thin divider underneath.
- **Panels/cards**: white, rounded, with a very fine border and soft shadow; headers get a small-caps title and a fine separator.
- **Stat tiles (dashboard)**: large numbers in mono font, a thin green line along the top, small trend labels in muted gray.
- **Tables**: sticky light-gray headers in small capitals, more space between rows, a soft hover highlight, and numbers lined up on the right.
- **Status badges**: small rounded tags in a consistent palette (Draft gray, In review amber, Approved/Published green, Rejected red).
- **Buttons/inputs**: green primary with a subtle depth, outline secondary, and the same green focus ring as the sign-in page.
- **Empty/loading states**: a faint hexagon picture, helpful text, and placeholder shapes while pages load instead of plain "Loading…".
- Page background: a very light warm gray, with a faint hexagon wash at the top of the dashboard only.

No changes to data, rules, permissions or what each screen does.

## Technical notes
- New `BrandMark` component (inline SVG + wordmark, sizes sm/md/lg, `collapsed` variant); used in `AuthLayout`, `AppSidebar`.
- Restyle shared primitives in `common.tsx` (PageHeader eyebrow auto-derived from route, Panel, Stat, StatusBadge, Loading skeleton, Empty), `TopBar.tsx`, `AppSidebar.tsx`, and shadcn `table`, `badge`, `button`, `card` variants.
- New tokens/utilities in `src/styles.css`: `--surface-subtle`, `--shadow-panel`, hex texture utility, sidebar active indicator; no hardcoded colors.
- Update root title; verify via screenshots of login, dashboard, models list, model builder, library, admin.
