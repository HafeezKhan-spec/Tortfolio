import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { NativeSelect, PageHeader, Panel, QueryState, Stat, errMsg } from "@/components/app/common";
import { EditCell } from "@/components/builder/cells";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { reallocationAllocated, reallocationBalanced, reallocationDifference } from "@/lib/rules";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ReallocationDraft } from "@/types";

export const Route = createFileRoute("/_shell/models/$modelId/reallocate")({ head: () => ({ meta: [{ title: "Reallocation – Tortfolio" }, { name: "description", content: "Reallocate remaining model budget." }] }), component: Reallocate });

function Reallocate() {
  const { modelId } = Route.useParams();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["realloc", modelId], queryFn: () => api.reallocations.start(modelId), retry: false, gcTime: 0 });
  const torts = useQuery({ queryKey: ["torts"], queryFn: () => api.torts.list() });
  const [d, setD] = useState<ReallocationDraft | null>(null);
  const [addTort, setAddTort] = useState("");
  useEffect(() => { if (q.data) setD(structuredClone(q.data)); }, [q.data]);
  const complete = useMutation({ mutationFn: () => api.reallocations.complete(d!), onSuccess: (v) => { toast.success(`Reallocation saved as v${v.number}`); navigate({ to: "/models/$modelId", params: { modelId }, search: { v: v.id } }); }, onError: (e) => toast.error(errMsg(e)) });
  return (
    <QueryState q={q}>{() => !d ? null : (() => {
      const diff = reallocationDifference(d.available, d.lines); const ok = reallocationBalanced(d.available, d.lines);
      return (<>
        <PageHeader eyebrow="Budget reallocation" title="Reallocate remaining budget" description="Starts from the latest approved version. Completing creates a new Reallocation version."
          actions={<Button disabled={!ok || complete.isPending} onClick={() => complete.mutate()}><CheckCircle2 className="mr-1.5 h-4 w-4" />Complete reallocation</Button>} />
        <div className="grid grid-cols-3 gap-3"><Stat label="Available to allocate" value={money(d.available)} /><Stat label="Allocated" value={money(reallocationAllocated(d.lines))} /><Stat label={diff >= 0 ? "Remaining to allocate" : "Over-allocated"} value={money(Math.abs(diff))} tone={ok ? "accent" : "warning"} hint={ok ? "Balanced – ready to complete" : "Must be $0 to complete"} /></div>
        <Panel className="mt-6" bodyClassName="p-0" title="Lines" actions={<div className="flex gap-2"><NativeSelect className="h-8 w-52" value={addTort} onChange={(e) => setAddTort(e.target.value)}><option value="">Add tort line…</option>{torts.data?.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</NativeSelect><Button size="sm" variant="outline" disabled={!addTort} onClick={() => { const t = torts.data!.find((x) => x.id === addTort)!; setD({ ...d, lines: [...d.lines, { displayName: t.name, tortId: t.id, originalBudget: 0, spent: 0, remaining: 0, newBudget: 0, isNew: true }] }); setAddTort(""); }}><Plus className="h-4 w-4" /></Button></div>}>
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">Line</th>{["Original budget", "Spent", "Remaining", "New budget"].map((h) => <th key={h} className="px-3 text-right font-medium">{h}</th>)}<th className="px-4 text-left font-medium">Status</th><th /></tr></thead>
            <tbody>{d.lines.map((l, i) => { const status = l.isNew ? "New line" : l.newBudget === 0 && l.remaining > 0 ? "Dropped" : Math.abs(l.newBudget - l.remaining) < 0.5 ? "Budget unchanged" : "Reallocated";
              return <tr key={i} className="border-t"><td className="px-4 py-2 font-medium">{l.displayName}</td><td className="num px-3 text-right">{money(l.originalBudget)}</td><td className="num px-3 text-right">{money(l.spent)}</td><td className="num px-3 text-right">{money(l.remaining)}</td>
                <td className="px-3 text-right"><EditCell value={l.newBudget} kind="money" editable onCommit={(v) => setD({ ...d, lines: d.lines.map((x, j) => j === i ? { ...x, newBudget: Math.max(0, Number(v)) } : x) })} className="ml-auto w-32" /></td>
                <td className="px-4"><span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", status === "Budget unchanged" ? "bg-muted text-muted-foreground" : status === "Dropped" ? "bg-destructive/15 text-destructive" : "bg-accent text-accent-foreground")}>{status}</span></td>
                <td className="pr-3 text-right">{l.isNew ? <button aria-label="Remove" onClick={() => setD({ ...d, lines: d.lines.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4 text-destructive" /></button> : l.newBudget > 0 && <Button size="sm" variant="ghost" onClick={() => setD({ ...d, lines: d.lines.map((x, j) => j === i ? { ...x, newBudget: 0 } : x) })}>Drop</Button>}</td></tr>; })}</tbody>
          </table>
        </Panel>
      </>);
    })()}</QueryState>
  );
}
