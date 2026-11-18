import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Field, NativeSelect, errMsg, fieldErr } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import type { Model, ModelVersion } from "@/types";

/** Edit name, funder and total budget of a model while its version is a draft. */
export function EditModelDetailsDialog({ model, version, onClose, onSaved }: { model: Model; version: ModelVersion; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(model.name);
  const [funder, setFunder] = useState(model.funderOrgId ?? "");
  const [budget, setBudget] = useState(String(version.totalBudget));
  const orgs = useQuery({ queryKey: ["orgs-funders"], queryFn: async () => (await api.organisations.list().catch(() => [])).filter((o) => o.type === "FUNDER" && o.active) });
  const save = useMutation({
    mutationFn: async () => {
      await api.models.update(model.id, { name, funderOrgId: funder || null });
      if (Number(budget) !== version.totalBudget) await api.modelVersions.update(version.id, { totalBudget: Number(budget), rowVersion: version.rowVersion });
    },
    onSuccess: () => { toast.success("Model details saved"); onSaved(); onClose(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Edit model details</DialogTitle><DialogDescription>Changes apply to draft v{version.number}.</DialogDescription></DialogHeader>
        <form id="edit-model" className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Field label="Model name" error={fieldErr(save.error, "name")}><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Funder"><NativeSelect value={funder} onChange={(e) => setFunder(e.target.value)}><option value="">Generic model (no funder)</option>{orgs.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}{model.funderOrgId && !orgs.data?.some((o) => o.id === model.funderOrgId) && <option value={model.funderOrgId}>{model.funderName}</option>}</NativeSelect></Field>
          <Field label="Total budget ($)"><Input type="number" min={0} step={1} required className="num" value={budget} onChange={(e) => setBudget(e.target.value)} /></Field>
        </form>
        <DialogFooter><Button variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" form="edit-model" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save details"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
