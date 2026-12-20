import { createFileRoute, Link } from "@tanstack/react-router";
import { AuthLayout } from "@/components/app/AuthLayout";
import { Button } from "@/components/ui/button";

// Invitation links were retired: the Super Admin now creates every account. Old links land here.
export const Route = createFileRoute("/invite/$token")({
  head: () => ({ meta: [{ title: "Invitation – Tortfolio" }, { name: "description", content: "Tortfolio accounts are created by your administrator." }, { property: "og:title", content: "Invitation – Tortfolio" }, { property: "og:description", content: "Tortfolio accounts are created by your administrator." }] }),
  component: Invite,
});
function Invite() {
  return (
    <AuthLayout title="Invitation links are no longer used" subtitle="Your CAMG administrator creates your account and gives you your sign-in details.">
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">CAMG staff sign in with the email and password they were given. Funders and law firms sign in with a one-click link sent to their registered email.</p>
        <Button asChild className="w-full"><Link to="/login">Go to sign in</Link></Button>
      </div>
    </AuthLayout>
  );
}
