# Backend prompt for Cursor

## Goal
Produce one ready-to-paste Markdown prompt that tells Cursor how to build (or adjust) the Tortfolio backend so it plugs into the existing frontend with no screen changes. Saved to your Files as `tortfolio-backend-prompt.md` and attached to the reply. No app code changes.

## What the prompt will contain

1. Role and scope
   - Build the Phase 1 backend only; the frontend already exists and is the fixed contract.
   - Do not rename endpoints, fields or enum values; do not add Phase 2/3 features.
   - Formulas, permissions matrix and workflow rules come from the CAMG spec. The frontend's mock calculator and demo data are placeholders and must not be copied as business logic.

2. Connection basics
   - Base URL read by the frontend from `VITE_API_BASE_URL`, mocks off with `VITE_USE_MOCKS=false`.
   - JSON bodies, `multipart/form-data` for uploads, bearer token in the `Authorization` header, CORS for the preview and published origins.
   - Error shape `{ message, errors: [{ field, message }] }` and the status codes the frontend reacts to: 401 (signs the user out), 403, 404, 409 (edit conflict), 400/422 (field errors), 204 for empty responses.

3. Full endpoint table (about 120 endpoints, copied from the frontend's REST layer)
   - Method, path, request body or query, response type, required permission, for every service: auth, organisations, users, roles, permissions, settings, audit, dashboard, models, versions, lines, calculation and what-if, firm updates, reallocations, torts, profiles, profile versions, tier tables, historical data, firms, intermediaries, stage timings, documents, comments, notifications, search, AI, exports.

4. Data shapes
   - Every type the frontend expects, verbatim as TypeScript (Session, Model, ModelVersion, ModelLine, calculation results, PublishedModelView, FirmUpdate, PublishDelivery and the rest), with all enum values.
   - Suggested tables derived from those shapes.

5. Sign-in and sessions
   - CAMG staff: password, then 6-digit code (`mfaChallengeId` flow).
   - Funders and firms: emailed one-time link, then mandatory disclaimer acceptance stored with a timestamp and returned on the session.
   - Invitations, password reset, logout, session lookup.
   - Session must return roles, the `resource:action` permission list and the user's record scope.

6. Rules the backend must enforce (the frontend only hides buttons)
   - The 30 permission keys the frontend checks.
   - Record scope: funders see only their own published models, firms only models shared with them.
   - Only draft versions can be edited; locked versions need a new revision.
   - Status flow: Draft, In review, Approved, Published, Superseded, including return to draft with a required comment, unpublish, and publish and send.
   - Tier shares must total exactly 100%; every profile change needs a reason; reallocations must balance; overrides keep library value, reason, author and history; review period default 90 days; historical band default 10%.
   - Edit conflicts through `rowVersion` (409 on mismatch) and the polling endpoint.
   - Published views: strip hidden fields (firm names, intermediaries, cost per case, internal comments) on the server.
   - Comment visibility by audience; audit entry for every change.

7. Calculations
   - All figures (cases, gross, funder return, MOIC, budget share, timing, group MOIC, version comparison, tier and historical derived values) computed on the server and returned in the exact result shapes.
   - What-if runs the same engine without saving.

8. Files, email, AI, exports
   - Document storage with short-lived download links; historical file header parsing and column mapping.
   - Emails: invitations, password reset, sign-in links, publish delivery with CC, and the shareable link returned to the sender.
   - AI answers limited to data the caller may see, with links back into the app.
   - PDF and Excel model exports and audit CSV, respecting hidden fields.

9. Acceptance checklist
   - A step-by-step test list Cursor can run against the frontend: each role signs in, builder edits and submits, approver returns and approves, publish and send, funder link, disclaimer, portfolio, what-if, comments.

## Technical details
- Source of truth read for this plan: `src/lib/api/real.ts` (paths), `src/lib/api/contracts.ts` (signatures), `src/types/index.ts` (shapes), `src/lib/api/client.ts` (auth header, errors), `src/lib/rules.ts` (validation rules), permission keys used across `src/`.
- The prompt stays technology-neutral ("keep your existing backend stack") because this conversation records no backend framework or database choice. If you tell me the stack Cursor is using, I will tailor that section.
- Known gaps the prompt will flag for Cursor rather than invent: the calculation formulas, the role-to-permission matrix, final disclaimer wording, email templates.
