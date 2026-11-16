import { Link, useRouterState } from "@tanstack/react-router";
import { useAuthed } from "@/lib/session";
import { cn } from "@/lib/utils";

export function AdminNav() {
  const { can } = useAuthed(); const path = useRouterState({ select: (r) => r.location.pathname });
  const items = [["/admin", "Organisations", "org:manage"], ["/admin/users", "Users", null], ["/admin/roles", "Roles", "role:manage"], ["/admin/permissions", "Permission matrix", "role:manage"], ["/admin/settings", "System settings", "settings:manage"]] as const;
  return <nav className="mb-6 flex gap-1 border-b">{items.filter(([, , p]) => !p || can(p)).map(([to, l]) => <Link key={to} to={to} className={cn("-mb-px border-b-2 px-3 py-2 text-sm", path === to ? "border-teal font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{l}</Link>)}</nav>;
}
