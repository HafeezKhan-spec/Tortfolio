import { cn } from "@/lib/utils";

/** Tortfolio product mark: green hexagon with a rising line, plus wordmark and CAMG endorsement. */
export function BrandIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 44" className={cn("h-9 w-9 shrink-0", className)} aria-hidden>
      <path d="M20 1.5 37.3 11.5v21L20 42.5 2.7 32.5v-21Z" fill="var(--primary)" />
      <path d="M20 1.5 37.3 11.5v21L20 42.5 2.7 32.5v-21Z" fill="none" stroke="currentColor" strokeOpacity="0.15" />
      <path d="M10 29 17 22l5 4 8.5-10" fill="none" stroke="var(--primary-foreground)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="30.5" cy="16" r="2.4" fill="var(--primary-foreground)" />
    </svg>
  );
}

export function BrandMark({ size = "md", endorsement = true, className }: { size?: "sm" | "md" | "lg"; endorsement?: boolean; className?: string }) {
  const s = { sm: ["h-8 w-8", "text-lg", "text-[9px]"], md: ["h-10 w-10", "text-2xl", "text-[10px]"], lg: ["h-14 w-14", "text-4xl", "text-[11px]"] }[size];
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <BrandIcon className={s[0]} />
      <div className="leading-none">
        <div className={cn("font-display font-bold tracking-[-0.03em]", s[1])}>Tortfolio<span className="text-primary">.</span></div>
        {endorsement && <div className={cn("mt-1.5 font-medium uppercase tracking-[0.18em] opacity-60", s[2])}>by Consumer Attorney Marketing Group</div>}
      </div>
    </div>
  );
}
