export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

const store = {
  get access() { return typeof window === "undefined" ? null : localStorage.getItem("nh_access"); },
  get refresh() { return typeof window === "undefined" ? null : localStorage.getItem("nh_refresh"); },
  set(a: string, r?: string) { localStorage.setItem("nh_access", a); if (r) localStorage.setItem("nh_refresh", r); },
  clear() { localStorage.removeItem("nh_access"); localStorage.removeItem("nh_refresh"); localStorage.removeItem("nh_user"); },
};
export const tokens = store;

let refreshing: Promise<boolean> | null = null;
async function refreshToken(): Promise<boolean> {
  if (!store.refresh) return false;
  refreshing ??= fetch(`${API_URL}/auth/refresh/`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refresh: store.refresh }),
  }).then(async (r) => {
    if (!r.ok) return false;
    const d = await r.json();
    store.set(d.access, d.refresh);
    return true;
  }).catch(() => false).finally(() => { refreshing = null; });
  return refreshing;
}

type Opts = { method?: string; body?: unknown; params?: Record<string, string | number | boolean | undefined | null> };

export async function api<T = any>(path: string, opts: Opts = {}, retry = true): Promise<T> {
  const qs = opts.params ? "?" + Object.entries(opts.params).filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join("&") : "";
  const res = await fetch(`${API_URL}${path}${qs}`, {
    method: opts.method || "GET",
    headers: { "Content-Type": "application/json", ...(store.access ? { Authorization: `Bearer ${store.access}` } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401 && retry && !path.startsWith("/auth/login")) {
    if (await refreshToken()) return api<T>(path, opts, false);
    store.clear();
    if (typeof window !== "undefined") window.location.href = "/login";
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || data?.detail || "Something went wrong";
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

export type Paged<T> = { count: number; next: string | null; previous: string | null; results: T[] };
