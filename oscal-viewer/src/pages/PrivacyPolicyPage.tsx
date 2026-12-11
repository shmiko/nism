/* ═══════════════════════════════════════════════════════════════════════════
   Privacy Policy — Describes data handling inside GRC Command Center's OSCAL Viewer.
   ═══════════════════════════════════════════════════════════════════════════ */

import { type CSSProperties } from "react";
import { colors, fonts, radii } from "../theme/tokens";
import useIsMobile from "../hooks/useIsMobile";

export default function PrivacyPolicyPage() {
  const isMobile = useIsMobile();

  return (
    <div style={{ maxWidth: 800, margin: "0 auto", padding: isMobile ? "16px 12px" : "24px 20px" }}>
      <h1 style={s.heading}>OSCAL Viewer Data Handling</h1>
      <p style={s.updated}>GRC Command Center Standalone Workbench</p>

      <section style={s.section}>
        <h2 style={s.subheading}>Local File Processing</h2>
        <p style={s.text}>
          Local OSCAL JSON files you upload or drop into this viewer are parsed entirely in your browser session. They are not persisted to GRC Command Center&apos;s compliance databases or written to server storage.
        </p>
      </section>

      <section style={s.section}>
        <h2 style={s.subheading}>Session State &amp; Tokens</h2>
        <ul style={s.list}>
          <li style={s.listItem}>Loaded OSCAL documents stay in memory for the current browser tab.</li>
          <li style={s.listItem}>Optional registry access tokens are stored in <code style={s.code}>sessionStorage</code> and cleared automatically when the tab closes.</li>
          <li style={s.listItem}>Display theme mode (<code style={s.code}>light</code> / <code style={s.code}>dark</code>) is stored in <code style={s.code}>localStorage</code>.</li>
          <li style={s.listItem}>No third-party analytics scripts or advertising trackers are loaded.</li>
        </ul>
      </section>

      <section style={s.section}>
        <h2 style={s.subheading}>Remote URL Proxy</h2>
        <p style={s.text}>
          When loading a remote OSCAL document via URL or resolving cross-origin upstream imports, requests route through GRC Command Center&apos;s built-in Express proxy (<code style={s.code}>/__proxy</code>) to bypass browser CORS restrictions. The proxy validates public HTTP/HTTPS destinations, rejects internal/private network addresses, enforces strict timeout and payload size caps, and forwards only JSON-like responses.
        </p>
      </section>
    </div>
  );
}

const s: Record<string, CSSProperties> = {
  heading: {
    fontSize: "1.5rem",
    fontWeight: 700,
    fontFamily: fonts.sans,
    color: colors.textPrimary,
    margin: "0 0 4px",
  },
  updated: {
    fontSize: 13,
    color: colors.textMuted,
    marginBottom: 24,
  },
  section: {
    marginBottom: 22,
    backgroundColor: colors.card,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.md,
    padding: "16px 20px",
  },
  subheading: {
    fontSize: 15.5,
    fontWeight: 700,
    fontFamily: fonts.sans,
    color: colors.textPrimary,
    marginBottom: 8,
  },
  text: {
    fontSize: 13.5,
    lineHeight: 1.65,
    color: colors.textSecondary,
    margin: 0,
  },
  list: {
    margin: 0,
    paddingLeft: 20,
  },
  listItem: {
    fontSize: 13.5,
    lineHeight: 1.75,
    color: colors.textSecondary,
  },
  code: {
    fontFamily: fonts.mono,
    fontSize: 12.5,
    backgroundColor: colors.surfaceSubtle,
    padding: "1px 5px",
    borderRadius: radii.sm,
  },
};
