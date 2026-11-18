import camgLogo from "@/assets/camg_logo.jpg.asset.json";
import type { ReactNode } from "react";
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-10 text-sidebar-foreground lg:flex">
        <div className="flex items-center gap-4"><div className="rounded-md bg-card px-3 py-2"><img src={camgLogo.url} alt="Consumer Attorney Marketing Group" className="h-10 w-auto" /></div><span className="font-display text-lg font-semibold text-sidebar-accent-foreground">Tortfolio</span></div>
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
          <img src={camgLogo.url} alt="CAMG" className="mb-8 h-9 w-auto lg:hidden" />
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
