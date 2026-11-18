# Apply CAMG branding to Tortfolio

## What camginc.com uses
- Brand green `#7BC130` (main accent), deep green `#3C7E08` (hover/pressed)
- Near-black `#131313`, charcoal `#3A3A3A`, gray `#707070`, light surfaces `#F5F5F5` / `#FAFAFA`
- Fonts: Gilroy for headings/UI (commercial, not freely hostable), Roboto for body text

## Changes
1. **Logo**
   - Upload the CAMG logo as an app asset; show the full logo on the sign-in page and in the expanded sidebar header (on a light chip so the gray text stays readable on the dark sidebar).
   - Collapsed sidebar: show just the green "CAMG" hexagon portion (cropped square version).
   - Favicon: square crop of the hexagon, replacing the default icon.
   - Keep "Tortfolio" as the product name beside/under the logo ("Tortfolio by CAMG").
2. **Colors** (all via theme tokens in the global stylesheet)
   - Primary buttons, links, active nav, focus rings, charts: CAMG green, with dark text on green for contrast.
   - Sidebar and sign-in side panel: charcoal/near-black (`#131313`/`#3A3A3A`) instead of navy.
   - Neutrals switch to CAMG grays; amber stays reserved for overrides; red stays for errors.
3. **Fonts**
   - Headings/UI: Gilroy substitute **Outfit** (closest free geometric match) unless CAMG supplies Gilroy web-font files.
   - Body: **Roboto**. Numbers/tables keep IBM Plex Mono for aligned figures.
4. **Admin settings defaults**: default primary/accent colours set to `#3A3A3A` / `#7BC130` in the mock data.
5. Update the saved design memory (CAMG green/charcoal, Outfit/Roboto) replacing the navy/teal + IBM Plex rule.

## Technical notes
- Logo via `lovable-assets` pointer; favicon via ImageMagick crop into `public/favicon.png`, remove `favicon.ico`, update `__root.tsx` links and Google Fonts link.
- Token edits in `src/styles.css` (`--primary`, `--ring`, `--sidebar-*`, `--chart-*`, `--font-sans`); components untouched except `AppSidebar.tsx` and `AuthLayout.tsx` logo markup.
- Verify with screenshots of login, dashboard, collapsed sidebar.
