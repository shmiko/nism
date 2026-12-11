/* ═══════════════════════════════════════════════════════════════════════════
   Layout — Exact GRC Command Center Top Navigation Bar + OSCAL Model Bar
   Matches public/index2.html (.top-nav) and public/drone.html navigation.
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

  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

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

  const activeModel = oscalModels.find((m) => location.pathname.startsWith(m.path));
  const mobileLabel = activeModel ? activeModel.label : (location.pathname.startsWith("/docs") ? "OSCAL Docs" : "OSCAL Viewer");

  return (
    <div className="grc-shell">
      {/* ── Top Bar (matches public/index2.html .top-nav) ── */}
      <header className="grc-top-nav">
        <a href={mainGrcHref} className="grc-brand">
          <img src={brandLogoSrc} alt="Logo" style={{ width: 28, height: 28 }} />
          <span>{brand.appName}</span>
        </a>

        <div className="grc-nav-tabs">
          <a href={mainGrcHref} className="grc-tab-btn">&larr; Main GRC UI</a>
          <a href={droneHref} className="grc-tab-btn ext-link">Drone</a>
          <NavLink to="/" end className="grc-tab-btn active">
            OSCAL Viewer
          </NavLink>
          <a href={apiDocsHref} className="grc-tab-btn ext-link">API Docs</a>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div style={{ position: "relative" }} ref={jwtRef}>
            <button
              type="button"
              onClick={() => { setJwtOpen((v) => !v); setJwtDraft(""); }}
              aria-label={isAuthenticated ? "Token loaded — click to manage" : "Load access token"}
              title={isAuthenticated ? "Registry access token loaded — click to manage" : "Load registry access token"}
              className="grc-icon-btn"
              style={isAuthenticated ? {
                backgroundColor: colors.successBg,
                borderColor: colors.successBorder,
                color: colors.successFg,
              } : undefined}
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
            type="button"
            onClick={toggleMode}
            aria-label={resolvedMode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={resolvedMode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="grc-icon-btn"
          >
            {resolvedMode === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          <button
            ref={hamburgerRef}
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
            className="grc-menu-toggle"
          >
            <span style={{ color: colors.textMuted }}>{mobileLabel}</span>
            <span>{menuOpen ? "\u2715" : "\u2630"}</span>
          </button>
        </div>
      </header>

      {/* ── Mobile Dropdown Menu Overlay ── */}
      {isMobile && menuOpen && (
        <>
          <div style={styles.menuBackdrop} />
          <div ref={menuRef} style={styles.mobileMenu}>
            <div style={{ padding: "10px 14px", borderBottom: `1px solid ${colors.border}`, display: "flex", flexWrap: "wrap", gap: 6, backgroundColor: colors.surfaceMuted }}>
              <a href={mainGrcHref} className="grc-tab-btn ext-link">&larr; Main GRC UI</a>
              <a href={droneHref} className="grc-tab-btn ext-link">Drone</a>
              <a href={apiDocsHref} className="grc-tab-btn ext-link">API Docs</a>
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

      {/* ── Main Content Container (matching .app-container) ── */}
      <main className="grc-app-container">
        {/* ── GRC-Styled OSCAL Model Switcher Bar ── */}
        <nav className="grc-subnav-bar" aria-label="OSCAL Models">
          <NavLink
            to="/"
            end
            className={({ isActive }) => `grc-tab-btn${isActive ? " active" : ""}`}
          >
            Overview
          </NavLink>
          {oscalModels.map((m) => {
            const loadedEntries = loadedByModel(m.key);
            const loaded = loadedEntries.length > 0 || isLoaded(m.key);
            const loadedTitle = loadedEntries.length > 0 ? loadedEntries.join("\n") : undefined;
            const active = location.pathname.startsWith(m.path);
            if (m.disabled) {
              return (
                <span key={m.key} className="grc-tab-btn" style={{ opacity: 0.45, cursor: "default" }} title="Coming soon">
                  {m.label}
                </span>
              );
            }
            return (
              <NavLink
                key={m.key}
                to={m.path}
                title={loadedTitle}
                className={`grc-tab-btn${active ? " active" : ""}`}
              >
                {loaded && <StatusDot active={active} />}
                <span>{m.label}</span>
                {loadedEntries.length > 1 && <DocumentCountBadge count={loadedEntries.length} active={active} title={loadedTitle} />}
              </NavLink>
            );
          })}

          <NavLink
            to="/docs"
            className={({ isActive }) => `grc-tab-btn grc-subnav-spacer${isActive ? " active" : " ext-link"}`}
          >
            OSCAL Docs
          </NavLink>
        </nav>

        <Outlet />
      </main>

      {/* ── Footer (matching public/drone.html footer) ── */}
      <footer className="grc-footer">
        <span>{brand.footerText}</span>
        <span style={{ color: colors.border }}>|</span>
        <NavLink to="/docs" style={styles.footerLink}>OSCAL Docs</NavLink>
        <NavLink to="/privacy" style={styles.footerLink}>Data Handling</NavLink>
        <a href={mainGrcHref} style={styles.footerLink}>Main GRC Workspace</a>
      </footer>
    </div>
  );
}

/* ── Small presentational helpers ── */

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
    width: 310,
    padding: 14,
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
  };
  const inputStyle: CSSProperties = {
    width: "100%",
    padding: "7px 9px",
    fontSize: 12,
    fontFamily: fonts.mono,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.sm,
    backgroundColor: colors.bg,
    color: colors.textPrimary,
  };

  return (
    <div style={popoverStyle} onClick={(e) => e.stopPropagation()}>
      <div style={labelStyle}>
        {token ? "Access Token Loaded" : "Load Registry Access Token"}
      </div>

      {token ? (
        <>
          <div style={{ ...inputStyle, wordBreak: "break-all", maxHeight: 72, overflowY: "auto", opacity: 0.75, fontSize: 11 }}>
            {token.slice(0, 10)}{"\u2022".repeat(20)}{token.slice(-6)}
          </div>
          <button
            type="button"
            onClick={onClear}
            className="grc-btn"
            style={{ backgroundColor: colors.red, borderColor: colors.red, color: colors.white }}
          >
            Clear Token
          </button>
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
            style={{ ...inputStyle, resize: "vertical" as const }}
          />
          {draft.trim() && !isValidBearerTokenFormat(draft.trim()) && (
            <div style={{ fontSize: 11, color: colors.red }}>
              Not a valid bearer token format.
            </div>
          )}
          <button
            type="button"
            onClick={onSubmit}
            disabled={!draft.trim() || !isValidBearerTokenFormat(draft.trim())}
            className="grc-btn primary"
            style={!draft.trim() || !isValidBearerTokenFormat(draft.trim()) ? { opacity: 0.45, cursor: "not-allowed" } : undefined}
          >
            Save Token
          </button>
        </>
      )}

      <div style={{ fontSize: 11, color: colors.textMuted, lineHeight: 1.4 }}>
        Stored in sessionStorage for this browser tab and sent only to OSCAL registry endpoints.
      </div>
    </div>
  );
}

function StatusDot({ active }: { active: boolean }) {
  return (
    <span
      style={{
        width: 7,
        height: 7,
        borderRadius: "50%",
        backgroundColor: active ? "#86efac" : colors.loadedDot,
        display: "inline-block",
        flexShrink: 0,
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

function DocumentCountBadge({ count, active, title }: { count: number; active: boolean; title?: string }) {
  return (
    <span title={title} style={{
      padding: "0 5px",
      borderRadius: 4,
      backgroundColor: active ? "rgba(255,255,255,0.22)" : alpha(colors.darkGreen, 14),
      color: active ? "#ffffff" : colors.darkGreen,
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
        padding: "12px 16px",
        fontSize: 13.5,
        fontWeight: isActive ? 700 : 600,
        fontFamily: fonts.sans,
        color: isActive ? "#ffffff" : colors.textPrimary,
        textDecoration: "none",
        backgroundColor: isActive ? colors.orange : "transparent",
        borderBottom: `1px solid ${colors.border}`,
      }}
    >
      {dot?.loaded && <StatusDot active={isActive} />}
      {label}
    </NavLink>
  );
}

const styles: Record<string, CSSProperties> = {
  menuBackdrop: {
    position: "fixed" as const,
    inset: 0,
    top: 52,
    backgroundColor: colors.surfaceOverlay,
    zIndex: 98,
  },
  mobileMenu: {
    position: "fixed" as const,
    top: 52,
    left: 0,
    right: 0,
    maxHeight: "calc(100vh - 52px)",
    overflowY: "auto" as const,
    backgroundColor: colors.card,
    borderBottom: `1px solid ${colors.border}`,
    boxShadow: shadows.lg,
    zIndex: 99,
  },
  footerLink: {
    fontSize: 12,
    fontFamily: fonts.sans,
    color: colors.textMuted,
    textDecoration: "none",
  } as CSSProperties,
};
