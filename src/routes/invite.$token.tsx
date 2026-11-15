import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AuthLayout } from "@/components/app/AuthLayout";
import { ErrorState, Field, Loading, fieldErr } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/invite/$token")({
  head: () => ({ meta: [{ title: "Accept invitation – Tortfolio" }, { name: "description", content: "Complete your Tortfolio account setup." }, { property: "og:title", content: "Accept invitation – Tortfolio" }, { property: "og:description", content: "Complete your Tortfolio account setup." }] }),
  component: Invite,
});
function Invite() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const { setSession } = useSession();
  const inv = useQuery({ queryKey: ["invite", token], queryFn: () => api.auth.getInvitation(token), retry: false });
  const [name, setName] = useState(""); const [pw, setPw] = useState("");
  const m = useMutation({ mutationFn: () => api.auth.acceptInvitation(token, { name, password: pw }), onSuccess: (s) => { setSession(s); navigate({ to: "/dashboard" }); } });
  return (
    <AuthLayout title="Accept your invitation" subtitle={inv.data ? `You've been invited to ${inv.data.orgName} as ${inv.data.roleNames.join(", ")}.` : undefined}>
      {inv.isLoading ? <Loading /> : inv.error ? <ErrorState error={inv.error} /> : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          <Field label="Email"><Input value={inv.data!.email} disabled /></Field>
          <Field label="Full name"><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Password" hint="At least 8 characters." error={fieldErr(m.error, "password")}><Input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Button className="w-full" disabled={m.isPending}>Create account</Button>
        </form>
      )}
    </AuthLayout>
  );
}
