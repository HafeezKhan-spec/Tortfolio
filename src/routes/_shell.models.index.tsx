import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { History, Pencil, Plus } from "lucide-react";
import { NativeSelect, PageHeader, Panel, QueryState, StatusBadge, Empty } from "@/components/app/common";
import { ModelLink } from "@/components/app/ModelLink";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { useAuthed } from "@/lib/session";
import { date, money, moic } from "@/lib/format";

type S = { q?: string; funder?: string; tort?: string; status?: string; from?: string; to?: string };
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
export const Route = createFileRoute("/_shell/models/")({
  validateSearch: (s: Record<string, unknown>): S => ({ q: str(s.q), funder: str(s.funder), tort: str(s.tort), status: str(s.status), from: str(s.from), to: str(s.to) }),
  head: () => ({ meta: [{ title: "Models – Tortfolio" }, { name: "description", content: "Investment models." }] }),
  component: Models,
});

function Models() {
  const s = Route.useSearch();
  const navigate = useNavigate({ from: "/models/" });
  const { can, session } = useAuthed();
  const camg = session.scope.orgType === "CAMG";
  const set = (k: keyof S, v: string) => navigate({ search: (p: S) => ({ ...p, [k]: v || undefined }) });
  const q = useQuery({ queryKey: ["models", s, session.user.id], queryFn: () => api.models.list({ q: s.q, funderOrgId: s.funder, tortId: s.tort, status: s.status, from: s.from, to: s.to }) });
  const torts = useQuery({ queryKey: ["torts"], queryFn: () => api.torts.list() });
  const funders = useQuery({ queryKey: ["models", "funders"], queryFn: async () => { const ms = await api.models.list(); return [...new Map(ms.filter((m) => m.funderOrgId).map((m) => [m.funderOrgId!, m.funderName!])).entries()]; } });
  return (
    <>
      <PageHeader title="Models" description={camg ? "Funder investment models and their versions." : "Published models shared with your organisation."} actions={can("model:create") && <Button asChild><Link to="/models/new"><Plus className="mr-1.5 h-4 w-4" />Create model</Link></Button>} />
      <Panel bodyClassName="p-0">
        <div className="flex flex-wrap gap-2 border-b p-3">
          <Input placeholder="Search models…" defaultValue={s.q} onChange={(e) => set("q", e.target.value)} className="h-9 w-56" />
          {camg && <NativeSelect className="w-48" value={s.funder ?? ""} onChange={(e) => set("funder", e.target.value)}><option value="">All funders</option><option value="generic">Generic models</option>{funders.data?.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</NativeSelect>}
          <NativeSelect className="w-48" value={s.tort ?? ""} onChange={(e) => set("tort", e.target.value)}><option value="">All torts</option>{torts.data?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</NativeSelect>
          {camg && <NativeSelect className="w-40" value={s.status ?? ""} onChange={(e) => set("status", e.target.value)}><option value="">All statuses</option>{["DRAFT", "IN_REVIEW", "APPROVED", "PUBLISHED"].map((x) => <option key={x} value={x}>{x.replace("_", " ")}</option>)}</NativeSelect>}
          <Input type="date" className="h-9 w-40" value={s.from ?? ""} onChange={(e) => set("from", e.target.value)} aria-label="Created from" />
          <Input type="date" className="h-9 w-40" value={s.to ?? ""} onChange={(e) => set("to", e.target.value)} aria-label="Created to" />
        </div>
        <QueryState q={q} empty={(d) => !d.length && <Empty title="No models match" description="Adjust filters or create a new model." />}>{(rows) => (
          <Table>
            <TableHeader><TableRow><TableHead>Model</TableHead><TableHead>Funder</TableHead><TableHead>Version</TableHead><TableHead className="text-right">Total budget</TableHead><TableHead className="text-right">MOIC low</TableHead><TableHead className="text-right">MOIC high</TableHead><TableHead>Created</TableHead><TableHead>Updated</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{rows.map((m) => (
              <TableRow key={m.id}>
                <TableCell><ModelLink m={m} className="font-medium hover:text-teal">{m.name}</ModelLink></TableCell>
                <TableCell className="text-muted-foreground">{m.funderName ?? "Generic"}</TableCell>
                <TableCell><span className="num mr-2 text-xs">v{m.latestVersion}</span><StatusBadge status={m.latestStatus} /></TableCell>
                <TableCell className="num text-right">{money(m.totalBudget)}</TableCell>
                <TableCell className="num text-right">{moic(m.moicLow)}</TableCell><TableCell className="num text-right">{moic(m.moicHigh)}</TableCell>
                <TableCell className="text-muted-foreground">{date(m.createdAt)}</TableCell><TableCell className="text-muted-foreground">{date(m.updatedAt)}</TableCell>
                <TableCell className="whitespace-nowrap text-right">{can("model:edit") && <Button variant="ghost" size="sm" asChild><Link to="/models/$modelId" params={{ modelId: m.id }}><Pencil className="mr-1 h-3.5 w-3.5" />Edit</Link></Button>}{camg && <Button variant="ghost" size="sm" asChild><Link to="/models/$modelId/versions" params={{ modelId: m.id }}><History className="mr-1 h-3.5 w-3.5" />Versions</Link></Button>}</TableCell>
              </TableRow>))}</TableBody>
          </Table>
        )}</QueryState>
      </Panel>
    </>
  );
}
