import { describe, expect, it } from "vitest";
import { changeReasonValid, isReviewOverdue, isVersionEditable, reallocationBalanced, reallocationDifference, tierSharesValid } from "@/lib/rules";

describe("Phase 1 rules", () => {
  it("tier shares must total exactly 100%", () => {
    expect(tierSharesValid([{ sharePct: 15 }, { sharePct: 35 }, { sharePct: 50 }])).toBe(true);
    expect(tierSharesValid([{ sharePct: 15 }, { sharePct: 35 }, { sharePct: 49 }])).toBe(false);
    expect(tierSharesValid([{ sharePct: 60 }, { sharePct: 41 }])).toBe(false);
  });
  it("profile updates require a change reason", () => {
    expect(changeReasonValid("")).toBe(false);
    expect(changeReasonValid("   ")).toBe(false);
    expect(changeReasonValid("Weekly pricing update")).toBe(true);
  });
  it("only draft versions are editable", () => {
    expect(isVersionEditable("DRAFT")).toBe(true);
    for (const s of ["IN_REVIEW", "APPROVED", "PUBLISHED", "SUPERSEDED"] as const) expect(isVersionEditable(s)).toBe(false);
  });
  it("reallocation completes only when allocated equals available", () => {
    expect(reallocationBalanced(1_000_000, [{ newBudget: 600_000 }, { newBudget: 400_000 }])).toBe(true);
    expect(reallocationBalanced(1_000_000, [{ newBudget: 600_000 }, { newBudget: 300_000 }])).toBe(false);
    expect(reallocationDifference(1_000_000, [{ newBudget: 600_000 }, { newBudget: 300_000 }])).toBe(100_000);
  });
  it("profiles are flagged after the 90-day default review period", () => {
    const now = new Date("2026-11-15T00:00:00Z");
    expect(isReviewOverdue("2026-08-16T00:00:00Z", now)).toBe(true);
    expect(isReviewOverdue("2026-08-20T00:00:00Z", now)).toBe(false);
  });
});
