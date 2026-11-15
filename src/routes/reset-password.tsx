import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { AuthLayout } from "@/components/app/AuthLayout";
import { Field, fieldErr, errMsg } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

export const Route = createFileRoute("/reset-password")({
  validateSearch: (s: Record<string, unknown>) => ({ token: typeof s.token === "string" ? s.token : "" }),
  head: () => ({ meta: [{ title: "Choose a new password – Tortfolio" }, { name: "description", content: "Set a new Tortfolio password." }, { property: "og:title", content: "New password – Tortfolio" }, { property: "og:description", content: "Set a new Tortfolio password." }] }),
  component: Reset,
});
function Reset() {
  const { token } = Route.useSearch();
  const [pw, setPw] = useState(""); const [pw2, setPw2] = useState("");
  const m = useMutation({ mutationFn: () => api.auth.resetPassword(token, pw) });
  return (
    <AuthLayout title="Choose a new password">
      {m.isSuccess ? <div className="space-y-4"><p className="text-sm">Your password has been updated.</p><Button asChild className="w-full"><Link to="/login">Sign in</Link></Button></div> : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (pw === pw2) m.mutate(); }}>
          <Field label="New password" error={fieldErr(m.error, "password") ?? (m.error && !fieldErr(m.error, "password") ? errMsg(m.error) : undefined)}><Input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label="Confirm password" error={pw2 && pw !== pw2 ? "Passwords don't match" : undefined}><Input type="password" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
          <Button className="w-full" disabled={m.isPending || pw !== pw2}>Update password</Button>
        </form>
      )}
    </AuthLayout>
  );
}
