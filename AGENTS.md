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
- UI talks to the backend only through the typed service contracts in `src/lib/api/contracts.ts`; `src/lib/api/index.ts` picks mock (`mock/`) or REST (`real.ts`) via `VITE_USE_MOCKS`, so the Cursor backend can be swapped in without touching screens.
- Financial calculations come from the calculation service (mock engine lives only in `src/lib/api/mock/calc.ts`); components only format values, never compute them.
- Validation rules from the spec live in `src/lib/rules.ts` with tests in `src/test/rules.test.ts`; the backend stays authoritative.
- Permissions use `resource:action` keys from the session; `can()` only hides UI, services enforce access and strip hidden fields for published views.
- Authenticated screens live under the pathless `_shell` layout (client-only, session from the auth service).
- tsconfig relaxes exactOptionalPropertyTypes / noUncheckedIndexedAccess / noPropertyAccessFromIndexSignature to keep large DTO-heavy code readable.
- External (funder/firm) users sign in by magic link and must accept the projections disclaimer (recorded by the backend via `auth.acceptDisclaimer`) before the shell renders; their sidebar shows only their portfolio.
- What-if scenarios call `modelCalculations.whatIf` (non-persisted) so the UI never computes returns; firm updates are attributed settlement sources via `firmUpdates`.
