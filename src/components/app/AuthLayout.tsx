import camgLogo from "@/assets/camg_logo.jpg.asset.json";
import { BrandMark } from "@/components/app/BrandMark";
import { useMemo, type ReactNode, type CSSProperties } from "react";

const HEX_W = 56, HEX_H = 64;
function hexPoints(cx: number, cy: number, r = 28) {
  return Array.from({ length: 6 }, (_, i) => { const a = (Math.PI / 3) * i + Math.PI / 6; return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`; }).join(" ");
}

function HexField() {
  const cells = useMemo(() => {
    const out: { x: number; y: number; lit: boolean; delay: number }[] = [];
    let seed = 7; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let row = 0; row < 18; row++) for (let col = 0; col < 30; col++) {
      out.push({ x: col * HEX_W + (row % 2 ? HEX_W / 2 : 0), y: row * HEX_H * 0.75, lit: rnd() < 0.09, delay: rnd() * 8 });
    }
    return out;
  }, []);
  return (
    <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice" viewBox="0 0 1600 900" aria-hidden>
      {cells.map((c, i) => (
        <polygon key={i} points={hexPoints(c.x, c.y, 26)} fill="var(--glow)" fillOpacity={0} stroke={c.lit ? "var(--glow)" : "var(--foreground)"} strokeOpacity={c.lit ? undefined : 0.05} strokeWidth={1}
          className={c.lit ? "hex-pulse" : undefined} style={c.lit ? { animationDelay: `${c.delay}s` } : undefined} />
      ))}
    </svg>
  );
}

function PreviewCard() {
  return (
    <div className="auth-card mt-10 max-w-md rounded-xl border border-border p-5">
      <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
        <span>Portfolio view</span><span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />Live</span>
      </div>
      <svg viewBox="0 0 300 90" className="mt-4 h-24 w-full" aria-hidden>
        <defs><linearGradient id="ag" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--glow)" stopOpacity="0.35" /><stop offset="100%" stopColor="var(--glow)" stopOpacity="0" /></linearGradient></defs>
        <path d="M0,75 C30,70 45,60 70,62 S110,40 140,45 S190,22 215,28 S265,8 300,10 L300,90 L0,90 Z" fill="url(#ag)" className="fade-up" style={{ animationDelay: "1.6s" }} />
        <path d="M0,75 C30,70 45,60 70,62 S110,40 140,45 S190,22 215,28 S265,8 300,10" fill="none" stroke="var(--glow)" strokeWidth="2.5" strokeLinecap="round" className="draw-line" />
      </svg>
      <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-xs">
        {[["Library", "versioned"], ["Models", "auditable"], ["Publishing", "scoped"]].map(([a, b], i) => (
          <div key={a} className="fade-up rounded-md bg-muted px-3 py-2" style={{ animationDelay: `${0.9 + i * 0.15}s` }}><div className="text-foreground">{a}</div><div className="text-muted-foreground">{b}</div></div>
        ))}
      </div>
    </div>
  );
}

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div
      className="auth-scope relative min-h-screen overflow-hidden"
      onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`); e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`); }}
    >
      <HexField />
      <div className="auth-glow pointer-events-none absolute inset-0 transition-[background] duration-300" />
      <div className="relative z-10 mx-auto grid min-h-screen max-w-7xl items-center gap-10 px-6 py-10 lg:grid-cols-[1.15fr_1fr] lg:px-12">
        <section>
          <BrandMark size="lg" className="fade-up" />
          <h2 className="fade-up mt-10 max-w-xl font-display text-4xl font-bold leading-[1.05] tracking-tight lg:text-6xl" style={{ animationDelay: "0.15s" } as CSSProperties}>
            Every tort. Every model. One clear line to <span className="text-primary">MOIC</span>.
          </h2>
          <p className="fade-up mt-5 hidden max-w-md text-muted-foreground lg:block" style={{ animationDelay: "0.3s" }}>CAMG's mass tort library, investment model builder and publishing — in one place.</p>
          <div className="hidden lg:block"><PreviewCard /></div>
        </section>
        <section className="fade-up flex justify-center lg:justify-end" style={{ animationDelay: "0.35s" }}>
          <div className="auth-border w-full max-w-md rounded-2xl p-px">
            <div className="auth-card rounded-2xl p-8">
              <h1 className="font-display text-3xl font-bold tracking-tight">{title}</h1>
              {subtitle && <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>}
              <div className="mt-7">{children}</div>
            </div>
          </div>
        </section>
      </div>
      <div className="absolute inset-x-6 bottom-4 z-10 flex items-center justify-between text-xs text-muted-foreground lg:inset-x-12"><span>Access by invitation only.</span><span className="flex items-center gap-2">Powered by<span className="rounded bg-card-foreground px-1.5 py-0.5"><img src={camgLogo.url} alt="CAMG" className="h-4 w-auto" /></span></span></div>
    </div>
  );
}
