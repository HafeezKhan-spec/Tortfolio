import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, MoreHorizontal, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Field, NativeSelect, PageHeader, Panel, QueryState, StatusBadge, errMsg, fieldErr } from "@/components/app/common";
import { AdminNav } from "@/components/app/AdminNav";
import { PermissionGrid } from "@/components/app/PermissionGrid";
import { PasswordField } from "@/components/app/PasswordField";
import { isAdministratorPermissions, requiresMfa } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { EMAIL_RE, passwordProblem } from "@/lib/rules";
import { useAuthed } from "@/lib/session";
import { dateTime } from "@/lib/format";
import type { User } from "@/types";

export const Route = createFileRoute("/_shell/admin/users")({ head: () => ({ meta: [{ title: "Users – Tortfolio Admin" }, { name: "description", content: "Create and manage users, roles and access." }] }), component: Users });

type Form = Partial<User> & { password?: string; confirm?: string };

function Users() {
  const { session } = useAuthed(); const qc = useQueryClient();
  const [form, setForm] = useState<Form | null>(null); const [orgFilter, setOrgFilter] = useState("");
  const [pwFor, setPwFor] = useState<User | null>(null);
  const q = useQuery({ queryKey: ["users", orgFilter], queryFn: () => api.users.list({ orgId: orgFilter || undefined }) });
  const orgs = useQuery({ queryKey: ["orgs"], queryFn: () => api.organisations.list() });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.roles.list() });
  const orgList = orgs.data ?? [session.organisation];
  const inv = () => qc.invalidateQueries({ queryKey: ["users"] });
  const save = useMutation({
    mutationFn: (f: Form) => f.id
      ? api.users.update(f.id, { name: f.name, orgId: f.orgId, roleIds: f.roleIds, permissions: f.permissions ?? [], ...(f.id === session.user.id ? {} : { mcpAccess: f.mcpAccess }) })
      : api.users.create({ name: f.name!.trim(), email: f.email!.trim(), orgId: f.orgId!, roleIds: f.roleIds ?? [], permissions: f.permissions ?? [], mcpAccess: f.mcpAccess, ...(f.password ? { password: f.password } : {}) }),
    onSuccess: (_, f) => { toast.success(f.id ? "User updated" : "User added"); setForm(null); inv(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const active = useMutation({ mutationFn: (a: { id: string; on: boolean }) => api.users.setActive(a.id, a.on), onSuccess: (_, a) => { toast.success(a.on ? "Account activated" : "Account deactivated and signed out"); inv(); }, onError: (e) => toast.error(errMsg(e)) });
  const mfa = useMutation({ mutationFn: (id: string) => api.users.resetMfa(id), onSuccess: () => { toast.success("MFA reset – the user enrols a new authenticator at next sign-in"); inv(); }, onError: (e) => toast.error(errMsg(e)) });

  const org = orgList.find((o) => o.id === form?.orgId);
  const internal = !form || org?.type === "CAMG";
  const roleOptions = roles.data?.filter((r) => r.orgType === "ANY" || r.orgType === org?.type) ?? [];
  const inherited = [...new Set(roleOptions.filter((r) => form?.roleIds?.includes(r.id)).flatMap((r) => r.permissions))];
  const pwProblem = !form?.id && internal && form?.password ? passwordProblem(form.password, form.email) : null;
  const mismatch = !form?.id && internal && form?.confirm && form.confirm !== form.password ? "Passwords do not match" : null;
  const adminAccount = internal && requiresMfa([...inherited, ...(form?.permissions ?? [])]);
  const ready = !!form && !!form.name?.trim() && EMAIL_RE.test(form.email?.trim() ?? "") && !!form.orgId && !!form.roleIds?.length
    && (form.id || !internal || (!!form.password && !pwProblem && form.confirm === form.password));

  return (<>
    <PageHeader title="Administration" description="Only the Super Admin can add users, assign roles and grant access." actions={<Button onClick={() => setForm({ orgId: session.organisation.id, roleIds: [], permissions: [], mcpAccess: false })}><UserPlus className="mr-1.5 h-4 w-4" />Add user</Button>} />
    <AdminNav />
    <div className="mb-3"><NativeSelect className="w-60" value={orgFilter} onChange={(e) => setOrgFilter(e.target.value)}><option value="">All organisations</option>{orgList.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</NativeSelect></div>
    <QueryState q={q}>{(rows) => (
      <Panel bodyClassName="overflow-x-auto p-0"><table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">User</th><th className="text-left font-medium">Organisation</th><th className="text-left font-medium">Roles</th><th className="text-left font-medium">Sign-in</th><th className="text-left font-medium">Status</th><th className="text-left font-medium">Last login</th><th /></tr></thead>
        <tbody>{rows.map((u) => {
          const uo = orgList.find((o) => o.id === u.orgId); const self = u.id === session.user.id; const camg = uo?.type === "CAMG";
          return (<tr key={u.id} className="border-t"><td className="px-4 py-2"><div className="font-medium">{u.name}{self && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}</div><div className="text-xs text-muted-foreground">{u.email}</div></td>
            <td>{uo?.name ?? u.orgId}</td>
            <td className="text-xs">{roles.data?.filter((r) => u.roleIds.includes(r.id)).map((r) => r.name).join(", ")}{!!u.permissions?.length && <span className="ml-1 text-muted-foreground">+{u.permissions.length} custom</span>}</td>
            <td className="whitespace-nowrap text-xs">{camg ? <><div>{!u.hasPassword ? <span className="text-warning">No password set</span> : u.mustChangePassword ? <span className="text-warning">Temporary password</span> : "Password"}</div><div className="text-muted-foreground">{u.mfaRequired ? `MFA ${u.mfaEnrolled ? "enrolled" : "at next sign-in"}` : "No MFA"}</div><div className="text-muted-foreground">MCP {u.mcpAccess ? "on" : "off"}</div></> : <span className="text-muted-foreground">Magic link</span>}</td>
            <td><StatusBadge status={u.status} /></td><td className="whitespace-nowrap text-xs text-muted-foreground">{dateTime(u.lastLoginAt)}</td>
            <td className="whitespace-nowrap pr-3 text-right">{self ? <span className="text-xs text-muted-foreground" title="Your own access can only be changed by another Super Admin">—</span> : <>
              <Button size="sm" variant="ghost" onClick={() => setForm({ ...u, permissions: u.permissions ?? [] })}>Edit</Button>
              {camg && <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Reset password for ${u.name}`} title="Reset password" onClick={() => setPwFor(u)}><KeyRound className="h-4 w-4" /></Button>}
              <DropdownMenu><DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`More actions for ${u.name}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {camg && u.mfaEnrolled && <DropdownMenuItem onSelect={() => confirm(`Reset MFA for ${u.name}? They will enrol a new authenticator at next sign-in.`) && mfa.mutate(u.id)}>Reset MFA</DropdownMenuItem>}
                  {u.status === "DEACTIVATED"
                    ? <DropdownMenuItem onSelect={() => active.mutate({ id: u.id, on: true })}>Activate account</DropdownMenuItem>
                    : <DropdownMenuItem className="text-destructive" onSelect={() => confirm(`Deactivate ${u.name}? They are signed out everywhere at once.`) && active.mutate({ id: u.id, on: false })}>Deactivate account</DropdownMenuItem>}
                </DropdownMenuContent></DropdownMenu>
            </>}</td></tr>);
        })}</tbody></table></Panel>
    )}</QueryState>

    <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{form?.id ? "Edit user" : "Add user"}</DialogTitle>
      <DialogDescription>{!internal ? "Funder and firm users sign in with a magic link sent to this email. No password is set." : adminAccount ? "This is an administrator account: email and temporary password, then two-step verification (MFA)." : "CAMG staff sign in with email and a temporary password, which they must change at first sign-in."}</DialogDescription></DialogHeader>
      {form && <div className="min-w-0 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Full name" error={fieldErr(save.error, "name")}><Input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Email" error={fieldErr(save.error, "email")}><Input type="email" disabled={!!form.id} value={form.email ?? ""} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        </div>
        <Field label="Organisation" error={fieldErr(save.error, "orgId")}><NativeSelect value={form.orgId} onChange={(e) => setForm({ ...form, orgId: e.target.value, roleIds: [], permissions: [] })}>{orgList.filter((o) => o.active || o.id === form.orgId).map((o) => <option key={o.id} value={o.id}>{o.name} ({o.type})</option>)}</NativeSelect></Field>
        {!form.id && internal && <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Temporary password" hint="Type one or generate it. The user must change it at first sign-in." error={pwProblem ?? fieldErr(save.error, "password")}><PasswordField value={form.password ?? ""} onChange={(v) => setForm({ ...form, password: v })} onGenerate={(pw) => setForm({ ...form, password: pw, confirm: pw })} /></Field>
          <Field label="Confirm password" error={mismatch ?? undefined}><PasswordField value={form.confirm ?? ""} onChange={(v) => setForm({ ...form, confirm: v })} /></Field>
          <p className="text-xs text-muted-foreground sm:col-span-2">Copy the password now and share it securely. It is stored only as a one-way hash and cannot be shown again.</p>
        </div>}
        <div><div className="mb-1.5 text-xs font-medium">Assign role (one or more)</div>{fieldErr(save.error, "roleIds") && <p className="text-xs text-destructive">{fieldErr(save.error, "roleIds")}</p>}
          {roleOptions.map((r) => <label key={r.id} className="flex items-center gap-2 py-1 text-sm"><Checkbox aria-label={r.name} checked={form.roleIds?.includes(r.id)} onCheckedChange={(c) => {
            const roleIds = c ? [...(form.roleIds ?? []), r.id] : form.roleIds!.filter((x) => x !== r.id);
            const granted = [...new Set(roleOptions.filter((x) => roleIds.includes(x.id)).flatMap((x) => x.permissions).concat(form.permissions ?? []))];
            setForm({ ...form, roleIds, mcpAccess: form.id ? form.mcpAccess : isAdministratorPermissions(granted, roleIds.includes("role_super")) });
          }} />{r.name}<span className="text-xs text-muted-foreground">{r.description}</span></label>)}</div>
        <div className="min-w-0"><div className="mb-1.5 text-xs font-medium">Custom access permissions <span className="font-normal text-muted-foreground">– granted on top of the role{internal ? "" : "; external users can hold view, export and comment access only"}</span></div>
          <PermissionGrid orgType={org?.type ?? "CAMG"} selected={form.permissions ?? []} inherited={inherited} onToggle={(k, on) => {
            const permissions = on ? [...new Set([...(form.permissions ?? []), k])] : (form.permissions ?? []).filter((x) => x !== k);
            const granted = [...new Set([...inherited, ...permissions])];
            setForm({ ...form, permissions, mcpAccess: form.id ? form.mcpAccess : isAdministratorPermissions(granted, form.roleIds?.includes("role_super")) });
          }} /></div>
        {internal ? <label className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"><span><span className="font-medium">MCP Access</span><span className="mt-0.5 block text-xs text-muted-foreground">Lets this person connect Claude. It does not add any application permission.{form.id === session.user.id ? " You cannot change your own MCP Access." : ""}</span></span>
          <Switch checked={!!form.mcpAccess} disabled={form.id === session.user.id} onCheckedChange={(on) => setForm({ ...form, mcpAccess: on })} /></label>
          : <p className="text-xs text-muted-foreground">Funder and firm users cannot connect through Claude in this release.</p>}
      </div>}
      <DialogFooter><Button variant="ghost" onClick={() => setForm(null)}>Cancel</Button><Button disabled={!ready || save.isPending} onClick={() => save.mutate(form!)}>{form?.id ? "Save changes" : "Add user"}</Button></DialogFooter></DialogContent></Dialog>

    <ResetPasswordDialog user={pwFor} onClose={() => setPwFor(null)} onDone={inv} />
  </>);
}

function ResetPasswordDialog({ user, onClose, onDone }: { user: User | null; onClose: () => void; onDone: () => void }) {
  const [pw, setPw] = useState(""); const [confirm, setConfirm] = useState("");
  const problem = user && pw ? passwordProblem(pw, user.email) : null;
  const close = () => { setPw(""); setConfirm(""); onClose(); };
  const m = useMutation({ mutationFn: () => api.users.resetPassword(user!.id, pw), onSuccess: () => { toast.success(`Temporary password set for ${user!.name}. They were signed out and must change it at next sign-in.`); onDone(); close(); }, onError: (e) => toast.error(errMsg(e)) });
  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && close()}><DialogContent><DialogHeader><DialogTitle>Reset password</DialogTitle><DialogDescription>Set a temporary password for {user?.name}. They are signed out at once and must choose their own password at next sign-in.</DialogDescription></DialogHeader>
      <div className="space-y-3">
        <Field label="Temporary password" hint="Type one or generate it. At least 8 characters with a letter and a number." error={problem ?? fieldErr(m.error, "password")}><PasswordField value={pw} onChange={setPw} onGenerate={(g) => { setPw(g); setConfirm(g); }} /></Field>
        <Field label="Confirm password" error={confirm && confirm !== pw ? "Passwords do not match" : undefined}><PasswordField value={confirm} onChange={setConfirm} /></Field>
        <p className="text-xs text-muted-foreground">Copy the password before saving and share it securely. It is stored only as a one-way hash and cannot be shown again.</p>
      </div>
      <DialogFooter><Button variant="ghost" onClick={close}>Cancel</Button><Button disabled={!pw || !!problem || confirm !== pw || m.isPending} onClick={() => m.mutate()}>Reset password</Button></DialogFooter></DialogContent></Dialog>
  );
}
