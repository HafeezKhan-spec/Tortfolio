import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { onUnauthorized } from "@/lib/api/client";
import type { PermissionKey, Session } from "@/types";

interface Ctx { session: Session | null; loading: boolean; setSession: (s: Session | null) => void; refresh: () => Promise<void>; signOut: () => Promise<void>;
  /** UI convenience only; the backend enforces every permission. */
  can: (...keys: PermissionKey[]) => boolean; }
const SessionContext = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => { try { setSession(await api.auth.getSession()); } catch { setSession(null); } finally { setLoading(false); } }, []);
  useEffect(() => {
    void refresh();
    const off = onUnauthorized(() => setSession(null));
    // Role, permission and account changes apply on the server at once; re-read the session so the UI follows
    // (on focus, and every minute while open). A deactivated or revoked user gets null and is sent to sign-in.
    const reload = () => { if (document.visibilityState === "visible") void api.auth.getSession().then((s) => setSession((prev) => (JSON.stringify(prev) === JSON.stringify(s) ? prev : s))).catch(() => {}); };
    window.addEventListener("focus", reload);
    const timer = window.setInterval(reload, 60_000);
    return () => { off(); window.removeEventListener("focus", reload); window.clearInterval(timer); };
  }, [refresh]);
  const signOut = useCallback(async () => { await api.auth.logout(); setSession(null); }, []);
  const can = useCallback((...keys: PermissionKey[]) => !!session && keys.every((k) => session.permissions.includes(k)), [session]);
  const value = useMemo(() => ({ session, loading, setSession, refresh, signOut, can }), [session, loading, refresh, signOut, can]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
export function useSession() { const c = useContext(SessionContext); if (!c) throw new Error("useSession outside SessionProvider"); return c; }
/** For use inside the authenticated shell, where a session is guaranteed. */
export function useAuthed() { const c = useSession(); if (!c.session) throw new Error("Not signed in"); return { ...c, session: c.session }; }
