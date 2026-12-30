import { useState } from "react";
import { ArrowRight, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { AuthLayout } from "@/components/app/AuthLayout";
import { Field, errMsg } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/api";
import { continueLogin } from "@/lib/login-flow";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/login")({
  validateSearch: (s: Record<string, unknown>): { next?: string } => (typeof s.next === "string" && s.next ? { next: s.next } : {}),
  head: () => ({ meta: [{ title: "Sign in – Tortfolio" }, { name: "description", content: "Sign in to Tortfolio." }, { property: "og:title", content: "Sign in – Tortfolio" }, { property: "og:description", content: "Sign in to Tortfolio." }] }),
  component: Login,
});

function Login() {
  const navigate = useNavigate();
  const { setSession } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const [show, setShow] = useState(false);
  const [tab, setTab] = useState("password");
  const iconInput = "h-11 bg-muted pl-10";
  const login = useMutation({
    mutationFn: () => api.auth.login(email, password),
    onSuccess: (r) => continueLogin(r, navigate as never, setSession),
    onError: (e) => toast.error(errMsg(e)),
  });
  const magic = useMutation({ mutationFn: () => api.auth.requestMagicLink(email), onSuccess: () => setSent(true), onError: (e) => toast.error(errMsg(e)) });
  return (
    <AuthLayout title="Sign in" subtitle="Use the email address registered for your account.">
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="grid h-11 w-full grid-cols-2 rounded-full bg-muted p-1 [&>*]:rounded-full [&>*[data-state=active]]:bg-primary [&>*[data-state=active]]:text-primary-foreground"><TabsTrigger value="password">CAMG staff</TabsTrigger><TabsTrigger value="magic">Funders & firms</TabsTrigger></TabsList>
        <TabsContent value="password">
          <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); login.mutate(); }}>
            <Field label="Email"><div className="relative"><Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@company.com" className={iconInput} /></div></Field>
            <Field label={<span className="flex justify-between">Password<Link to="/forgot-password" className="font-normal text-teal hover:underline">Forgot password?</Link></span>}><div className="relative"><Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input type={show ? "text" : "password"} required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className={iconInput + " pr-10"} /><button type="button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></Field>
            <Button className="group h-11 w-full text-base font-semibold" disabled={login.isPending}>{login.isPending ? <><Loader2 className="animate-spin" />Signing in…</> : <>Sign in<ArrowRight className="transition-transform group-hover:translate-x-1" /></>}</Button>
          </form>
        </TabsContent>
        <TabsContent value="magic">
          {sent ? <div className="mt-4 space-y-3"><p className="rounded-md border bg-accent/40 p-3 text-sm">If {email} is registered for portfolio access, a one-click sign-in link is on its way. No password needed.</p><p className="text-xs text-muted-foreground">The link works once and expires after 15 minutes.</p><button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setSent(false)}>Use a different email</button></div> : (
            <form className="mt-4 space-y-4" onSubmit={(e) => { e.preventDefault(); magic.mutate(); }}>
              <Field label="Email"><div className="relative"><Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className={iconInput} /></div></Field>
              <p className="text-xs text-muted-foreground">External clients sign in without a password. We'll email you a secure one-click link.</p>
              <Button className="h-11 w-full" disabled={magic.isPending}>Email me a sign-in link</Button>
            </form>
          )}
        </TabsContent>
      </Tabs>
    </AuthLayout>
  );
}
