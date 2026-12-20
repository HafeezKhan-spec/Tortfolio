// Module × level permission grid (View, Create, Edit, Delete, Export, Approve) used by the Super Admin screens.
// Display only: the server validates every grant and caps what external users can hold.
import { Checkbox } from "@/components/ui/checkbox";
import { PERMISSION_CATALOG, PERMISSION_LEVELS, PERMISSION_MODULES, isGrantable } from "@/lib/permissions";
import type { OrgType } from "@/types";
import { cn } from "@/lib/utils";

export function PermissionGrid({ orgType, selected, inherited = [], onToggle, disabled, className }: {
  orgType: OrgType | "ANY"; selected: string[]; inherited?: string[]; onToggle: (key: string, on: boolean) => void; disabled?: boolean; className?: string;
}) {
  const grantable = PERMISSION_CATALOG.filter((p) => isGrantable(p.key, orgType));
  const modules = PERMISSION_MODULES.filter((m) => grantable.some((p) => p.module === m));
  const levels = PERMISSION_LEVELS.filter((l) => grantable.some((p) => p.level === l.key));
  if (!modules.length) return <p className="text-xs text-muted-foreground">No permissions can be granted for this organisation type.</p>;
  return (
    <div className={cn("overflow-x-auto rounded-md border", className)}>
      <table className="w-full min-w-[46rem] text-xs">
        <thead className="bg-muted/60 text-muted-foreground"><tr><th className="px-3 py-2 text-left font-medium">Module</th>{levels.map((l) => <th key={l.key} className="px-2 py-2 text-left font-medium">{l.label}</th>)}</tr></thead>
        <tbody>{modules.map((m) => (
          <tr key={m} className="border-t align-top">
            <td className="whitespace-nowrap px-3 py-2 font-medium">{m}</td>
            {levels.map((l) => (
              <td key={l.key} className="px-2 py-1.5">
                {grantable.filter((p) => p.module === m && p.level === l.key).map((p) => {
                  const fromRole = inherited.includes(p.key);
                  return (
                    <label key={p.key} title={fromRole ? `${p.description} (granted by role)` : p.description} className={cn("flex items-start gap-1.5 py-0.5", fromRole && "text-muted-foreground")}>
                      <Checkbox className="mt-px" aria-label={p.description} checked={fromRole || selected.includes(p.key)} disabled={disabled || fromRole} onCheckedChange={(c) => onToggle(p.key, !!c)} />
                      <span className="leading-tight">{p.description}</span>
                    </label>
                  );
                })}
              </td>
            ))}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
