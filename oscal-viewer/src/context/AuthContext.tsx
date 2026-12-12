/* ═══════════════════════════════════════════════════════════════════════════
  AuthContext — stores a bearer token in sessionStorage so authenticated requests
   can attach it as a Bearer token.

   • Token persists across in-tab navigation but clears when the tab closes.
   • Provides `token`, `setToken`, `clearToken`, and `isAuthenticated`.
   • All fetch calls (useUrlDocument, ProfilePage catalog resolution, etc.)
     read the token from this context to attach Authorization headers.
   ═══════════════════════════════════════════════════════════════════════════ */

import {
  createContext,
  useContext,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { getOscalMountBase } from "../utils/basePath";

const STORAGE_KEY = "oscal_jwt";

/**
 * Bearer token format check. Supports JWT/JWE and opaque API tokens that
 * use the RFC 6750 b64token character set. This intentionally does not
 * verify signatures; it only rejects empty/control-character input and
 * obvious non-token text.
 */
export function isValidBearerTokenFormat(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 8192) return false;
  return /^[A-Za-z0-9\-._~+/]+=*$/.test(trimmed);
}

export const isValidJwtFormat = isValidBearerTokenFormat;

export interface AuthContextValue {
  /** The current bearer token, or null if not set */
  token: string | null;
  /** Store a bearer token in the session */
  setToken: (jwt: string) => void;
  /** Remove the bearer token from the session */
  clearToken: () => void;
  /** Convenience flag — true when a non-empty token is present */
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/* ── Provider ── */

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, _setToken] = useState<string | null>(() => {
    try {
      const stored = sessionStorage.getItem(STORAGE_KEY);
      if (stored && isValidBearerTokenFormat(stored)) return stored;
      if (stored) sessionStorage.removeItem(STORAGE_KEY); // corrupted — discard
      return null;
    } catch {
      return null;
    }
  });

  const setToken = useCallback((jwt: string) => {
    const trimmed = jwt.trim();
    if (!trimmed) return;
    if (!isValidBearerTokenFormat(trimmed)) {
      console.warn("AuthContext: rejected token — not a valid bearer token format");
      return;
    }
    try {
      sessionStorage.setItem(STORAGE_KEY, trimmed);
    } catch {
      /* quota / security — still keep it in memory */
    }
    _setToken(trimmed);
  }, []);

  const clearToken = useCallback(() => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    _setToken(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ token, setToken, clearToken, isAuthenticated: token != null }}
    >
      {children}
    </AuthContext.Provider>
  );
}

/* ── Hook ── */

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}

/**
 * Build a headers object that includes the Authorization bearer token
 * when an access token is available. Merge with any extra headers you need.
 */
export function authHeaders(token: string | null): Record<string, string> {
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

/**
 * Returns true when the URL targets the OSCAL API backend where cookie-based
 * authentication is accepted.
 */
function isOscalApiOrigin(url: string): boolean {
  try {
    return new URL(url).hostname === "api.oscal.io";
  } catch {
    return false;
  }
}

/** Returns true for OSCAL hosts that should receive the configured bearer token. */
function isOscalAuthOrigin(url: string): boolean {
  try {
    const hostname = new URL(url).hostname;
    return hostname === "api.oscal.io" || hostname === "registry.oscal.io";
  } catch {
    return false;
  }
}

function isCrossOrigin(url: string): boolean {
  try {
    if (typeof window === "undefined") return false;
    return new URL(url, window.location.href).origin !== window.location.origin;
  } catch {
    return false;
  }
}

function readNismSessionToken(): string | null {
  try {
    return window.localStorage.getItem("nism_auth_token");
  } catch {
    return null;
  }
}

function proxyFetch(
  url: string,
  headers: Record<string, string>,
  signal?: AbortSignal,
  timeoutMs?: number,
): Promise<Response> {
  const proxyUrl = `${getOscalMountBase()}/__proxy`;
  // The NISM proxy only serves signed-in users: send the NISM session token
  // (the one the main app keeps) so the server can check it.
  const proxyHeaders: Record<string, string> = { "Content-Type": "application/json" };
  const nismToken = readNismSessionToken();
  if (nismToken) proxyHeaders.Authorization = `Bearer ${nismToken}`;
  return fetch(proxyUrl, {
    credentials: "include",
    method: "POST",
    headers: proxyHeaders,
    signal,
    body: JSON.stringify({ url, headers, timeoutMs }),
  });
}

/**
 * Fetch a URL with optional auth.
 *
 * Cross-origin requests (GitHub raw, OSCAL registries, vendor catalogs)
 * route through the server-side `/__proxy` endpoint (Express in production,
 * Vite middleware in dev) so remote imports never fail browser CORS checks.
 *
 * Cookie-only `api.oscal.io` requests stay direct when no bearer token is
 * present so browser cookies apply; bearer tokens are forwarded only to
 * configured OSCAL auth origins (`api.oscal.io` / `registry.oscal.io`).
 */
export function authFetch(
  url: string,
  token: string | null,
  opts: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<Response> {
  const needsCredentials = isOscalApiOrigin(url);
  const shouldSendAuthHeader = token != null && isOscalAuthOrigin(url);
  const requestHeaders: Record<string, string> = {
    Accept: "application/json, text/plain;q=0.9, */*;q=0.1",
    ...(shouldSendAuthHeader ? { Authorization: `Bearer ${token}` } : {}),
  };

  if (isCrossOrigin(url) && (!needsCredentials || token)) {
    return proxyFetch(url, requestHeaders, opts.signal, opts.timeoutMs);
  }

  if (!token) {
    return fetch(url, {
      ...(needsCredentials && { credentials: "include" as const }),
      headers: requestHeaders,
      signal: opts.signal,
    });
  }

  if (!shouldSendAuthHeader) {
    return fetch(url, { headers: requestHeaders, signal: opts.signal });
  }

  return fetch(url, {
    ...(needsCredentials && { credentials: "include" as const }),
    signal: opts.signal,
    headers: requestHeaders,
  });
}
