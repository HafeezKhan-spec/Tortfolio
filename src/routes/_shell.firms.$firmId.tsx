import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Empty, PageHeader, Panel, QueryState, StatusBadge, errMsg } from "@/components/app/common";
import { DocumentList } from "@/components/app/DocumentList";
import { FirmForm } from "@/components/app/FirmForm";
import { ModelLink } from "@/components/app/ModelLink";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAuthed } from "@/lib/session";
import { money } from "@/lib/format";

export const Route = createFileRoute("/_shell/firms/$firmId")({ head: () => ({ meta: [{ title: "Handling firm – Tortfolio" }, { name: "description", content: "Handling law firm profile." }] }), component: Firm });
function Firm() {
  const { firmId } = Route.useParams(); const { can } = useAuthed(); const qc = useQueryClient(); const [edit, setEdit] = useState(false);
  const q = useQuery({ queryKey: ["firm", firmId], queryFn: () => api.firms.get(firmId) });
  const profiles = useQuery({ queryKey: ["profiles", "firm", firmId], queryFn: () => api.tortProfiles.list({ firmId }) });
  const torts = useQuery({ queryKey: ["torts"], queryFn: () => api.torts.list() });
  const models = useQuery({ queryKey: ["models", "firm", firmId], queryFn: async () => { const ms = await api.models.list(); const withLines = await Promise.all(ms.map(async (m) => { try { const ls = await api.modelLines.list(m.latestVersionId); return ls.some((l) => l.firmId === firmId) ? m : null; } catch { return m; } })); return withLines.filter(Boolean) as typeof ms; } });
  const save = useMutation({ mutationFn: (i: Parameters<typeof api.firms.update>[1]) => api.firms.update(firmId, i), onSuccess: () => { toast.success("Firm saved"); setEdit(false); qc.invalidateQueries({ queryKey: ["firm", firmId] }); qc.invalidateQueries({ queryKey: ["firms"] }); }, onError: (e) => toast.error(errMsg(e)) });
  return (<QueryState q={q}>{(f) => (<>
    <PageHeader eyebrow="Handling law firm" title={<span className="flex items-center gap-3">{f.name}<StatusBadge status={f.status} /></span>} description={<a href={f.website} target="_blank" rel="noreferrer" className="text-teal hover:underline">{f.website}</a>} actions={can("firm:edit") && !edit && <Button variant="outline" onClick={() => setEdit(true)}><Pencil className="mr-1.5 h-4 w-4" />Edit profile</Button>} />
    {edit ? <Panel><FirmForm initial={f} onSubmit={(i) => save.mutate(i)} onCancel={() => setEdit(false)} pending={save.isPending} /></Panel> : (
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-4">
          <Panel title="Firm profile"><h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Summary</h3><p className="mt-1 text-sm">{f.summary || "—"}</p><h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Track record</h3><p className="mt-1 text-sm">{f.trackRecord || "—"}</p></Panel>
          <Panel title="Associated tort profiles" bodyClassName="p-0">{profiles.data?.length ? <ul className="divide-y">{profiles.data.map((p) => { const t = torts.data?.find((x) => x.id === p.tortId); return <li key={p.id} className="flex items-center justify-between px-4 py-2 text-sm"><Link to="/library/$tortId/profiles/$profileId" params={{ tortId: p.tortId, profileId: p.id }} className="font-medium hover:text-teal">{t?.name ?? p.tortId}{p.variantLabel && ` · ${p.variantLabel}`}</Link><span className="num text-xs text-muted-foreground">v{p.currentVersion} · {money(p.values.costPerCase)}/case</span></li>; })}</ul> : <Empty title="No tort profiles" />}</Panel>
          <Panel title="Associated models" bodyClassName="p-0">{models.data?.length ? <ul className="divide-y">{models.data.map((m) => <li key={m.id} className="flex items-center justify-between px-4 py-2 text-sm"><ModelLink m={m} className="font-medium hover:text-teal">{m.name}</ModelLink><StatusBadge status={m.latestStatus} /></li>)}</ul> : <Empty title="No associated models" />}</Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Attorneys">{f.attorneys.length ? <ul className="space-y-2 text-sm">{f.attorneys.map((a) => <li key={a.id}><div className="font-medium">{a.name}</div><div className="text-xs text-muted-foreground">{a.title}</div></li>)}</ul> : <p className="text-sm text-muted-foreground">None listed.</p>}</Panel>
          <Panel title="Documents"><DocumentList entityType="FIRM" entityId={firmId} kind="FIRM_PROFILE" uploadLabel="Upload firm profile PDF" /></Panel>
        </div>
      </div>)}
  </>)}</QueryState>);
}
