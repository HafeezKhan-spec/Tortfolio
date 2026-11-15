// MOCK calculation engine. Stands in for the backend calculation service so the UI has values to display.
// The backend is the source of truth; replace by switching to real services. Never import this from UI components.
import type { LineCalculation, ModelCalculationResult, ModelLine, StageTiming } from "@/types";

export function mockCalculate(versionId: string, totalBudget: number, lines: ModelLine[], stages: StageTiming[]): ModelCalculationResult {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const calcs: LineCalculation[] = lines.map((l) => {
    const stage = stages.find((s) => s.stage === l.caseStage);
    const base = { lineId: l.id, remaining: l.budget - l.spent, budgetPct: totalBudget ? l.budget / totalBudget : 0, timingMonths: stage ? { min: stage.minMonths, max: stage.maxMonths } : undefined };
    if (l.kind === "RESERVE") return { ...base, estimatedCases: null, finalCases: null, grossLow: null, grossHigh: null, funderReturnLow: null, funderReturnHigh: null, moicLow: null, moicHigh: null };
    let est: number;
    let invested = l.budget;
    if (l.kind === "DERIVED" && l.derivedFromLineId) {
      const src = byId.get(l.derivedFromLineId);
      est = src && l.derivedDivisor ? src.budget / l.derivedDivisor : 0;
      invested = 0;
    } else est = l.costPerCase ? l.budget / l.costPerCase : 0;
    const fin = est * (1 - l.attritionPct);
    const gl = fin * l.settlementLow, gh = fin * l.settlementHigh;
    const rl = gl * l.attorneyFeePct * l.funderSplitPct, rh = gh * l.attorneyFeePct * l.funderSplitPct;
    return { ...base, estimatedCases: est, finalCases: fin, grossLow: gl, grossHigh: gh, funderReturnLow: rl, funderReturnHigh: rh, moicLow: invested ? rl / invested : null, moicHigh: invested ? rh / invested : null };
  });
  // Grouped lines share a combined MOIC (including derived lines pointing into the group).
  const groups = new Map<string, LineCalculation[]>();
  lines.forEach((l, i) => { if (l.groupId) groups.set(l.groupId, [...(groups.get(l.groupId) ?? []), calcs[i]]); });
  groups.forEach((cs, gid) => {
    const budget = lines.filter((l) => l.groupId === gid && l.kind !== "DERIVED").reduce((s, l) => s + l.budget, 0);
    const lo = cs.reduce((s, c) => s + (c.funderReturnLow ?? 0), 0), hi = cs.reduce((s, c) => s + (c.funderReturnHigh ?? 0), 0);
    cs.forEach((c) => (c.groupMoic = { low: budget ? lo / budget : 0, high: budget ? hi / budget : 0 }));
  });
  const sum = (k: keyof LineCalculation) => calcs.reduce((s, c) => s + ((c[k] as number | null) ?? 0), 0);
  const linesBudget = lines.reduce((s, l) => s + l.budget, 0);
  const rl = sum("funderReturnLow"), rh = sum("funderReturnHigh");
  return { versionId, lines: calcs, summary: { totalBudget, linesBudget, budgetMismatch: totalBudget - linesBudget, estimatedCases: sum("estimatedCases"), finalCases: sum("finalCases"),
    grossLow: sum("grossLow"), grossHigh: sum("grossHigh"), funderReturnLow: rl, funderReturnHigh: rh, moicLow: totalBudget ? rl / totalBudget : 0, moicHigh: totalBudget ? rh / totalBudget : 0 } };
}
