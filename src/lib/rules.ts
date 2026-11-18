// Validation rules from the Phase 1 spec. Used by mock services to emulate backend validation; the backend remains authoritative.
import type { ReallocationLine, TierRow, VersionStatus } from "@/types";

const EPS = 1e-9;
export const tierSharesTotal = (rows: Pick<TierRow, "sharePct">[]) => rows.reduce((s, r) => s + (Number(r.sharePct) || 0), 0);
/** Tier tables can only be saved when shares total exactly 100%. */
export const tierSharesValid = (rows: Pick<TierRow, "sharePct">[]) => rows.length > 0 && Math.abs(tierSharesTotal(rows) - 100) < EPS;
/** Every profile update requires a change reason. */
export const changeReasonValid = (reason: string | undefined) => !!reason && reason.trim().length > 0;
/** Approved, published and superseded versions are read-only; changes require a new version. */
export const isVersionEditable = (status: VersionStatus) => status === "DRAFT";
export const reallocationAllocated = (lines: Pick<ReallocationLine, "newBudget">[]) => lines.reduce((s, l) => s + (Number(l.newBudget) || 0), 0);
export const reallocationDifference = (available: number, lines: Pick<ReallocationLine, "newBudget">[]) => available - reallocationAllocated(lines);
/** A reallocation can only complete when the reallocated budget equals the available amount. */
export const reallocationBalanced = (available: number, lines: Pick<ReallocationLine, "newBudget">[]) => Math.abs(reallocationDifference(available, lines)) < 0.5;
/** Library profiles are flagged when not reviewed within the configured period (default 90 days). */
export const DEFAULT_REVIEW_PERIOD_DAYS = 90;
export const isReviewOverdue = (lastReviewedAt: string, now: Date, periodDays = DEFAULT_REVIEW_PERIOD_DAYS) =>
  now.getTime() - new Date(lastReviewedAt).getTime() > periodDays * 86_400_000;

export type EditAction =
  | { kind: "none" }
  | { kind: "details" }
  | { kind: "revision" }
  | { kind: "continue"; versionId: string; number: number }
  | { kind: "latest" }
  | { kind: "blocked"; reason: string };
/** Decides what "Edit model" does for the version being viewed. Only drafts are editable; locked versions lead to a new draft revision. */
export function editActionFor(i: { status: VersionStatus; isLatest: boolean; canEdit: boolean; openDraft?: { id: string; number: number; status: VersionStatus } | null }): EditAction {
  if (!i.canEdit) return { kind: "none" };
  if (i.status === "DRAFT") return { kind: "details" };
  if (i.openDraft?.status === "DRAFT") return { kind: "continue", versionId: i.openDraft.id, number: i.openDraft.number };
  if (i.status === "IN_REVIEW" || i.openDraft?.status === "IN_REVIEW") return { kind: "blocked", reason: "In review – return to draft via the review step to edit." };
  if (!i.isLatest) return { kind: "latest" };
  if (i.status === "APPROVED" || i.status === "PUBLISHED") return { kind: "revision" };
  return { kind: "none" };
}
