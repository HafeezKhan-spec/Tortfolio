import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthLayout } from "@/components/app/AuthLayout";
import { FieldError, errMsg } from "@/components/app/common";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/oauth/consent")({
  validateSearch: (s: Record<string, unknown>) => ({
    client_id: typeof s.client_id === "string" ? s.client_id : "",
    redirect_uri: typeof s.redirect_uri === "string" ? s.redirect_uri : "",
    state: typeof s.state === "string" ? s.state : "",
    code_challenge: typeof s.code_challenge === "string" ? s.code_challenge : "",
    code_challenge_method: typeof s.code_challenge_method === "string" ? s.code_challenge_method : "",
    resource: typeof s.resource === "string" ? s.resource : "",
    scope: typeof s.scope === "string" ? s.scope : "",
  }),
  head: () => ({ meta: [{ title: "Authorise Claude – Tortfolio" }, { name: "description", content: "Authorise Claude to connect to Tortfolio." }] }),
  component: Consent,
});

function Consent() {
  const search = Route.useSearch();
  const next = useMemo(() => `/oauth/consent?${new URLSearchParams(search as Record<string, string>).toString()}`, [search]);
  const [session, setSession] = useState<{ signedIn: boolean; name?: string; email?: string; mcpAccess?: boolean; internal?: boolean; mfaRequired?: boolean; authMethod?: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const redirectHost = (() => { try { return new URL(search.redirect_uri).hostname; } catch { return search.redirect_uri; } })();

  useEffect(() => {
    void fetch("/oauth/session", { credentials: "same-origin" }).then(async (r) => {
      const data = await r.json();
      if (r.status === 401 || !data.signedIn) { window.location.assign(`/login?next=${encodeURIComponent(next)}`); return; }
      setSession(data);
    }).catch((e) => setError(errMsg(e)));
  }, [next]);

  const decide = async (approve: boolean) => {
    setBusy(true); setError("");
    try {
      const res = await fetch("/oauth/authorize", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-Requested-With": "tortfolio" },
        body: JSON.stringify({ ...search, approve }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Authorisation failed");
      window.location.assign(data.redirect);
    } catch (e) { setError(errMsg(e)); setBusy(false); }
  };

  if (!session) return <AuthLayout title="Authorise Claude" subtitle="Checking your Tortfolio session…">{error && <FieldError>{error}</FieldError>}</AuthLayout>;
  const blocked = !session.internal ? "MCP Access is limited to CAMG staff in this release." : !session.mcpAccess ? "MCP Access is not enabled for this account. Ask a Super Admin to turn it on." : session.mfaRequired && session.authMethod !== "PASSWORD_MFA" ? "Complete MFA before authorising Claude." : "";
  return (
    <AuthLayout title="Authorise Claude" subtitle="Claude is asking to connect to Tortfolio as you. Review the request, then approve or deny it.">
      <div className="space-y-4 text-sm">
        <p>Signed in as <span className="font-medium">{session.name}</span> ({session.email}).</p>
        <p>After approval, Claude will return to <span className="font-medium">{redirectHost}</span>.</p>
        <p className="text-muted-foreground">Claude can only do what your Tortfolio account is already allowed to do. Data-changing actions still need a separate confirmation in Tortfolio.</p>
        {blocked && <FieldError>{blocked}</FieldError>}
        {error && <FieldError>{error}</FieldError>}
        <div className="flex gap-2">
          <Button className="flex-1" disabled={busy || !!blocked} onClick={() => decide(true)}>Approve connection</Button>
          <Button className="flex-1" variant="outline" disabled={busy} onClick={() => decide(false)}>Deny</Button>
        </div>
      </div>
    </AuthLayout>
  );
}
