import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { NativeSelect, PageHeader, QueryState } from "@/components/app/common";
import { VersionDiffView } from "@/components/app/VersionDiffView";
import { api } from "@/lib/api";

export const Route = createFileRoute("/_shell/models/$modelId/compare")({
  validateSearch: (s: Record<string, unknown>) => ({ from: String(s.from ?? ""), to: String(s.to ?? "") }),
  head: () => ({ meta: [{ title: "Compare versions – Tortfolio" }, { name: "description", content: "Side-by-side model version comparison." }] }),
  component: Compare,
});
function Compare() {
  const { modelId } = Route.useParams(); const { from, to } = Route.useSearch();
  const navigate = useNavigate({ from: "/models/$modelId/compare" });
  const vs = useQuery({ queryKey: ["versions", modelId], queryFn: () => api.modelVersions.list(modelId) });
  const diff = useQuery({ queryKey: ["diff", from, to], queryFn: () => api.modelVersions.compare(from, to), enabled: !!from && !!to && from !== to });
  const sel = (k: "from" | "to", val: string) => <NativeSelect className="w-56" value={val} onChange={(e) => navigate({ search: (p) => ({ ...p, [k]: e.target.value }) })}><option value="">Select…</option>{vs.data?.map((v) => <option key={v.id} value={v.id}>v{v.number} · {v.label}</option>)}</NativeSelect>;
  return (<>
    <PageHeader title="Compare versions" actions={<div className="flex items-center gap-2 text-sm">{sel("from", from)}<span className="text-muted-foreground">→</span>{sel("to", to)}</div>} />
    {from && to && from !== to ? <QueryState q={diff}>{(d) => <VersionDiffView diff={d} />}</QueryState> : <p className="text-sm text-muted-foreground">Choose two different versions.</p>}
  </>);
}
