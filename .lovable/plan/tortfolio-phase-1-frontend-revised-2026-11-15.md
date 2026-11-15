# Tortfolio – Phase 1 Frontend (revised)

A desktop-first enterprise app for CAMG to manage the tort library, build funder investment models, review, approve and publish them, and collaborate. Frontend only, wired to a swappable typed API layer. Clearly separated mock services stand in until your Cursor backend is ready.

## Ground rules
- Keep the existing TanStack Start + React + TypeScript + Tailwind project. No framework migration.
- Typed API client reads `VITE_API_BASE_URL`. Mock and real services share one interface, so switching never touches UI code.
- No financial formulas in UI. The calculation service returns every derived value (cases, gross, returns, MOIC, weighted tier values, historical averages, budget %). Mocks return precomputed values.
- No invented rules, values, formulas, permissions or workflows. No Phase 2/3 screens, only placeholder service hooks.
- Permissions come from the session and backend, using `resource:action` keys (`model:approve`, `tort:edit`, `comment:create`). This covers action permissions, record scope and field visibility. Hiding a button is never the security boundary.
- Hidden fields are stripped from published/external payloads by the service, not just hidden on screen.
- Dev-only role switcher to preview Super Admin, CAMG Builder, Approver, Internal Viewer, Funder (Admin/User) and Firm (Admin/User).

## Design direction
Neutral financial SaaS look: off-white canvas, deep ink-navy primary, muted teal accent, amber for overrides and warnings. IBM Plex Sans for UI, IBM Plex Mono tabular numbers in grids. Dense, crisp tables. Logo and colours come from System Settings.

## Complete screen list
1. **Shell:** collapsible sidebar filtered by permissions; top bar with breadcrumbs, global search, notifications panel, and profile/org/role menu with logout.
2. **Auth:** Login (email+password), Magic link, Forgot/Reset password, MFA (required for CAMG, optional otherwise), Accept invitation. No self-registration.
3. **Dashboards:** CAMG, Funder and Handling Law Firm variants.
4. **Tort Library**
   - List: search, category and firm filters, review-overdue flag (configurable period, default 90 days), create/edit/archive.
   - Create/Edit Tort: name, category, legal theory, states, status, tort paper.
   - Detail tabs:
     - Overview.
     - Profiles: generic and tort x firm, with inclusion variants.
     - Version History: number, effective date, author, change reason, current/superseded, compare two versions.
     - Tier Tables: TIERS/SEVERITY, running total, weighted low/high, save blocked unless shares equal 100%.
     - Historical Data: CSV/XLSX upload, column mapping, records, count, average settlement, days to settlement, average ± band (default 10%).
   - Profile Editor: firm, inclusions, case stage, cost per case, attrition, settlement low/high, attorney fee %, funder split %, criteria notes, source notes.
     - Settlement source selector: Manual / Tiers / Historical / Firm Estimate, showing the source info and derived values.
     - Mandatory change reason. Every save creates a new immutable version.
   - Stage Timings: editable stages with min and max months.
   - Intermediaries: list, create/edit, and selection on profiles and model lines.
5. **Handling Law Firms:** list (website, summary, status, profile and model counts); detail (profile, website, summary, attorneys, track record, profile PDF and other documents, linked profiles and models); edit. Firm users see only their own firm.
6. **Models:** list (filters by funder, tort, date, status); create blank or duplicate model/version, with an option to refresh lines from the latest library.
7. **Model Builder**
   - Header: name, status, funder, budget, version.
   - Grid columns: all spec columns, with spent editable and remaining and % of budget shown.
   - Lines: add/remove/reorder. Grouped lines show a combined MOIC. Derived lines show their source line and rule. Reserve/opportunistic line has no case calculations.
   - Settlement timing is shown per stage.
   - Overrides are marked on each field with the library value on hover. Override history shows original, new, user, time and optional reason.
   - Side panel for the selected line: profile, library version, current vs overridden values, source, documents, comments.
   - Newer library version banner with per-line Update and Update All, for drafts only.
   - Bottom area: financial summary, budget mismatch warning, editable footnotes (CAMG defaults), comments, workflow actions.
   - Saving and locking:
     - Autosave with a saved/saving status.
     - Concurrent editing: version-stamp conflict detection plus a "updated by X" refresh prompt.
     - Approved and published versions open read-only.
   - Display formats: whole cases, whole dollars, MOIC to one decimal.
8. **Reallocation:** starts from the latest approved version. Shows original, spent, remaining and new budget, plus line status (unchanged / reallocated / dropped). You can add lines. A live available-vs-allocated difference is shown, and you can't complete until they balance. Completing creates a Reallocation version.
9. **Version History and Compare:** timeline showing number, label, type (Initial/Revision/Reallocation/Duplicate), parent, status, author, approver and submitted/approved/published dates. Pick any two versions to see lines added/removed, changed fields old→new, and differences in budget, cases, returns and MOIC.
10. **Review and Publish:** summary, current vs previous version diff, lines, footnotes, comments. Approve, or return to draft with a comment; approval locks the version. Publishing sets the audience (funder, plus optional associated firms) and four visibility toggles (firm names, intermediary names, cost per case, internal comments). Unpublish removes access immediately.
11. **Published Model View:** branded, read-only and works on tablet/mobile. Shows allowed documents, comments, PDF and Excel export. "Learn more" links appear only when permitted.
12. **Comments:** central inbox. Comments can target a version, a line or a field. Includes threads, replies, resolve/reopen, @mentions, and visibility (Internal/Funder/Firm/All).
13. **Notifications panel:** submitted, approved, returned, published, comments and mentions; read/unread.
14. **AI Assistant:** read-only chat with links to records. No create, edit, approve or publish actions.
15. **Admin (Super Admin; Funder/Firm Admins get users of their own org):** Organisations (CAMG/Funder/Firm, activate/deactivate), Users (invite, org, multiple roles, deactivate, status, last login), Roles, Permission Matrix (permissions x roles), System Settings (branding, logo, colours, standard footnotes, review period).
16. **Audit Log:** read-only list (user, action, entity, id, time, before/after) with filters and export.

## Service architecture (`src/lib/api/`)
- `client.ts`: base URL, bearer token, refresh, normalised errors (401 → login, 403, 404, 422 field errors).
- One typed interface per service, each with `real/` and `mock/` implementations chosen by a single flag. Services:
  - **Auth and access:** auth, organisations, users, roles, permissions.
  - **Models:** models, modelLines, modelVersions, modelCalculations, reallocations.
  - **Library:** torts, tortProfiles, profileVersions, tierTables, historicalDatasets, firms, intermediaries, stageTimings.
  - **Shared:** documents (permission-checked upload/download), comments, systemSettings, audit, exports (PDF/XLSX), ai, search, notifications.
- `futurePhases.ts`: empty typed stubs only.
- TanStack Query hooks wrap the services. Every screen has loading, empty, error and validation states.

## Core data types (`src/types/`)
Organisation, User, Role, Permission (`resource:action`), Session (permissions, scopes, field visibility), Tort, TortProfile, ProfileVersion, InclusionVariant, SettlementSource, TierTable/TierRow, HistoricalDataset/Record/ColumnMapping, StageTiming, Intermediary, HandlingFirm/Attorney, Document, Model, ModelVersion (type, parent, status, dates), ModelLine (kind: standard/grouped/derived/reserve, groupId, derivedFrom, rule), LineOverride/OverrideHistory, LineCalculation, ModelSummary, VersionDiff, Reallocation/ReallocationLine, PublishSettings, Comment/Thread, Notification, AuditEntry, SystemSettings, AiMessage, SearchResult, ApiError.

## Development sequence
1. Design tokens, types, API client, all service interfaces, mock seed data (sample torts, firms, funders, models).
2. Shell, auth screens, session/permissions, role switcher.
3. Dashboards, global search, notifications.
4. Tort Library: list, detail tabs, profile editor, tiers, historical, stage timings, intermediaries.
5. Handling Law Firms and documents.
6. Models list and create/duplicate.
7. Model Builder: grid, overrides, side panel, summary, autosave, conflicts, library updates.
8. Reallocation, Version History and Compare.
9. Review/Approve, Publish/Unpublish, Published View with exports.
10. Comments hub, AI Assistant.
11. Admin, Permission Matrix, System Settings, Audit Log.
12. Pass over every screen to confirm each button calls a service operation, plus tests for rules (tier 100%, change reason required, reallocation balance, read-only after approval).

This is delivered over several build passes, following the order above.
