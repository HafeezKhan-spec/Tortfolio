import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader, Panel, QueryState, errMsg } from "@/components/app/common";
import { AdminNav } from "@/components/app/AdminNav";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { dateTime } from "@/lib/format";

export const Route = createFileRoute("/_shell/admin/mcp")({ head: () => ({ meta: [{ title: "MCP access – Tortfolio Admin" }, { name: "description", content: "Monitor Claude connections and MCP activity." }] }), component: McpAdmin });

function McpAdmin() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["mcp-admin"], queryFn: () => api.mcp.admin() });
  const revoke = useMutation({
    mutationFn: (userId: string) => api.mcp.revoke(userId),
    onSuccess: () => { toast.success("Claude authorisation revoked"); void qc.invalidateQueries({ queryKey: ["mcp-admin"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  return (<>
    <PageHeader title="Administration" description="MCP Access is granted on the Users screen. This page shows connections, confirmations and tool activity." />
    <AdminNav />
    <div className="mb-4 rounded-xl border bg-card p-5 text-sm shadow-panel">
      <div className="font-medium">Connect Claude</div>
      <p className="mt-1 text-muted-foreground">In Claude Desktop or Claude Web, add a custom connector with this URL:</p>
      <code className="mt-2 block break-all rounded bg-muted px-2 py-1.5 text-xs">{origin}/mcp</code>
      <p className="mt-2 text-xs text-muted-foreground">The user signs in with their Tortfolio account, completes MFA if required, and approves the connection. No local MCP server is needed.</p>
    </div>
    <QueryState q={q}>{(data) => (
      <div className="grid gap-4">
        <Panel title="Users with MCP Access" bodyClassName="overflow-x-auto p-0">
          <table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">User</th><th className="text-left font-medium">Email</th><th /></tr></thead>
            <tbody>{data.users.map((u) => <tr key={u.id} className="border-t"><td className="px-4 py-2 font-medium">{u.name}</td><td>{u.email}</td>
              <td className="pr-3 text-right"><Button size="sm" variant="ghost" disabled={revoke.isPending} onClick={() => confirm(`Disconnect Claude for ${u.name}?`) && revoke.mutate(u.id)}>Revoke connections</Button></td></tr>)}</tbody></table>
        </Panel>
        <Panel title="Connected accounts" bodyClassName="overflow-x-auto p-0">
          <table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">User</th><th className="text-left font-medium">Client</th><th className="text-left font-medium">Connected</th><th className="text-left font-medium">Last activity</th></tr></thead>
            <tbody>{data.connections.length ? data.connections.map((c) => <tr key={`${c.userId}-${c.clientId}-${c.connectedAt}`} className="border-t"><td className="px-4 py-2">{c.userName}</td><td className="text-xs">{c.clientId}</td><td className="text-xs">{dateTime(c.connectedAt)}</td><td className="text-xs">{c.lastActivity ? dateTime(c.lastActivity) : "—"}</td></tr>) : <tr><td className="px-4 py-3 text-muted-foreground" colSpan={4}>No active Claude connections.</td></tr>}</tbody></table>
        </Panel>
        <Panel title="Pending confirmations" bodyClassName="overflow-x-auto p-0">
          <table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">Tool</th><th className="text-left font-medium">User</th><th className="text-left font-medium">Status</th><th className="text-left font-medium">Expires</th></tr></thead>
            <tbody>{data.pending.length ? data.pending.map((p) => <tr key={p.id} className="border-t"><td className="px-4 py-2">{p.tool}</td><td>{data.users.find((u) => u.id === p.user_id)?.name ?? p.user_id}</td><td>{p.status}</td><td className="text-xs">{dateTime(new Date(p.expires_at).toISOString())}</td></tr>) : <tr><td className="px-4 py-3 text-muted-foreground" colSpan={4}>No pending confirmations.</td></tr>}</tbody></table>
        </Panel>
        <Panel title="Tool usage" bodyClassName="overflow-x-auto p-0">
          <table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr><th className="px-4 py-2 text-left font-medium">When</th><th className="text-left font-medium">User</th><th className="text-left font-medium">Tool</th><th className="text-left font-medium">Result</th><th className="text-left font-medium">Record</th></tr></thead>
            <tbody>{data.activity.length ? data.activity.map((a) => <tr key={a.id} className="border-t"><td className="px-4 py-2 text-xs">{dateTime(a.at)}</td><td>{a.user_name}</td><td>{a.tool}</td><td>{a.ok ? "Succeeded" : "Failed"}</td><td className="text-xs text-muted-foreground">{a.entity_type ? `${a.entity_type} ${a.entity_id ?? ""}` : "—"}</td></tr>) : <tr><td className="px-4 py-3 text-muted-foreground" colSpan={5}>No MCP activity yet.</td></tr>}</tbody></table>
        </Panel>
      </div>
    )}</QueryState>
  </>);
}
