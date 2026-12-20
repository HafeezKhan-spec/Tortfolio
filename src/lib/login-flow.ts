// Routes the browser to the next sign-in step returned by the server.
import type { LoginResult, Session } from "@/types";

type Go = (o: { to: string; search?: Record<string, string>; replace?: boolean }) => unknown;
export function continueLogin(r: LoginResult, navigate: Go, setSession: (s: Session) => void) {
  if (r.passwordChangeChallengeId) return navigate({ to: "/change-password", search: { c: r.passwordChangeChallengeId } });
  if (r.mfaChallengeId) return navigate({ to: "/mfa", search: { c: r.mfaChallengeId } });
  if (r.session) setSession(r.session);
  return navigate({ to: "/dashboard", replace: true });
}
