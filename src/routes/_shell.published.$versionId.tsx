import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { FileDown, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { Panel, QueryState, Stat, errMsg } from "@/components/app/common";
import { CommentsBox } from "@/components/app/CommentsBox";
import { LinesTable } from "@/components/app/LinesTable";
import { WhatIfPanel } from "@/components/app/WhatIfPanel";
import { FirmUpdateItem } from "@/components/app/FirmUpdates";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAuthed } from "@/lib/session";
import { cases, date, download, money, moic } from "@/lib/format";

export const Route = createFileRoute("/_shell/published/$versionId")({ head: () => ({ meta: [{ title: "Published model – Tortfolio" }, { name: "description", content: "Read-only published investment model." }] }), component: Published });

function Published() {
  const { versionId } = Route.useParams();
  const { can } = useAuthed();
  const q = useQuery({ queryKey: ["published", versionId], queryFn: () => api.modelVersions.getPublished(versionId), retry: false });
  const exp = async (k: "pdf" | "xlsx", name: string) => { try { download(await (k === "pdf" ? api.exports.modelPdf(versionId) : api.exports.modelXlsx(versionId)), `${name}.${k === "pdf" ? "pdf" : "xlsx"}`); } catch (e) { toast.error(errMsg(e)); } };
  const openDoc = async (id: string) => { try { window.open(await api.documents.getDownloadUrl(id), "_blank"); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <QueryState q={q}>{(p) => (
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 rounded-lg border bg-sidebar p-6 text-sidebar-foreground">
          <div className="font-mono text-xs uppercase tracking-[0.2em] text-sidebar-primary">CAMG · Published model</div>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <div><h1 className="text-2xl font-semibold text-sidebar-accent-foreground">{p.model.name}</h1><p className="text-sm">Version {p.version.number} · {p.version.label} · Published {date(p.version.publishedAt)}{p.model.funderName ? ` · ${p.model.funderName}` : ""}</p></div>
            <div className="flex gap-2"><Button variant="secondary" size="sm" onClick={() => exp("pdf", p.model.name)}><FileDown className="mr-1.5 h-4 w-4" />PDF</Button><Button variant="secondary" size="sm" onClick={() => exp("xlsx", p.model.name)}><FileSpreadsheet className="mr-1.5 h-4 w-4" />Excel</Button></div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Stat label="Budget" value={money(p.version.totalBudget)} /><Stat label="Final cases" value={cases(p.summary.finalCases)} /><Stat label="Funder return" value={<span className="text-base">{money(p.summary.funderReturnLow)} – {money(p.summary.funderReturnHigh)}</span>} /><Stat label="Portfolio MOIC" value={`${moic(p.summary.moicLow)} – ${moic(p.summary.moicHigh)}`} tone="accent" /></div>
        <Panel title="Tort lines" className="mt-6" bodyClassName="p-0"><LinesTable lines={p.lines} calcs={new Map(p.lines.map((l) => [l.id, l.calc]))} summary={p.summary} /></Panel>
        <div className="mt-6"><WhatIfPanel p={p} canComment={can("comment:create") || can("comment:read")} /></div>
        {!!p.firmUpdates?.length && <Panel title="Firm updates · sourced settlements" className="mt-6"><div className="grid gap-3 md:grid-cols-2">{p.firmUpdates.map((u) => <FirmUpdateItem key={u.id} u={u} />)}</div></Panel>}
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <Panel title="Learn more">
            {p.documents.length ? <ul className="space-y-1.5 text-sm">{p.documents.map((d) => <li key={d.id}><button className="text-teal hover:underline" onClick={() => openDoc(d.id)}>{d.kind === "TORT_PAPER" ? "Learn more about this tort" : "About the handling firm"}: {d.name}</button></li>)}</ul> : <p className="text-sm text-muted-foreground">No documents shared.</p>}
          </Panel>
          <Panel title="Footnotes"><ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">{p.version.footnotes.map((f, i) => <li key={i}>{f}</li>)}</ol></Panel>
        </div>
        {can("comment:read") && <Panel title="Comments" className="mt-6"><CommentsBox target={{ modelId: p.model.id, versionId: p.version.id }} targetLabel={`${p.model.name} · v${p.version.number}`} filter={{ versionId: p.version.id }} compact /></Panel>}
      </div>
    )}</QueryState>
  );
}
