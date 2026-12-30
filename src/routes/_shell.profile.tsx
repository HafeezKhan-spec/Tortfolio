import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Field, PageHeader, Panel, errMsg, fieldErr } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { passwordProblem } from "@/lib/rules";
import { useAuthed } from "@/lib/session";
import { dateTime } from "@/lib/format";

export const Route = createFileRoute("/_shell/profile")({ head: () => ({ meta: [{ title: "My profile – Tortfolio" }, { name: "description", content: "Your Tortfolio account." }] }), component: Profile });
function Profile() {
  const { session } = useAuthed();
  const internal = session.organisation.type === "CAMG";
  const rows: [string, string][] = [["Name", session.user.name], ["Email", session.user.email], ["Organisation", `${session.organisation.name} (${session.organisation.type})`], ["Roles", session.roles.map((r) => r.name).join(", ")],
    ["Sign-in", internal ? (session.mfaRequired ? "Email and password with two-step verification" : "Email and password") : "One-click magic link"], ...(internal && session.mfaRequired ? [["MFA", session.user.mfaEnabled ? "Enabled (required for administrators)" : "Required – set up at next sign-in"] as [string, string]] : []), ["Last login", dateTime(session.user.lastLoginAt)]];
  return (<><PageHeader title="My profile" description="Account details, roles and permissions are managed by your Super Admin." />
    <Panel className="max-w-2xl"><dl className="divide-y">{rows.map(([k, v]) => <div key={k} className="grid grid-cols-3 py-2.5 text-sm"><dt className="text-muted-foreground">{k}</dt><dd className="col-span-2">{v}</dd></div>)}</dl>
      <details className="mt-4 text-xs text-muted-foreground"><summary className="cursor-pointer">Effective permissions ({session.permissions.length})</summary><div className="mt-2 flex flex-wrap gap-1">{session.permissions.map((p) => <code key={p} className="rounded bg-muted px-1.5 py-0.5">{p}</code>)}</div></details>
    </Panel>
    {internal && <McpConnection />}
    {internal && <ChangePassword email={session.user.email} />}</>);
}

function McpConnection() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["mcp-status"], queryFn: () => api.mcp.status() });
  const disconnect = useMutation({ mutationFn: () => api.mcp.disconnect(), onSuccess: () => { toast.success("Claude disconnected"); void qc.invalidateQueries({ queryKey: ["mcp-status"] }); }, onError: (e) => toast.error(errMsg(e)) });
  if (!q.data) return null;
  return (
    <div className="mt-4 max-w-2xl"><Panel title="Claude connection">
      <p className="text-sm">{q.data.mcpAccess ? "MCP Access is enabled for your account." : "MCP Access is not enabled for your account."}</p>
      {q.data.connections.length ? <ul className="mt-3 space-y-1 text-xs text-muted-foreground">{q.data.connections.map((c) => <li key={`${c.clientId}-${c.connectedAt}`}>Connected {dateTime(c.connectedAt)}{c.lastActivity ? ` · last activity ${dateTime(c.lastActivity)}` : ""}</li>)}</ul> : <p className="mt-2 text-xs text-muted-foreground">No active Claude authorisation.</p>}
      {!!q.data.connections.length && <Button className="mt-3" variant="outline" disabled={disconnect.isPending} onClick={() => disconnect.mutate()}>Disconnect Claude</Button>}
    </Panel></div>
  );
}

function ChangePassword({ email }: { email: string }) {
  const [current, setCurrent] = useState(""); const [next, setNext] = useState(""); const [confirm, setConfirm] = useState("");
  const problem = next ? passwordProblem(next, email) : null;
  const mismatch = confirm && confirm !== next ? "Passwords do not match" : null;
  const m = useMutation({ mutationFn: () => api.auth.changePassword(current, next), onSuccess: () => { toast.success("Password changed. Other sessions were signed out."); setCurrent(""); setNext(""); setConfirm(""); }, onError: (e) => toast.error(errMsg(e)) });
  return (
    <div id="password" className="mt-4 max-w-2xl scroll-mt-20"><Panel title="Change password">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (!problem && !mismatch) m.mutate(); }}>
        <Field label="Current password" error={fieldErr(m.error, "currentPassword")}><Input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
        <Field label="New password" hint="At least 8 characters with a letter and a number." error={problem ?? fieldErr(m.error, "newPassword")}><Input type="password" required autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <Field label="Confirm new password" error={mismatch ?? undefined}><Input type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
        <Button disabled={m.isPending || !current || !next || !!problem || !!mismatch || confirm !== next}>Change password</Button>
      </form>
    </Panel></div>
  );
}
