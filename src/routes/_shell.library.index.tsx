import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Archive, Clock, Pencil, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { Empty, NativeSelect, PageHeader, Panel, QueryState, StatusBadge, errMsg } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { useAuthed } from "@/lib/session";
import { date } from "@/lib/format";

type S = { q?: string; category?: string; firm?: string };
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
export const Route = createFileRoute("/_shell/library/")({
  validateSearch: (s: Record<string, unknown>): S => ({ q: str(s.q), category: str(s.category), firm: str(s.firm) }),
  head: () => ({ meta: [{ title: "Tort Library – Tortfolio" }, { name: "description", content: "Centralised mass tort library." }] }), component: Library,
});
function Library() {
  const s = Route.useSearch(); const navigate = useNavigate({ from: "/library/" }); const { can } = useAuthed(); const qc = useQueryClient();
  const set = (k: keyof S, v: string) => navigate({ search: (p: S) => ({ ...p, [k]: v || undefined }) });
  const q = useQuery({ queryKey: ["torts", s], queryFn: () => api.torts.list({ q: s.q, category: s.category, firmId: s.firm }) });
  const cats = useQuery({ queryKey: ["tort-categories"], queryFn: () => api.torts.categories() });
  const firms = useQuery({ queryKey: ["firms"], queryFn: () => api.firms.list() });
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api.systemSettings.get() });
  const archive = useMutation({ mutationFn: (id: string) => api.torts.archive(id), onSuccess: () => { toast.success("Tort archived"); qc.invalidateQueries({ queryKey: ["torts"] }); }, onError: (e) => toast.error(errMsg(e)) });
  const overdue = q.data?.filter((t) => t.reviewStatus === "OVERDUE").length ?? 0;
  return (<>
    <PageHeader title="Tort Library" description={`Profiles not reviewed within ${settings.data?.reviewPeriodDays ?? 90} days are flagged.`}
      actions={<>{can("library:manage") && <><Button variant="outline" asChild><Link to="/library/stages"><Clock className="mr-1.5 h-4 w-4" />Stage timings</Link></Button><Button variant="outline" asChild><Link to="/library/intermediaries"><Users className="mr-1.5 h-4 w-4" />Intermediaries</Link></Button></>}{can("tort:create") && <Button asChild><Link to="/library/new"><Plus className="mr-1.5 h-4 w-4" />Create tort</Link></Button>}</>} />
    {overdue > 0 && <div className="mb-4 flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"><AlertTriangle className="h-4 w-4" />{overdue} tort{overdue > 1 ? "s have" : " has"} profiles overdue for review.</div>}
    <Panel bodyClassName="p-0">
      <div className="flex flex-wrap gap-2 border-b p-3">
        <Input placeholder="Search torts…" defaultValue={s.q} onChange={(e) => set("q", e.target.value)} className="h-9 w-56" />
        <NativeSelect className="w-52" value={s.category ?? ""} onChange={(e) => set("category", e.target.value)}><option value="">All categories</option>{cats.data?.map((c) => <option key={c}>{c}</option>)}</NativeSelect>
        <NativeSelect className="w-52" value={s.firm ?? ""} onChange={(e) => set("firm", e.target.value)}><option value="">All handling firms</option>{firms.data?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</NativeSelect>
      </div>
      <QueryState q={q} empty={(d) => !d.length && <Empty title="No torts match" />}>{(rows) => (
        <Table><TableHeader><TableRow><TableHead>Tort</TableHead><TableHead>Category</TableHead><TableHead>States</TableHead><TableHead className="text-right">Profiles</TableHead><TableHead>Last updated</TableHead><TableHead>Review</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>{rows.map((t) => (
            <TableRow key={t.id} className={t.active ? "" : "opacity-60"}>
              <TableCell><Link to="/library/$tortId" params={{ tortId: t.id }} className="font-medium hover:text-teal">{t.name}</Link>{!t.active && <span className="ml-2 text-xs text-muted-foreground">(archived)</span>}</TableCell>
              <TableCell className="text-muted-foreground">{t.category}</TableCell><TableCell className="max-w-48 truncate text-muted-foreground">{t.states.join(", ")}</TableCell>
              <TableCell className="num text-right">{t.profileCount}</TableCell><TableCell className="text-muted-foreground">{date(t.updatedAt)}</TableCell>
              <TableCell><StatusBadge status={t.reviewStatus} label={t.reviewStatus === "OVERDUE" ? "Review overdue" : t.reviewStatus === "DUE" ? "Review due soon" : "Reviewed"} /></TableCell>
              <TableCell className="whitespace-nowrap text-right">{can("tort:edit") && <Button variant="ghost" size="sm" asChild><Link to="/library/$tortId" params={{ tortId: t.id }} search={{ tab: "overview", edit: true }}><Pencil className="h-3.5 w-3.5" /></Link></Button>}{can("tort:archive") && t.active && <Button variant="ghost" size="sm" onClick={() => confirm(`Archive ${t.name}?`) && archive.mutate(t.id)} aria-label="Archive"><Archive className="h-3.5 w-3.5" /></Button>}</TableCell>
            </TableRow>))}</TableBody></Table>
      )}</QueryState>
    </Panel>
  </>);
}
