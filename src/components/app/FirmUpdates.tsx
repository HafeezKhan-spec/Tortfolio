import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, FileText, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field, errMsg, fieldErr } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { date, money } from "@/lib/format";
import type { FirmUpdate, ModelLine } from "@/types";

/** One attributed firm update: who supplied the settlement figure, when, and how it was derived. */
export function FirmUpdateItem({ u, onRemove }: { u: FirmUpdate; onRemove?: () => void }) {
  const open = async () => { try { if (u.documentId) window.open(await api.documents.getDownloadUrl(u.documentId), "_blank"); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="rounded-lg border border-l-4 border-l-primary bg-card p-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-semibold"><Building2 className="h-3.5 w-3.5 text-primary" />{u.firmName}{u.lineName && <span className="font-normal text-muted-foreground">· {u.lineName}</span>}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">{u.contactAttorney ? `${u.contactAttorney} · ` : ""}Firm update {date(u.updateDate)}</div>
        </div>
        <div className="text-right"><div className="text-[10px] uppercase tracking-wider text-muted-foreground">Benchmark</div><div className="font-mono font-semibold">{money(u.settlementBenchmark)}</div></div>
      </div>
      <p className="mt-2 text-xs leading-relaxed">{u.methodology}</p>
      <div className="mt-2 flex items-center justify-between">
        {u.documentId ? <button onClick={open} className="inline-flex items-center gap-1 text-xs text-teal hover:underline"><FileText className="h-3.5 w-3.5" />{u.documentName}</button> : <span />}
        {onRemove && <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Remove firm update" onClick={onRemove}><Trash2 className="h-3.5 w-3.5" /></Button>}
      </div>
    </div>
  );
}

export function FirmUpdatesSection({ modelId, lineId, lines, canEdit }: { modelId: string; lineId?: string; lines: ModelLine[]; canEdit: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["firmUpdates", modelId, lineId ?? null], queryFn: () => api.firmUpdates.list({ modelId, lineId }) });
  const [open, setOpen] = useState(false);
  const remove = useMutation({ mutationFn: (id: string) => api.firmUpdates.remove(id), onSuccess: () => qc.invalidateQueries({ queryKey: ["firmUpdates", modelId] }), onError: (e) => toast.error(errMsg(e)) });
  return (
    <div className="space-y-2">
      {q.data?.length ? q.data.map((u) => <FirmUpdateItem key={u.id} u={u} onRemove={canEdit ? () => confirm("Remove this firm update?") && remove.mutate(u.id) : undefined} />) : <p className="text-xs text-muted-foreground">No firm updates recorded{lineId ? " for this line" : ""}.</p>}
      {canEdit && <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Plus className="mr-1 h-3.5 w-3.5" />Add firm update</Button>}
      {open && <FirmUpdateDialog modelId={modelId} lineId={lineId} lines={lines} onClose={() => setOpen(false)} />}
    </div>
  );
}

function FirmUpdateDialog({ modelId, lineId, lines, onClose }: { modelId: string; lineId?: string; lines: ModelLine[]; onClose: () => void }) {
  const qc = useQueryClient();
  const initial = lines.find((l) => l.id === lineId);
  const [f, setF] = useState({ lineId: lineId ?? "", firmName: initial?.firmName ?? "", contactAttorney: "", updateDate: new Date().toISOString().slice(0, 10), methodology: "", settlementBenchmark: "" });
  const [file, setFile] = useState<File | undefined>();
  const save = useMutation({
    mutationFn: () => { const l = lines.find((x) => x.id === f.lineId); return api.firmUpdates.create({ modelId, lineId: l?.id, lineName: l?.displayName, firmId: l?.firmId, firmName: f.firmName, contactAttorney: f.contactAttorney, updateDate: new Date(f.updateDate).toISOString(), methodology: f.methodology, settlementBenchmark: Number(f.settlementBenchmark), file }); },
    onSuccess: () => { toast.success("Firm update recorded"); qc.invalidateQueries({ queryKey: ["firmUpdates", modelId] }); onClose(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-w-lg">
      <DialogHeader><DialogTitle>Add firm update</DialogTitle></DialogHeader>
      <p className="-mt-2 text-sm text-muted-foreground">Attribute externally sourced settlement figures to the handling firm that supplied them.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tort line" className="sm:col-span-2"><select className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={f.lineId} onChange={(e) => { const l = lines.find((x) => x.id === e.target.value); setF({ ...f, lineId: e.target.value, firmName: l?.firmName ?? f.firmName }); }}><option value="">Whole model</option>{lines.filter((l) => l.kind !== "RESERVE").map((l) => <option key={l.id} value={l.id}>{l.displayName}</option>)}</select></Field>
        <Field label="Law firm" error={fieldErr(save.error, "firmName")}><Input value={f.firmName} onChange={set("firmName")} /></Field>
        <Field label="Contact attorney" error={fieldErr(save.error, "contactAttorney")}><Input value={f.contactAttorney} onChange={set("contactAttorney")} /></Field>
        <Field label="Update date"><Input type="date" value={f.updateDate} onChange={set("updateDate")} /></Field>
        <Field label="Settlement benchmark ($)" error={fieldErr(save.error, "settlementBenchmark")}><Input inputMode="numeric" value={f.settlementBenchmark} onChange={set("settlementBenchmark")} /></Field>
        <Field label="Methodology" className="sm:col-span-2" error={fieldErr(save.error, "methodology")}><Textarea rows={3} value={f.methodology} onChange={set("methodology")} placeholder="e.g. Severity-scored weighted average across signed inventory" /></Field>
        <Field label="Supporting document (optional)" className="sm:col-span-2"><Input type="file" onChange={(e) => setFile(e.target.files?.[0])} /></Field>
      </div>
      <DialogFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={save.isPending} onClick={() => save.mutate()}>Save firm update</Button></DialogFooter>
    </DialogContent></Dialog>
  );
}
