import { useEffect, useMemo, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { MessageSquare, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Panel } from "@/components/app/common";
import { CommentsBox } from "@/components/app/CommentsBox";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { money, moic } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PublishedModelView } from "@/types";

/** Scenario explorer: shift budget between tort lines; figures come from the calculation service (nothing is saved). */
export function WhatIfPanel({ p, canComment }: { p: PublishedModelView; canComment: boolean }) {
  const shiftable = useMemo(() => p.lines.filter((l) => l.kind === "STANDARD" || l.kind === "GROUPED"), [p.lines]);
  const original = useMemo(() => Object.fromEntries(shiftable.map((l) => [l.id, l.budget ?? 0])), [shiftable]);
  const [budgets, setBudgets] = useState<Record<string, number>>(original);
  const [debounced, setDebounced] = useState(budgets);
  const [commentLine, setCommentLine] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => { const t = setTimeout(() => setDebounced(budgets), 200); return () => clearTimeout(t); }, [budgets]);
  const changed = shiftable.some((l) => budgets[l.id] !== original[l.id]);
  const q = useQuery({ queryKey: ["whatif", p.version.id, debounced], queryFn: () => api.modelCalculations.whatIf(p.version.id, debounced), placeholderData: keepPreviousData, enabled: changed || debounced !== original });
  const origTotal = Object.values(original).reduce((a, b) => a + b, 0);
  const newTotal = Object.values(budgets).reduce((a, b) => a + b, 0);
  const diff = newTotal - origTotal;
  const s = changed && q.data ? q.data.summary : p.summary;
  const lineRes = (id: string) => (changed ? q.data?.lines.find((x) => x.lineId === id) : undefined);
  return (
    <Panel title={<span className="flex items-center gap-2"><SlidersHorizontal className="h-4 w-4 text-primary" />What-if: shift capital between torts</span>}
      actions={changed && <Button size="sm" variant="ghost" onClick={() => setBudgets(original)}><RotateCcw className="mr-1 h-3.5 w-3.5" />Reset</Button>}>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border bg-accent/30 p-3"><div className="text-[10px] uppercase tracking-wider text-muted-foreground">Scenario MOIC</div><div className="font-mono text-xl font-semibold">{moic(s.moicLow)} – {moic(s.moicHigh)}</div>{changed && <div className="text-xs text-muted-foreground">Published: {moic(p.summary.moicLow)} – {moic(p.summary.moicHigh)}</div>}</div>
        <div className="rounded-lg border p-3"><div className="text-[10px] uppercase tracking-wider text-muted-foreground">Scenario funder return</div><div className="font-mono text-base font-semibold">{money(s.funderReturnLow)} – {money(s.funderReturnHigh)}</div></div>
        <div className={cn("rounded-lg border p-3", Math.abs(diff) >= 1 && "border-warning bg-warning/10")}><div className="text-[10px] uppercase tracking-wider text-muted-foreground">Capital to reallocate</div><div className="font-mono text-base font-semibold">{money(Math.abs(diff))}</div><div className="text-xs text-muted-foreground">{Math.abs(diff) < 1 ? "Balanced" : diff > 0 ? "Over the published allocation" : "Unallocated"}</div></div>
      </div>
      <div className="space-y-4">
        {shiftable.map((l) => { const r = lineRes(l.id); const max = Math.max(origTotal, 1); return (
          <div key={l.id} className="grid items-center gap-3 md:grid-cols-[1fr_2fr_auto]">
            <div className="min-w-0"><div className="truncate text-sm font-medium">{l.displayName}</div><div className="font-mono text-xs text-muted-foreground">MOIC {moic(r ? r.moicLow : l.calc.moicLow)} – {moic(r ? r.moicHigh : l.calc.moicHigh)}</div></div>
            <div className="flex items-center gap-3"><Slider value={[budgets[l.id]]} min={0} max={max} step={Math.max(1000, Math.round(max / 200 / 1000) * 1000)} onValueChange={([v]) => setBudgets({ ...budgets, [l.id]: v })} aria-label={`${l.displayName} budget`} /><span className={cn("w-28 text-right font-mono text-sm", budgets[l.id] !== original[l.id] && "text-primary font-semibold")}>{money(budgets[l.id])}</span></div>
            {canComment ? <Button size="sm" variant="ghost" onClick={() => setCommentLine({ id: l.id, name: l.displayName })}><MessageSquare className="mr-1 h-3.5 w-3.5" />Comment</Button> : <span />}
          </div>); })}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Scenarios are illustrative and are not saved. Ask your CAMG contact to formalize a reallocation.</p>
      <Dialog open={!!commentLine} onOpenChange={(o) => !o && setCommentLine(null)}><DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Comment on {commentLine?.name}</DialogTitle></DialogHeader>
        {commentLine && <CommentsBox target={{ modelId: p.model.id, versionId: p.version.id, lineId: commentLine.id }} targetLabel={`${p.model.name} · ${commentLine.name}`} filter={{ lineId: commentLine.id }} compact />}
      </DialogContent></Dialog>
    </Panel>
  );
}
