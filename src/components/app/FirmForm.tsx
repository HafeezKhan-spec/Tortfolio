import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Field } from "@/components/app/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { HandlingFirm } from "@/types";

export type FirmInput = Omit<HandlingFirm, "id" | "profileCount" | "publishedModelCount">;
let seq = 0;
export function FirmForm({ initial, onSubmit, onCancel, pending }: { initial?: Partial<FirmInput>; onSubmit: (f: FirmInput) => void; onCancel: () => void; pending?: boolean }) {
  const [f, setF] = useState<FirmInput>({ name: "", website: "", summary: "", trackRecord: "", status: "ACTIVE", attorneys: [], ...initial });
  return (
    <form className="grid gap-4 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); onSubmit({ ...f, attorneys: f.attorneys.filter((a) => a.name.trim()) }); }}>
      <Field label="Firm name"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Website"><Input type="url" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} placeholder="https://" /></Field>
      <Field label="Summary" className="md:col-span-2"><Textarea rows={3} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} /></Field>
      <Field label="Track record" className="md:col-span-2"><Textarea rows={3} value={f.trackRecord} onChange={(e) => setF({ ...f, trackRecord: e.target.value })} /></Field>
      <div className="md:col-span-2"><div className="mb-2 flex items-center justify-between text-xs font-medium">Attorneys<Button type="button" size="sm" variant="ghost" onClick={() => setF({ ...f, attorneys: [...f.attorneys, { id: `na${++seq}`, name: "", title: "" }] })}><Plus className="mr-1 h-3.5 w-3.5" />Add</Button></div>
        <div className="space-y-2">{f.attorneys.map((a, i) => <div key={a.id} className="flex gap-2"><Input placeholder="Name" value={a.name} onChange={(e) => setF({ ...f, attorneys: f.attorneys.map((x, j) => j === i ? { ...x, name: e.target.value } : x) })} /><Input placeholder="Title" value={a.title} onChange={(e) => setF({ ...f, attorneys: f.attorneys.map((x, j) => j === i ? { ...x, title: e.target.value } : x) })} /><Button type="button" size="icon" variant="ghost" onClick={() => setF({ ...f, attorneys: f.attorneys.filter((_, j) => j !== i) })} aria-label="Remove attorney"><Trash2 className="h-4 w-4 text-destructive" /></Button></div>)}</div></div>
      <label className="flex items-center gap-2 text-sm"><Switch checked={f.status === "ACTIVE"} onCheckedChange={(c) => setF({ ...f, status: c ? "ACTIVE" : "INACTIVE" })} />{f.status === "ACTIVE" ? "Active" : "Inactive"}</label>
      <div className="flex justify-end gap-2 md:col-span-2"><Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button><Button disabled={pending}>Save firm</Button></div>
    </form>
  );
}
