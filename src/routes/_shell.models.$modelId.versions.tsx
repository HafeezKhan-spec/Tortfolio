import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { GitCompare } from "lucide-react";
import { PageHeader, Panel, QueryState, StatusBadge } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { api } from "@/lib/api";
import { date, money } from "@/lib/format";

export const Route = createFileRoute("/_shell/models/$modelId/versions")({ head: () => ({ meta: [{ title: "Version history – Tortfolio" }, { name: "description", content: "Model version timeline." }] }), component: Versions });

function Versions() {
  const { modelId } = Route.useParams();
  const navigate = useNavigate();
  const model = useQuery({ queryKey: ["model", modelId], queryFn: () => api.models.get(modelId) });
  const q = useQuery({ queryKey: ["versions", modelId], queryFn: () => api.modelVersions.list(modelId) });
  const [pick, setPick] = useState<string[]>([]);
  const toggle = (id: string) => setPick((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p.slice(-1), id]);
  return (
    <>
      <PageHeader eyebrow={model.data?.name} title="Version history" description="Select any two versions to compare them side by side."
        actions={<Button disabled={pick.length !== 2} onClick={() => { const vs = q.data!.filter((v) => pick.includes(v.id)).sort((a, b) => a.number - b.number); navigate({ to: "/models/$modelId/compare", params: { modelId }, search: { from: vs[0].id, to: vs[1].id } }); }}><GitCompare className="mr-1.5 h-4 w-4" />Compare selected ({pick.length}/2)</Button>} />
      <QueryState q={q}>{(vs) => (
        <ol className="relative space-y-3 border-l-2 border-border pl-6">
          {vs.map((v) => { const parent = vs.find((x) => x.id === v.parentVersionId); return (
            <li key={v.id} className="relative">
              <span className="absolute -left-[31px] top-4 h-3 w-3 rounded-full border-2 border-background bg-teal" />
              <Panel>
                <div className="flex flex-wrap items-start gap-4">
                  <Checkbox checked={pick.includes(v.id)} onCheckedChange={() => toggle(v.id)} aria-label={`Select v${v.number}`} className="mt-1" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><span className="num text-lg font-semibold">v{v.number}</span><span className="font-medium">{v.label}</span><StatusBadge status={v.status} /><span className="rounded bg-secondary px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-secondary-foreground">{v.type}</span></div>
                    <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-xs md:grid-cols-4">
                      {([["Parent", parent ? `v${parent.number}` : "—"], ["Author", v.author], ["Approver", v.approver ?? "—"], ["Budget", money(v.totalBudget)], ["Created", date(v.createdAt)], ["Submitted", date(v.submittedAt)], ["Approved", date(v.approvedAt)], ["Published", date(v.publishedAt)]] as const).map(([k, val]) => <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="num">{val}</dd></div>)}
                    </dl>
                  </div>
                  <Button variant="outline" size="sm" asChild><Link to="/models/$modelId" params={{ modelId }} search={{ v: v.id }}>Open</Link></Button>
                </div>
              </Panel>
            </li>); })}
        </ol>
      )}</QueryState>
    </>
  );
}
