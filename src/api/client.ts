import axios from "axios";

// Point this at your running backend. Change here, or set VITE_API_URL in a
// .env file (Vite exposes anything prefixed VITE_ to import.meta.env).
export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

export const apiClient = axios.create({ baseURL: API_URL, timeout: 15000 });

// Identical GETs issued at the same moment (a page and a shared component both asking for the same list, React
// re-mounts, a live-refresh landing on top of a manual one) share ONE network request. Only concurrent requests
// are shared — as soon as it finishes the next call goes to the server again — so nothing is ever served stale.
const inflightGets = new Map<string, Promise<any>>();
const rawGet = apiClient.get.bind(apiClient);
apiClient.get = ((url: string, config?: any) => {
  if (config?.signal || config?.responseType) return rawGet(url, config); // cancellable / binary: leave alone
  const key = `${url}?${JSON.stringify(config?.params ?? {})}`;
  const existing = inflightGets.get(key);
  if (existing) return existing;
  const p = rawGet(url, config).finally(() => inflightGets.delete(key));
  inflightGets.set(key, p);
  return p;
}) as typeof apiClient.get;

const TOKEN_KEY = "blood_donation_admin_token";

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (res) => res,
  (err) => {
    // Surface failed page loads once, in plain words (older pages have no inline error state).
    if (err?.config?.method === "get" && err?.response?.status !== 401 && err?.response?.data?.code !== "REASON_REQUIRED") {
      const message = err?.response?.data?.message || (err?.code === "ERR_NETWORK" || err?.message === "Network Error" ? "Can't reach the server. Is the backend running?" : err?.message) || "Request failed";
      window.dispatchEvent(new CustomEvent("admin:api-error", { detail: message }));
    }
    if (err?.response?.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      if (!window.location.pathname.startsWith("/login")) {
        window.location.href = "/login";
      }
    }
    return Promise.reject(err);
  }
);

export const setAdminToken = (token: string) => localStorage.setItem(TOKEN_KEY, token);
export const clearAdminToken = () => localStorage.removeItem(TOKEN_KEY);
export const getAdminToken = () => localStorage.getItem(TOKEN_KEY);

export function apiError(err: any): string {
  return err?.response?.data?.message || err?.message || "Something went wrong.";
}
