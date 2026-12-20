import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loading, NativeSelect, PageHeader, Panel, errMsg } from "@/components/app/common";
import { AdminNav } from "@/components/app/AdminNav";
import { PermissionGrid } from "@/components/app/PermissionGrid";
import { api } from "@/lib/api";
import { useAuthed } from "@/lib/session";
import type { Role } from "@/types";

export const Route = createFileRoute("/_shell/admin/permissions")({ head: () => ({ meta: [{ title: "Permission matrix – Tortfolio Admin" }, { name: "description", content: "Configure role permissions." }] }), component: Matrix });
function Matrix() {
  const qc = useQueryClient(); const { session } = useAuthed();
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.roles.list() });
  const [roleId, setRoleId] = useState("");
  const set = useMutation({
    mutationFn: (a: { roleId: string; key: string; enabled: boolean }) => api.permissions.setRolePermission(a.roleId, a.key, a.enabled),
    onSuccess: (r: Role) => qc.setQueryData<Role[]>(["roles"], (rs) => rs?.map((x) => (x.id === r.id ? r : x))),
    onError: (e) => { toast.error(errMsg(e)); void qc.invalidateQueries({ queryKey: ["roles"] }); },
  });
  const editable = roles.data?.filter((r) => !r.system) ?? [];
  const role = editable.find((r) => r.id === roleId) ?? editable[0];
  const own = !!role && session.user.roleIds.includes(role.id);
  return (<>
    <PageHeader title="Administration" description="Changes apply to signed-in users within a minute and are enforced by the server at once." />
    <AdminNav />
    {roles.isLoading ? <Loading /> : !role ? <Panel><p className="text-sm text-muted-foreground">Create a role first.</p></Panel> : (
      <Panel title={`${role.name} · ${role.orgType === "CAMG" ? "CAMG staff" : role.orgType === "ANY" ? "any organisation" : role.orgType === "FUNDER" ? "funders" : "handling law firms"}`}
        actions={<NativeSelect className="w-64" value={role.id} onChange={(e) => setRoleId(e.target.value)}>{editable.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</NativeSelect>}>
        {role.description && <p className="mb-3 text-sm text-muted-foreground">{role.description}</p>}
        {own && <p className="mb-3 rounded-md border bg-muted/40 p-2 text-xs text-muted-foreground">You hold this role, so you cannot change its permissions.</p>}
        <PermissionGrid orgType={role.orgType} selected={role.permissions} disabled={own || set.isPending} onToggle={(key, enabled) => set.mutate({ roleId: role.id, key, enabled })} />
        <p className="mt-3 text-xs text-muted-foreground">User, role and permission management always stays with the Super Admin role and cannot be granted.</p>
      </Panel>
    )}
  </>);
}
