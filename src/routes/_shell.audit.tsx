import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Empty, NativeSelect, PageHeader, Panel, QueryState, errMsg } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { dateTime, download } from "@/lib/format";

export const Route = createFileRoute("/_shell/audit")({ head: () => ({ meta: [{ title: "Audit log – Tortfolio" }, { name: "description", content: "Read-only audit trail." }] }), component: Audit });
const J = ({ v }: { v?: Record<string, unknown> }) => v ? <code className="block max-w-xs whitespace-pre-wrap break-all text-[11px]">{Object.entries(v).map(([k, x]) => `${k}: ${JSON.stringify(x)}`).join("\n")}</code> : <span className="text-muted-foreground">—</span>;
function Audit() {
  const [f, setF] = useState({ user: "", entityType: "", action: "", from: "", to: "" });
  const q = useQuery({ queryKey: ["audit", f], queryFn: () => api.audit.list(f) });
  const all = useQuery({ queryKey: ["audit", "facets"], queryFn: () => api.audit.list() });
  const exp = async () => { try { download(await api.exports.auditCsv(f), "audit-log.csv"); } catch (e) { toast.error(errMsg(e)); } };
  return (<>
    <PageHeader title="Audit log" description="Read-only record of every change." actions={<Button variant="outline" onClick={exp}><Download className="mr-1.5 h-4 w-4" />Export CSV</Button>} />
    <Panel bodyClassName="p-0">
      <div className="flex flex-wrap gap-2 border-b p-3">
        <Input placeholder="User" className="h-9 w-40" value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })} />
        <NativeSelect className="w-44" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })}><option value="">All actions</option>{[...new Set(all.data?.map((a) => a.action))].map((a) => <option key={a}>{a}</option>)}</NativeSelect>
        <NativeSelect className="w-44" value={f.entityType} onChange={(e) => setF({ ...f, entityType: e.target.value })}><option value="">All entities</option>{[...new Set(all.data?.map((a) => a.entityType))].map((a) => <option key={a}>{a}</option>)}</NativeSelect>
        <Input type="date" className="h-9 w-40" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="From" /><Input type="date" className="h-9 w-40" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="To" />
      </div>
      <QueryState q={q} empty={(d) => !d.length && <Empty title="No audit entries" />}>{(rows) => (
        <table className="w-full text-sm"><thead className="bg-muted/60 text-xs text-muted-foreground"><tr>{["Date/time", "User", "Action", "Entity", "Entity ID", "Before", "After"].map((h) => <th key={h} className="px-3 py-2 text-left font-medium">{h}</th>)}</tr></thead>
          <tbody>{rows.map((a) => <tr key={a.id} className="border-t align-top"><td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{dateTime(a.at)}</td><td className="px-3">{a.user}</td><td className="px-3 font-medium">{a.action}</td><td className="px-3">{a.entityType}</td><td className="px-3"><code className="text-xs">{a.entityId}</code></td><td className="px-3"><J v={a.before} /></td><td className="px-3"><J v={a.after} /></td></tr>)}</tbody></table>
      )}</QueryState>
    </Panel>
  </>);
}
