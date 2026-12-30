import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AuthLayout } from "@/components/app/AuthLayout";
import { FieldError, errMsg } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/mfa")({
  validateSearch: (s: Record<string, unknown>) => ({ c: typeof s.c === "string" ? s.c : "" }),
  head: () => ({ meta: [{ title: "Verify – Tortfolio" }, { name: "description", content: "Multi-factor verification." }, { property: "og:title", content: "Verify – Tortfolio" }, { property: "og:description", content: "Multi-factor verification." }] }),
  component: Mfa,
});
function Mfa() {
  const { c } = Route.useSearch();
  const navigate = useNavigate();
  const { setSession } = useSession();
  const [code, setCode] = useState("");
  // First sign-in: the server hands out a new authenticator secret to enrol before the first code is accepted.
  const setup = useQuery({ queryKey: ["mfa-setup", c], queryFn: () => api.auth.mfaSetup(c), enabled: !!c, retry: false, staleTime: Infinity });
  const enroll = setup.data?.enroll;
  const m = useMutation({ mutationFn: () => api.auth.verifyMfa(c, code), onSuccess: (s) => { setSession(s); const next = sessionStorage.getItem("tf_login_next"); if (next && (next.startsWith("/oauth/") || next.startsWith("/mcp/confirm/"))) { sessionStorage.removeItem("tf_login_next"); window.location.assign(next); return; } navigate({ to: "/dashboard" }); } });
  return (
    <AuthLayout title={enroll ? "Set up two-step verification" : "Two-step verification"} subtitle={enroll ? "Scan this QR code with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…), then enter the 6-digit code it shows." : "Enter the 6-digit code from your authenticator app."}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        {enroll && (
          <div className="space-y-2 rounded-md border bg-muted/40 p-3">
            {setup.data?.qrDataUrl && <img src={setup.data.qrDataUrl} alt="Authenticator QR code" className="mx-auto h-44 w-44 rounded bg-white p-2" />}
            <div className="text-center text-xs text-muted-foreground">Can't scan? Enter this key manually:</div>
            <code className="block break-all text-center font-mono text-xs tracking-wider">{setup.data?.secret?.replace(/(.{4})/g, "$1 ").trim()}</code>
          </div>
        )}
        {setup.error && <FieldError>{errMsg(setup.error)}</FieldError>}
        <InputOTP maxLength={6} value={code} onChange={setCode}><InputOTPGroup>{[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} />)}</InputOTPGroup></InputOTP>
        <FieldError>{m.error ? errMsg(m.error) : undefined}</FieldError>
        <Button className="w-full" disabled={code.length !== 6 || m.isPending || !c}>Verify</Button>
        <Button type="button" variant="ghost" className="w-full" onClick={() => navigate({ to: "/login" })}>Back to sign in</Button>
      </form>
    </AuthLayout>
  );
}
