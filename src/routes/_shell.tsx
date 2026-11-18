import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app/AppSidebar";
import { TopBar } from "@/components/app/TopBar";
import { Loading } from "@/components/app/common";
import { useSession } from "@/lib/session";
import { DisclaimerGate } from "@/components/app/DisclaimerGate";

// Authenticated application shell. Session lives in the browser, so this layout renders client-side only.
export const Route = createFileRoute("/_shell")({ ssr: false, component: Shell });

function Shell() {
  const { session, loading } = useSession();
  if (loading) return <Loading label="Restoring session…" />;
  if (!session) return <Navigate to="/login" replace />;
  if (session.scope.orgType !== "CAMG" && !session.disclaimerAcceptedAt) return <DisclaimerGate />;
  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full">
        <AppSidebar />
        <SidebarInset className="min-w-0 bg-background">
          <TopBar />
          <main className="min-w-0 flex-1 px-8 py-7"><Outlet /></main>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
