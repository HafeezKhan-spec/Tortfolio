import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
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
  const m = useMutation({ mutationFn: () => api.auth.verifyMfa(c, code), onSuccess: (s) => { setSession(s); navigate({ to: "/dashboard" }); } });
  return (
    <AuthLayout title="Two-step verification" subtitle="Enter the 6-digit code from your authenticator app.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
        <InputOTP maxLength={6} value={code} onChange={setCode}><InputOTPGroup>{[0, 1, 2, 3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} />)}</InputOTPGroup></InputOTP>
        <FieldError>{m.error ? errMsg(m.error) : undefined}</FieldError>
        <Button className="w-full" disabled={code.length !== 6 || m.isPending || !c}>Verify</Button>
        <Button type="button" variant="ghost" className="w-full" onClick={() => navigate({ to: "/login" })}>Back to sign in</Button>
      </form>
    </AuthLayout>
  );
}
