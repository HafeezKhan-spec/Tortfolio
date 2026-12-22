<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Tortfolio architecture
- UI talks to the backend only through the typed service contracts in `src/lib/api/contracts.ts`, implemented over REST in `real.ts`. There is no browser mock or demo role switching.
- The backend lives in `src/server` and is served at `/api` by `src/server.ts`: routes in `http/routes.ts`, domain services in `domain/services.ts`, auth in `auth/`, storage in `db/` (Cloudflare D1 binding `DB`, or `node:sqlite` at `TORTFOLIO_DB_PATH` on Node). Integration tests: `src/test/server-rbac.test.ts`.
- Financial calculations come from the server calculation engine (`src/server/domain/calc.ts`); components only format values, never compute them.
- Validation rules from the spec live in `src/lib/rules.ts` with tests in `src/test/rules.test.ts`; the backend stays authoritative.
- Permissions use `resource:action` keys from the catalog in `src/lib/permissions.ts` (module × View/Create/Edit/Delete/Export/Approve). The server recomputes them from the database on every request; `can()` and `src/lib/access.ts` only hide UI. Only the Super Admin role manages users, roles and permissions, and nobody can change their own access.
- Internal (CAMG) users sign in with email, password and TOTP MFA; passwords use PBKDF2. Sessions are HttpOnly cookies; writes need the `X-Requested-With: tortfolio` header. Secrets (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, GMAIL_USER, TORTFOLIO_BOOTSTRAP_ADMIN_PASSWORD) come from env only; see `.env.example`. Outbound mail uses the Gmail API over HTTPS, not SMTP.
- Production Node hosting (Railway) serves the TanStack Start/Nitro build from one process, stores SQLite on the persistent volume at `TORTFOLIO_DB_PATH` (Railway: `/data/tortfolio.sqlite`), and exposes `GET /health`. Deployment steps: `DEPLOY.md`.
- Authenticated screens live under the pathless `_shell` layout (client-only, session from the auth service).
- tsconfig relaxes exactOptionalPropertyTypes / noUncheckedIndexedAccess / noPropertyAccessFromIndexSignature to keep large DTO-heavy code readable.
- External (funder/firm) users sign in by magic link (registered active contacts only; single use, 15 minutes) or by a per-recipient publish link (reusable until revoked, pinned to one published model). Tokens are stored hashed and every issue, use and revocation is audit-logged. They must accept the projections disclaimer (recorded by the backend via `auth.acceptDisclaimer`) before the shell renders; their sidebar shows only their portfolio.
- What-if scenarios call `modelCalculations.whatIf` (non-persisted) so the UI never computes returns; firm updates are attributed settlement sources via `firmUpdates`.
