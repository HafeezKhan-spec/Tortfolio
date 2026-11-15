import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { AuthLayout } from "@/components/app/AuthLayout";
import { Field, errMsg } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, USE_MOCKS } from "@/lib/api";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Sign in – Tortfolio" }, { name: "description", content: "Sign in to Tortfolio." }, { property: "og:title", content: "Sign in – Tortfolio" }, { property: "og:description", content: "Sign in to Tortfolio." }] }),
  component: Login,
});

function Login() {
  const navigate = useNavigate();
  const { setSession } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const login = useMutation({
    mutationFn: () => api.auth.login(email, password),
    onSuccess: (r) => { if (r.mfaChallengeId) navigate({ to: "/mfa", search: { c: r.mfaChallengeId } }); else if (r.session) { setSession(r.session); navigate({ to: "/dashboard" }); } },
    onError: (e) => toast.error(errMsg(e)),
  });
  const magic = useMutation({ mutationFn: () => api.auth.requestMagicLink(email), onSuccess: () => setSent(true), onError: (e) => toast.error(errMsg(e)) });
  return (
    <AuthLayout title="Sign in" subtitle="Use the email address your invitation was sent to.">
      <Tabs defaultValue="password">
        <TabsList className="grid w-full grid-cols-2"><TabsTrigger value="password">Password</TabsTrigger><TabsTrigger value="magic">Magic link</TabsTrigger></TabsList>
        <TabsContent value="password">
          <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); login.mutate(); }}>
            <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></Field>
            <Field label={<span className="flex justify-between">Password<Link to="/forgot-password" className="font-normal text-teal hover:underline">Forgot password?</Link></span>}><Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
            <Button className="w-full" disabled={login.isPending}>{login.isPending ? "Signing in…" : "Sign in"}</Button>
          </form>
        </TabsContent>
        <TabsContent value="magic">
          {sent ? <p className="mt-4 rounded-md border bg-accent/40 p-3 text-sm">If an account exists for {email}, a sign-in link is on its way.</p> : (
            <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); magic.mutate(); }}>
              <Field label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <Button className="w-full" variant="secondary" disabled={magic.isPending}>Email me a sign-in link</Button>
            </form>
          )}
        </TabsContent>
      </Tabs>
      {USE_MOCKS && (
        <div className="mt-8 rounded-md border border-dashed p-3 text-xs text-muted-foreground">
          <div className="mb-1 font-medium text-foreground">Mock mode – demo accounts (any password)</div>
          {["dana@camg.example (Super Admin)", "marcus@camg.example (Builder)", "priya@camg.example (Approver)", "elena@northbridge.example (Funder)", "grace@mercervale.example (Firm)"].map((a) => (
            <button key={a} type="button" className="block hover:text-foreground" onClick={() => { setEmail(a.split(" ")[0]); setPassword("demo-password"); }}>{a}</button>
          ))}
          <div className="mt-1">CAMG accounts ask for MFA: enter any 6 digits.</div>
        </div>
      )}
    </AuthLayout>
  );
}
