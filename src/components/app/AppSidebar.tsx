import { Link, useRouterState } from "@tanstack/react-router";
import { Bot, BookOpen, Building2, FileClock, LayoutDashboard, LineChart, MessageSquare, ShieldCheck } from "lucide-react";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { useAuthed } from "@/lib/session";
import camgLogo from "@/assets/camg_logo.jpg.asset.json";
import camgMark from "@/assets/camg_mark.png.asset.json";

const MAIN = [
  { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard, perm: null },
  { title: "Models", url: "/models", icon: LineChart, perm: "model:read" },
  { title: "Tort Library", url: "/library", icon: BookOpen, perm: "tort:read" },
  { title: "Handling Law Firms", url: "/firms", icon: Building2, perm: "firm:read" },
  { title: "Comments", url: "/comments", icon: MessageSquare, perm: "comment:read" },
  { title: "AI Assistant", url: "/ai", icon: Bot, perm: "ai:use" },
] as const;

export function AppSidebar() {
  const { can, session } = useAuthed();
  const { state } = useSidebar();
  const path = useRouterState({ select: (r) => r.location.pathname });
  const active = (u: string) => path === u || path.startsWith(u + "/");
  const isAdmin = can("org:manage") || can("role:manage") || can("settings:manage");
  const orgUsers = !isAdmin && can("user:manage_org");
  const admin = [
    ...(isAdmin ? [{ title: "Admin", url: "/admin", icon: ShieldCheck }] : orgUsers ? [{ title: "Users", url: "/admin/users", icon: ShieldCheck }] : []),
    ...(can("audit:read") ? [{ title: "Audit Log", url: "/audit", icon: FileClock }] : []),
  ];
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        {state === "expanded" ? (
          <div className="px-1 py-1.5">
            <div className="rounded-md bg-card px-2 py-1.5"><img src={camgLogo.url} alt="Consumer Attorney Marketing Group" className="h-8 w-auto" /></div>
            <div className="mt-2 font-display text-sm font-semibold text-sidebar-accent-foreground">Tortfolio <span className="font-normal text-sidebar-foreground/70">by CAMG</span></div>
          </div>
        ) : (
          <img src={camgMark.url} alt="CAMG" className="mx-auto h-8 w-8 object-contain" />
        )}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <SidebarGroupContent><SidebarMenu>
            {MAIN.filter((i) => !i.perm || can(i.perm)).map((i) => (
              <SidebarMenuItem key={i.url}><SidebarMenuButton asChild isActive={active(i.url)} tooltip={i.title}><Link to={i.url}><i.icon /><span>{i.title}</span></Link></SidebarMenuButton></SidebarMenuItem>
            ))}
          </SidebarMenu></SidebarGroupContent>
        </SidebarGroup>
        {admin.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel>Administration</SidebarGroupLabel>
            <SidebarGroupContent><SidebarMenu>
              {admin.map((i) => <SidebarMenuItem key={i.url}><SidebarMenuButton asChild isActive={active(i.url)} tooltip={i.title}><Link to={i.url}><i.icon /><span>{i.title}</span></Link></SidebarMenuButton></SidebarMenuItem>)}
            </SidebarMenu></SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>
      {state === "expanded" && <SidebarFooter className="border-t border-sidebar-border px-3 py-2 text-[11px] text-sidebar-foreground/60">{session.organisation.name} · Phase 1</SidebarFooter>}
    </Sidebar>
  );
}
