import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loading, PageHeader, Panel, errMsg } from "@/components/app/common";
import { AdminNav } from "@/components/app/AdminNav";
import { Checkbox } from "@/components/ui/checkbox";
import { api } from "@/lib/api";

export const Route = createFileRoute("/_shell/admin/permissions")({ head: () => ({ meta: [{ title: "Permission matrix – Tortfolio Admin" }, { name: "description", content: "Configure role permissions." }] }), component: Matrix });
function Matrix() {
  const qc = useQueryClient();
  const perms = useQuery({ queryKey: ["permissions"], queryFn: () => api.permissions.list() });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => api.roles.list() });
  const set = useMutation({ mutationFn: (a: { roleId: string; key: string; enabled: boolean }) => api.permissions.setRolePermission(a.roleId, a.key, a.enabled), onSuccess: () => qc.invalidateQueries({ queryKey: ["roles"] }), onError: (e) => toast.error(errMsg(e)) });
  const groups = [...new Set(perms.data?.map((p) => p.resource))];
  return (<>
    <PageHeader title="Administration" description="Changes apply to users at their next session refresh." />
    <AdminNav />
    {perms.isLoading || roles.isLoading ? <Loading /> : (
      <Panel bodyClassName="overflow-x-auto p-0"><table className="w-full text-sm"><thead className="sticky top-0 bg-muted text-xs"><tr><th className="px-4 py-2 text-left font-medium">Permission</th>{roles.data!.map((r) => <th key={r.id} className="px-2 py-2 text-center font-medium"><div className="w-20 leading-tight">{r.name}</div></th>)}</tr></thead>
        <tbody>{groups.map((g) => [<tr key={g} className="bg-muted/40"><td colSpan={roles.data!.length + 1} className="px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g}</td></tr>,
          ...perms.data!.filter((p) => p.resource === g).map((p) => <tr key={p.key} className="border-t"><td className="px-4 py-1.5"><code className="text-xs">{p.key}</code><div className="text-xs text-muted-foreground">{p.description}</div></td>
            {roles.data!.map((r) => <td key={r.id} className="text-center"><Checkbox aria-label={`${r.name} ${p.key}`} checked={r.permissions.includes(p.key)} onCheckedChange={(c) => set.mutate({ roleId: r.id, key: p.key, enabled: !!c })} /></td>)}</tr>)])}</tbody></table></Panel>
    )}
  </>);
}
