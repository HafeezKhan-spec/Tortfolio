import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, Panel } from "@/components/app/common";
import { useAuthed } from "@/lib/session";
import { dateTime } from "@/lib/format";

export const Route = createFileRoute("/_shell/profile")({ head: () => ({ meta: [{ title: "My profile – Tortfolio" }, { name: "description", content: "Your Tortfolio account." }] }), component: Profile });
function Profile() {
  const { session } = useAuthed();
  const rows: [string, string][] = [["Name", session.user.name], ["Email", session.user.email], ["Organisation", `${session.organisation.name} (${session.organisation.type})`], ["Roles", session.roles.map((r) => r.name).join(", ")], ["MFA", session.mfaRequired ? "Required" : session.user.mfaEnabled ? "Enabled" : "Optional – not enabled"], ["Last login", dateTime(session.user.lastLoginAt)]];
  return (<><PageHeader title="My profile" description="Account details are managed by your administrator." />
    <Panel className="max-w-2xl"><dl className="divide-y">{rows.map(([k, v]) => <div key={k} className="grid grid-cols-3 py-2.5 text-sm"><dt className="text-muted-foreground">{k}</dt><dd className="col-span-2">{v}</dd></div>)}</dl>
      <details className="mt-4 text-xs text-muted-foreground"><summary className="cursor-pointer">Effective permissions ({session.permissions.length})</summary><div className="mt-2 flex flex-wrap gap-1">{session.permissions.map((p) => <code key={p} className="rounded bg-muted px-1.5 py-0.5">{p}</code>)}</div></details>
    </Panel></>);
}
