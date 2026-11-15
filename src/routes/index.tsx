import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Loading } from "@/components/app/common";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Tortfolio" }, { name: "description", content: "Tortfolio – CAMG mass tort investment planning." }, { property: "og:title", content: "Tortfolio" }, { property: "og:description", content: "CAMG mass tort investment planning." }] }),
  component: Index,
});
function Index() {
  const { session, loading } = useSession();
  if (loading) return <Loading />;
  return <Navigate to={session ? "/dashboard" : "/login"} replace />;
}
