import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, Panel, QueryState, errMsg } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useAuthed } from "@/lib/session";
import type { StageTiming } from "@/types";

export const Route = createFileRoute("/_shell/library/stages")({ head: () => ({ meta: [{ title: "Stage timings – Tortfolio" }, { name: "description", content: "Case stage settlement timing." }] }), component: Stages });
let seq = 0;
function Stages() {
  const { can } = useAuthed(); const qc = useQueryClient(); const edit = can("library:manage");
  const q = useQuery({ queryKey: ["stages"], queryFn: () => api.stageTimings.list() });
  const [rows, setRows] = useState<StageTiming[]>([]);
  useEffect(() => { if (q.data) setRows(q.data); }, [q.data]);
  const save = useMutation({ mutationFn: () => api.stageTimings.save(rows), onSuccess: () => { toast.success("Stage timings saved"); qc.invalidateQueries({ queryKey: ["stages"] }); }, onError: (e) => toast.error(errMsg(e)) });
  const set = (i: number, p: Partial<StageTiming>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, d: number) => setRows((r) => { const n = [...r]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
  return (<>
    <PageHeader title="Stage timings" description="Minimum and maximum months to settlement for each case stage." actions={edit && <><Button variant="outline" onClick={() => setRows((r) => [...r, { id: `new${++seq}`, stage: "", minMonths: 0, maxMonths: 0, order: r.length + 1 }])}><Plus className="mr-1.5 h-4 w-4" />Add stage</Button><Button onClick={() => save.mutate()} disabled={save.isPending}>Save</Button></>} />
    <QueryState q={q}>{() => (
      <Panel bodyClassName="p-0" className="max-w-3xl"><table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">Stage</th><th className="text-left font-medium">Min months</th><th className="text-left font-medium">Max months</th><th /></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id} className="border-t"><td className="px-4 py-2"><Input disabled={!edit} value={r.stage} onChange={(e) => set(i, { stage: e.target.value })} /></td><td><Input disabled={!edit} type="number" min={0} className="num w-24" value={r.minMonths} onChange={(e) => set(i, { minMonths: Number(e.target.value) })} /></td><td><Input disabled={!edit} type="number" min={0} className="num w-24" value={r.maxMonths} onChange={(e) => set(i, { maxMonths: Number(e.target.value) })} /></td>
          <td className="whitespace-nowrap pr-3 text-right">{edit && <><Button type="button" size="icon" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp className="h-4 w-4" /></Button><Button type="button" size="icon" variant="ghost" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown className="h-4 w-4" /></Button><Button type="button" size="icon" variant="ghost" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 className="h-4 w-4 text-destructive" /></Button></>}</td></tr>)}</tbody></table></Panel>
    )}</QueryState>
  </>);
}
