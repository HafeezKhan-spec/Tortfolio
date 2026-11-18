import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { BrandMark } from "@/components/app/BrandMark";
import { errMsg } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

/** Shown to external users before any figures load. Acceptance is recorded (timestamp) by the backend. Wording is placeholder pending legal review. */
export function DisclaimerGate() {
  const { setSession, signOut } = useSession();
  const [ok, setOk] = useState(false);
  const m = useMutation({ mutationFn: () => api.auth.acceptDisclaimer(), onSuccess: setSession, onError: (e) => toast.error(errMsg(e)) });
  return (
    <div className="auth-scope flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
      <div className="auth-card w-full max-w-xl rounded-2xl border p-8 shadow-2xl">
        <BrandMark size="md" />
        <div className="mt-8 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary"><ShieldCheck className="h-4 w-4" />Before you continue</div>
        <h1 className="mt-2 font-display text-2xl font-semibold">Important notice about projections</h1>
        <div className="mt-4 max-h-64 space-y-3 overflow-y-auto rounded-lg border bg-muted/40 p-4 text-sm leading-relaxed text-muted-foreground">
          <p>The figures in Tortfolio, including case counts, settlement ranges, funder returns and MOIC, are estimated projections. They are not guarantees of future results.</p>
          <p>Projections rely on assumptions and third-party information, including updates from handling law firms, that may change or prove inaccurate. Actual outcomes may differ materially.</p>
          <p>Nothing here is legal, tax or investment advice. Please rely on your own advisors before making any decision.</p>
          <p className="text-xs italic">Placeholder wording – final disclaimer text to be supplied by CAMG legal.</p>
        </div>
        <label className="mt-5 flex items-start gap-3 text-sm"><Checkbox checked={ok} onCheckedChange={(c) => setOk(!!c)} className="mt-0.5" />I have read and understand that all figures are estimated projections.</label>
        <div className="mt-6 flex gap-2"><Button variant="ghost" onClick={() => void signOut()}>Sign out</Button><Button className="flex-1" disabled={!ok || m.isPending} onClick={() => m.mutate()}>Accept and view portfolio</Button></div>
      </div>
    </div>
  );
}
