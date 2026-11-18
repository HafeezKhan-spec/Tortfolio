import { useEffect, useMemo, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, GitBranch, History, Layers, Loader2, Plus, RefreshCw, Send, Shuffle, Trash2, Unlink, X } from "lucide-react";
import { toast } from "sonner";
import { ErrorState, Field, Loading, NativeSelect, Panel, ReadOnlyBanner, StatusBadge, errMsg } from "@/components/app/common";
import { CommentsBox } from "@/components/app/CommentsBox";
import { EditCell } from "@/components/builder/cells";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { TooltipProvider } from "@/components/ui/tooltip";
import { api, ApiError } from "@/lib/api";
import { editActionFor, isVersionEditable } from "@/lib/rules";
import { FirmUpdatesSection } from "@/components/app/FirmUpdates";
import { EditModelDetailsDialog } from "@/components/app/EditModelDetailsDialog";
import { useAuthed } from "@/lib/session";
import { cases, dateTime, money, moic, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { LineCalculation, LineKind, ModelLine, ModelVersion, OverridableField } from "@/types";

export const Route = createFileRoute("/_shell/models/$modelId/")({
  validateSearch: (s: Record<string, unknown>): { v?: string } => ({ v: typeof s.v === "string" ? s.v : undefined }),
  head: () => ({ meta: [{ title: "Model Builder – Tortfolio" }, { name: "description", content: "Build and edit an investment model." }] }),
  component: Builder,
});

function Builder() {
  const { modelId } = Route.useParams();
  const { v } = Route.useSearch();
  const model = useQuery({ queryKey: ["model", modelId], queryFn: () => api.models.get(modelId) });
  const versions = useQuery({ queryKey: ["versions", modelId], queryFn: () => api.modelVersions.list(modelId) });
  if (model.isLoading || versions.isLoading) return <Loading />;
  if (model.error) return <ErrorState error={model.error} onRetry={() => model.refetch()} />;
  const vid = v ?? model.data!.latestVersionId;
  return <TooltipProvider delayDuration={150}><BuilderBody key={vid} modelId={modelId} versionId={vid} versions={versions.data ?? []} /></TooltipProvider>;
}

function BuilderBody({ modelId, versionId, versions }: { modelId: string; versionId: string; versions: ModelVersion[] }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { can, session } = useAuthed();
  const model = useQuery({ queryKey: ["model", modelId], queryFn: () => api.models.get(modelId) });
  const version = useQuery({ queryKey: ["version", versionId], queryFn: () => api.modelVersions.get(versionId) });
  const lines = useQuery({ queryKey: ["lines", versionId], queryFn: () => api.modelLines.list(versionId) });
  const calc = useQuery({ queryKey: ["calc", versionId], queryFn: () => api.modelCalculations.calculate(versionId) });
  const stages = useQuery({ queryKey: ["stages"], queryFn: () => api.stageTimings.list() });
  const [selected, setSelected] = useState<string | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const [reason, setReason] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [remote, setRemote] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const editable = !!version.data && isVersionEditable(version.data.status) && can("model:edit");
  const refreshAll = () => Promise.all([qc.invalidateQueries({ queryKey: ["lines", versionId] }), qc.invalidateQueries({ queryKey: ["calc", versionId] }), qc.invalidateQueries({ queryKey: ["version", versionId] }), qc.invalidateQueries({ queryKey: ["model", modelId] })]);
  const run = async (fn: () => Promise<unknown>, okMsg?: string) => {
    setSaving("saving");
    try { await fn(); await refreshAll(); setSaving("saved"); if (okMsg) toast.success(okMsg); }
    catch (e) { setSaving("idle"); toast.error(errMsg(e)); if (e instanceof ApiError && e.isConflict) setRemote("another builder"); throw e; }
  };

  // Concurrent editing: poll the draft's row version and surface updates from other builders.
  useEffect(() => {
    if (!editable) return;
    const t = setInterval(async () => {
      const r = await api.modelVersions.getRowVersion(versionId).catch(() => null);
      const local = qc.getQueryData<ModelVersion>(["version", versionId]);
      if (r && local && r.rowVersion > local.rowVersion && r.updatedBy !== session.user.name) setRemote(r.updatedBy);
    }, 5000);
    return () => clearInterval(t);
  }, [editable, versionId, qc, session.user.name]);

  const updateLine = (l: ModelLine, patch: Partial<ModelLine>) => run(() => api.modelLines.update(l.id, { ...patch, overrideReason: reason || undefined })).then(() => { setReason(""); setErrors((e) => { const n = { ...e }; Object.keys(patch).forEach((k) => delete n[`${l.id}.${k}`]); return n; }); })
    .catch((e) => { if (e instanceof ApiError) e.fieldErrors.forEach((f) => setErrors((x) => ({ ...x, [`${l.id}.${f.field}`]: f.message }))); });
  const calcBy = useMemo(() => new Map((calc.data?.lines ?? []).map((c) => [c.lineId, c])), [calc.data]);
  const workflow = useMutation({ mutationFn: (a: "submit" | "revision") => a === "submit" ? api.modelVersions.submit(versionId) : api.modelVersions.createRevision(modelId, versionId),
    onSuccess: (r, a) => { refreshAll(); qc.invalidateQueries({ queryKey: ["versions", modelId] }); toast.success(a === "submit" ? "Submitted for review" : "New revision created"); if (a === "revision") navigate({ to: "/models/$modelId", params: { modelId }, search: { v: r.id } }); }, onError: (e) => toast.error(errMsg(e)) });

  if (version.isLoading || lines.isLoading || model.isLoading) return <Loading />;
  if (version.error || lines.error) return <ErrorState error={version.error ?? lines.error} />;
  const ver = version.data!; const m = model.data!; const ls = lines.data!; const sum = calc.data?.summary;
  const newer = ls.filter((l) => l.newerLibraryVersion);
  const sel = ls.find((l) => l.id === selected);
  const ov = (l: ModelLine, f: OverridableField) => l.overrides.find((o) => o.field === f);
  const isLatest = ver.id === m.latestVersionId;
  const open = versions.find((x) => x.status === "DRAFT" || x.status === "IN_REVIEW");
  const ea = editActionFor({ status: ver.status, isLatest, canEdit: can("model:edit"), openDraft: open && open.id !== ver.id ? { id: open.id, number: open.number, status: open.status } : null });
  const goV = (id: string) => navigate({ to: "/models/$modelId", params: { modelId }, search: { v: id } });
  const editBtn = (size: "sm" | "default" = "sm") => {
    switch (ea.kind) {
      case "details": return <Button size={size} variant="outline" onClick={() => setDetailsOpen(true)}><Pencil className="mr-1.5 h-4 w-4" />Edit details</Button>;
      case "revision": return <Button size={size} onClick={() => workflow.mutate("revision")} disabled={workflow.isPending}><Pencil className="mr-1.5 h-4 w-4" />Edit model</Button>;
      case "continue": return <Button size={size} onClick={() => goV(ea.versionId)}><Pencil className="mr-1.5 h-4 w-4" />Continue editing draft v{ea.number}</Button>;
      case "latest": return <Button size={size} onClick={() => goV(m.latestVersionId)}><Pencil className="mr-1.5 h-4 w-4" />Edit latest version</Button>;
      case "blocked": return <span title={ea.reason}><Button size={size} disabled><Pencil className="mr-1.5 h-4 w-4" />Edit model</Button></span>;
      default: return null;
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">Model builder <span>·</span>{m.funderName ?? "Generic model"}</div>
          <h1 className="mt-1 flex items-center gap-3 text-2xl font-semibold tracking-tight">{m.name}<StatusBadge status={ver.status} /></h1>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <NativeSelect className="h-8 w-auto" value={ver.id} onChange={(e) => navigate({ to: "/models/$modelId", params: { modelId }, search: { v: e.target.value } })}>{versions.map((x) => <option key={x.id} value={x.id}>v{x.number} · {x.label} · {x.status.replace("_", " ")}</option>)}</NativeSelect>
            <span>{ver.type.toLowerCase()} by {ver.author}</span>
            {editable && <span className="flex items-center gap-1 text-xs">{saving === "saving" ? <><Loader2 className="h-3 w-3 animate-spin" />Saving…</> : saving === "saved" ? <><CheckCircle2 className="h-3 w-3 text-success" />All changes saved</> : "Autosave on"}</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild><Link to="/models/$modelId/versions" params={{ modelId }}><History className="mr-1.5 h-4 w-4" />Versions</Link></Button>
          {can("model:reallocate") && <Button variant="outline" size="sm" asChild><Link to="/models/$modelId/reallocate" params={{ modelId }}><Shuffle className="mr-1.5 h-4 w-4" />Reallocate</Link></Button>}
          {(ver.status === "IN_REVIEW" || ver.status === "APPROVED" || ver.status === "PUBLISHED") && (can("model:approve") || can("model:publish")) && <Button variant="outline" size="sm" asChild><Link to="/models/$modelId/review" params={{ modelId }} search={{ v: ver.id }}>Review & publish</Link></Button>}
          {editable && can("model:submit") && <Button size="sm" onClick={() => workflow.mutate("submit")} disabled={workflow.isPending || !ls.length}><Send className="mr-1.5 h-4 w-4" />Submit for review</Button>}
          {editBtn()}
        </div>
      </div>

      {!editable && <ReadOnlyBanner><span className="flex-1">{ver.status === "DRAFT" ? "You have read-only access to this draft." : `Version ${ver.number} is ${ver.status.replace("_", " ").toLowerCase()} and read-only.${ea.kind === "revision" ? " Editing creates a new draft version; this version stays live until the new one is approved and published." : " Changes require a new version."}`}</span>{ea.kind !== "details" && editBtn()}</ReadOnlyBanner>}
      {detailsOpen && <EditModelDetailsDialog model={m} version={ver} onClose={() => setDetailsOpen(false)} onSaved={() => { refreshAll(); qc.invalidateQueries({ queryKey: ["model", modelId] }); qc.invalidateQueries({ queryKey: ["models"] }); }} />}
      {remote && <div className="flex items-center gap-3 rounded-md border border-warning bg-warning/15 px-3 py-2 text-sm"><AlertTriangle className="h-4 w-4 text-warning-foreground" />This draft was updated by {remote}.<Button size="sm" variant="outline" className="ml-auto" onClick={() => { setRemote(null); refreshAll(); }}>Load latest</Button></div>}
      {editable && newer.length > 0 && (
        <div className="flex items-center gap-3 rounded-md border border-teal/40 bg-accent/50 px-3 py-2 text-sm"><RefreshCw className="h-4 w-4 text-teal" />Newer library versions are available for {newer.length} line{newer.length > 1 ? "s" : ""}.
          <Button size="sm" className="ml-auto" onClick={() => run(() => api.modelLines.updateAllToLatest(versionId), "Lines updated to latest library values")}>Update all</Button></div>
      )}

      {/* Top-line figures */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <div className="rounded-lg border bg-card p-3 shadow-card"><div className="text-xs text-muted-foreground">Total budget</div>
          {editable ? <EditCell value={ver.totalBudget} kind="money" editable onCommit={(x) => run(() => api.modelVersions.update(versionId, { totalBudget: Number(x), rowVersion: ver.rowVersion }))} width="w-full" className="mt-1 text-left text-xl font-semibold" /> : <div className="num mt-1 text-xl font-semibold">{money(ver.totalBudget)}</div>}</div>
        <Fig label="Final cases" value={cases(sum?.finalCases)} /><Fig label="Funder return" value={`${money(sum?.funderReturnLow)} – ${money(sum?.funderReturnHigh)}`} small /><Fig label="Portfolio MOIC" value={`${moic(sum?.moicLow)} – ${moic(sum?.moicHigh)}`} accent />
        <Fig label="Lines budget" value={money(sum?.linesBudget)} warn={!!sum && Math.abs(sum.budgetMismatch) >= 1} />
      </div>
      {sum && Math.abs(sum.budgetMismatch) >= 1 && <div className="flex items-center gap-2 rounded-md border border-warning bg-warning/15 px-3 py-2 text-sm text-warning-foreground"><AlertTriangle className="h-4 w-4" />Line budgets total {money(sum.linesBudget)}, which is {money(Math.abs(sum.budgetMismatch))} {sum.budgetMismatch > 0 ? "under" : "over"} the model's total budget.</div>}

      {/* Grid toolbar */}
      <Panel bodyClassName="p-0" title={`Model lines (${ls.length})`} actions={editable && (
        <div className="flex gap-2">
          {checked.length > 1 && <Button size="sm" variant="outline" onClick={() => setGroupOpen(true)}><Layers className="mr-1.5 h-4 w-4" />Group selected</Button>}
          {checked.length > 0 && ls.some((l) => checked.includes(l.id) && l.groupId) && <Button size="sm" variant="outline" onClick={() => run(() => api.modelLines.setGroup(checked, null), "Ungrouped").then(() => setChecked([]))}><Unlink className="mr-1.5 h-4 w-4" />Ungroup</Button>}
          <Button size="sm" onClick={() => setAddOpen(true)}><Plus className="mr-1.5 h-4 w-4" />Add line</Button>
        </div>)}>
        <div className="overflow-x-auto">
          <table className="w-max min-w-full border-collapse text-xs">
            <thead className="sticky top-0 bg-muted/70 text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>{["", "#", "Tort / line", "Firm", "Intermediary", "Stage", "Timing", "Inclusions", "Cost / case", "Attrition", "Settle low", "Settle high", "Atty fee", "Funder split", "Budget", "Spent", "Remaining", "% budget", "Est. cases", "Final cases", "Gross low", "Gross high", "Return low", "Return high", "MOIC low", "MOIC high", ""].map((h, i) => <th key={i} className={cn("whitespace-nowrap border-b px-2 py-2 font-medium", i > 7 && "text-right", i === 2 && "sticky left-0 bg-muted text-left")}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {ls.map((l, idx) => { const c = calcBy.get(l.id); const reserve = l.kind === "RESERVE"; const derived = l.kind === "DERIVED"; const E = (f: OverridableField, kind: "money" | "pct" | "text", w?: string) => <EditCell value={l[f] as number | string} kind={kind} width={w} editable={editable && !reserve} override={ov(l, f)} error={errors[`${l.id}.${f}`]} onCommit={(x) => updateLine(l, { [f]: x })} />;
                const prevGroup = idx > 0 && ls[idx - 1].groupId === l.groupId;
                return (
                  <tr key={l.id} onClick={() => setSelected(l.id)} className={cn("cursor-pointer border-b hover:bg-muted/40", selected === l.id && "bg-accent/40", l.groupId && "border-l-2 border-l-teal", reserve && "bg-muted/30")}>
                    <td className="px-2" onClick={(e) => e.stopPropagation()}>{editable && <Checkbox checked={checked.includes(l.id)} onCheckedChange={(v) => setChecked((x) => v ? [...x, l.id] : x.filter((y) => y !== l.id))} />}</td>
                    <td className="num px-2 text-muted-foreground">{l.order}</td>
                    <td className={cn("sticky left-0 min-w-56 bg-card px-2 py-1.5", selected === l.id && "bg-accent")}>
                      {l.groupId && !prevGroup && <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal">Group: {l.groupLabel} · MOIC {moic(c?.groupMoic?.low)}–{moic(c?.groupMoic?.high)}</div>}
                      <div className="flex items-center gap-1.5 font-medium">{derived && <GitBranch className="h-3 w-3 text-teal" />}{l.displayName}{l.newerLibraryVersion && <span className="rounded bg-accent px-1 text-[10px] text-accent-foreground">v{l.newerLibraryVersion} available</span>}</div>
                      <div className="text-[10px] text-muted-foreground">{reserve ? "Reserve / opportunistic – no case calculations" : derived ? `Derived: ${l.derivedRule}` : `Library v${l.profileVersion ?? "—"}`}{l.overrides.length > 0 && ` · ${l.overrides.length} override${l.overrides.length > 1 ? "s" : ""}`}</div>
                    </td>
                    <td className="whitespace-nowrap px-2">{l.firmName ?? "—"}</td><td className="whitespace-nowrap px-2">{l.intermediaryName ?? "—"}</td>
                    <td className="px-2">{editable && !reserve ? <select value={l.caseStage} onClick={(e) => e.stopPropagation()} onChange={(e) => updateLine(l, { caseStage: e.target.value })} className={cn("h-7 rounded border border-transparent bg-transparent text-xs hover:border-input", ov(l, "caseStage") && "bg-override")}>{stages.data?.map((s) => <option key={s.id}>{s.stage}</option>)}{!stages.data?.some((s) => s.stage === l.caseStage) && <option>{l.caseStage}</option>}</select> : l.caseStage || "—"}</td>
                    <td className="num whitespace-nowrap px-2 text-right text-muted-foreground">{c?.timingMonths ? `${c.timingMonths.min}–${c.timingMonths.max} mo` : "—"}</td>
                    <td className="px-2">{E("inclusions", "text", "w-40")}</td>
                    <td className="px-1">{E("costPerCase", "money")}</td><td className="px-1">{E("attritionPct", "pct", "w-16")}</td>
                    <td className="px-1">{E("settlementLow", "money")}</td><td className="px-1">{E("settlementHigh", "money")}</td>
                    <td className="px-1">{E("attorneyFeePct", "pct", "w-16")}</td><td className="px-1">{E("funderSplitPct", "pct", "w-16")}</td>
                    <td className="px-1">{derived ? <span className="block px-1.5 text-right text-muted-foreground">—</span> : <EditCell value={l.budget} kind="money" editable={editable} error={errors[`${l.id}.budget`]} onCommit={(x) => updateLine(l, { budget: Number(x) })} />}</td>
                    <td className="px-1">{derived ? <span className="block px-1.5 text-right text-muted-foreground">—</span> : <EditCell value={l.spent} kind="money" editable={editable} error={errors[`${l.id}.spent`]} onCommit={(x) => updateLine(l, { spent: Number(x) })} />}</td>
                    <Num v={money(c?.remaining)} /><Num v={pct(c?.budgetPct, 1)} /><Num v={cases(c?.estimatedCases)} /><Num v={cases(c?.finalCases)} />
                    <Num v={money(c?.grossLow)} /><Num v={money(c?.grossHigh)} /><Num v={money(c?.funderReturnLow)} /><Num v={money(c?.funderReturnHigh)} />
                    <Num v={moic(c?.moicLow)} strong /><Num v={moic(c?.moicHigh)} strong />
                    <td className="whitespace-nowrap px-2" onClick={(e) => e.stopPropagation()}>{editable && <div className="flex">
                      <IconBtn label="Move up" disabled={idx === 0} onClick={() => { const ids = ls.map((x) => x.id); [ids[idx - 1], ids[idx]] = [ids[idx], ids[idx - 1]]; run(() => api.modelLines.reorder(versionId, ids)); }}><ArrowUp className="h-3.5 w-3.5" /></IconBtn>
                      <IconBtn label="Move down" disabled={idx === ls.length - 1} onClick={() => { const ids = ls.map((x) => x.id); [ids[idx + 1], ids[idx]] = [ids[idx], ids[idx + 1]]; run(() => api.modelLines.reorder(versionId, ids)); }}><ArrowDown className="h-3.5 w-3.5" /></IconBtn>
                      <IconBtn label="Remove line" onClick={() => { if (confirm(`Remove ${l.displayName}?${ls.some((x) => x.derivedFromLineId === l.id) ? " Derived lines based on it will also be removed." : ""}`)) run(() => api.modelLines.remove(l.id), "Line removed"); }}><Trash2 className="h-3.5 w-3.5 text-destructive" /></IconBtn></div>}</td>
                  </tr>);
              })}
              {!ls.length && <tr><td colSpan={27} className="py-10 text-center text-sm text-muted-foreground">No lines yet.{editable && " Use “Add line” to add a tort."}</td></tr>}
            </tbody>
            {sum && ls.length > 0 && (
              <tfoot className="bg-muted/60 font-semibold"><tr className="text-xs">
                <td colSpan={3} className="sticky left-0 bg-muted px-2 py-2">Portfolio total</td><td colSpan={11} />
                <Num v={money(sum.linesBudget)} /><Num v={money(ls.reduce((s, l) => s + l.spent, 0))} /><Num v={money(sum.linesBudget - ls.reduce((s, l) => s + l.spent, 0))} /><Num v={pct(sum.totalBudget ? sum.linesBudget / sum.totalBudget : 0, 1)} />
                <Num v={cases(sum.estimatedCases)} /><Num v={cases(sum.finalCases)} /><Num v={money(sum.grossLow)} /><Num v={money(sum.grossHigh)} /><Num v={money(sum.funderReturnLow)} /><Num v={money(sum.funderReturnHigh)} /><Num v={moic(sum.moicLow)} strong /><Num v={moic(sum.moicHigh)} strong /><td />
              </tr></tfoot>
            )}
          </table>
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-3">
        <Footnotes version={ver} editable={editable} onSave={(f) => run(() => api.modelVersions.update(versionId, { footnotes: f, rowVersion: ver.rowVersion }), "Footnotes saved")} />
        <Panel title="Firm updates · sourced settlements"><FirmUpdatesSection modelId={modelId} lines={lines.data ?? []} canEdit={can("model:edit")} /></Panel>
        <Panel title="Version comments"><CommentsBox target={{ modelId, versionId }} targetLabel={`${m.name} · v${ver.number}`} filter={{ versionId }} compact /></Panel>
      </div>

      <Sheet open={!!sel} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {sel && <LinePanel line={sel} calc={calcBy.get(sel.id)} editable={editable} lockedAction={!editable && ea.kind !== "details" && ea.kind !== "none" ? editBtn() : null} stages={(stages.data ?? []).map((x) => x.stage)} errors={errors} onUpdate={(patch) => updateLine(sel, patch)} reason={reason} setReason={setReason} modelName={m.name} modelId={modelId}
            onRevert={(f) => run(() => api.modelLines.revertOverride(sel.id, f), "Reverted to library value")} onUpdateLatest={() => run(() => api.modelLines.updateToLatest(sel.id), "Line updated to latest library version")} />}
        </SheetContent>
      </Sheet>
      {addOpen && <AddLineDialog lines={ls} onClose={() => setAddOpen(false)} onAdd={(i) => run(() => api.modelLines.add(versionId, i), "Line added").then(() => setAddOpen(false))} />}
      {groupOpen && <GroupDialog onClose={() => setGroupOpen(false)} onSave={(label) => run(() => api.modelLines.setGroup(checked, label), "Lines grouped").then(() => { setGroupOpen(false); setChecked([]); })} />}
    </div>
  );
}

const Fig = ({ label, value, accent, warn, small }: { label: string; value: string; accent?: boolean; warn?: boolean; small?: boolean }) => (
  <div className={cn("rounded-lg border bg-card p-3 shadow-card", warn && "border-warning")}><div className="text-xs text-muted-foreground">{label}</div><div className={cn("num mt-1 font-semibold", small ? "text-base" : "text-xl", accent && "text-teal", warn && "text-override-foreground")}>{value}</div></div>);
const Num = ({ v, strong }: { v: string; strong?: boolean }) => <td className={cn("num whitespace-nowrap px-2 text-right", strong && "font-semibold text-teal")}>{v}</td>;
const IconBtn = ({ children, label, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) => <button type="button" aria-label={label} title={label} className="rounded p-1 hover:bg-muted disabled:opacity-30" {...p}>{children}</button>;

function Footnotes({ version, editable, onSave }: { version: ModelVersion; editable: boolean; onSave: (f: string[]) => Promise<unknown> }) {
  const [text, setText] = useState(version.footnotes.join("\n"));
  useEffect(() => setText(version.footnotes.join("\n")), [version.footnotes]);
  const dirty = text !== version.footnotes.join("\n");
  return (
    <Panel title="Footnotes" actions={editable && dirty && <Button size="sm" onClick={() => onSave(text.split("\n").map((s) => s.trim()).filter(Boolean))}>Save footnotes</Button>}>
      {editable ? <Textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} className="text-sm" /> : <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">{version.footnotes.map((f, i) => <li key={i}>{f}</li>)}</ol>}
      {editable && <p className="mt-1 text-xs text-muted-foreground">One footnote per line.</p>}
    </Panel>
  );
}

const FIELD_LABEL: Record<OverridableField, string> = { caseStage: "Case stage", inclusions: "Inclusions", costPerCase: "Cost per case", attritionPct: "Attrition", settlementLow: "Settlement low", settlementHigh: "Settlement high", attorneyFeePct: "Attorney fee", funderSplitPct: "Funder split" };
const fv = (f: OverridableField, v: string | number) => (f.endsWith("Pct") ? pct(Number(v), 1) : typeof v === "number" ? money(v) : v);

function LinePanel({ line, calc, editable, lockedAction, stages, errors, onUpdate, reason, setReason, onRevert, onUpdateLatest, modelName, modelId }: { line: ModelLine; calc?: LineCalculation; editable: boolean; lockedAction: ReactNode; stages: string[]; errors: Record<string, string>; onUpdate: (patch: Partial<ModelLine>) => void; reason: string; setReason: (s: string) => void; onRevert: (f: OverridableField) => void; onUpdateLatest: () => void; modelName: string; modelId: string }) {
  const profile = useQuery({ queryKey: ["profile", line.profileId], queryFn: () => api.tortProfiles.get(line.profileId!), enabled: !!line.profileId });
  const docs = useQuery({ queryKey: ["docs", "TORT", line.tortId], queryFn: () => api.documents.list({ entityType: "TORT", entityId: line.tortId! }), enabled: !!line.tortId });
  const open = async (id: string) => window.open(await api.documents.getDownloadUrl(id), "_blank");
  const canEditFU = useAuthed().can("model:edit");
  return (
    <>
      <SheetHeader><SheetTitle>{line.displayName}</SheetTitle></SheetHeader>
      <div className="mt-4 space-y-5 text-sm">
        {!editable && lockedAction && <div className="flex items-center gap-3 rounded-md border bg-muted px-3 py-2 text-xs text-muted-foreground"><span className="flex-1">This version is read-only. Create or open a draft to change values.</span>{lockedAction}</div>}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
          {([["Line type", line.kind.toLowerCase()], ["Handling firm", line.firmName ?? "—"], ["Intermediary", line.intermediaryName ?? "—"], ["Profile", profile.data ? `${profile.data.kind === "GENERIC" ? "Generic" : "Firm"} profile${profile.data.variantLabel ? ` · ${profile.data.variantLabel}` : ""}` : "—"],
            ["Library version used", line.profileVersion ? `v${line.profileVersion}` : "—"], ["Current library version", profile.data ? `v${profile.data.currentVersion}` : "—"], ["Settlement source", profile.data?.values.settlementSource.replace("_", " ").toLowerCase() ?? "—"], ["Timing", calc?.timingMonths ? `${calc.timingMonths.min}–${calc.timingMonths.max} months` : "—"]] as const)
            .map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd>{v}</dd></div>)}
          {line.kind === "DERIVED" && <div className="col-span-2"><dt className="text-xs text-muted-foreground">Derived rule</dt><dd>{line.derivedRule}</dd></div>}
          {line.groupLabel && <div className="col-span-2"><dt className="text-xs text-muted-foreground">Group</dt><dd>{line.groupLabel} · combined MOIC {moic(calc?.groupMoic?.low)} – {moic(calc?.groupMoic?.high)}</dd></div>}
        </dl>
        {editable && line.newerLibraryVersion && <div className="flex items-center gap-2 rounded-md border border-teal/40 bg-accent/50 p-2"><RefreshCw className="h-4 w-4 text-teal" />Library v{line.newerLibraryVersion} is available.<Button size="sm" className="ml-auto" onClick={onUpdateLatest}>Update to latest</Button></div>}
        {line.kind !== "RESERVE" && (
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Library vs model values</h3>
            {editable && <Field label="Reason for change (recorded with your next edit)" className="mb-3"><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Negotiated volume pricing" /></Field>}
            {editable && line.kind === "STANDARD" && <div className="mb-3 grid grid-cols-2 gap-3">
              <Field label="Line budget"><EditCell value={line.budget} kind="money" editable error={errors[`${line.id}.budget`]} onCommit={(x) => onUpdate({ budget: Number(x) })} width="w-full" className="border-input text-left" /></Field>
              <Field label="Spent"><EditCell value={line.spent} kind="money" editable error={errors[`${line.id}.spent`]} onCommit={(x) => onUpdate({ spent: Number(x) })} width="w-full" className="border-input text-left" /></Field>
            </div>}
            <table className="w-full text-xs"><thead><tr className="text-muted-foreground"><th className="py-1 text-left font-medium">Field</th><th className="text-right font-medium">Library</th><th className="text-right font-medium">Model</th><th /></tr></thead>
              <tbody>{(Object.keys(FIELD_LABEL) as OverridableField[]).map((f) => { const o = line.overrides.find((x) => x.field === f); const lib = o ? o.libraryValue : line[f];
                return <tr key={f} className="border-t"><td className="py-1.5">{FIELD_LABEL[f]}</td><td className="num text-right text-muted-foreground">{fv(f, lib)}</td><td className={cn("num text-right", o && "font-semibold text-override-foreground")}>{editable ? (f === "caseStage"
                  ? <select value={line.caseStage} onChange={(e) => onUpdate({ caseStage: e.target.value })} className={cn("h-8 w-full rounded border border-input bg-card px-1 text-right text-xs", o && "bg-override")}>{stages.map((x) => <option key={x}>{x}</option>)}{!stages.includes(line.caseStage) && <option>{line.caseStage}</option>}</select>
                  : <EditCell value={line[f] as number | string} kind={f === "inclusions" ? "text" : f.endsWith("Pct") ? "pct" : "money"} editable override={o} error={errors[`${line.id}.${f}`]} onCommit={(x) => onUpdate({ [f]: x })} width="w-full" className="border-input" />) : fv(f, line[f])}</td><td className="pl-2 text-right">{o && editable && <button className="text-teal hover:underline" onClick={() => onRevert(f)}>Revert</button>}</td></tr>; })}</tbody></table>
          </div>
        )}
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Override history</h3>
          {line.overrideHistory.length ? <ul className="space-y-2">{[...line.overrideHistory].reverse().map((o, i) => <li key={i} className="rounded border p-2 text-xs"><div className="font-medium">{FIELD_LABEL[o.field]}: {fv(o.field, o.libraryValue)} → {fv(o.field, o.value)}</div><div className="text-muted-foreground">{o.by} · {dateTime(o.at)}</div>{o.reason && <div className="mt-0.5">“{o.reason}”</div>}</li>)}</ul> : <p className="text-xs text-muted-foreground">No overrides.</p>}
        </div>
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Firm update</h3>
          <FirmUpdatesSection modelId={modelId} lineId={line.id} lines={[line]} canEdit={canEditFU} />
        </div>
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Linked documents</h3>
          {docs.data?.length ? <ul className="space-y-1">{docs.data.map((d) => <li key={d.id}><button className="text-teal hover:underline" onClick={() => open(d.id)}>{d.name}</button></li>)}</ul> : <p className="text-xs text-muted-foreground">None.</p>}
        </div>
        <div><h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Line comments</h3><CommentsBox target={{ modelId, versionId: line.versionId, lineId: line.id }} targetLabel={`${modelName} · ${line.displayName}`} filter={{ lineId: line.id }} compact /></div>
      </div>
    </>
  );
}

function AddLineDialog({ lines, onClose, onAdd }: { lines: ModelLine[]; onClose: () => void; onAdd: (i: { kind: LineKind; profileId?: string; displayName?: string; derivedFromLineId?: string; derivedRule?: string; derivedDivisor?: number }) => Promise<unknown> }) {
  const [kind, setKind] = useState<LineKind>("STANDARD"); const [profileId, setProfileId] = useState(""); const [name, setName] = useState("Reserve / Opportunistic");
  const [src, setSrc] = useState(""); const [divisor, setDivisor] = useState(""); const [rule, setRule] = useState("");
  const torts = useQuery({ queryKey: ["torts"], queryFn: () => api.torts.list() });
  const profiles = useQuery({ queryKey: ["profiles", "all"], queryFn: () => api.tortProfiles.list({}) });
  const firms = useQuery({ queryKey: ["firms"], queryFn: () => api.firms.list() });
  const label = (pid: string) => { const p = profiles.data?.find((x) => x.id === pid)!; const t = torts.data?.find((x) => x.id === p.tortId); return `${t?.name ?? "?"} – ${p.kind === "GENERIC" ? "Generic" : firms.data?.find((f) => f.id === p.firmId)?.name ?? "Firm"}${p.variantLabel ? ` (${p.variantLabel})` : ""} · v${p.currentVersion}`; };
  const valid = kind === "RESERVE" ? !!name : kind === "DERIVED" ? !!profileId && !!src && Number(divisor) > 0 : !!profileId;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add model line</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <Field label="Line type"><NativeSelect value={kind} onChange={(e) => setKind(e.target.value as LineKind)}><option value="STANDARD">Tort line</option><option value="DERIVED">Derived line (cases from another line)</option><option value="RESERVE">Reserve / opportunistic</option></NativeSelect></Field>
          {kind !== "RESERVE" && <Field label="Tort profile"><NativeSelect value={profileId} onChange={(e) => setProfileId(e.target.value)}><option value="">Select a library profile…</option>{profiles.data?.map((p) => <option key={p.id} value={p.id}>{label(p.id)}</option>)}</NativeSelect></Field>}
          {kind === "RESERVE" && <Field label="Line name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>}
          {kind === "DERIVED" && (<>
            <Field label="Source line"><NativeSelect value={src} onChange={(e) => setSrc(e.target.value)}><option value="">Select…</option>{lines.filter((l) => l.kind === "STANDARD").map((l) => <option key={l.id} value={l.id}>{l.displayName}</option>)}</NativeSelect></Field>
            <Field label="Cases = source line budget ÷" hint="Divisor as defined by CAMG's rule for this relationship."><Input type="number" min={1} value={divisor} onChange={(e) => setDivisor(e.target.value)} className="num" /></Field>
            <Field label="Rule description"><Input value={rule} onChange={(e) => setRule(e.target.value)} placeholder="e.g. Lung cancer budget ÷ $250,000" /></Field>
          </>)}
        </div>
        <DialogFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!valid} onClick={() => onAdd({ kind, profileId: profileId || undefined, displayName: kind === "RESERVE" ? name : undefined, derivedFromLineId: src || undefined, derivedDivisor: divisor ? Number(divisor) : undefined, derivedRule: rule || (divisor ? `Source budget ÷ $${Number(divisor).toLocaleString()}` : undefined) })}>Add line</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
function GroupDialog({ onClose, onSave }: { onClose: () => void; onSave: (label: string) => void }) {
  const [label, setLabel] = useState("");
  return (<Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent><DialogHeader><DialogTitle>Group lines</DialogTitle></DialogHeader><p className="text-sm text-muted-foreground">Grouped lines are reported with one combined MOIC.</p>
    <Field label="Group label"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Asbestos" /></Field>
    <DialogFooter><Button variant="ghost" onClick={onClose}><X className="mr-1 h-4 w-4" />Cancel</Button><Button disabled={!label.trim()} onClick={() => onSave(label.trim())}>Group</Button></DialogFooter></DialogContent></Dialog>);
}
