import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { AuthLayout } from "@/components/app/AuthLayout";
import { Field } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({ meta: [{ title: "Forgot password – Tortfolio" }, { name: "description", content: "Reset your Tortfolio password." }, { property: "og:title", content: "Forgot password – Tortfolio" }, { property: "og:description", content: "Reset your Tortfolio password." }] }),
  component: Forgot,
});
function Forgot() {
  const [email, setEmail] = useState("");
  const m = useMutation({ mutationFn: () => api.auth.forgotPassword(email) });
  return (
    <AuthLayout title="Reset password" subtitle="We'll email you a link to choose a new password.">
      {m.isSuccess ? <p className="rounded-md border bg-accent/40 p-3 text-sm">If an account exists for {email}, a reset link has been sent.</p> : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
          <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Button className="w-full" disabled={m.isPending}>Send reset link</Button>
        </form>
      )}
      <Link to="/login" className="mt-6 block text-center text-sm text-teal hover:underline">Back to sign in</Link>
    </AuthLayout>
  );
}
