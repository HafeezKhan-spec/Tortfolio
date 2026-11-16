import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Field, Loading, PageHeader, Panel, errMsg } from "@/components/app/common";
import { AdminNav } from "@/components/app/AdminNav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import type { SystemSettings } from "@/types";

export const Route = createFileRoute("/_shell/admin/settings")({ head: () => ({ meta: [{ title: "System settings – Tortfolio Admin" }, { name: "description", content: "Branding, footnotes and review settings." }] }), component: Settings });
function Settings() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["settings"], queryFn: () => api.systemSettings.get() });
  const [s, setS] = useState<SystemSettings | null>(null); const [notes, setNotes] = useState("");
  useEffect(() => { if (q.data) { setS(q.data); setNotes(q.data.standardFootnotes.join("\n")); } }, [q.data]);
  const save = useMutation({ mutationFn: () => api.systemSettings.update({ ...s!, standardFootnotes: notes.split("\n").map((x) => x.trim()).filter(Boolean) }), onSuccess: () => { toast.success("Settings saved"); qc.invalidateQueries({ queryKey: ["settings"] }); }, onError: (e) => toast.error(errMsg(e)) });
  if (!s) return <Loading />;
  return (<>
    <PageHeader title="Administration" actions={<Button onClick={() => save.mutate()} disabled={save.isPending}>Save settings</Button>} />
    <AdminNav />
    <div className="grid max-w-4xl gap-4">
      <Panel title="Branding"><div className="grid gap-4 md:grid-cols-2">
        <Field label="Application name"><Input value={s.appName} onChange={(e) => setS({ ...s, appName: e.target.value })} /></Field>
        <Field label="Logo URL" hint="Replace with the CAMG logo when supplied."><Input value={s.logoUrl ?? ""} onChange={(e) => setS({ ...s, logoUrl: e.target.value })} placeholder="https://…" /></Field>
        <Field label="Primary colour"><div className="flex gap-2"><input type="color" value={s.primaryColor} onChange={(e) => setS({ ...s, primaryColor: e.target.value })} className="h-9 w-12 rounded border" /><Input value={s.primaryColor} onChange={(e) => setS({ ...s, primaryColor: e.target.value })} className="num" /></div></Field>
        <Field label="Accent colour"><div className="flex gap-2"><input type="color" value={s.accentColor} onChange={(e) => setS({ ...s, accentColor: e.target.value })} className="h-9 w-12 rounded border" /><Input value={s.accentColor} onChange={(e) => setS({ ...s, accentColor: e.target.value })} className="num" /></div></Field>
      </div></Panel>
      <Panel title="Standard footnotes"><Textarea rows={6} value={notes} onChange={(e) => setNotes(e.target.value)} /><p className="mt-1 text-xs text-muted-foreground">One per line. Pre-filled on new models.</p></Panel>
      <Panel title="Library"><div className="grid gap-4 md:grid-cols-2">
        <Field label="Profile review period (days)"><Input type="number" min={1} className="num" value={s.reviewPeriodDays} onChange={(e) => setS({ ...s, reviewPeriodDays: Number(e.target.value) })} /></Field>
        <Field label="Default historical band (±%)"><Input type="number" min={0} className="num" value={s.historicalBandPct} onChange={(e) => setS({ ...s, historicalBandPct: Number(e.target.value) })} /></Field>
      </div></Panel>
    </div>
  </>);
}
