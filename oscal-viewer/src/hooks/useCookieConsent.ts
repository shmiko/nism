/* ═══════════════════════════════════════════════════════════════════════════
   useCookieConsent — retained as a local no-op compatibility hook.
   Third-party Google Analytics beaconing is disabled in GRC Command Center.
   ═══════════════════════════════════════════════════════════════════════════ */

import { useState, useCallback } from "react";

export type ConsentValue = "accepted" | "declined" | null;

export function syncAnalyticsWithConsent() {
  /* No external analytics loaded in GRC Command Center */
}

export function sanitizedAnalyticsPath(pathname: string, search = "", hash = "") {
  const params = new URLSearchParams(search);
  if (params.has("url")) params.set("url", "loaded");
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ""}${hash}`;
}

export function viewerAnalyticsPath(pathname: string, search: string, viewId: string) {
  const params = new URLSearchParams(search);
  if (params.has("url")) params.set("url", "loaded");
  params.set("view", viewId);
  return `${pathname}?${params.toString()}`;
}

export function trackPageView(
  _pagePath: string,
  _pageTitle?: string,
  _params: Record<string, string> = {},
) {
  void _pagePath;
  void _pageTitle;
  void _params;
  /* Disabled in GRC Command Center */
}

export function onConsentChanged(_listener: () => void) {
  void _listener;
  return () => {};
}

export function useCookieConsent() {
  const [consent, setConsent] = useState<ConsentValue>("declined");

  const accept = useCallback(() => {
    setConsent("accepted");
  }, []);

  const decline = useCallback(() => {
    setConsent("declined");
  }, []);

  return { consent, accept, decline } as const;
}
