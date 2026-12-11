/* ═══════════════════════════════════════════════════════════════════════════
   Subpath Helpers — dynamically detect where OSCAL Viewer is mounted
   (e.g. "/nism/oscal", "/oscal", or "" in standalone Vite dev).
   ═══════════════════════════════════════════════════════════════════════════ */

/**
 * Returns the mount base path for the OSCAL Viewer SPA (no trailing slash),
 * e.g. "/nism/oscal", "/oscal", or "".
 */
export function getOscalMountBase(): string {
  if (typeof window === "undefined") return "";
  const pathname = window.location.pathname;
  const match = pathname.match(/^(.*?\/oscal)(?=\/|$)/);
  return match ? match[1] : "";
}

/**
 * Returns the parent GRC Command Center API base path (no trailing slash),
 * e.g. "/nism" when mounted at "/nism/oscal", or "" at "/oscal".
 */
export function getGrcApiBase(): string {
  const mount = getOscalMountBase();
  if (!mount) return "";
  return mount.replace(/\/oscal$/, "");
}

/**
 * Resolves a static asset path (e.g. "grccommand.svg" or "./grccommand.svg")
 * against the active OSCAL mount base so it loads reliably on nested routes.
 */
export function resolveViewerAssetUrl(assetPath: string): string {
  if (!assetPath) return assetPath;
  if (/^(https?:)?\/\//i.test(assetPath) || assetPath.startsWith("data:")) {
    return assetPath;
  }
  const clean = assetPath.replace(/^\.?\//, "");
  const mount = getOscalMountBase();
  return `${mount}/${clean}`;
}
