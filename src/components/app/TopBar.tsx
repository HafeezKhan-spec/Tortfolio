import { useEffect, useState } from "react";
import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BookOpen, Building2, ChevronDown, LineChart, LogOut, Search, UserCog } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { api, USE_MOCKS } from "@/lib/api";
import { useAuthed } from "@/lib/session";
import { ago } from "@/lib/format";
import { cn } from "@/lib/utils";

const LABELS: Record<string, string> = { dashboard: "Dashboard", models: "Models", library: "Tort Library", firms: "Handling Law Firms", comments: "Comments", ai: "AI Assistant", admin: "Admin", audit: "Audit Log",
  new: "New", versions: "Versions", compare: "Compare", review: "Review & Publish", reallocate: "Reallocation", profiles: "Profile", stages: "Stage Timings", intermediaries: "Intermediaries",
  users: "Users", roles: "Roles", permissions: "Permission Matrix", settings: "System Settings", published: "Published Model", profile: "My Profile" };

function Breadcrumbs() {
  const path = useRouterState({ select: (r) => r.location.pathname });
  const parts = path.split("/").filter(Boolean);
  return (
    <nav className="flex min-w-0 items-center gap-1.5 text-sm">
      {parts.map((p, i) => {
        const href = "/" + parts.slice(0, i + 1).join("/");
        const label = LABELS[p] ?? (/\d/.test(p) || p.length > 14 ? "Detail" : p.replace(/_/g, " "));
        const last = i === parts.length - 1;
        return <span key={href} className="flex items-center gap-1.5 truncate">{i > 0 && <span className="text-muted-foreground/40">›</span>}{last ? <span className="font-semibold text-foreground">{label}</span> : <a href={href} className="text-muted-foreground hover:text-foreground">{label}</a>}</span>;
      })}
    </nav>
  );
}

function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const router = useRouter();
  useEffect(() => { const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === "k") { e.preventDefault(); setOpen((o) => !o); } }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, []);
  const res = useQuery({ queryKey: ["search", q], queryFn: () => api.search.query(q), enabled: q.trim().length > 1 });
  const icon = { MODEL: LineChart, TORT: BookOpen, FIRM: Building2 };
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex h-9 w-72 items-center gap-2 rounded-lg border bg-muted/60 px-3 text-sm text-muted-foreground transition-colors hover:border-primary/60 hover:bg-card">
        <Search className="h-4 w-4" />Search models, torts, firms<kbd className="ml-auto rounded border bg-card px-1.5 py-0.5 font-mono text-[10px] shadow-sm">⌘K</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Search models, torts and handling firms…" value={q} onValueChange={setQ} />
        <CommandList>
          <CommandEmpty>{q.trim().length < 2 ? "Type at least 2 characters." : res.isLoading ? "Searching…" : "No results you have access to."}</CommandEmpty>
          {(["MODEL", "TORT", "FIRM"] as const).map((k) => { const items = res.data?.filter((r) => r.kind === k) ?? []; if (!items.length) return null; const I = icon[k];
            return <CommandGroup key={k} heading={{ MODEL: "Models", TORT: "Torts", FIRM: "Handling law firms" }[k]}>{items.map((r) => <CommandItem key={r.id} value={`${q} ${r.title} ${r.id}`} onSelect={() => { setOpen(false); router.history.push(r.to); }}><I className="mr-2 h-4 w-4" /><div><div>{r.title}</div><div className="text-xs text-muted-foreground">{r.subtitle}</div></div></CommandItem>)}</CommandGroup>; })}
        </CommandList>
      </CommandDialog>
    </>
  );
}

function Notifications() {
  const qc = useQueryClient();
  const router = useRouter();
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => api.notifications.list(), refetchInterval: 30_000 });
  const read = useMutation({ mutationFn: (id: string) => api.notifications.markRead(id), onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }) });
  const all = useMutation({ mutationFn: () => api.notifications.markAllRead(), onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }) });
  const unread = q.data?.filter((n) => !n.read).length ?? 0;
  return (
    <Popover>
      <PopoverTrigger asChild><Button variant="ghost" size="icon" className="relative" aria-label="Notifications"><Bell className="h-4 w-4" />{unread > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">{unread}</span>}</Button></PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="flex items-center justify-between border-b px-4 py-2.5"><span className="text-sm font-semibold">Notifications</span><Button variant="link" size="sm" className="h-auto p-0" disabled={!unread} onClick={() => all.mutate()}>Mark all read</Button></div>
        <div className="max-h-96 overflow-y-auto">
          {!q.data?.length && <div className="px-4 py-8 text-center text-sm text-muted-foreground">You're all caught up.</div>}
          {q.data?.map((n) => (
            <button key={n.id} onClick={() => { read.mutate(n.id); if (n.link) router.history.push(n.link); }} className={cn("flex w-full gap-3 border-b px-4 py-3 text-left last:border-0 hover:bg-muted", !n.read && "bg-accent/40")}>
              <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-teal")} />
              <span className="min-w-0"><span className="block text-sm font-medium">{n.title}</span><span className="block text-xs text-muted-foreground">{n.body}</span><span className="mt-1 block text-[11px] text-muted-foreground">{ago(n.createdAt)}</span></span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const DEV_USERS = [["u_admin", "Super Admin"], ["u_builder", "CAMG Model Builder"], ["u_approver", "CAMG Approver"], ["u_viewer", "Internal Viewer"], ["u_funder", "Funder Admin"], ["u_firm", "Firm Admin"], ["u_firm2", "Firm User (no published models)"]] as const;

export function TopBar() {
  const { session, signOut, setSession } = useAuthed();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const initials = session.user.name.split(" ").map((p) => p[0]).join("");
  const switchTo = async (id: string) => { const s = await api.auth.devSignInAs!(id); qc.clear(); setSession(s); navigate({ to: "/dashboard" }); };
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-card/80 px-4 shadow-[0_1px_0_0_var(--border)] backdrop-blur-xl">
      <SidebarTrigger />
      <div className="min-w-0 flex-1"><Breadcrumbs /></div>
      <GlobalSearch />
      <Notifications />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center gap-2 rounded-full border bg-card py-1 pl-1 pr-2 shadow-sm hover:bg-muted">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-sidebar text-xs font-semibold text-sidebar-primary ring-2 ring-primary/40">{initials}</span>
            <span className="hidden text-left leading-tight lg:block"><span className="block text-sm font-medium">{session.user.name}</span><span className="block text-[11px] text-muted-foreground">{session.organisation.name} · {session.roles.map((r) => r.name).join(", ")}</span></span>
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel><div className="text-sm">{session.user.name}</div><div className="text-xs font-normal text-muted-foreground">{session.user.email}</div></DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => navigate({ to: "/profile" })}><UserCog className="mr-2 h-4 w-4" />Profile</DropdownMenuItem>
          {USE_MOCKS && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Preview as role (dev)</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>{DEV_USERS.map(([id, label]) => <DropdownMenuItem key={id} onSelect={() => switchTo(id)} className={cn(session.user.id === id && "font-semibold")}>{label}</DropdownMenuItem>)}</DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={async () => { await qc.cancelQueries(); qc.clear(); await signOut(); navigate({ to: "/login", replace: true }); }}><LogOut className="mr-2 h-4 w-4" />Log out</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
