# Tortfolio – Phase 1 Frontend

A desktop-first enterprise app for CAMG to manage the tort library, build funder investment models, review/approve/publish them, and collaborate. Frontend only, wired to a swappable typed API layer backed by clearly separated mock services until your Cursor backend is ready.

## Important adjustments
- **Framework:** The spec says Next.js; this project runs on TanStack Start (React + TypeScript + Tailwind). Same capabilities — file routes, typed server/API boundaries — so the structure maps 1:1.
- **Calculations:** The spec says the backend is the source of truth. The mock service will return calculated values (cases, returns, MOIC) so the UI only displays them; no formulas live in components.
- **Auth:** Login / magic link / forgot password / MFA / invite screens are built against an `authService` interface (mock: pick a demo user + role) so they plug into your backend provider later.
- **Role switcher (dev only):** A small menu to switch between Super Admin, CAMG Builder, Approver, Internal Viewer, Funder, Firm users to preview permission-driven UI.

## Design direction
Neutral financial SaaS: off-white canvas, deep ink navy primary, muted teal accent, amber for overrides/warnings. IBM Plex Sans for UI, IBM Plex Mono tabular numerals in grids. Dense, crisp tables. Branding (logo, colours) driven by System Settings tokens.

## Screens (build order)
1. **Shell:** collapsible sidebar (permission-filtered), top bar with breadcrumbs, global search, notifications panel, profile/org/role menu.
2. **Auth:** Login, Magic link, Forgot password, Reset, MFA, Accept invitation.
3. **Dashboards:** CAMG, Funder, Handling Law Firm variants.
4. **Tort Library:** list (search, filters, 90-day review flag), create/edit, detail tabs (Overview, Profiles, Version History + compare, Tier Tables with 100% validation, Historical Data upload), Profile Editor with mandatory change reason.
5. **Handling Law Firms:** list, detail, edit.
6. **Models:** list with filters, create (blank / duplicate + refresh option).
7. **Model Builder:** spreadsheet grid with all spec columns, add/remove/reorder, grouped and derived lines, reserve line, override indicators + reasons, selected-line side panel, library update banner (Update / Update All, drafts only), financial summary, budget mismatch warning, editable footnotes, comments, workflow actions.
8. **Reallocation:** original/spent/remaining/new budget, live difference, completion blocked until balanced, creates new version.
9. **Version history + compare:** timeline, pick two versions, diff of lines/fields/totals/MOIC.
10. **Review & Publish:** approve / return to draft with comment, audience + visibility settings, unpublish.
11. **Published model view:** branded read-only, responsive, PDF + Excel export, hidden fields stripped from data (not just hidden).
12. **Comments:** central threads, replies, resolve/reopen, @mentions, visibility.
13. **AI Assistant:** read-only chat with record links (mock responses until backend).
14. **Admin (Super Admin):** Organisations, Users (invite), Roles, Permission Matrix, System Settings; **Audit Log** with filters + export.

Phase 2/3 modules are not built; only placeholder integration points in the service layer.

## Technical details
- `src/lib/api/` — typed client (`VITE_API_BASE_URL`, bearer token, 401/403/404/422 handling) + one service per domain (`models`, `torts`, `firms`, `comments`, `auth`, `admin`, `audit`, `ai`, `search`, `notifications`).
- `src/lib/api/mock/` — in-memory mock implementations with realistic seed data (Paraquat, AWKO Social Media, Asbestos lung/meso, etc.); a single flag switches mock vs real.
- `src/types/` — domain types shared by services and UI.
- Permissions come from the session payload (permission keys), checked via `can('models.approve')`; never hardcoded per role in components.
- TanStack Query for all data, with loading / empty / error states per screen.
- Routes under `src/routes/` (`/login`, `/dashboard`, `/models/$id/builder`, `/library/$tortId`, `/firms/$id`, `/admin/...`, `/published/$id`, etc.).
- Given the size, this is delivered in several build passes; the shell, auth, dashboards, library and Model Builder come first.
