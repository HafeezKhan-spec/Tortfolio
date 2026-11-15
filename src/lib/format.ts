// Display formatting only (spec: cases whole, money whole dollars, MOIC one decimal). No rounding of stored values.
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const money = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? "—" : usd.format(n));
export const cases = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? "—" : int.format(n));
export const moic = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? "—" : `${n.toFixed(1)}x`);
export const pct = (n: number | null | undefined, dp = 0) => (n == null || Number.isNaN(n) ? "—" : `${(n * 100).toFixed(dp)}%`);
export const date = (s?: string) => (s ? new Date(s).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");
export const dateTime = (s?: string) => (s ? new Date(s).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
export const ago = (s: string) => { const m = Math.round((Date.now() - new Date(s).getTime()) / 60000); if (m < 60) return `${Math.max(m, 1)}m ago`; const h = Math.round(m / 60); if (h < 24) return `${h}h ago`; return `${Math.round(h / 24)}d ago`; };
export const download = (blob: Blob, name: string) => { const u = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
