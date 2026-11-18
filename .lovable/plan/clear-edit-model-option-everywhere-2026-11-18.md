# Clear "Edit model" option everywhere

## Why it feels missing today
Editing only works on a **draft** version. Published, approved or in-review versions are locked, as the spec requires. The only way forward is a small "Create revision" button, and it only appears when you are on the newest version and your role is allowed to edit. If you open an older version, or a version of a published model, you see a locked banner with no button to move on. Model details such as name, funder and budget also have no edit option at all.

## What changes
1. **One "Edit model" button on every model page** (for roles allowed to edit). It does the right thing for the version you're on:
   - **Draft**: the page is already editable; the button becomes "Edit details" (see 3).
   - **Published / Approved (newest version)**: "Edit model" creates a new draft version from this one and opens it ready to edit. A short note says the published version stays live until the new one is approved and published.
   - **Older version**: "Edit latest version" takes you to the newest version, or opens the existing draft if there is one.
   - **In review**: the button is disabled, with a tooltip: "In review – return to draft via the review step to edit."
   - **A draft already exists**: "Continue editing draft vX" opens it instead of making a second draft.
2. **Locked banner gets the action too**: the "read-only" message shows the same Edit button inline, so it no longer looks like a dead end.
3. **Edit details dialog (drafts only)**: change model name, funder (or generic) and total budget. Budget saves through the existing version update; name and funder save as model details.
4. **Models list**: each row gets an "Edit" action in a row menu (same smart behaviour), next to Open/Duplicate.
5. Roles without edit rights (funders, firms, viewers) see no edit option, same as today.

No changes to calculations, approval rules or who may edit.

## Technical notes
- Add `models.update(id, { name, funderOrgId })` to `contracts.ts`, mock (`mock/index.ts`, permission `model:edit`, audit entry) and `real.ts` (`PATCH /models/:id`), so the backend team picks it up.
- Builder header (`_shell.models.$modelId.index.tsx`): compute `editAction` from version status, isLatest, existing draft (from versions list) and `can("model:edit")`; reuse `modelVersions.createRevision`; new `EditModelDetailsDialog` component.
- Row menu in `_shell.models.index.tsx`.
- Add a small test in `src/test/rules.test.ts` for the edit-action decision (draft → edit details, published latest → revision, in-review → blocked, existing draft → continue).
- Verify in the browser as the Builder: published model → Edit model → new draft opens editable; edit details saves.
