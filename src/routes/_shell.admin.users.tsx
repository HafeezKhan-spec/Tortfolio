import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Field, NativeSelect, PageHeader, Panel, QueryState, StatusBadge, errMsg, fieldErr } from "@/components/app/common";
import { AdminNav } from "@/components/app/AdminNav";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useAuthed } from "@/lib/session";
import { dateTime } from "@/lib/format";
import type { User } from "@/types";

export const Route = createFileRoute("/_shell/admin/users")({ head: () => ({ meta: [{ title: "Users – Tortfolio Admin" }, { name: "description", content: "Invite and manage users." }] }), component: Users });
function Users() {
  const { can, session } = useAuthed(); const qc = useQueryClient(); const all = can("user:manage");
  const [form, setForm] = useState<Partial<User> | null>(null); const [orgFilter, setOrgFilter] = useState("");
  const q = useQuery({ queryKey: ["users", orgFilter], queryFn: () => api.users.list({ orgId: orgFilter || undefined }) });
  const orgs = useQuery({ queryKey: ["orgs"], queryFn: () => api.organisations.list(), enabled: can("org:manage") });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.roles.list() });
  const orgList = orgs.data ?? [session.organisation];
  const inv = () => qc.invalidateQueries({ queryKey: ["users"] });
  const save = useMutation({ mutationFn: (f: Partial<User>) => f.id ? api.users.update(f.id, { orgId: f.orgId, roleIds: f.roleIds, name: f.name }) : api.users.invite({ name: f.name!, email: f.email!, orgId: f.orgId!, roleIds: f.roleIds ?? [] }), onSuccess: (_, f) => { toast.success(f.id ? "User updated" : "Invitation sent"); setForm(null); inv(); }, onError: (e) => toast.error(errMsg(e)) });
  const deact = useMutation({ mutationFn: (id: string) => api.users.deactivate(id), onSuccess: inv, onError: (e) => toast.error(errMsg(e)) });
  const orgType = orgList.find((o) => o.id === form?.orgId)?.type;
  return (<>
    <PageHeader title={all ? "Administration" : "Users"} description={all ? undefined : `Manage users in ${session.organisation.name}.`} actions={<Button onClick={() => setForm({ orgId: session.organisation.id, roleIds: [] })}><UserPlus className="mr-1.5 h-4 w-4" />Invite user</Button>} />
    {(can("org:manage") || can("role:manage")) && <AdminNav />}
    {all && <div className="mb-3"><NativeSelect className="w-60" value={orgFilter} onChange={(e) => setOrgFilter(e.target.value)}><option value="">All organisations</option>{orgList.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</NativeSelect></div>}
    <QueryState q={q}>{(rows) => (
      <Panel bodyClassName="p-0"><table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">User</th><th className="text-left font-medium">Organisation</th><th className="text-left font-medium">Roles</th><th className="text-left font-medium">Status</th><th className="text-left font-medium">Last login</th><th /></tr></thead>
        <tbody>{rows.map((u) => <tr key={u.id} className="border-t"><td className="px-4 py-2"><div className="font-medium">{u.name}</div><div className="text-xs text-muted-foreground">{u.email}</div></td><td>{orgList.find((o) => o.id === u.orgId)?.name ?? u.orgId}</td><td className="text-xs">{roles.data?.filter((r) => u.roleIds.includes(r.id)).map((r) => r.name).join(", ")}</td><td><StatusBadge status={u.status} /></td><td className="text-muted-foreground">{dateTime(u.lastLoginAt)}</td>
          <td className="whitespace-nowrap pr-3 text-right"><Button size="sm" variant="ghost" onClick={() => setForm(u)}>Edit</Button>{u.status !== "DEACTIVATED" && u.id !== session.user.id && <Button size="sm" variant="ghost" onClick={() => confirm(`Deactivate ${u.name}?`) && deact.mutate(u.id)}>Deactivate</Button>}</td></tr>)}</tbody></table></Panel>
    )}</QueryState>
    <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}><DialogContent><DialogHeader><DialogTitle>{form?.id ? "Edit user" : "Invite user"}</DialogTitle></DialogHeader>
      {form && <div className="space-y-3">
        <Field label="Full name"><Input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Email" error={fieldErr(save.error, "email")}><Input type="email" disabled={!!form.id} value={form.email ?? ""} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Organisation"><NativeSelect value={form.orgId} disabled={!all} onChange={(e) => setForm({ ...form, orgId: e.target.value, roleIds: [] })}>{orgList.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</NativeSelect></Field>
        <div><div className="mb-1.5 text-xs font-medium">Roles (one or more)</div>{roles.data?.filter((r) => r.orgType === "ANY" || r.orgType === orgType).map((r) => <label key={r.id} className="flex items-center gap-2 py-1 text-sm"><Checkbox checked={form.roleIds?.includes(r.id)} onCheckedChange={(c) => setForm({ ...form, roleIds: c ? [...(form.roleIds ?? []), r.id] : form.roleIds!.filter((x) => x !== r.id) })} />{r.name}<span className="text-xs text-muted-foreground">{r.description}</span></label>)}</div>
      </div>}
      <DialogFooter><Button variant="ghost" onClick={() => setForm(null)}>Cancel</Button><Button disabled={!form?.name?.trim() || !form?.email?.trim() || !form?.roleIds?.length || save.isPending} onClick={() => save.mutate(form!)}>{form?.id ? "Save" : "Send invitation"}</Button></DialogFooter></DialogContent></Dialog>
  </>);
}
