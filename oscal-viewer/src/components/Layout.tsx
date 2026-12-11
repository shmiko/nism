/* ═══════════════════════════════════════════════════════════════════════════
   Layout — GRC Command Center shell header + OSCAL model sub-navigation bar.
   Wraps every OSCAL page via <Outlet />.
   ═══════════════════════════════════════════════════════════════════════════ */

import { useState, useEffect, useRef } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import type { CSSProperties } from "react";
import { colors, fonts, oscalModels, shadows, radii, brand, alpha } from "../theme/tokens";
import { useOscal } from "../context/OscalContext";
import { useAuth, isValidBearerTokenFormat } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { Lock, Moon, Sun, Unlock } from "lucide-react";
import useIsMobile from "../hooks/useIsMobile";
import { markupLineText } from "../utils/markup";
import { getGrcApiBase, resolveViewerAssetUrl } from "../utils/basePath";

export default function Layout() {
  const location = useLocation();
  const oscal = useOscal();
  const { isLoaded } = oscal;
  const { resolvedMode, toggleMode } = useTheme();
  const { token, setToken, clearToken, isAuthenticated } = useAuth();
  const isMobile = useIsMobile();
  const [menuOpen, setMenuOpen] = useState(false);
  const [jwtOpen, setJwtOpen] = useState(false);
  const [jwtDraft, setJwtDraft] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);
  const jwtRef = useRef<HTMLDivElement>(null);
  const loadedByModel = (modelKey: string) => loadedEntriesForModel(oscal, modelKey);

  const grcBase = getGrcApiBase();
  const mainGrcHref = `${grcBase}/ui`;
  const droneHref = `${grcBase}/drone`;
  const apiDocsHref = `${grcBase}/api`;
  const brandLogoSrc = resolveViewerAssetUrl(brand.logoUrl || brand.favicon || "grccommand.svg");

  /* Close the menu when the route changes */
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

  /* Close the menu when tapping outside */
  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (hamburgerRef.current?.contains(target)) return;
      if (menuRef.current && !menuRef.current.contains(target)) setMenuOpen(false);
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("touchstart", handler);
    return () => { document.removeEventListener("mousedown", handler); document.removeEventListener("touchstart", handler); };
  }, [menuOpen]);

  /* Close JWT popover when tapping outside */
  useEffect(() => {
    if (!jwtOpen) return;
    const handler = (e: MouseEvent | TouchEvent) => {
      if (jwtRef.current && !jwtRef.current.contains(e.target as Node)) setJwtOpen(false);
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("touchstart", handler);
    return () => { document.removeEventListener("mousedown", handler); document.removeEventListener("touchstart", handler); };
  }, [jwtOpen]);

  const handleJwtSubmit = () => {
    if (jwtDraft.trim()) {
      setToken(jwtDraft.trim());
      setJwtDraft("");
      setJwtOpen(false);
    }
  };

  const handleJwtClear = () => {
    clearToken();
    setJwtDraft("");
    setJwtOpen(false);
  };

  return (
    <div style={styles.shell}>
      {/* ── Top Bar (matches GRC Command Center top-nav) ── */}
      <header style={{ ...styles.header, padding: isMobile ? "0 14px" : "0 20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          {isMobile && (
            <button
              ref={hamburgerRef}
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              style={styles.hamburger}
            >
              {menuOpen ? "\u2715" : "\u2630"}
            </button>
          )}
          <NavLink to="/" style={styles.brand}>
            <img src={brandLogoSrc} alt="" style={{ width: 26, height: 26, flexShrink: 0 }} />
            <span style={styles.brandText}>{brand.appName}</span>
          </NavLink>
          {!isMobile && (
            <span style={styles.brandSubTag}>OSCAL Viewer</span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {!isMobile && (
            <>
              <a href={mainGrcHref} style={styles.navExtLink}>
                &larr; Back to Main GRC UI
              </a>
              <a href={droneHref} style={styles.navExtLink}>
                Drone
              </a>
              <a href={apiDocsHref} style={styles.navExtLink}>
                API Docs
              </a>
            </>
          )}

          <div style={{ position: "relative" }} ref={jwtRef}>
            <button
              onClick={() => { setJwtOpen((v) => !v); setJwtDraft(""); }}
              aria-label={isAuthenticated ? "Token loaded — click to manage" : "Load access token"}
              title={isAuthenticated ? "Registry access token loaded — click to manage" : "Load registry access token"}
              style={{
                ...styles.iconBtn,
                backgroundColor: isAuthenticated ? colors.successBg : colors.card,
                borderColor: isAuthenticated ? colors.successBorder : colors.border,
                color: isAuthenticated ? colors.successFg : colors.textMuted,
              }}
            >
              {isAuthenticated ? <Lock size={15} /> : <Unlock size={15} />}
            </button>
            {jwtOpen && (
              <JwtPopover
                token={token}
                draft={jwtDraft}
                setDraft={setJwtDraft}
                onSubmit={handleJwtSubmit}
                onClear={handleJwtClear}
              />
            )}
          </div>

          <button
            onClick={toggleMode}
            aria-label={resolvedMode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={resolvedMode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            style={styles.iconBtn}
          >
            {resolvedMode === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </header>

      {/* ── Desktop Model Sub-Navigation Bar ── */}
      {!isMobile && (
        <nav style={styles.tabBar} aria-label="OSCAL Models">
          <NavLink to="/" end style={() => tabStyle(location.pathname === "/")}>
            Overview
          </NavLink>
          {oscalModels.map((m) => {
            const loadedEntries = loadedByModel(m.key);
            const loaded = loadedEntries.length > 0 || isLoaded(m.key);
            const loadedTitle = loadedEntries.length > 0 ? loadedEntries.join("\n") : undefined;
            if (m.disabled) {
              return (
                <span
                  key={m.key}
                  style={{
                    ...tabStyle(false),
                    opacity: 0.45,
                    cursor: "default",
                    pointerEvents: "none",
                  }}
                  title="Coming soon"
                >
                  <StatusDot color={colors.gray} loaded={false} />
                  {m.label}
                </span>
              );
            }
            return (
              <NavLink
                key={m.key}
                to={m.path}
                title={loadedTitle}
                style={() => tabStyle(location.pathname.startsWith(m.path))}
              >
                <StatusDot color={loaded ? m.color : colors.gray} loaded={loaded} />
                {m.label}
                {loadedEntries.length > 1 && <DocumentCountBadge count={loadedEntries.length} title={loadedTitle} />}
              </NavLink>
            );
          })}

          <NavLink
            to="/docs"
            style={({ isActive }) => ({
              ...tabStyle(isActive),
              marginLeft: "auto",
              color: isActive ? colors.orange : colors.textMuted,
            })}
          >
            OSCAL Docs
          </NavLink>
        </nav>
      )}

      {/* ── Mobile Menu Overlay ── */}
      {isMobile && menuOpen && (
        <>
          <div style={styles.menuBackdrop} />
          <div ref={menuRef} style={styles.mobileMenu}>
            <div style={{ padding: "10px 16px", borderBottom: `1px solid ${colors.border}`, display: "flex", flexWrap: "wrap", gap: 6, backgroundColor: colors.surfaceMuted }}>
              <a href={mainGrcHref} style={styles.navExtLink}>&larr; Main GRC UI</a>
              <a href={droneHref} style={styles.navExtLink}>Drone</a>
              <a href={apiDocsHref} style={styles.navExtLink}>API Docs</a>
            </div>
            <MobileMenuItem to="/" label="Overview" isActive={location.pathname === "/"} onTap={() => setMenuOpen(false)} />
            {oscalModels.map((m) => {
              if (m.disabled) return null;
              const loadedEntries = loadedByModel(m.key);
              const loaded = loadedEntries.length > 0 || isLoaded(m.key);
              const loadedTitle = loadedEntries.length > 0 ? loadedEntries.join("\n") : undefined;
              return (
                <MobileMenuItem
                  key={m.key}
                  to={m.path}
                  label={loadedEntries.length > 1 ? `${m.label} (${loadedEntries.length})` : m.label}
                  title={loadedTitle}
                  isActive={location.pathname.startsWith(m.path)}
                  dot={{ color: loaded ? m.color : colors.gray, loaded }}
                  onTap={() => setMenuOpen(false)}
                />
              );
            })}
            <MobileMenuItem to="/docs" label="OSCAL Documentation" isActive={location.pathname.startsWith("/docs")} onTap={() => setMenuOpen(false)} />
          </div>
        </>
      )}

      {/* ── Page Content ── */}
      <main style={{ ...styles.main, padding: isMobile ? 12 : "18px 20px" }}>
        <Outlet />
      </main>

      {/* ── Footer ── */}
      <footer style={styles.footer}>
        <span style={{ fontSize: 12, color: colors.textMuted, fontFamily: fonts.sans }}>
          {brand.footerText}
        </span>
        <span style={{ color: colors.border }}>|</span>
        <NavLink to="/docs" style={styles.footerLink}>Documentation</NavLink>
        <NavLink to="/privacy" style={styles.footerLink}>Privacy Policy</NavLink>
        <a href={mainGrcHref} style={styles.footerLink}>Main GRC Workspace</a>
      </footer>
    </div>
  );
}

/* ── Small presentational helpers ── */

/** Popover for entering / viewing / clearing an access token */
function JwtPopover({
  token,
  draft,
  setDraft,
  onSubmit,
  onClear,
}: {
  token: string | null;
  draft: string;
  setDraft: (v: string) => void;
  onSubmit: () => void;
  onClear: () => void;
}) {
  const popoverStyle: CSSProperties = {
    position: "absolute",
    top: "calc(100% + 8px)",
    right: 0,
    width: 320,
    padding: 16,
    backgroundColor: colors.card,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.md,
    boxShadow: shadows.lg,
    zIndex: 200,
    display: "flex",
    flexDirection: "column",
    gap: 10,
  };
  const labelStyle: CSSProperties = {
    fontSize: 12,
    fontWeight: 700,
    fontFamily: fonts.sans,
    color: colors.textPrimary,
    marginBottom: 2,
  };
  const inputStyle: CSSProperties = {
    width: "100%",
    padding: "8px 10px",
    fontSize: 12,
    fontFamily: fonts.mono,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.sm,
    backgroundColor: colors.bg,
    color: colors.textPrimary,
    boxSizing: "border-box",
  };
  const btnBase: CSSProperties = {
    padding: "6px 14px",
    fontSize: 13,
    fontWeight: 600,
    fontFamily: fonts.sans,
    border: "none",
    borderRadius: radii.sm,
    cursor: "pointer",
  };

  return (
    <div style={popoverStyle} onClick={(e) => e.stopPropagation()}>
      <div style={labelStyle}>
        {token ? "Access Token Loaded" : "Load Registry Access Token"}
      </div>

      {token ? (
        <>
          <div
            style={{
              ...inputStyle,
              wordBreak: "break-all",
              maxHeight: 80,
              overflowY: "auto",
              opacity: 0.75,
              fontSize: 11,
            }}
          >
            {token.slice(0, 10)}{"\u2022".repeat(20)}{token.slice(-6)}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={onClear}
              style={{
                ...btnBase,
                backgroundColor: colors.red,
                color: colors.white,
                flex: 1,
              }}
            >
              Clear Token
            </button>
          </div>
        </>
      ) : (
        <>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSubmit();
              }
            }}
            placeholder="Paste your registry access token here..."
            rows={3}
            style={{
              ...inputStyle,
              resize: "vertical" as const,
            }}
          />
          {draft.trim() && !isValidBearerTokenFormat(draft.trim()) && (
            <div style={{ fontSize: 11, color: colors.red, lineHeight: 1.3 }}>
              Not a valid bearer token format.
            </div>
          )}
          <button
            onClick={onSubmit}
            disabled={!draft.trim() || !isValidBearerTokenFormat(draft.trim())}
            style={{
              ...btnBase,
              backgroundColor: draft.trim() && isValidBearerTokenFormat(draft.trim()) ? colors.orange : colors.paleGray,
              color: colors.white,
            }}
          >
            Save Token
          </button>
        </>
      )}

      <div style={{ fontSize: 11, color: colors.textMuted, lineHeight: 1.4 }}>
        Stored in sessionStorage and sent as a Bearer token only to OSCAL registry/API requests.
        Clears when the tab closes.
      </div>
    </div>
  );
}

function StatusDot({ color, loaded }: { color: string; loaded: boolean }) {
  return (
    <span
      style={{
        width: 8,
        height: 8,
        borderRadius: "50%",
        backgroundColor: loaded ? color : colors.border,
        display: "inline-block",
        marginRight: 7,
        flexShrink: 0,
        boxSizing: "content-box" as const,
        border: loaded ? `2px solid ${colors.loadedDot}` : "2px solid transparent",
        boxShadow: loaded ? `0 0 0 1px ${alpha(colors.loadedDot, 30)}` : "none",
      }}
    />
  );
}

function loadedEntriesForModel(oscal: ReturnType<typeof useOscal>, modelKey: string): string[] {
  switch (modelKey) {
    case "catalog": return oscal.catalog ? [`Catalog: ${documentDisplayName(oscal.catalog)}`] : [];
    case "profile": return oscal.profile ? [`Profile: ${documentDisplayName(oscal.profile)}`] : [];
    case "component-definition": return oscal.componentDefinition ? [`Component Definition: ${documentDisplayName(oscal.componentDefinition)}`] : [];
    case "ssp": return [
      ...(oscal.ssp ? [`Main SSP: ${documentDisplayName(oscal.ssp)}`] : []),
      ...oscal.leveragedSsps.map((entry, i) => `Leveraged SSP ${i + 1}: ${documentDisplayName(entry)}`),
    ];
    case "assessment-plan": return oscal.assessmentPlan ? [`Assessment Plan: ${documentDisplayName(oscal.assessmentPlan)}`] : [];
    case "assessment-results": return oscal.assessmentResults ? [`Assessment Results: ${documentDisplayName(oscal.assessmentResults)}`] : [];
    case "poam": return oscal.poam ? [`POA&M: ${documentDisplayName(oscal.poam)}`] : [];
    default: return [];
  }
}

function documentDisplayName(entry: { data: unknown; fileName: string; sourceUrl?: string | null }): string {
  const raw = entry.data as Record<string, unknown> | null;
  const model = unwrapOscalModel(raw);
  const metadata = model?.metadata as Record<string, unknown> | undefined;
  const title = typeof metadata?.title === "string" ? markupLineText(metadata.title) : "";
  const source = entry.sourceUrl ? ` — ${entry.sourceUrl}` : "";
  return title && title !== entry.fileName ? `${title} (${entry.fileName})${source}` : `${entry.fileName}${source}`;
}

function unwrapOscalModel(raw: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!raw) return null;
  for (const key of ["catalog", "profile", "component-definition", "system-security-plan", "assessment-plan", "assessment-results", "plan-of-action-and-milestones"]) {
    if (raw[key] && typeof raw[key] === "object") return raw[key] as Record<string, unknown>;
  }
  return raw;
}

function DocumentCountBadge({ count, title }: { count: number; title?: string }) {
  return (
    <span title={title} style={{
      marginLeft: 6,
      padding: "1px 6px",
      borderRadius: radii.sm,
      backgroundColor: alpha(colors.darkGreen, 12),
      color: colors.darkGreen,
      border: `1px solid ${alpha(colors.darkGreen, 28)}`,
      fontSize: 10,
      fontWeight: 700,
      fontVariantNumeric: "tabular-nums",
      lineHeight: "16px",
    }}>
      {count}
    </span>
  );
}

function MobileMenuItem({ to, label, isActive, title, dot, onTap }: {
  to: string; label: string; isActive: boolean;
  title?: string;
  dot?: { color: string; loaded: boolean };
  onTap: () => void;
}) {
  return (
    <NavLink
      to={to}
      onClick={onTap}
      title={title}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "13px 18px",
        fontSize: 14,
        fontWeight: isActive ? 700 : 500,
        fontFamily: fonts.sans,
        color: isActive ? colors.orange : colors.textPrimary,
        textDecoration: "none",
        backgroundColor: isActive ? alpha(colors.orange, 8) : "transparent",
        borderBottom: `1px solid ${colors.border}`,
        minHeight: 46,
      }}
    >
      {dot && <StatusDot color={dot.color} loaded={dot.loaded} />}
      {label}
    </NavLink>
  );
}

/* ── Style helpers ── */

function tabStyle(isActive: boolean): CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    padding: "10px 14px",
    fontSize: 13,
    fontWeight: isActive ? 700 : 600,
    fontFamily: fonts.sans,
    color: isActive ? colors.orange : colors.textMuted,
    textDecoration: "none",
    borderBottom: isActive
      ? `2px solid ${colors.orange}`
      : "2px solid transparent",
    transition: "color .15s, border-color .15s",
    whiteSpace: "nowrap",
  };
}

const styles: Record<string, CSSProperties> = {
  shell: {
    display: "flex",
    flexDirection: "column",
    minHeight: "100vh",
    backgroundColor: colors.bg,
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "0 20px",
    height: 54,
    backgroundColor: colors.darkNavy,
    color: colors.textPrimary,
    borderBottom: `1px solid ${colors.border}`,
    position: "sticky",
    top: 0,
    zIndex: 100,
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    textDecoration: "none",
    color: colors.orange,
    minHeight: 40,
  },
  brandText: {
    fontSize: 17,
    fontWeight: 800,
    fontFamily: fonts.sans,
    letterSpacing: "-0.01em",
    color: colors.orange,
    whiteSpace: "nowrap",
  },
  brandSubTag: {
    fontSize: 11,
    fontWeight: 700,
    fontFamily: fonts.sans,
    color: colors.textMuted,
    backgroundColor: colors.surfaceSubtle,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.sm,
    padding: "2px 8px",
    whiteSpace: "nowrap",
  },
  navExtLink: {
    display: "inline-flex",
    alignItems: "center",
    padding: "6px 11px",
    border: `1px solid ${colors.border}`,
    borderRadius: radii.sm,
    backgroundColor: colors.card,
    color: colors.textMuted,
    fontSize: 12.5,
    fontWeight: 600,
    fontFamily: fonts.sans,
    textDecoration: "none",
    whiteSpace: "nowrap",
    transition: "background-color .15s, color .15s",
  },
  iconBtn: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.card,
    border: `1px solid ${colors.border}`,
    color: colors.textMuted,
    cursor: "pointer",
    flexShrink: 0,
  } as CSSProperties,
  tabBar: {
    display: "flex",
    alignItems: "center",
    gap: 2,
    backgroundColor: colors.card,
    borderBottom: `1px solid ${colors.border}`,
    padding: "0 20px",
    overflowX: "auto",
    position: "sticky",
    top: 54,
    zIndex: 99,
  },
  main: {
    flex: 1,
    padding: "18px 20px",
    maxWidth: "98%",
    width: "100%",
    margin: "0 auto",
  },
  /* ── Mobile-specific ── */
  hamburger: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: 36,
    height: 36,
    fontSize: 20,
    color: colors.textPrimary,
    background: colors.card,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.sm,
    cursor: "pointer",
  },
  menuBackdrop: {
    position: "fixed" as const,
    inset: 0,
    top: 54,
    backgroundColor: colors.surfaceOverlay,
    zIndex: 98,
  },
  mobileMenu: {
    position: "fixed" as const,
    top: 54,
    left: 0,
    right: 0,
    maxHeight: "calc(100vh - 54px)",
    overflowY: "auto" as const,
    backgroundColor: colors.card,
    borderBottom: `1px solid ${colors.border}`,
    boxShadow: shadows.lg,
    zIndex: 99,
  },
  footer: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    padding: "14px 20px",
    borderTop: `1px solid ${colors.border}`,
    backgroundColor: colors.card,
  } as CSSProperties,
  footerLink: {
    fontSize: 12,
    fontFamily: fonts.sans,
    color: colors.textMuted,
    textDecoration: "none",
  } as CSSProperties,
};
