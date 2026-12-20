import { createFileRoute, Link, Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app/AppSidebar";
import { TopBar } from "@/components/app/TopBar";
import { Loading } from "@/components/app/common";
import { useSession } from "@/lib/session";
import { DisclaimerGate } from "@/components/app/DisclaimerGate";
import { Button } from "@/components/ui/button";
import { canOpen } from "@/lib/access";

// Authenticated application shell. The session comes from the server (HttpOnly cookie), so this layout renders client-side only.
export const Route = createFileRoute("/_shell")({ ssr: false, component: Shell });

function Shell() {
  const { session, loading } = useSession();
  const path = useRouterState({ select: (r) => r.location.pathname });
  if (loading) return <Loading label="Restoring session…" />;
  if (!session) return <Navigate to="/login" replace />;
  if (session.scope.orgType !== "CAMG" && !session.disclaimerAcceptedAt) return <DisclaimerGate />;
  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full">
        <AppSidebar />
        <SidebarInset className="min-w-0 bg-background">
          <TopBar />
          <main className="min-w-0 flex-1 px-8 py-7">{canOpen(session, path) ? <Outlet /> : <NoAccess home={session.linkModelId ? session.landing : "/dashboard"} />}</main>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}

function NoAccess({ home }: { home?: string }) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border bg-card p-8 text-center shadow-panel">
      <ShieldAlert className="mx-auto h-8 w-8 text-muted-foreground" />
      <h1 className="mt-3 text-lg font-semibold">You don't have access to this page</h1>
      <p className="mt-1 text-sm text-muted-foreground">Ask your Super Admin if you need it.</p>
      <Button asChild className="mt-5"><Link to={(home ?? "/dashboard") as "/dashboard"}>Go back</Link></Button>
    </div>
  );
}
