import { Link, useRouterState } from "@tanstack/react-router";
import { Bot, BookOpen, Building2, FileClock, LayoutDashboard, LineChart, MessageSquare, ShieldCheck } from "lucide-react";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { useAuthed } from "@/lib/session";
import camgLogo from "@/assets/camg_logo.jpg.asset.json";
import { BrandIcon, BrandMark } from "@/components/app/BrandMark";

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
  // External users get a focused portfolio navigation; internal workspace tabs are CAMG-only.
  const external = session.scope.orgType !== "CAMG";
  const items = external ? [session.linkModelId && session.landing ? { title: "Published model", url: session.landing, icon: LineChart, perm: null } : { title: "My portfolio", url: "/dashboard", icon: LayoutDashboard, perm: null }] : MAIN;
  const active = (u: string) => path === u || path.startsWith(u + "/");
  // Administration is CAMG-only; user, role and permission management belongs to the Super Admin alone.
  const adminUrl = external ? null : can("org:manage") ? "/admin" : session.isSuperAdmin ? "/admin/users" : can("settings:manage") ? "/admin/settings" : null;
  const admin = [
    ...(adminUrl ? [{ title: "Admin", url: adminUrl, icon: ShieldCheck }] : []),
    ...(!external && can("audit:read") ? [{ title: "Audit Log", url: "/audit", icon: FileClock }] : []),
  ];
  return (
    <Sidebar collapsible="icon" className="sidebar-hex">
      <SidebarHeader className="border-b border-sidebar-border">
        {state === "expanded" ? <BrandMark size="sm" className="px-1 py-2 text-sidebar-accent-foreground" /> : <BrandIcon className="mx-auto my-1 h-8 w-8" />}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="text-[10px] font-semibold uppercase tracking-[0.16em] text-sidebar-foreground/50">{external ? "Portfolio" : "Workspace"}</SidebarGroupLabel>
          <SidebarGroupContent><SidebarMenu>
            {items.filter((i) => !i.perm || can(i.perm)).map((i) => (
              <SidebarMenuItem key={i.url}><SidebarMenuButton asChild isActive={active(i.url)} tooltip={i.title} className="nav-item ml-1"><Link to={i.url}><i.icon /><span>{i.title}</span></Link></SidebarMenuButton></SidebarMenuItem>
            ))}
          </SidebarMenu></SidebarGroupContent>
        </SidebarGroup>
        {admin.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-[10px] font-semibold uppercase tracking-[0.16em] text-sidebar-foreground/50">Administration</SidebarGroupLabel>
            <SidebarGroupContent><SidebarMenu>
              {admin.map((i) => <SidebarMenuItem key={i.url}><SidebarMenuButton asChild isActive={active(i.url)} tooltip={i.title} className="nav-item ml-1"><Link to={i.url}><i.icon /><span>{i.title}</span></Link></SidebarMenuButton></SidebarMenuItem>)}
            </SidebarMenu></SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>
      {state === "expanded" && <SidebarFooter className="border-t border-sidebar-border px-3 py-3"><div className="flex items-center justify-between gap-2"><span className="rounded bg-sidebar-accent-foreground px-1.5 py-1"><img src={camgLogo.url} alt="CAMG" className="h-5 w-auto" /></span><span className="text-[10px] uppercase tracking-wider text-sidebar-foreground/50">{session.organisation.name} · Phase 1</span></div></SidebarFooter>}
    </Sidebar>
  );
}
