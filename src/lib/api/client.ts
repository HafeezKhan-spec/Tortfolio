// Typed HTTP client for the Tortfolio backend. Base URL from VITE_API_BASE_URL.
import type { ApiValidationError } from "@/types";

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";
const TOKEN_KEY = "tortfolio.token";

export class ApiError extends Error {
  constructor(public status: number, message: string, public fieldErrors: ApiValidationError[] = []) { super(message); }
  get isUnauthorized() { return this.status === 401; }
  get isForbidden() { return this.status === 403; }
  get isNotFound() { return this.status === 404; }
  get isValidation() { return this.status === 422 || this.status === 400; }
  get isConflict() { return this.status === 409; }
}

export const tokenStore = {
  get: () => (typeof window === "undefined" ? null : window.localStorage.getItem(TOKEN_KEY)),
  set: (t: string | null) => { if (typeof window === "undefined") return; t ? window.localStorage.setItem(TOKEN_KEY, t) : window.localStorage.removeItem(TOKEN_KEY); },
};

type Listener = () => void;
const unauthorizedListeners = new Set<Listener>();
export const onUnauthorized = (l: Listener) => { unauthorizedListeners.add(l); return () => unauthorizedListeners.delete(l); };

export async function request<T>(method: string, path: string, body?: unknown, opts: { raw?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload: BodyInit | undefined;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  const res = await fetch(`${API_BASE_URL}${path}`, { method, headers, body: payload });
  if (!res.ok) {
    let data: { message?: string; errors?: ApiValidationError[] } = {};
    try { data = await res.json(); } catch { /* non-JSON error */ }
    if (res.status === 401) unauthorizedListeners.forEach((l) => l());
    throw new ApiError(res.status, data.message ?? res.statusText, data.errors ?? []);
  }
  if (opts.raw) return (await res.blob()) as T;
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const http = {
  get: <T>(p: string, q?: Record<string, string | undefined | boolean>) => {
    const qs = q ? new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString() : "";
    return request<T>("GET", qs ? `${p}?${qs}` : p);
  },
  post: <T>(p: string, b?: unknown) => request<T>("POST", p, b),
  patch: <T>(p: string, b?: unknown) => request<T>("PATCH", p, b),
  put: <T>(p: string, b?: unknown) => request<T>("PUT", p, b),
  del: <T>(p: string) => request<T>("DELETE", p),
  blob: (p: string, q?: Record<string, string | undefined>) => request<Blob>("GET", q ? `${p}?${new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][])}` : p, undefined, { raw: true }),
};
