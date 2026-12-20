import { useEffect, useRef } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { AuthLayout } from "@/components/app/AuthLayout";
import { errMsg } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/magic")({
  validateSearch: (s: Record<string, unknown>): { token: string; to?: string } => ({ token: typeof s.token === "string" ? s.token : "", to: typeof s.to === "string" && /^\/(?![/\\])/.test(s.to) ? s.to : undefined }),
  head: () => ({ meta: [{ title: "Signing you in – Tortfolio" }, { name: "description", content: "Secure one-click sign-in to your Tortfolio portfolio." }, { property: "og:title", content: "Signing you in – Tortfolio" }, { property: "og:description", content: "Secure one-click sign-in to your Tortfolio portfolio." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Magic,
});

function Magic() {
  const { token, to } = Route.useSearch();
  const navigate = useNavigate();
  const { setSession } = useSession();
  const started = useRef(false);
  const m = useMutation({ mutationFn: () => api.auth.verifyMagicLink(token), onSuccess: (s) => { setSession(s); navigate({ to: ((s.linkModelId ? s.landing : to ?? s.landing) ?? "/dashboard") as "/dashboard", replace: true }); } });
  useEffect(() => { if (token && !started.current) { started.current = true; m.mutate(); } }, [token, m]);
  return (
    <AuthLayout title={m.isError || !token ? "Link not valid" : "Signing you in"} subtitle={m.isError || !token ? "This sign-in link is invalid, revoked or has expired." : "Verifying your secure link…"}>
      {m.isError || !token ? (
        <div className="space-y-3"><p className="text-sm text-muted-foreground">{token ? errMsg(m.error) : "No sign-in token was provided."}</p><Button asChild className="w-full"><Link to="/login">Request a new link</Link></Button></div>
      ) : <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}
    </AuthLayout>
  );
}
