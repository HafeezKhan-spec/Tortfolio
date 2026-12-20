import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { AuthLayout } from "@/components/app/AuthLayout";
import { Field, FieldError, errMsg, fieldErr } from "@/components/app/common";
import { PasswordField } from "@/components/app/PasswordField";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { continueLogin } from "@/lib/login-flow";
import { passwordProblem } from "@/lib/rules";
import { useSession } from "@/lib/session";

// Sign-in step for accounts with a temporary password set by the Super Admin.
export const Route = createFileRoute("/change-password")({
  validateSearch: (s: Record<string, unknown>) => ({ c: typeof s.c === "string" ? s.c : "" }),
  head: () => ({ meta: [{ title: "Choose a new password – Tortfolio" }, { name: "description", content: "Replace your temporary password." }, { property: "og:title", content: "Choose a new password – Tortfolio" }, { property: "og:description", content: "Replace your temporary password." }] }),
  component: ChangePassword,
});
function ChangePassword() {
  const { c } = Route.useSearch();
  const navigate = useNavigate();
  const { setSession } = useSession();
  const [pw, setPw] = useState(""); const [confirm, setConfirm] = useState("");
  const problem = pw ? passwordProblem(pw) : null;
  const mismatch = confirm && confirm !== pw ? "Passwords do not match" : undefined;
  const m = useMutation({ mutationFn: () => api.auth.completePasswordChange(c, pw), onSuccess: (r) => continueLogin(r, navigate as never, setSession) });
  return (
    <AuthLayout title="Choose a new password" subtitle="You signed in with a temporary password from your administrator. Choose your own password to continue.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!problem && !mismatch) m.mutate(); }}>
        <Field label="New password" hint="At least 8 characters with a letter and a number." error={problem ?? fieldErr(m.error, "newPassword")}><PasswordField value={pw} onChange={setPw} /></Field>
        <Field label="Confirm new password" error={mismatch}><PasswordField value={confirm} onChange={setConfirm} /></Field>
        <FieldError>{m.error && !fieldErr(m.error, "newPassword") ? errMsg(m.error) : undefined}</FieldError>
        <Button className="w-full" disabled={!c || !pw || !!problem || confirm !== pw || m.isPending}>Save password and continue</Button>
        <Button type="button" variant="ghost" className="w-full" onClick={() => navigate({ to: "/login" })}>Back to sign in</Button>
      </form>
    </AuthLayout>
  );
}
