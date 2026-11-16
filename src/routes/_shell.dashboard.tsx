import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Plus } from "lucide-react";
import { PageHeader, Panel, QueryState, Stat, StatusBadge, Empty } from "@/components/app/common";
import { ModelLink } from "@/components/app/ModelLink";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { useAuthed } from "@/lib/session";
import { ago, date, money, moic } from "@/lib/format";
import type { CommentThread, Model } from "@/types";

export const Route = createFileRoute("/_shell/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard – Tortfolio" }, { name: "description", content: "Your Tortfolio overview." }] }),
  component: Dashboard,
});

function ModelsTable({ models, external }: { models: Model[]; external?: boolean }) {
  if (!models.length) return <Empty title="No models yet" description={external ? "Published models shared with your organisation will appear here." : undefined} />;
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Model</TableHead>{!external && <TableHead>Funder</TableHead>}<TableHead className="text-right">Budget</TableHead><TableHead className="text-right">MOIC low–high</TableHead><TableHead>Version</TableHead><TableHead>Updated</TableHead></TableRow></TableHeader>
      <TableBody>{models.map((m) => (
        <TableRow key={m.id}>
          <TableCell><ModelLink m={m} className="font-medium hover:text-teal">{m.name}</ModelLink></TableCell>
          {!external && <TableCell className="text-muted-foreground">{m.funderName ?? "Generic"}</TableCell>}
          <TableCell className="num text-right">{money(m.totalBudget)}</TableCell>
          <TableCell className="num text-right">{moic(m.moicLow)} – {moic(m.moicHigh)}</TableCell>
          <TableCell><span className="num mr-2 text-xs">v{m.latestVersion}</span><StatusBadge status={m.latestStatus} /></TableCell>
          <TableCell className="text-muted-foreground">{date(m.updatedAt)}</TableCell>
        </TableRow>))}</TableBody>
    </Table>
  );
}
function Comments({ threads }: { threads: CommentThread[] }) {
  if (!threads.length) return <Empty title="No comments" />;
  return <ul className="divide-y">{threads.map((t) => { const c = t.comments.at(-1)!; return (
    <li key={t.id} className="py-3 first:pt-0 last:pb-0"><Link to="/comments" className="block hover:text-teal"><div className="text-xs text-muted-foreground">{t.targetLabel} · {ago(c.createdAt)}</div><div className="mt-0.5 line-clamp-2 text-sm"><span className="font-medium">{c.author}:</span> {c.body}</div></Link></li>); })}</ul>;
}

function Dashboard() {
  const { session, can } = useAuthed();
  const q = useQuery({ queryKey: ["dashboard", session.user.id], queryFn: () => api.dashboard.get() });
  return (
    <QueryState q={q}>{(d) => d.kind === "CAMG" ? (
      <>
        <PageHeader eyebrow="CAMG" title={`Good to see you, ${session.user.name.split(" ")[0]}`} description="Portfolio activity across models and the tort library."
          actions={<>{can("tort:read") && <Button variant="outline" asChild><Link to="/library"><BookOpen className="mr-1.5 h-4 w-4" />Manage library</Link></Button>}{can("model:create") && <Button asChild><Link to="/models/new"><Plus className="mr-1.5 h-4 w-4" />New model</Link></Button>}</>} />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Stat label="Total models" value={d.stats!.totalModels} /><Stat label="Draft" value={d.stats!.draft} /><Stat label="In review" value={d.stats!.inReview} />
          <Stat label="Published" value={d.stats!.published} tone="accent" /><Stat label="Awaiting my approval" value={d.stats!.awaitingMyApproval} tone={d.stats!.awaitingMyApproval ? "warning" : undefined} /><Stat label="Unresolved comments" value={d.stats!.unresolvedComments} />
        </div>
        {!!d.pendingApprovals?.length && (
          <Panel title="Pending approval" className="mt-6">
            <ul className="divide-y">{d.pendingApprovals.map((m) => <li key={m.id} className="flex items-center justify-between py-2"><span className="font-medium">{m.name} <span className="num text-xs text-muted-foreground">v{m.latestVersion}</span></span><Button size="sm" asChild><Link to="/models/$modelId/review" params={{ modelId: m.id }}>Review</Link></Button></li>)}</ul>
          </Panel>
        )}
        <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
          <Panel title="Recent model activity" bodyClassName="p-0"><ModelsTable models={d.recentModels} /></Panel>
          <Panel title="Recent comments"><Comments threads={d.recentComments} /></Panel>
        </div>
        <Panel title="Recently updated library records" className="mt-6" bodyClassName="p-0">
          <Table><TableHeader><TableRow><TableHead>Tort</TableHead><TableHead>Category</TableHead><TableHead>Profiles</TableHead><TableHead>Review</TableHead><TableHead>Updated</TableHead></TableRow></TableHeader>
            <TableBody>{d.recentTorts!.map((t) => <TableRow key={t.id}><TableCell><Link to="/library/$tortId" params={{ tortId: t.id }} className="font-medium hover:text-teal">{t.name}</Link></TableCell><TableCell className="text-muted-foreground">{t.category}</TableCell><TableCell className="num">{t.profileCount}</TableCell><TableCell><StatusBadge status={t.reviewStatus} /></TableCell><TableCell className="text-muted-foreground">{date(t.updatedAt)}</TableCell></TableRow>)}</TableBody></Table>
        </Panel>
      </>
    ) : (
      <>
        <PageHeader eyebrow={d.kind === "FUNDER" ? "Funder" : "Handling law firm"} title={session.organisation.name} description="Published models shared with your organisation." />
        <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
          <Panel title="Published models" bodyClassName="p-0"><ModelsTable models={d.recentModels} external /></Panel>
          <Panel title="Recent comments"><Comments threads={d.recentComments} /></Panel>
        </div>
        {d.kind === "FIRM" && (
          <Panel title="Your torts" className="mt-6">
            {d.recentTorts?.length ? <ul className="grid gap-2 md:grid-cols-3">{d.recentTorts.map((t) => <li key={t.id}><Link to="/library/$tortId" params={{ tortId: t.id }} className="block rounded-md border p-3 hover:border-teal"><div className="font-medium">{t.name}</div><div className="text-xs text-muted-foreground">{t.category}</div></Link></li>)}</ul> : <Empty title="No torts associated with your firm" />}
          </Panel>
        )}
      </>
    )}</QueryState>
  );
}
