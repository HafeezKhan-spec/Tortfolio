import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GitCompare, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Empty, Field, Loading, NativeSelect, PageHeader, Panel, QueryState, StatusBadge, errMsg } from "@/components/app/common";
import { DocumentList } from "@/components/app/DocumentList";
import { TortForm } from "@/components/app/TortForm";
import { EditCell } from "@/components/builder/cells";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { tierSharesTotal, tierSharesValid } from "@/lib/rules";
import { useAuthed } from "@/lib/session";
import { cases, date, money, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ColumnMapping, ProfileValues, TierRow, TierTableType, TortProfile } from "@/types";

const TABS = ["overview", "profiles", "history", "tiers", "historical"] as const;
type Tab = (typeof TABS)[number];
export const Route = createFileRoute("/_shell/library/$tortId/")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab; edit?: boolean; profile?: string } => ({ tab: TABS.includes(s.tab as Tab) ? (s.tab as Tab) : undefined, edit: s.edit === true || s.edit === "true" ? true : undefined, profile: typeof s.profile === "string" ? s.profile : undefined }),
  head: () => ({ meta: [{ title: "Tort – Tortfolio" }, { name: "description", content: "Tort details, profiles and history." }] }), component: TortDetail,
});

function TortDetail() {
  const { tortId } = Route.useParams(); const s = Route.useSearch(); const navigate = useNavigate({ from: "/library/$tortId/" });
  const { can } = useAuthed(); const qc = useQueryClient();
  const tort = useQuery({ queryKey: ["tort", tortId], queryFn: () => api.torts.get(tortId) });
  const profiles = useQuery({ queryKey: ["profiles", tortId], queryFn: () => api.tortProfiles.list({ tortId }) });
  const firms = useQuery({ queryKey: ["firms"], queryFn: () => api.firms.list() });
  const cats = useQuery({ queryKey: ["tort-categories"], queryFn: () => api.torts.categories() });
  const update = useMutation({ mutationFn: (i: Parameters<typeof api.torts.update>[1]) => api.torts.update(tortId, i), onSuccess: () => { toast.success("Tort saved"); qc.invalidateQueries({ queryKey: ["tort", tortId] }); qc.invalidateQueries({ queryKey: ["torts"] }); navigate({ search: (p) => ({ ...p, edit: undefined }) }); }, onError: (e) => toast.error(errMsg(e)) });
  const tab = s.tab ?? "overview";
  const profileId = s.profile ?? profiles.data?.[0]?.id;
  const pname = (p: TortProfile) => `${p.kind === "GENERIC" ? "Generic" : firms.data?.find((f) => f.id === p.firmId)?.name ?? "Firm"}${p.variantLabel ? ` · ${p.variantLabel}` : ""}`;
  const picker = profiles.data?.length ? <Field label="Profile" className="mb-4 max-w-sm"><NativeSelect value={profileId} onChange={(e) => navigate({ search: (p) => ({ ...p, profile: e.target.value }) })}>{profiles.data.map((p) => <option key={p.id} value={p.id}>{pname(p)} (v{p.currentVersion})</option>)}</NativeSelect></Field> : null;
  return (
    <QueryState q={tort}>{(t) => (<>
      <PageHeader eyebrow={t.category} title={<span className="flex items-center gap-3">{t.name}<StatusBadge status={t.reviewStatus} label={t.reviewStatus === "OVERDUE" ? "Review overdue" : t.reviewStatus === "DUE" ? "Review due soon" : "Reviewed"} />{!t.active && <StatusBadge status="INACTIVE" label="Archived" />}</span>} description={`Last reviewed ${date(t.lastReviewedAt)} · ${t.profileCount} profile${t.profileCount === 1 ? "" : "s"}`}
        actions={can("tort:edit") && <Button asChild><Link to="/library/$tortId/profiles/$profileId" params={{ tortId, profileId: "new" }}><Plus className="mr-1.5 h-4 w-4" />New profile</Link></Button>} />
      <Tabs value={tab} onValueChange={(v) => navigate({ search: (p) => ({ ...p, tab: v as Tab }) })}>
        <TabsList><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="profiles">Profiles</TabsTrigger><TabsTrigger value="history">Version history</TabsTrigger><TabsTrigger value="tiers">Tier tables</TabsTrigger><TabsTrigger value="historical">Historical data</TabsTrigger></TabsList>
        <TabsContent value="overview" className="mt-4">
          {s.edit && can("tort:edit") ? <Panel title="Edit tort"><TortForm initial={t} categories={cats.data ?? []} onSubmit={(i) => update.mutate(i)} pending={update.isPending} error={update.error} submitLabel="Save tort" onCancel={() => navigate({ search: (p) => ({ ...p, edit: undefined }) })} /></Panel> : (
            <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
              <Panel title="Tort information" actions={can("tort:edit") && <Button size="sm" variant="ghost" onClick={() => navigate({ search: (p) => ({ ...p, edit: true }) })}><Pencil className="mr-1 h-3.5 w-3.5" />Edit</Button>}>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Legal theory</h3><p className="mt-1 text-sm">{t.legalTheory || "—"}</p>
                <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Applicable states</h3><div className="mt-1 flex flex-wrap gap-1">{t.states.map((x) => <span key={x} className="rounded bg-secondary px-2 py-0.5 text-xs">{x}</span>)}</div>
              </Panel>
              <Panel title="Tort paper"><DocumentList entityType="TORT" entityId={tortId} kind="TORT_PAPER" uploadLabel="Attach tort paper" /></Panel>
            </div>)}
        </TabsContent>
        <TabsContent value="profiles" className="mt-4">
          <QueryState q={profiles} empty={(d) => !d.length && <Empty title="No profiles yet" description="Create a generic profile or a tort × handling firm profile." />}>{(ps) => (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{ps.map((p) => (
              <Panel key={p.id} title={<span className="flex items-center gap-2">{pname(p)}<span className="rounded bg-secondary px-1.5 text-[10px] uppercase">{p.kind === "GENERIC" ? "Generic" : "Tort × firm"}</span></span>} actions={<span className="num text-xs text-muted-foreground">v{p.currentVersion}</span>}>
                <dl className="grid grid-cols-2 gap-y-1.5 text-xs">{([["Stage", p.values.caseStage], ["Cost / case", money(p.values.costPerCase)], ["Attrition", pct(p.values.attritionPct)], ["Settlement", `${money(p.values.settlementLow)}–${money(p.values.settlementHigh)}`], ["Source", p.values.settlementSource.replace("_", " ").toLowerCase()], ["Fee / split", `${pct(p.values.attorneyFeePct)} / ${pct(p.values.funderSplitPct)}`]] as const).map(([k, v]) => <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="num">{v}</dd></div>)}</dl>
                <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{p.values.inclusions}</p>
                <div className="mt-3 flex gap-2"><Button size="sm" variant="outline" asChild><Link to="/library/$tortId/profiles/$profileId" params={{ tortId, profileId: p.id }}>{can("tort:edit") ? "Edit profile" : "View"}</Link></Button><Button size="sm" variant="ghost" onClick={() => navigate({ search: (x) => ({ ...x, tab: "history", profile: p.id }) })}>History</Button></div>
              </Panel>))}</div>
          )}</QueryState>
        </TabsContent>
        <TabsContent value="history" className="mt-4">{picker}{profileId ? <ProfileHistory profileId={profileId} /> : <Empty title="No profiles" />}</TabsContent>
        <TabsContent value="tiers" className="mt-4">{picker}{profileId ? <TierEditor key={profileId} profileId={profileId} /> : <Empty title="No profiles" />}</TabsContent>
        <TabsContent value="historical" className="mt-4">{picker}{profileId ? <Historical key={profileId} profileId={profileId} /> : <Empty title="No profiles" />}</TabsContent>
      </Tabs>
    </>)}</QueryState>
  );
}

const VLABEL: Record<keyof ProfileValues, string> = { firmId: "Firm", intermediaryId: "Intermediary", inclusions: "Inclusions", caseStage: "Case stage", costPerCase: "Cost per case", attritionPct: "Attrition", settlementLow: "Settlement low", settlementHigh: "Settlement high", settlementSource: "Settlement source", attorneyFeePct: "Attorney fee", funderSplitPct: "Funder split", criteriaNotes: "Criteria notes", sourceNotes: "Source notes" };
const vfmt = (k: string, v: unknown) => v == null || v === "" ? "—" : k.endsWith("Pct") ? pct(v as number, 1) : typeof v === "number" ? money(v) : String(v);
function ProfileHistory({ profileId }: { profileId: string }) {
  const q = useQuery({ queryKey: ["profile-versions", profileId], queryFn: () => api.profileVersions.list(profileId) });
  const [pick, setPick] = useState<string[]>([]);
  useEffect(() => setPick([]), [profileId]);
  const cmp = useMemo(() => { if (pick.length !== 2 || !q.data) return null; const [a, b] = q.data.filter((v) => pick.includes(v.id)).sort((x, y) => x.version - y.version); return { a, b, keys: (Object.keys(VLABEL) as (keyof ProfileValues)[]).filter((k) => a.values[k] !== b.values[k]) }; }, [pick, q.data]);
  return (<QueryState q={q}>{(vs) => (<div className="space-y-4">
    <Panel bodyClassName="p-0" title="Profile versions" actions={<span className="flex items-center gap-1 text-xs text-muted-foreground"><GitCompare className="h-3.5 w-3.5" />Select two to compare</span>}>
      <table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="w-8" /><th className="px-3 py-2 text-left font-medium">Version</th><th className="text-left font-medium">Effective</th><th className="text-left font-medium">Created by</th><th className="text-left font-medium">Change reason</th><th className="px-3 text-left font-medium">Status</th></tr></thead>
        <tbody>{vs.map((v) => <tr key={v.id} className="border-t"><td className="pl-3"><input type="checkbox" checked={pick.includes(v.id)} onChange={() => setPick((p) => p.includes(v.id) ? p.filter((x) => x !== v.id) : [...p.slice(-1), v.id])} aria-label={`Select v${v.version}`} /></td><td className="num px-3 py-2 font-semibold">v{v.version}</td><td>{date(v.effectiveDate)}</td><td>{v.createdBy}</td><td className="max-w-md">{v.changeReason}</td><td className="px-3"><StatusBadge status={v.status} /></td></tr>)}</tbody></table>
    </Panel>
    {cmp && <Panel title={`Compare v${cmp.a.version} → v${cmp.b.version}`} bodyClassName="p-0">{cmp.keys.length ? <table className="w-full text-sm"><tbody>{cmp.keys.map((k) => <tr key={k} className="border-t first:border-0"><td className="px-4 py-2 text-muted-foreground">{VLABEL[k]}</td><td className="num text-right text-muted-foreground">{vfmt(k, cmp.a.values[k])}</td><td className="px-2 text-center text-muted-foreground">→</td><td className="num px-4 font-semibold">{vfmt(k, cmp.b.values[k])}</td></tr>)}</tbody></table> : <p className="p-4 text-sm text-muted-foreground">No differences.</p>}</Panel>}
  </div>)}</QueryState>);
}

let rowSeq = 0;
function TierEditor({ profileId }: { profileId: string }) {
  const { can } = useAuthed(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ["tiers", profileId], queryFn: () => api.tierTables.get(profileId) });
  const [type, setType] = useState<TierTableType>("TIERS"); const [rows, setRows] = useState<TierRow[]>([]);
  useEffect(() => { if (q.data) { setType(q.data.type); setRows(q.data.rows); } }, [q.data]);
  const preview = useQuery({ queryKey: ["tier-preview", rows], queryFn: () => api.tierTables.preview({ rows }), placeholderData: (p) => p });
  const save = useMutation({ mutationFn: () => api.tierTables.save(profileId, { type, rows }), onSuccess: () => { toast.success("Tier table saved"); qc.invalidateQueries({ queryKey: ["tiers", profileId] }); }, onError: (e) => toast.error(errMsg(e)) });
  const edit = can("tort:edit"); const total = tierSharesTotal(rows); const valid = tierSharesValid(rows);
  const setRow = (i: number, p: Partial<TierRow>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...p } : x)));
  if (q.isLoading) return <Loading />;
  return (
    <Panel title={<span className="flex items-center gap-3">Tier table<NativeSelect className="h-8 w-36" value={type} disabled={!edit} onChange={(e) => setType(e.target.value as TierTableType)}><option value="TIERS">TIERS</option><option value="SEVERITY">SEVERITY</option></NativeSelect></span>}
      actions={edit && <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setRows((r) => [...r, { id: `new${++rowSeq}`, label: `${type === "TIERS" ? "Tier" : "Severity"} ${r.length + 1}`, description: "", sharePct: 0, settlementLow: 0, settlementHigh: 0 }])}><Plus className="mr-1 h-4 w-4" />Add {type === "TIERS" ? "tier" : "severity level"}</Button><Button size="sm" disabled={!valid || save.isPending} onClick={() => save.mutate()}>Save</Button></div>} bodyClassName="p-0">
      <table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-3 py-2 text-left font-medium">Label</th><th className="text-left font-medium">Description</th><th className="text-right font-medium">Share %</th><th className="text-right font-medium">Running %</th><th className="text-right font-medium">Settlement low</th><th className="text-right font-medium">Settlement high</th><th className="text-right font-medium">Weighted low</th><th className="px-3 text-right font-medium">Weighted high</th><th /></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id} className="border-t">
          <td className="px-2"><EditCell value={r.label} kind="text" editable={edit} width="w-28" onCommit={(v) => setRow(i, { label: String(v) })} /></td>
          <td><EditCell value={r.description} kind="text" editable={edit} width="w-64" onCommit={(v) => setRow(i, { description: String(v) })} /></td>
          <td><EditCell value={r.sharePct} kind="int" editable={edit} width="w-16" onCommit={(v) => setRow(i, { sharePct: Number(v) })} /></td>
          <td className="num text-right text-muted-foreground">{preview.data?.runningTotals[i] ?? "—"}%</td>
          <td><EditCell value={r.settlementLow} kind="money" editable={edit} onCommit={(v) => setRow(i, { settlementLow: Number(v) })} /></td>
          <td><EditCell value={r.settlementHigh} kind="money" editable={edit} onCommit={(v) => setRow(i, { settlementHigh: Number(v) })} /></td>
          <td className="num text-right">{money(preview.data?.rowWeighted[i]?.low)}</td><td className="num px-3 text-right">{money(preview.data?.rowWeighted[i]?.high)}</td>
          <td className="pr-2">{edit && <button aria-label="Remove row" onClick={() => setRows((x) => x.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4 text-destructive" /></button>}</td></tr>)}
          {!rows.length && <tr><td colSpan={9} className="py-8 text-center text-sm text-muted-foreground">No tier table for this profile.</td></tr>}</tbody>
        <tfoot className="border-t-2 bg-muted/40 font-semibold"><tr><td colSpan={2} className="px-3 py-2">Total</td><td className={cn("num text-right", !valid && "text-destructive")}>{total}%</td><td /><td colSpan={2} /><td className="num text-right">{money(preview.data?.weightedLow)}</td><td className="num px-3 text-right">{money(preview.data?.weightedHigh)}</td><td /></tr></tfoot>
      </table>
      {!valid && rows.length > 0 && <p className="border-t px-3 py-2 text-xs text-destructive">Shares total {total}%. They must equal exactly 100% before saving.</p>}
    </Panel>
  );
}

function Historical({ profileId }: { profileId: string }) {
  const { can } = useAuthed(); const qc = useQueryClient();
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api.systemSettings.get() });
  const q = useQuery({ queryKey: ["historical", profileId], queryFn: () => api.historicalDatasets.get(profileId) });
  const [file, setFile] = useState<File | null>(null); const [headers, setHeaders] = useState<string[]>([]); const [map, setMap] = useState<ColumnMapping>({ settlement: "", daysToSettlement: "" });
  const [band, setBand] = useState<number | null>(null);
  const bandPct = band ?? q.data?.bandPct ?? settings.data?.historicalBandPct ?? 10;
  const inv = () => qc.invalidateQueries({ queryKey: ["historical", profileId] });
  const upload = useMutation({ mutationFn: () => api.historicalDatasets.upload(profileId, file!, map, bandPct), onSuccess: () => { toast.success("Historical data uploaded"); setFile(null); setHeaders([]); inv(); }, onError: (e) => toast.error(errMsg(e)) });
  const setBandM = useMutation({ mutationFn: (b: number) => api.historicalDatasets.setBand(profileId, b), onSuccess: inv, onError: (e) => toast.error(errMsg(e)) });
  const pick = async (f: File) => { setFile(f); const h = await api.historicalDatasets.parseHeaders(f); setHeaders(h); const g = (re: RegExp) => h.find((x) => re.test(x)) ?? ""; setMap({ settlement: g(/settle|amount/i), daysToSettlement: g(/day/i), caseRef: g(/case|ref|id/i) || undefined }); };
  const ds = q.data;
  return (<div className="space-y-4">
    {can("tort:edit") && <Panel title="Upload historical data (CSV or XLSX)">
      <div className="flex flex-wrap items-end gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm hover:bg-muted"><Upload className="h-4 w-4" />{file ? file.name : "Choose file"}<input type="file" accept=".csv,.xlsx,.xls" hidden onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} /></label>
        {headers.length > 0 && <>
          {(["settlement", "daysToSettlement", "caseRef"] as const).map((k) => <Field key={k} label={{ settlement: "Settlement column", daysToSettlement: "Days-to-settlement column", caseRef: "Case reference (optional)" }[k]}><NativeSelect className="w-48" value={map[k] ?? ""} onChange={(e) => setMap({ ...map, [k]: e.target.value || undefined })}><option value="">—</option>{headers.map((h) => <option key={h}>{h}</option>)}</NativeSelect></Field>)}
          <Button disabled={!map.settlement || !map.daysToSettlement || upload.isPending} onClick={() => upload.mutate()}>Import</Button>
        </>}
      </div>
    </Panel>}
    {q.isLoading ? <Loading /> : !ds ? <Empty title="No historical data for this profile" /> : (<>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {([["Records", cases(ds.computed.count)], ["Average settlement", money(ds.computed.averageSettlement)], ["Avg days to settlement", cases(ds.computed.averageDays)], ["Derived low", money(ds.computed.derivedLow)], ["Derived high", money(ds.computed.derivedHigh)]] as const).map(([k, v]) => <div key={k} className="rounded-lg border bg-card p-3 shadow-card"><div className="text-xs text-muted-foreground">{k}</div><div className="num mt-1 text-lg font-semibold">{v}</div></div>)}
      </div>
      <Panel title={`${ds.fileName} · uploaded ${date(ds.uploadedAt)}`} actions={<label className="flex items-center gap-2 text-xs">Band ± <Input type="number" min={0} max={100} className="h-8 w-16 num" value={bandPct} onChange={(e) => setBand(Number(e.target.value))} onBlur={() => band !== null && band !== ds.bandPct && setBandM.mutate(band)} disabled={!can("tort:edit")} />%</label>} bodyClassName="max-h-80 overflow-y-auto p-0">
        <table className="w-full text-sm"><thead className="sticky top-0 bg-muted text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">Case</th><th className="text-right font-medium">Settlement</th><th className="px-4 text-right font-medium">Days to settlement</th></tr></thead>
          <tbody>{ds.records.map((r) => <tr key={r.id} className="border-t"><td className="px-4 py-1.5">{r.caseRef}</td><td className="num text-right">{money(r.settlement)}</td><td className="num px-4 text-right">{cases(r.daysToSettlement)}</td></tr>)}</tbody></table>
      </Panel>
    </>)}
  </div>);
}
