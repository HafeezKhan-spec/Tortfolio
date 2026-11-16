import { useState } from "react";
import { Field, fieldErr } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { Tort } from "@/types";

export type TortInput = Pick<Tort, "name" | "category" | "legalTheory" | "states" | "active">;
export function TortForm({ initial, categories, onSubmit, pending, error, submitLabel, onCancel }: { initial?: Partial<TortInput>; categories: string[]; onSubmit: (t: TortInput) => void; pending?: boolean; error?: unknown; submitLabel: string; onCancel?: () => void }) {
  const [t, setT] = useState<TortInput>({ name: "", category: "", legalTheory: "", states: [], active: true, ...initial });
  const [states, setStates] = useState((initial?.states ?? []).join(", "));
  return (
    <form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); onSubmit({ ...t, states: states.split(",").map((s) => s.trim()).filter(Boolean) }); }}>
      <Field label="Tort name" error={fieldErr(error, "name")}><Input required value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} /></Field>
      <Field label="Category"><Input required list="tort-cats" value={t.category} onChange={(e) => setT({ ...t, category: e.target.value })} /><datalist id="tort-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist></Field>
      <Field label="Legal theory summary" className="md:col-span-2"><Textarea rows={4} value={t.legalTheory} onChange={(e) => setT({ ...t, legalTheory: e.target.value })} /></Field>
      <Field label="Applicable states" hint="Comma-separated, e.g. CA, IL, TX or All states"><Input value={states} onChange={(e) => setStates(e.target.value)} /></Field>
      <label className="flex items-center gap-3 self-end pb-2 text-sm"><Switch checked={t.active} onCheckedChange={(c) => setT({ ...t, active: c })} />{t.active ? "Active" : "Archived"}</label>
      <div className="flex justify-end gap-2 md:col-span-2">{onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>}<Button disabled={pending}>{submitLabel}</Button></div>
    </form>
  );
}
