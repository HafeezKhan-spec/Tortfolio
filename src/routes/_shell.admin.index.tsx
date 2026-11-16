import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Field, NativeSelect, PageHeader, Panel, QueryState, StatusBadge, errMsg } from "@/components/app/common";
import { AdminNav } from "@/components/app/AdminNav";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { date } from "@/lib/format";
import type { Organisation, OrgType } from "@/types";

export const Route = createFileRoute("/_shell/admin/")({ head: () => ({ meta: [{ title: "Organisations – Tortfolio Admin" }, { name: "description", content: "Manage organisations." }] }), component: Orgs });
function Orgs() {
  const qc = useQueryClient(); const [form, setForm] = useState<Partial<Organisation> | null>(null);
  const q = useQuery({ queryKey: ["orgs"], queryFn: () => api.organisations.list() });
  const firms = useQuery({ queryKey: ["firms"], queryFn: () => api.firms.list() });
  const inv = () => qc.invalidateQueries({ queryKey: ["orgs"] });
  const save = useMutation({ mutationFn: (f: Partial<Organisation>) => f.id ? api.organisations.update(f.id, f) : api.organisations.create({ name: f.name!, type: f.type ?? "FUNDER", active: true, firmId: f.firmId }), onSuccess: () => { toast.success("Saved"); setForm(null); inv(); }, onError: (e) => toast.error(errMsg(e)) });
  const toggle = useMutation({ mutationFn: (o: Organisation) => api.organisations.setActive(o.id, !o.active), onSuccess: inv, onError: (e) => toast.error(errMsg(e)) });
  return (<>
    <PageHeader title="Administration" actions={<Button onClick={() => setForm({ type: "FUNDER" })}><Plus className="mr-1.5 h-4 w-4" />Create organisation</Button>} />
    <AdminNav />
    <QueryState q={q}>{(rows) => (
      <Panel bodyClassName="p-0"><table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">Organisation</th><th className="text-left font-medium">Type</th><th className="text-left font-medium">Status</th><th className="text-left font-medium">Created</th><th /></tr></thead>
        <tbody>{rows.map((o) => <tr key={o.id} className="border-t"><td className="px-4 py-2 font-medium">{o.name}</td><td>{{ CAMG: "CAMG", FUNDER: "Funder", FIRM: "Handling law firm" }[o.type]}</td><td><StatusBadge status={o.active ? "ACTIVE" : "INACTIVE"} /></td><td className="text-muted-foreground">{date(o.createdAt)}</td>
          <td className="whitespace-nowrap pr-3 text-right"><Button size="sm" variant="ghost" onClick={() => setForm(o)}>Edit</Button>{o.type !== "CAMG" && <Button size="sm" variant="ghost" onClick={() => toggle.mutate(o)}>{o.active ? "Deactivate" : "Activate"}</Button>}</td></tr>)}</tbody></table></Panel>
    )}</QueryState>
    <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}><DialogContent><DialogHeader><DialogTitle>{form?.id ? "Edit organisation" : "Create organisation"}</DialogTitle></DialogHeader>
      {form && <div className="space-y-3"><Field label="Name"><Input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Type"><NativeSelect value={form.type} disabled={!!form.id} onChange={(e) => setForm({ ...form, type: e.target.value as OrgType })}><option value="CAMG">CAMG</option><option value="FUNDER">Funder</option><option value="FIRM">Handling law firm</option></NativeSelect></Field>
        {form.type === "FIRM" && <Field label="Linked handling firm record"><NativeSelect value={form.firmId ?? ""} onChange={(e) => setForm({ ...form, firmId: e.target.value || undefined })}><option value="">Select…</option>{firms.data?.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</NativeSelect></Field>}</div>}
      <DialogFooter><Button variant="ghost" onClick={() => setForm(null)}>Cancel</Button><Button disabled={!form?.name?.trim() || save.isPending} onClick={() => save.mutate(form!)}>Save</Button></DialogFooter></DialogContent></Dialog>
  </>);
}
