// Routes the browser to the next sign-in step returned by the server.
import type { LoginResult, Session } from "@/types";

type Go = (o: { to: string; search?: Record<string, string>; replace?: boolean }) => unknown;
const safeNext = () => {
  if (typeof window === "undefined") return "";
  const next = new URLSearchParams(window.location.search).get("next") ?? sessionStorage.getItem("tf_login_next") ?? "";
  return next.startsWith("/oauth/") || next.startsWith("/mcp/confirm/") ? next : "";
};
export function continueLogin(r: LoginResult, navigate: Go, setSession: (s: Session) => void) {
  const next = safeNext();
  if (next) sessionStorage.setItem("tf_login_next", next);
  if (r.passwordChangeChallengeId) return navigate({ to: "/change-password", search: { c: r.passwordChangeChallengeId } });
  if (r.mfaChallengeId) return navigate({ to: "/mfa", search: { c: r.mfaChallengeId } });
  if (r.session) setSession(r.session);
  if (next) { sessionStorage.removeItem("tf_login_next"); window.location.assign(next); return; }
  return navigate({ to: "/dashboard", replace: true });
}
