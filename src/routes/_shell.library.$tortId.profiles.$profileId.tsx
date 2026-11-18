import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Field, Loading, NativeSelect, PageHeader, Panel, ReadOnlyBanner, errMsg, fieldErr } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { changeReasonValid } from "@/lib/rules";
import { useAuthed } from "@/lib/session";
import { cases, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ProfileValues, SettlementSource } from "@/types";

export const Route = createFileRoute("/_shell/library/$tortId/profiles/$profileId")({ head: () => ({ meta: [{ title: "Tort profile – Tortfolio" }, { name: "description", content: "Edit a tort profile; every save creates a new version." }] }), component: ProfileEditor });

const EMPTY: ProfileValues = { inclusions: "", caseStage: "", costPerCase: 0, attritionPct: 0, settlementLow: 0, settlementHigh: 0, settlementSource: "MANUAL", attorneyFeePct: 0, funderSplitPct: 0, criteriaNotes: "", sourceNotes: "" };
const SOURCES: { k: SettlementSource; label: string; desc: string }[] = [
  { k: "MANUAL", label: "Manual", desc: "Enter settlement low/high directly." }, { k: "TIERS", label: "Tiers", desc: "Weighted values from this profile's tier table." },
  { k: "HISTORICAL", label: "Historical", desc: "Average ± band from uploaded historical data." }, { k: "FIRM_ESTIMATE", label: "Firm estimate", desc: "Values provided by the handling firm." }, { k: "FIRM_UPDATE", label: "Firm update", desc: "Dated, attributed update from the handling firm (contact, methodology, document)." }];

function ProfileEditor() {
  const { tortId, profileId } = Route.useParams(); const isNew = profileId === "new";
  const navigate = useNavigate(); const qc = useQueryClient(); const { can } = useAuthed(); const editable = can("tort:edit");
  const tort = useQuery({ queryKey: ["tort", tortId], queryFn: () => api.torts.get(tortId) });
  const profile = useQuery({ queryKey: ["profile", profileId], queryFn: () => api.tortProfiles.get(profileId), enabled: !isNew });
  const firms = useQuery({ queryKey: ["firms"], queryFn: () => api.firms.list() });
  const ints = useQuery({ queryKey: ["intermediaries"], queryFn: () => api.intermediaries.list() });
  const stages = useQuery({ queryKey: ["stages"], queryFn: () => api.stageTimings.list() });
  const variants = useQuery({ queryKey: ["variants", tortId], queryFn: () => api.tortProfiles.variants(tortId) });
  const tiers = useQuery({ queryKey: ["tiers", profileId], queryFn: () => api.tierTables.get(profileId), enabled: !isNew });
  const hist = useQuery({ queryKey: ["historical", profileId], queryFn: () => api.historicalDatasets.get(profileId), enabled: !isNew });
  const [v, setV] = useState<ProfileValues>(EMPTY);
  const [kind, setKind] = useState<"GENERIC" | "FIRM">("GENERIC"); const [variant, setVariant] = useState("");
  const [reason, setReason] = useState(""); const [effective, setEffective] = useState(new Date().toISOString().slice(0, 10)); const [tried, setTried] = useState(false);
  useEffect(() => { if (profile.data) { setV(profile.data.values); setKind(profile.data.kind); setVariant(profile.data.variantLabel ?? ""); } }, [profile.data]);
  useEffect(() => { if (isNew && stages.data?.[0] && !v.caseStage) setV((x) => ({ ...x, caseStage: stages.data![0].stage })); }, [isNew, stages.data, v.caseStage]);
  const save = useMutation({
    mutationFn: (): Promise<unknown> => isNew ? api.tortProfiles.create(tortId, { kind, firmId: kind === "FIRM" ? v.firmId : undefined, variantLabel: variant || undefined, values: { ...v, firmId: kind === "FIRM" ? v.firmId : undefined }, changeReason: reason }) : api.profileVersions.create(profileId, { values: v, changeReason: reason, effectiveDate: new Date(effective).toISOString() }),
    onSuccess: () => { toast.success(isNew ? "Profile created (v1)" : "New profile version saved"); qc.invalidateQueries({ queryKey: ["profiles"] }); qc.invalidateQueries({ queryKey: ["profile"] }); qc.invalidateQueries({ queryKey: ["profile-versions"] }); qc.invalidateQueries({ queryKey: ["tort", tortId] }); navigate({ to: "/library/$tortId", params: { tortId }, search: { tab: "profiles" } }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (tort.isLoading || (!isNew && profile.isLoading)) return <Loading />;
  const set = <K extends keyof ProfileValues>(k: K, val: ProfileValues[K]) => setV((x) => ({ ...x, [k]: val }));
  const num = (k: keyof ProfileValues, label: string, p?: boolean) => <Field label={label}><Input type="number" step="any" disabled={!editable} className="num" value={p ? +(Number(v[k]) * 100).toFixed(4) : (v[k] as number)} onChange={(e) => set(k, (p ? Number(e.target.value) / 100 : Number(e.target.value)) as never)} /></Field>;
  const reasonErr = (tried && !changeReasonValid(reason) ? "A change reason is required" : undefined) ?? fieldErr(save.error, "changeReason");
  const applyDerived = (low: number, high: number) => setV((x) => ({ ...x, settlementLow: low, settlementHigh: high }));
  return (
    <>
      <PageHeader eyebrow={tort.data?.name} title={isNew ? "New tort profile" : `Edit profile · v${profile.data!.currentVersion}`} description={isNew ? "Creates version 1." : "Saving creates a new immutable version. Previous versions stay accessible and comparable."} />
      {!editable && <ReadOnlyBanner>You have read-only access to this profile.</ReadOnlyBanner>}
      <form className="grid gap-4 xl:grid-cols-[2fr_1fr]" onSubmit={(e) => { e.preventDefault(); setTried(true); if (changeReasonValid(reason)) save.mutate(); }}>
        <div className="space-y-4">
          <Panel title="Profile scope">
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="Profile type"><NativeSelect value={kind} disabled={!isNew} onChange={(e) => setKind(e.target.value as "GENERIC" | "FIRM")}><option value="GENERIC">Generic tort profile</option><option value="FIRM">Tort × handling firm</option></NativeSelect></Field>
              <Field label="Handling law firm"><NativeSelect value={v.firmId ?? ""} disabled={!editable || kind === "GENERIC"} onChange={(e) => set("firmId", e.target.value || undefined)}><option value="">{kind === "GENERIC" ? "Not applicable" : "Select…"}</option>{firms.data?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</NativeSelect></Field>
              <Field label="Inclusion variant"><Input list="variants" value={variant} disabled={!isNew} onChange={(e) => setVariant(e.target.value)} placeholder="Optional, e.g. Minor claimants" /><datalist id="variants">{variants.data?.map((x) => <option key={x.id} value={x.label} />)}</datalist></Field>
              <Field label="Intermediary"><NativeSelect value={v.intermediaryId ?? ""} disabled={!editable} onChange={(e) => set("intermediaryId", e.target.value || undefined)}><option value="">None</option>{ints.data?.filter((i) => i.active || i.id === v.intermediaryId).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</NativeSelect></Field>
              <Field label="Case stage"><NativeSelect value={v.caseStage} disabled={!editable} onChange={(e) => set("caseStage", e.target.value)}>{stages.data?.map((s) => <option key={s.id} value={s.stage}>{s.stage} ({s.minMonths}–{s.maxMonths} mo)</option>)}</NativeSelect></Field>
              <Field label="Inclusions" className="md:col-span-3"><Textarea rows={2} disabled={!editable} value={v.inclusions} onChange={(e) => set("inclusions", e.target.value)} /></Field>
            </div>
          </Panel>
          <Panel title="Economics">
            <div className="grid gap-4 md:grid-cols-3">{num("costPerCase", "Cost per case ($)")}{num("attritionPct", "Attrition %", true)}{num("attorneyFeePct", "Attorney fee %", true)}{num("funderSplitPct", "Funder split %", true)}</div>
          </Panel>
          <Panel title="Settlement value">
            <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-5">{SOURCES.map((s) => <button key={s.k} type="button" disabled={!editable} onClick={() => set("settlementSource", s.k)} className={cn("rounded-md border p-3 text-left", v.settlementSource === s.k && "border-teal bg-accent/40 ring-1 ring-teal")}><div className="text-sm font-medium">{s.label}</div><div className="text-xs text-muted-foreground">{s.desc}</div></button>)}</div>
            <div className="mt-4 rounded-md border bg-muted/40 p-3 text-sm">
              {v.settlementSource === "TIERS" && (isNew ? "Save the profile first, then build its tier table." : tiers.data?.computed ? <div className="flex flex-wrap items-center gap-4">{tiers.data.type} table · {tiers.data.rows.length} rows · weighted <b className="num">{money(tiers.data.computed.weightedLow)} – {money(tiers.data.computed.weightedHigh)}</b>{editable && <Button type="button" size="sm" variant="outline" onClick={() => applyDerived(tiers.data!.computed!.weightedLow, tiers.data!.computed!.weightedHigh)}>Use these values</Button>}<Link to="/library/$tortId" params={{ tortId }} search={{ tab: "tiers", profile: profileId }} className="text-teal hover:underline">Edit tier table</Link></div> : <span>No tier table yet. <Link to="/library/$tortId" params={{ tortId }} search={{ tab: "tiers", profile: profileId }} className="text-teal hover:underline">Create one</Link></span>)}
              {v.settlementSource === "HISTORICAL" && (isNew ? "Save the profile first, then upload historical data." : hist.data ? <div className="flex flex-wrap items-center gap-4">{cases(hist.data.computed.count)} records · avg {money(hist.data.computed.averageSettlement)} ± {hist.data.bandPct}% → <b className="num">{money(hist.data.computed.derivedLow)} – {money(hist.data.computed.derivedHigh)}</b>{editable && <Button type="button" size="sm" variant="outline" onClick={() => applyDerived(hist.data!.computed.derivedLow, hist.data!.computed.derivedHigh)}>Use these values</Button>}</div> : <span>No historical data. <Link to="/library/$tortId" params={{ tortId }} search={{ tab: "historical", profile: profileId }} className="text-teal hover:underline">Upload</Link></span>)}
              {v.settlementSource === "MANUAL" && "Enter values below."}
              {v.settlementSource === "FIRM_ESTIMATE" && "Enter the handling firm's estimate below and record its source in Source notes."}
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2">{num("settlementLow", "Settlement low ($)")}{num("settlementHigh", "Settlement high ($)")}</div>
          </Panel>
          <Panel title="Notes"><div className="grid gap-4 md:grid-cols-2"><Field label="Criteria notes"><Textarea rows={3} disabled={!editable} value={v.criteriaNotes} onChange={(e) => set("criteriaNotes", e.target.value)} /></Field><Field label="Source notes"><Textarea rows={3} disabled={!editable} value={v.sourceNotes} onChange={(e) => set("sourceNotes", e.target.value)} /></Field></div></Panel>
        </div>
        {editable && <div><Panel title="Save as new version" className="sticky top-20">
          <div className="space-y-4">
            {!isNew && <Field label="Effective date"><Input type="date" value={effective} onChange={(e) => setEffective(e.target.value)} /></Field>}
            <Field label="Change reason (required)" error={reasonErr}><Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why are these values changing?" /></Field>
            <Button className="w-full" disabled={save.isPending}>{isNew ? "Create profile" : "Save new version"}</Button>
            <Button type="button" variant="ghost" className="w-full" onClick={() => navigate({ to: "/library/$tortId", params: { tortId } })}>Cancel</Button>
          </div>
        </Panel></div>}
      </form>
    </>
  );
}
