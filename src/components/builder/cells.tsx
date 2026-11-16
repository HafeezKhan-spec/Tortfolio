import { useEffect, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { LineOverride } from "@/types";

type Kind = "money" | "pct" | "text" | "int";
const toDisplay = (v: number | string, k: Kind) => (k === "pct" ? String(+(Number(v) * 100).toFixed(4)) : String(v ?? ""));
const fromDisplay = (s: string, k: Kind) => (k === "text" ? s : k === "pct" ? Number(s) / 100 : Number(s));
const fmt = (v: number | string, k: Kind) => k === "money" ? `$${Math.round(Number(v)).toLocaleString()}` : k === "pct" ? `${+(Number(v) * 100).toFixed(2)}%` : String(v || "—");

/** Editable grid cell. Commits on blur/Enter (autosave). Shows override state with the library value on hover. */
export function EditCell({ value, kind, editable, override, error, onCommit, className, width = "w-24" }: { value: number | string; kind: Kind; editable: boolean; override?: LineOverride; error?: string; onCommit: (v: number | string) => void; className?: string; width?: string }) {
  const [draft, setDraft] = useState(toDisplay(value, kind));
  useEffect(() => setDraft(toDisplay(value, kind)), [value, kind]);
  const commit = () => { const v = fromDisplay(draft, kind); if (kind !== "text" && Number.isNaN(v as number)) { setDraft(toDisplay(value, kind)); return; } if (v !== value) onCommit(v); };
  const body = editable ? (
    <input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setDraft(toDisplay(value, kind)); }}
      inputMode={kind === "text" ? "text" : "decimal"} className={cn("h-7 rounded border border-transparent bg-transparent px-1.5 text-right outline-none hover:border-input focus:border-ring focus:bg-card", kind !== "text" && "num", kind === "text" && "text-left", width, override && "bg-override text-override-foreground", error && "border-destructive", className)} />
  ) : <span className={cn("block px-1.5", kind !== "text" ? "num text-right" : "", override && "rounded bg-override text-override-foreground", width, className)}>{fmt(value, kind)}</span>;
  if (!override && !error) return body;
  return (
    <Tooltip><TooltipTrigger asChild><div>{body}</div></TooltipTrigger>
      <TooltipContent>{error ? error : <div className="text-xs"><div>Overridden by {override!.by}</div><div>Library value: <b>{fmt(override!.libraryValue, kind)}</b></div>{override!.reason && <div>Reason: {override!.reason}</div>}</div>}</TooltipContent>
    </Tooltip>
  );
}
