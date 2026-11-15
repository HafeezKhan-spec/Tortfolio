import type { ReactNode, SelectHTMLAttributes } from "react";
import { AlertTriangle, Inbox, Loader2, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { VersionStatus } from "@/types";

export function PageHeader({ title, description, actions, eyebrow }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">{eyebrow}</div>}
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, actions, children, className, bodyClassName }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string }) {
  return (
    <section className={cn("rounded-lg border bg-card shadow-card", className)}>
      {title && <header className="flex items-center justify-between gap-2 border-b px-4 py-3"><h2 className="text-sm font-semibold">{title}</h2>{actions}</header>}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "warning" | "accent" }) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-card">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("num mt-2 text-2xl font-semibold", tone === "warning" && "text-override-foreground", tone === "accent" && "text-teal")}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

const STATUS: Record<string, string> = {
  DRAFT: "bg-secondary text-secondary-foreground", IN_REVIEW: "bg-warning/25 text-warning-foreground", APPROVED: "bg-accent text-accent-foreground",
  PUBLISHED: "bg-success text-success-foreground", SUPERSEDED: "bg-muted text-muted-foreground", ACTIVE: "bg-success/15 text-success", INACTIVE: "bg-muted text-muted-foreground",
  INVITED: "bg-warning/25 text-warning-foreground", DEACTIVATED: "bg-muted text-muted-foreground", CURRENT: "bg-success/15 text-success", DUE: "bg-warning/25 text-warning-foreground", OVERDUE: "bg-destructive/15 text-destructive",
};
export function StatusBadge({ status, label }: { status: VersionStatus | string; label?: string }) {
  return <Badge variant="outline" className={cn("border-transparent font-medium", STATUS[status])}>{label ?? status.replace("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</Badge>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{label}</div>;
}
export function Empty({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return <div className="flex flex-col items-center justify-center gap-2 py-12 text-center"><Inbox className="h-8 w-8 text-muted-foreground/60" /><div className="text-sm font-medium">{title}</div>{description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}{action}</div>;
}
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const e = error instanceof ApiError ? error : null;
  const Icon = e?.isForbidden ? Lock : AlertTriangle;
  const title = e?.isForbidden ? "You don't have access to this" : e?.isNotFound ? "Not found" : "Something went wrong";
  return (
    <div className="flex flex-col items-center gap-2 py-12 text-center">
      <Icon className="h-8 w-8 text-destructive/70" /><div className="text-sm font-medium">{title}</div>
      <p className="max-w-md text-sm text-muted-foreground">{error instanceof Error ? error.message : String(error)}</p>
      {onRetry && !e?.isForbidden && !e?.isNotFound && <Button size="sm" variant="outline" onClick={onRetry}>Try again</Button>}
    </div>
  );
}
/** Wraps a react-query result into loading / error / empty / success states. */
export function QueryState<T>({ q, empty, children }: { q: { data: T | undefined; isLoading: boolean; error: unknown; refetch: () => unknown }; empty?: (d: T) => ReactNode | false; children: (d: T) => ReactNode }) {
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.data === undefined) return null;
  const e = empty?.(q.data);
  return <>{e || children(q.data)}</>;
}
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");
export const fieldErr = (e: unknown, field: string) => (e instanceof ApiError ? e.fieldErrors.find((f) => f.field === field)?.message : undefined);
export function FieldError({ children }: { children?: ReactNode }) { return children ? <p className="mt-1 text-xs text-destructive">{children}</p> : null; }
export function Field({ label, children, hint, error, className }: { label: ReactNode; children: ReactNode; hint?: ReactNode; error?: string; className?: string }) {
  return <label className={cn("block space-y-1.5", className)}><span className="text-xs font-medium text-foreground">{label}</span>{children}{hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}<FieldError>{error}</FieldError></label>;
}
export function ReadOnlyBanner({ children }: { children: ReactNode }) {
  return <div className="mb-4 flex items-center gap-2 rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground"><Lock className="h-4 w-4" />{children}</div>;
}
export function NativeSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn("h-9 w-full rounded-md border border-input bg-card px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60", props.className)} />;
}
