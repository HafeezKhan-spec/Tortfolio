import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Field, PageHeader, Panel, QueryState, StatusBadge, errMsg, Empty } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { useAuthed } from "@/lib/session";
import type { Intermediary } from "@/types";

export const Route = createFileRoute("/_shell/library/intermediaries")({ head: () => ({ meta: [{ title: "Intermediaries – Tortfolio" }, { name: "description", content: "Manage intermediaries." }] }), component: Intermediaries });
function Intermediaries() {
  const { can } = useAuthed(); const qc = useQueryClient(); const edit = can("library:manage");
  const q = useQuery({ queryKey: ["intermediaries"], queryFn: () => api.intermediaries.list() });
  const [form, setForm] = useState<Partial<Intermediary> | null>(null);
  const save = useMutation({ mutationFn: (f: Partial<Intermediary>) => f.id ? api.intermediaries.update(f.id, f) : api.intermediaries.create({ name: f.name!, contact: f.contact, notes: f.notes, active: f.active ?? true }), onSuccess: () => { toast.success("Saved"); setForm(null); qc.invalidateQueries({ queryKey: ["intermediaries"] }); }, onError: (e) => toast.error(errMsg(e)) });
  return (<>
    <PageHeader title="Intermediaries" description="Selectable on tort profiles and model lines." actions={edit && <Button onClick={() => setForm({ active: true })}><Plus className="mr-1.5 h-4 w-4" />Add intermediary</Button>} />
    <QueryState q={q} empty={(d) => !d.length && <Empty title="No intermediaries" />}>{(rows) => (
      <Panel bodyClassName="p-0" className="max-w-4xl"><table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">Name</th><th className="text-left font-medium">Contact</th><th className="text-left font-medium">Status</th><th /></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id} className="border-t"><td className="px-4 py-2 font-medium">{r.name}</td><td className="text-muted-foreground">{r.contact ?? "—"}</td><td><StatusBadge status={r.active ? "ACTIVE" : "INACTIVE"} /></td><td className="pr-3 text-right">{edit && <Button size="sm" variant="ghost" onClick={() => setForm(r)}>Edit</Button>}</td></tr>)}</tbody></table></Panel>
    )}</QueryState>
    <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}><DialogContent><DialogHeader><DialogTitle>{form?.id ? "Edit intermediary" : "Add intermediary"}</DialogTitle></DialogHeader>
      {form && <div className="space-y-3"><Field label="Name"><Input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field><Field label="Contact"><Input value={form.contact ?? ""} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></Field><Field label="Notes"><Textarea value={form.notes ?? ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field><label className="flex items-center gap-2 text-sm"><Switch checked={form.active ?? true} onCheckedChange={(c) => setForm({ ...form, active: c })} />Active</label></div>}
      <DialogFooter><Button variant="ghost" onClick={() => setForm(null)}>Cancel</Button><Button disabled={!form?.name?.trim() || save.isPending} onClick={() => save.mutate(form!)}>Save</Button></DialogFooter></DialogContent></Dialog>
  </>);
}
