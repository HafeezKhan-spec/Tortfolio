import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Field, NativeSelect, PageHeader, Panel, QueryState, errMsg } from "@/components/app/common";
import { AdminNav } from "@/components/app/AdminNav";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import type { Role } from "@/types";

export const Route = createFileRoute("/_shell/admin/roles")({ head: () => ({ meta: [{ title: "Roles – Tortfolio Admin" }, { name: "description", content: "Manage roles." }] }), component: Roles });
function Roles() {
  const qc = useQueryClient(); const [form, setForm] = useState<Partial<Role> | null>(null);
  const q = useQuery({ queryKey: ["roles"], queryFn: () => api.roles.list() });
  const save = useMutation({ mutationFn: (f: Partial<Role>) => f.id ? api.roles.update(f.id, { name: f.name, description: f.description, orgType: f.orgType }) : api.roles.create({ name: f.name!, description: f.description ?? "", orgType: f.orgType ?? "CAMG", permissions: [] }), onSuccess: () => { toast.success("Role saved – set its permissions in the matrix"); setForm(null); qc.invalidateQueries({ queryKey: ["roles"] }); }, onError: (e) => toast.error(errMsg(e)) });
  return (<>
    <PageHeader title="Administration" actions={<Button onClick={() => setForm({ orgType: "CAMG" })}><Plus className="mr-1.5 h-4 w-4" />Create role</Button>} />
    <AdminNav />
    <QueryState q={q}>{(rows) => (
      <Panel bodyClassName="p-0"><table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">Role</th><th className="text-left font-medium">Applies to</th><th className="text-right font-medium">Permissions</th><th /></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id} className="border-t"><td className="px-4 py-2"><div className="font-medium">{r.name}</div><div className="text-xs text-muted-foreground">{r.description}</div></td><td>{r.orgType}</td><td className="num text-right">{r.permissions.length}</td><td className="pr-3 text-right"><Button size="sm" variant="ghost" onClick={() => setForm(r)}>Edit</Button></td></tr>)}</tbody></table></Panel>
    )}</QueryState>
    <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}><DialogContent><DialogHeader><DialogTitle>{form?.id ? "Edit role" : "Create role"}</DialogTitle></DialogHeader>
      {form && <div className="space-y-3"><Field label="Name"><Input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field><Field label="Description"><Input value={form.description ?? ""} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <Field label="Organisation type"><NativeSelect value={form.orgType} onChange={(e) => setForm({ ...form, orgType: e.target.value as Role["orgType"] })}><option value="CAMG">CAMG</option><option value="FUNDER">Funder</option><option value="FIRM">Handling law firm</option><option value="ANY">Any</option></NativeSelect></Field></div>}
      <DialogFooter><Button variant="ghost" onClick={() => setForm(null)}>Cancel</Button><Button disabled={!form?.name?.trim() || save.isPending} onClick={() => save.mutate(form!)}>Save</Button></DialogFooter></DialogContent></Dialog>
  </>);
}
