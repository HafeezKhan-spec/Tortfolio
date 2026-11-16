import type { VersionDiff } from "@/types";
import { Panel } from "@/components/app/common";
import { cases, money, moic, pct } from "@/lib/format";
import { cn } from "@/lib/utils";

const LABEL: Record<string, string> = { totalBudget: "Total budget", finalCases: "Final cases", funderReturnLow: "Funder return low", funderReturnHigh: "Funder return high", moicLow: "MOIC low", moicHigh: "MOIC high",
  displayName: "Name", firmName: "Firm", intermediaryName: "Intermediary", caseStage: "Case stage", inclusions: "Inclusions", costPerCase: "Cost per case", attritionPct: "Attrition", settlementLow: "Settlement low", settlementHigh: "Settlement high", attorneyFeePct: "Attorney fee", funderSplitPct: "Funder split", budget: "Budget", spent: "Spent" };
const fmt = (f: string, v: unknown) => v == null || v === "" ? "—" : f.startsWith("moic") ? moic(v as number) : f === "finalCases" ? cases(v as number) : f.endsWith("Pct") ? pct(v as number, 1) : typeof v === "number" ? money(v) : String(v);

export function VersionDiffView({ diff }: { diff: VersionDiff }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {diff.totals.map((t) => { const d = t.new - t.old; return (
          <div key={t.field} className="rounded-lg border bg-card p-3 shadow-card"><div className="text-xs text-muted-foreground">{LABEL[t.field]}</div>
            <div className="num mt-1 text-sm text-muted-foreground line-through decoration-muted-foreground/40">{fmt(t.field, t.old)}</div><div className="num text-lg font-semibold">{fmt(t.field, t.new)}</div>
            <div className={cn("num text-xs", Math.abs(d) < 1e-9 ? "text-muted-foreground" : d > 0 ? "text-success" : "text-destructive")}>{Math.abs(d) < 1e-9 ? "No change" : `${d > 0 ? "+" : "−"}${fmt(t.field, Math.abs(d))}`}</div></div>); })}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title={`Lines added (${diff.added.length})`}>{diff.added.length ? <ul className="space-y-1 text-sm">{diff.added.map((l) => <li key={l.id} className="flex justify-between"><span className="text-success">+ {l.displayName}</span><span className="num">{money(l.budget)}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">None</p>}</Panel>
        <Panel title={`Lines removed (${diff.removed.length})`}>{diff.removed.length ? <ul className="space-y-1 text-sm">{diff.removed.map((l) => <li key={l.id} className="flex justify-between"><span className="text-destructive">− {l.displayName}</span><span className="num">{money(l.budget)}</span></li>)}</ul> : <p className="text-sm text-muted-foreground">None</p>}</Panel>
      </div>
      <Panel title={`Changed fields (${diff.changed.reduce((s, c) => s + c.changes.length, 0)})`} bodyClassName="p-0">
        {diff.changed.length ? <table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">Line</th><th className="text-left font-medium">Field</th><th className="text-right font-medium">Old</th><th className="px-4 text-right font-medium">New</th></tr></thead>
          <tbody>{diff.changed.flatMap((c) => c.changes.map((ch, i) => <tr key={c.lineId + ch.field} className="border-t"><td className="px-4 py-1.5 font-medium">{i === 0 ? c.displayName : ""}</td><td>{LABEL[ch.field] ?? ch.field}</td><td className="num text-right text-muted-foreground">{fmt(ch.field, ch.old)}</td><td className="num px-4 text-right font-semibold">{fmt(ch.field, ch.new)}</td></tr>))}</tbody></table> : <p className="p-4 text-sm text-muted-foreground">No field changes on matching lines.</p>}
      </Panel>
    </div>
  );
}
