# Edit line values directly in the line details panel

## What's happening
The panel in your screenshot (opened by clicking a line such as Paraquat) only **shows** values. Today the numbers can only be changed by clicking the small cells in the big table behind it, which is easy to miss. If the model version you're on is published, nothing can be edited at all until you click **Edit model** to make a draft.

## What changes
1. **Editable "Model" column in the panel (draft versions)**
   - Each value in the Model column (case stage, inclusions, cost per case, attrition, settlement low/high, attorney fee, funder split) becomes an input with a light outline and a pencil icon on hover.
   - Changing a value saves it the same way the table does. The value turns amber as an override, "Revert" appears, and the override history updates straight away.
   - Case stage uses a dropdown of the configured stages; percentages and dollar amounts use the same formatting as the rest of the app.
   - The override reason box moves just above the values with clearer wording: "Reason for change (recorded with your next edit)".
2. **Panel when the version is locked (published/approved/in review)**
   - A small notice at the top: "This version is read-only." with the same **Edit model** / **Continue editing draft** button, which opens the draft and keeps this line's panel open.
3. **Line budget and spent** are also editable in the panel for standard lines (derived and reserve lines follow the same rules as the table).
4. Validation messages (for example a settlement low above high) appear under the field in the panel.

No change to which fields can be overridden, to calculations, or to who may edit.

## Technical notes
- `LinePanel` in `_shell.models.$modelId.index.tsx`: pass `onUpdate(field, value)` (reuses existing `updateLine` → `api.modelLines.update` with `overrideReason`), `errors`, `stages`, and the `editBtn` action; render `EditCell` (existing component) in the Model column when `editable`.
- Builder keeps `selected` line id in search params during the revision navigation so the panel reopens on the new draft (match line by `derivedFrom`/sort position).
- Verify in the browser as Builder: published model → Edit model → open Paraquat → change cost per case → amber override + history entry; locked version shows the notice.
