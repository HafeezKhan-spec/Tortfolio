import type { ReactNode } from "react";
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-10 text-sidebar-foreground lg:flex">
        <div className="flex items-center gap-2"><div className="grid h-9 w-9 place-items-center rounded-md bg-sidebar-primary font-mono font-bold text-sidebar-primary-foreground">T</div><span className="text-lg font-semibold text-sidebar-accent-foreground">Tortfolio</span></div>
        <div className="max-w-md">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-sidebar-primary">CAMG · Mass tort planning</p>
          <h2 className="mt-4 text-3xl font-semibold leading-tight text-sidebar-accent-foreground">One library. Every model. A clear line from tort to MOIC.</h2>
          <div className="mt-10 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-sidebar-border bg-sidebar-border font-mono text-xs">
            {[["Library", "versioned"], ["Models", "auditable"], ["Publishing", "scoped"]].map(([a, b]) => <div key={a} className="bg-sidebar p-3"><div className="text-sidebar-accent-foreground">{a}</div><div className="text-sidebar-foreground/60">{b}</div></div>)}
          </div>
        </div>
        <p className="text-xs text-sidebar-foreground/50">Access by invitation only.</p>
      </aside>
      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
