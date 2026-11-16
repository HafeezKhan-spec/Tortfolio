import type { ReactNode } from "react";
import type { LineCalculation, ModelLine, ModelSummary } from "@/types";
import { cases, money, moic, pct } from "@/lib/format";
import { cn } from "@/lib/utils";

type Row = Partial<ModelLine> & { id: string; displayName: string };
/** Read-only lines table. Columns for fields absent from the payload (stripped by the backend) are not rendered. */
export function LinesTable({ lines, calcs, summary }: { lines: Row[]; calcs: Map<string, LineCalculation>; summary?: ModelSummary }) {
  const has = (k: keyof ModelLine) => lines.some((l) => l[k] !== undefined);
  const cols: { h: string; r: (l: Row, c?: LineCalculation) => ReactNode; num?: boolean; show: boolean }[] = [
    { h: "Firm", r: (l) => l.firmName ?? "—", show: has("firmName") }, { h: "Intermediary", r: (l) => l.intermediaryName ?? "—", show: has("intermediaryName") },
    { h: "Stage", r: (l) => l.caseStage || "—", show: true }, { h: "Cost / case", r: (l) => money(l.costPerCase), num: true, show: has("costPerCase") },
    { h: "Settlement range", r: (l) => l.kind === "RESERVE" ? "—" : `${money(l.settlementLow)} – ${money(l.settlementHigh)}`, num: true, show: true },
    { h: "Budget", r: (l) => l.kind === "DERIVED" ? "—" : money(l.budget), num: true, show: true }, { h: "% budget", r: (_, c) => pct(c?.budgetPct, 1), num: true, show: true },
    { h: "Final cases", r: (_, c) => cases(c?.finalCases), num: true, show: true }, { h: "Funder return", r: (_, c) => c?.funderReturnLow == null ? "—" : `${money(c.funderReturnLow)} – ${money(c.funderReturnHigh)}`, num: true, show: true },
    { h: "MOIC", r: (l, c) => c?.groupMoic ? `${moic(c.groupMoic.low)} – ${moic(c.groupMoic.high)} (group)` : c?.moicLow == null ? "—" : `${moic(c.moicLow)} – ${moic(c.moicHigh)}`, num: true, show: true },
  ];
  const vis = cols.filter((c) => c.show);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-3 py-2 text-left font-medium">Tort</th>{vis.map((c) => <th key={c.h} className={cn("whitespace-nowrap px-3 py-2 font-medium", c.num ? "text-right" : "text-left")}>{c.h}</th>)}</tr></thead>
        <tbody>{lines.map((l) => { const c = calcs.get(l.id); return (
          <tr key={l.id} className={cn("border-t", l.groupId && "border-l-2 border-l-teal")}><td className="px-3 py-2"><div className="font-medium">{l.displayName}</div>{l.kind === "DERIVED" && <div className="text-xs text-muted-foreground">Derived: {l.derivedRule}</div>}{l.groupLabel && <div className="text-xs text-teal">Group: {l.groupLabel}</div>}</td>
            {vis.map((col) => <td key={col.h} className={cn("whitespace-nowrap px-3 py-2", col.num && "num text-right")}>{col.r(l, c)}</td>)}</tr>); })}</tbody>
        {summary && <tfoot className="border-t-2 bg-muted/40 font-semibold"><tr><td className="px-3 py-2">Portfolio</td>{vis.map((c) => <td key={c.h} className="num px-3 py-2 text-right">{c.h === "Budget" ? money(summary.linesBudget) : c.h === "Final cases" ? cases(summary.finalCases) : c.h === "Funder return" ? `${money(summary.funderReturnLow)} – ${money(summary.funderReturnHigh)}` : c.h === "MOIC" ? `${moic(summary.moicLow)} – ${moic(summary.moicHigh)}` : ""}</td>)}</tr></tfoot>}
      </table>
    </div>
  );
}
