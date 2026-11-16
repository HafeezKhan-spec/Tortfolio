import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Copy, FilePlus2 } from "lucide-react";
import { toast } from "sonner";
import { Field, NativeSelect, PageHeader, Panel, errMsg, fieldErr } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_shell/models/new")({ head: () => ({ meta: [{ title: "New model – Tortfolio" }, { name: "description", content: "Create an investment model." }] }), component: NewModel });

function NewModel() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"blank" | "dup">("blank");
  const [name, setName] = useState(""); const [funder, setFunder] = useState(""); const [budget, setBudget] = useState("1000000");
  const [tortIds, setTortIds] = useState<string[]>([]); const [srcModel, setSrcModel] = useState(""); const [srcVersion, setSrcVersion] = useState(""); const [refresh, setRefresh] = useState(false);
  const orgs = useQuery({ queryKey: ["orgs-funders"], queryFn: async () => (await api.organisations.list().catch(() => [])).filter((o) => o.type === "FUNDER" && o.active) });
  const torts = useQuery({ queryKey: ["torts"], queryFn: () => api.torts.list() });
  const models = useQuery({ queryKey: ["models", {}], queryFn: () => api.models.list(), enabled: mode === "dup" });
  const versions = useQuery({ queryKey: ["versions", srcModel], queryFn: () => api.modelVersions.list(srcModel), enabled: !!srcModel });
  const create = useMutation({
    mutationFn: () => mode === "blank" ? api.models.create({ name, funderOrgId: funder || undefined, totalBudget: Number(budget), tortIds }) : api.models.duplicate({ sourceVersionId: srcVersion, name, funderOrgId: funder || undefined, refreshFromLibrary: refresh }),
    onSuccess: (m) => { toast.success("Model created"); navigate({ to: "/models/$modelId", params: { modelId: m.id } }); }, onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <>
      <PageHeader title="Create model" />
      <div className="mb-4 grid max-w-3xl grid-cols-2 gap-3">
        {([["blank", FilePlus2, "Start blank", "Pick torts and a budget; lines take current library values."], ["dup", Copy, "Duplicate existing", "Copy lines from any model version."]] as const).map(([k, I, t, d]) => (
          <button key={k} type="button" onClick={() => setMode(k)} className={cn("rounded-lg border bg-card p-4 text-left shadow-card", mode === k && "border-teal ring-2 ring-ring/30")}><I className="h-5 w-5 text-teal" /><div className="mt-2 font-medium">{t}</div><div className="text-xs text-muted-foreground">{d}</div></button>
        ))}
      </div>
      <Panel className="max-w-3xl">
        <form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <Field label="Model name" error={fieldErr(create.error, "name")} className="md:col-span-2"><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Funder"><NativeSelect value={funder} onChange={(e) => setFunder(e.target.value)}><option value="">Generic model (no funder)</option>{orgs.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</NativeSelect></Field>
          {mode === "blank" ? (<>
            <Field label="Total budget (USD)"><Input type="number" min={0} required value={budget} onChange={(e) => setBudget(e.target.value)} className="num" /></Field>
            <div className="md:col-span-2"><div className="mb-2 text-xs font-medium">Initial torts</div>
              <div className="grid gap-2 sm:grid-cols-2">{torts.data?.filter((t) => t.active).map((t) => <label key={t.id} className="flex items-center gap-2 rounded-md border p-2 text-sm"><Checkbox checked={tortIds.includes(t.id)} onCheckedChange={(c) => setTortIds((x) => c ? [...x, t.id] : x.filter((y) => y !== t.id))} />{t.name}</label>)}</div></div>
          </>) : (<>
            <Field label="Source model"><NativeSelect required value={srcModel} onChange={(e) => { setSrcModel(e.target.value); setSrcVersion(""); }}><option value="">Select…</option>{models.data?.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</NativeSelect></Field>
            <Field label="Source version"><NativeSelect required value={srcVersion} onChange={(e) => setSrcVersion(e.target.value)} disabled={!srcModel}><option value="">Select…</option>{versions.data?.map((v) => <option key={v.id} value={v.id}>v{v.number} – {v.label} ({v.status})</option>)}</NativeSelect></Field>
            <label className="flex items-center gap-2 text-sm md:col-span-2"><Checkbox checked={refresh} onCheckedChange={(c) => setRefresh(!!c)} />Refresh all lines with the latest library values (overrides are kept)</label>
          </>)}
          <div className="flex justify-end gap-2 md:col-span-2"><Button type="button" variant="ghost" onClick={() => navigate({ to: "/models" })}>Cancel</Button><Button disabled={create.isPending}>Create model</Button></div>
        </form>
      </Panel>
    </>
  );
}
