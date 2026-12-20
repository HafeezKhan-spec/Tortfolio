import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, ExternalLink, EyeOff, Mail, Undo2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Loading, PageHeader, Panel, Stat, StatusBadge, ErrorState, Field, errMsg } from "@/components/app/common";
import { CommentsBox } from "@/components/app/CommentsBox";
import { LinesTable } from "@/components/app/LinesTable";
import { VersionDiffView } from "@/components/app/VersionDiffView";
import { PublishLinksPanel } from "@/components/app/PublishLinksPanel";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { useAuthed } from "@/lib/session";
import { money, moic } from "@/lib/format";
import type { PublishDelivery, PublishDeliveryResult, PublishSettings } from "@/types";
import { fieldErr } from "@/components/app/common";

export const Route = createFileRoute("/_shell/models/$modelId/review")({
  validateSearch: (s: Record<string, unknown>): { v?: string } => ({ v: typeof s.v === "string" ? s.v : undefined }),
  head: () => ({ meta: [{ title: "Review & publish – Tortfolio" }, { name: "description", content: "Approve and publish model versions." }] }),
  component: Review,
});

function Review() {
  const { modelId } = Route.useParams(); const { v } = Route.useSearch();
  const { can, session } = useAuthed(); const qc = useQueryClient();
  const model = useQuery({ queryKey: ["model", modelId], queryFn: () => api.models.get(modelId) });
  const versions = useQuery({ queryKey: ["versions", modelId], queryFn: () => api.modelVersions.list(modelId) });
  const vid = v ?? model.data?.latestVersionId;
  const ver = versions.data?.find((x) => x.id === vid);
  const prev = versions.data?.find((x) => x.id === ver?.parentVersionId);
  const lines = useQuery({ queryKey: ["lines", vid], queryFn: () => api.modelLines.list(vid!), enabled: !!vid });
  const calc = useQuery({ queryKey: ["calc", vid], queryFn: () => api.modelCalculations.calculate(vid!), enabled: !!vid });
  const diff = useQuery({ queryKey: ["diff", prev?.id, vid], queryFn: () => api.modelVersions.compare(prev!.id, vid!), enabled: !!prev && !!vid });
  const firms = useQuery({ queryKey: ["firms"], queryFn: () => api.firms.list() });
  const audienceUsers = useQuery({ queryKey: ["users", "audience"], queryFn: () => api.users.list().catch(() => []), enabled: can("model:publish") || !!session.isSuperAdmin });
  const [returnOpen, setReturnOpen] = useState(false); const [comment, setComment] = useState("");
  const [pub, setPub] = useState<PublishSettings | null>(null);
  const canShare = can("model:share");
  const [send, setSend] = useState(canShare);
  const [dl, setDl] = useState<PublishDelivery & { cc: string }>({ primaryName: "", primaryEmail: "", ccEmails: [], cc: "" });
  const [sent, setSent] = useState<PublishDeliveryResult | null>(null);
  const done = (msg: string) => { toast.success(msg); ["versions", "version", "model", "models", "dashboard", "notifications"].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); };
  const approve = useMutation({ mutationFn: () => api.modelVersions.approve(vid!), onSuccess: () => done("Version approved and locked"), onError: (e) => toast.error(errMsg(e)) });
  const ret = useMutation({ mutationFn: () => api.modelVersions.returnToDraft(vid!, comment), onSuccess: () => { setReturnOpen(false); setComment(""); done("Returned to draft"); qc.invalidateQueries({ queryKey: ["comments"] }); }, onError: (e) => toast.error(errMsg(e)) });
  const publish = useMutation({
    mutationFn: async (s: PublishSettings) => {
      const delivery: PublishDelivery = { primaryName: dl.primaryName.trim(), primaryEmail: dl.primaryEmail.trim(), ccEmails: dl.cc.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean), message: dl.message };
      if (send && !canShare) throw new Error("You don't have permission to send publish links");
      if (send && (!delivery.primaryName || !delivery.primaryEmail)) throw new Error("Enter the primary recipient's name and email, or turn off sending");
      await api.modelVersions.publish(vid!, s);
      return send ? api.modelVersions.deliver(vid!, delivery) : null;
    },
    onSuccess: (r) => { setPub(null); done(r ? `Published and sent to ${r.sentTo.length} recipient${r.sentTo.length === 1 ? "" : "s"}` : "Published"); if (r) setSent(r); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const unpublish = useMutation({ mutationFn: () => api.modelVersions.unpublish(vid!), onSuccess: () => done("Unpublished – external access removed"), onError: (e) => toast.error(errMsg(e)) });

  if (model.isLoading || versions.isLoading || lines.isLoading) return <Loading />;
  if (model.error || lines.error) return <ErrorState error={model.error ?? lines.error} />;
  if (!ver) return <ErrorState error={new Error("Version not found")} />;
  const lineFirmIds = [...new Set(lines.data!.map((l) => l.firmId).filter(Boolean))] as string[];
  const startPublish = () => {
    const contact = audienceUsers.data?.find((u) => u.orgId === model.data?.funderOrgId && u.status === "ACTIVE");
    setDl((d) => ({ ...d, primaryName: d.primaryName || contact?.name || model.data!.funderName || "", primaryEmail: d.primaryEmail || contact?.email || "" }));
    setPub(ver.publish ?? { audienceFunder: !!model.data!.funderOrgId, audienceFirmIds: [], visibility: { hideFirmNames: false, hideIntermediaries: true, hideCostPerCase: true, hideInternalComments: true } });
  };
  const s = calc.data?.summary;
  return (
    <>
      <PageHeader eyebrow="Review & publish" title={<span className="flex items-center gap-3">{model.data!.name}<StatusBadge status={ver.status} /></span>} description={`Version ${ver.number} · ${ver.label} · ${model.data!.funderName ?? "Generic model"}`}
        actions={<>
          <Button variant="outline" asChild><Link to="/models/$modelId" params={{ modelId }} search={{ v: ver.id }}>Open in builder</Link></Button>
          {ver.status === "IN_REVIEW" && can("model:approve") && <><Button variant="outline" onClick={() => setReturnOpen(true)}><Undo2 className="mr-1.5 h-4 w-4" />Request changes</Button><Button onClick={() => approve.mutate()} disabled={approve.isPending}><CheckCircle2 className="mr-1.5 h-4 w-4" />Approve</Button></>}
          {ver.status === "APPROVED" && can("model:publish") && <Button onClick={startPublish}>Publish…</Button>}
          {ver.status === "PUBLISHED" && can("model:publish") && <><Button variant="outline" asChild><Link to="/published/$versionId" params={{ versionId: ver.id }}><ExternalLink className="mr-1.5 h-4 w-4" />View published</Link></Button><Button variant="outline" onClick={startPublish}>Edit audience</Button><Button variant="destructive" onClick={() => confirm("Unpublish now? External users lose access immediately.") && unpublish.mutate()}><EyeOff className="mr-1.5 h-4 w-4" />Unpublish</Button></>}
        </>} />
      {ver.status === "DRAFT" && <p className="mb-4 rounded-md border bg-muted p-3 text-sm text-muted-foreground">This version is a draft and has not been submitted for review.</p>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Total budget" value={money(ver.totalBudget)} /><Stat label="Lines budget" value={money(s?.linesBudget)} tone={s && Math.abs(s.budgetMismatch) >= 1 ? "warning" : undefined} />
        <Stat label="MOIC low" value={moic(s?.moicLow)} tone="accent" /><Stat label="MOIC high" value={moic(s?.moicHigh)} tone="accent" />
      </div>
      {ver.status === "PUBLISHED" && canShare && <PublishLinksPanel versionId={ver.id} />}
      <Panel title="Model lines" className="mt-6" bodyClassName="p-0"><LinesTable lines={lines.data!} calcs={new Map((calc.data?.lines ?? []).map((c) => [c.lineId, c]))} summary={s} /></Panel>
      <section className="mt-6"><h2 className="mb-3 text-sm font-semibold">{prev ? `Changes since v${prev.number} (previous version)` : "Previous version"}</h2>{prev ? (diff.data ? <VersionDiffView diff={diff.data} /> : <Loading />) : <p className="text-sm text-muted-foreground">This is the first version.</p>}</section>
      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <Panel title="Footnotes"><ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">{ver.footnotes.map((f, i) => <li key={i}>{f}</li>)}</ol></Panel>
        <Panel title="Comments"><CommentsBox target={{ modelId, versionId: ver.id }} targetLabel={`${model.data!.name} · v${ver.number}`} filter={{ versionId: ver.id }} compact /></Panel>
      </div>

      <Dialog open={returnOpen} onOpenChange={setReturnOpen}><DialogContent><DialogHeader><DialogTitle>Request changes</DialogTitle></DialogHeader>
        <p className="-mt-2 text-sm text-muted-foreground">The version returns to draft and the analyst is notified with your comments to revise.</p>
        <Field label="What needs to change? (required)"><Textarea rows={4} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
        <DialogFooter><Button variant="ghost" onClick={() => setReturnOpen(false)}>Cancel</Button><Button disabled={!comment.trim() || ret.isPending} onClick={() => ret.mutate()}>Send back for revision</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={!!pub} onOpenChange={(o) => !o && setPub(null)}><DialogContent>
        <DialogHeader><DialogTitle>Publish v{ver.number}</DialogTitle></DialogHeader>
        {pub && (<div className="space-y-5 text-sm">
          <div><div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Audience</div>
            <label className="flex items-center gap-2"><Checkbox disabled={!model.data!.funderOrgId} checked={pub.audienceFunder} onCheckedChange={(c) => setPub({ ...pub, audienceFunder: !!c })} />{model.data!.funderName ?? "No funder (generic model)"}</label>
            {lineFirmIds.map((id) => <label key={id} className="mt-1.5 flex items-center gap-2"><Checkbox checked={pub.audienceFirmIds.includes(id)} onCheckedChange={(c) => setPub({ ...pub, audienceFirmIds: c ? [...pub.audienceFirmIds, id] : pub.audienceFirmIds.filter((x) => x !== id) })} />{firms.data?.find((f) => f.id === id)?.name ?? id} <span className="text-xs text-muted-foreground">(sees its own lines)</span></label>)}
          </div>
          <div><div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Visibility</div>
            {([["hideFirmNames", "Hide handling law firm names"], ["hideIntermediaries", "Hide intermediary names"], ["hideCostPerCase", "Hide cost per case"], ["hideInternalComments", "Hide CAMG internal comments"]] as const).map(([k, l]) => <label key={k} className="flex items-center justify-between py-1">{l}<Switch checked={pub.visibility[k]} onCheckedChange={(c) => setPub({ ...pub, visibility: { ...pub.visibility, [k]: c } })} /></label>)}
            <p className="mt-1 text-xs text-muted-foreground">Hidden fields are removed from the data sent to external users.</p>
          </div>
          {canShare && <div className="rounded-lg border p-3">
            <label className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground"><span className="flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" />Send to funder</span><Switch checked={send} onCheckedChange={setSend} /></label>
            {send && <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              <Field label="Primary recipient name" error={fieldErr(publish.error, "primaryName")}><Input value={dl.primaryName} onChange={(e) => setDl({ ...dl, primaryName: e.target.value })} /></Field>
              <Field label="Primary recipient email" error={fieldErr(publish.error, "primaryEmail")}><Input type="email" value={dl.primaryEmail} onChange={(e) => setDl({ ...dl, primaryEmail: e.target.value })} /></Field>
              <Field label="CC (comma separated)" className="sm:col-span-2" error={fieldErr(publish.error, "ccEmails")}><Input value={dl.cc} onChange={(e) => setDl({ ...dl, cc: e.target.value })} placeholder="rep@camg.example, cfo@funder.example" /></Field>
              <Field label="Message (optional)" className="sm:col-span-2"><Textarea rows={2} value={dl.message ?? ""} onChange={(e) => setDl({ ...dl, message: e.target.value })} /></Field>
              <p className="text-xs text-muted-foreground sm:col-span-2">The primary recipient must be an active user in the audience above. Their dashboard lists this model after they open the link. CC addresses get a notice without the link and cannot sign in with it.</p>
            </div>}
          </div>}
        </div>)}
        <DialogFooter><Button variant="ghost" onClick={() => setPub(null)}>Cancel</Button><Button disabled={!pub || (!pub.audienceFunder && !pub.audienceFirmIds.length) || publish.isPending} onClick={() => publish.mutate(pub!)}>{send && canShare ? "Publish & send" : "Publish"}</Button></DialogFooter>
      </DialogContent></Dialog>

      <Dialog open={!!sent} onOpenChange={(o) => !o && setSent(null)}><DialogContent>
        <DialogHeader><DialogTitle>{sent?.emailed ? "Sent to the funder" : "Link ready to send"}</DialogTitle></DialogHeader>
        {sent && <div className="space-y-3 text-sm">
          {sent.emailed ? <p>Emailed to {sent.sentTo.join(", ")}.</p> : <p className="rounded-md border bg-muted/40 p-2.5">Email delivery isn't configured on this server, so nothing was emailed. Copy the link below and send it to {sent.sentTo[0]} yourself.</p>}
          <Field label="Publish link (works until revoked)"><div className="flex gap-2"><Input readOnly value={sent.shareLink} className="font-mono text-xs" /><Button variant="outline" size="icon" aria-label="Copy link" onClick={() => { void navigator.clipboard.writeText(sent.shareLink); toast.success("Link copied"); qc.invalidateQueries({ queryKey: ["publish-links"] }); }}><Copy className="h-4 w-4" /></Button></div></Field>
        </div>}
        <DialogFooter><Button onClick={() => setSent(null)}>Done</Button></DialogFooter>
      </DialogContent></Dialog>
    </>
  );
}
