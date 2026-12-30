import { Link, useRouterState } from "@tanstack/react-router";
import { useAuthed } from "@/lib/session";
import { cn } from "@/lib/utils";

export function AdminNav() {
  const { can, session } = useAuthed(); const path = useRouterState({ select: (r) => r.location.pathname });
  const sa = !!session.isSuperAdmin;
  const items = [["/admin", "Organisations", can("org:manage")], ["/admin/users", "Users", sa], ["/admin/roles", "Roles", sa], ["/admin/permissions", "Permission matrix", sa], ["/admin/mcp", "MCP access", sa], ["/admin/settings", "System settings", can("settings:manage")]] as const;
  return <nav className="mb-6 flex gap-1 border-b">{items.filter(([, , ok]) => ok).map(([to, l]) => <Link key={to} to={to} className={cn("-mb-px border-b-2 px-3 py-2 text-sm", path === to ? "border-teal font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{l}</Link>)}</nav>;
}
