/* ═══════════════════════════════════════════════════════════════════════════
   GRC Command Center Brand Theme
   Matches public/styles2.css slate/cobalt light workspace + semantic status.
   ═══════════════════════════════════════════════════════════════════════════ */

import type { ThemeDefinition, ThemeColors } from "../themeContract";

const lightColors: ThemeColors = {
  /* ── Tier 1: Primary ── */
  navy: "#0f172a",         /* slate-900 heading ink (>=17:1 on card) */
  orange: "#2563eb",       /* GRC Command primary cobalt accent */
  yellow: "#d97706",       /* amber warning highlight */
  gray: "#64748b",         /* slate-500 muted text */

  /* ── Tier 2: Secondary ── */
  darkNavy: "#ffffff",     /* sticky white header surface matching GRC Command */
  brightBlue: "#2563eb",   /* interactive link / focus blue */
  paleGray: "#e2e8f0",     /* subtle 1px structural border */
  black: "#0f172a",        /* primary body ink */

  /* ── Tier 3: Accent ── */
  cobalt: "#1d4ed8",       /* >=6.7:1 on white card */
  mint: "#0d9488",
  darkGreen: "#15803d",    /* >=5.1:1 on white card */
  brightCyan: "#0284c7",
  purple: "#6d28d9",       /* >=7.0:1 on white card */
  blueGray: "#475569",     /* >=7.5:1 on white card */
  paleOrange: "#3b82f6",
  neonYellow: "#eab308",

  /* ── Semantic / UI ── */
  white: "#ffffff",
  bg: "#f8fafc",           /* GRC Command canvas background */
  card: "#ffffff",         /* GRC Command card surface */
  red: "#b91c1c",          /* >=6.5:1 on white card */

  /* ── Status (Assessment Results & Controls) ── */
  statusPassBg: "#dcfce7",
  statusPassFg: "#15803d",
  statusPassBorder: "#86efac",
  statusFailBg: "#fee2e2",
  statusFailFg: "#b91c1c",
  statusFailBorder: "#fca5a5",
  statusErrorBg: "#fef9c3",
  statusErrorFg: "#a16207",
  statusErrorBorder: "#fde047",
  statusNaBg: "#f1f5f9",
  statusNaFg: "#475569",
  statusNaBorder: "#cbd5e1",

  /* ── Surface variants ── */
  surfaceSubtle: "#f1f5f9",
  surfaceMuted: "#f8fafc",
  surfaceOverlay: "rgba(15, 23, 42, 0.35)",

  /* ── Feedback / semantic ── */
  dropzoneBg: "#eff6ff",
  errorBg: "#fef2f2",
  warningBg: "#fefce8",
  successBg: "#dcfce7",
  successFg: "#15803d",
  successBorder: "#86efac",
  dangerBg: "#fee2e2",
  dangerFg: "#b91c1c",

  /* ── Tint backgrounds ── */
  tintOrange: "#eff6ff",
  tintGreen: "#dcfce7",
  tintBlue: "#e0f2fe",
  tintPurple: "#f3e8ff",
  tintYellow: "#fef9c3",

  /* ── Text ── */
  textPrimary: "#0f172a",
  textSecondary: "#334155",
  textMuted: "#64748b",
  textOnAccent: "#ffffff",

  /* ── Borders ── */
  border: "#e2e8f0",
  borderSubtle: "#f1f5f9",

  /* ── Misc ── */
  loadedDot: "#16a34a",
  shadow: "rgba(15, 23, 42, 0.08)",

  /* ── Code / markup ── */
  codeBg: "#f1f5f9",
  codeFg: "#0f172a",
  codeBorder: "#cbd5e1",

  /* ── Severity / risk ── */
  riskLowBg: "#dcfce7",
  riskLowFg: "#15803d",
  riskModerateBg: "#fef9c3",
  riskModerateFg: "#a16207",
  riskHighBg: "#fee2e2",
  riskHighFg: "#b91c1c",
  riskCriticalBg: "#7f1d1d",
  riskCriticalFg: "#fef2f2",
};

const darkColors: ThemeColors = {
  /* ── Tier 1: Primary ── */
  navy: "#e2e8f0",
  orange: "#60a5fa",
  yellow: "#fbbf24",
  gray: "#94a3b8",

  /* ── Tier 2: Secondary ── */
  darkNavy: "#0f172a",
  brightBlue: "#38bdf8",
  paleGray: "#334155",
  black: "#f1f5f9",

  /* ── Tier 3: Accent ── */
  cobalt: "#60a5fa",
  mint: "#2dd4bf",
  darkGreen: "#34d399",
  brightCyan: "#22d3ee",
  purple: "#c084fc",
  blueGray: "#cbd5e1",
  paleOrange: "#93c5fd",
  neonYellow: "#fde047",

  /* ── Semantic / UI ── */
  white: "#ffffff",
  bg: "#0b1120",
  card: "#111827",
  red: "#f87171",

  /* ── Status (Assessment Results) ── */
  statusPassBg: "#14532d",
  statusPassFg: "#86efac",
  statusPassBorder: "#22c55e",
  statusFailBg: "#7f1d1d",
  statusFailFg: "#fca5a5",
  statusFailBorder: "#ef4444",
  statusErrorBg: "#78350f",
  statusErrorFg: "#fde68a",
  statusErrorBorder: "#f59e0b",
  statusNaBg: "#1e293b",
  statusNaFg: "#cbd5e1",
  statusNaBorder: "#475569",

  /* ── Surface variants ── */
  surfaceSubtle: "#1e293b",
  surfaceMuted: "#0f172a",
  surfaceOverlay: "rgba(0, 0, 0, 0.55)",

  /* ── Feedback / semantic ── */
  dropzoneBg: "#172554",
  errorBg: "#450a0a",
  warningBg: "#422006",
  successBg: "#14532d",
  successFg: "#86efac",
  successBorder: "#16a34a",
  dangerBg: "#450a0a",
  dangerFg: "#fca5a5",

  /* ── Tint backgrounds ── */
  tintOrange: "#172554",
  tintGreen: "#064e3b",
  tintBlue: "#0c4a6e",
  tintPurple: "#3b0764",
  tintYellow: "#422006",

  /* ── Text ── */
  textPrimary: "#f1f5f9",
  textSecondary: "#cbd5e1",
  textMuted: "#94a3b8",
  textOnAccent: "#ffffff",

  /* ── Borders ── */
  border: "#334155",
  borderSubtle: "#1e293b",

  /* ── Misc ── */
  loadedDot: "#4ade80",
  shadow: "rgba(0, 0, 0, 0.45)",

  /* ── Code / markup ── */
  codeBg: "#1e293b",
  codeFg: "#e2e8f0",
  codeBorder: "#475569",

  /* ── Severity / risk ── */
  riskLowBg: "#14532d",
  riskLowFg: "#86efac",
  riskModerateBg: "#78350f",
  riskModerateFg: "#fde68a",
  riskHighBg: "#7f1d1d",
  riskHighFg: "#fca5a5",
  riskCriticalBg: "#991b1b",
  riskCriticalFg: "#fef2f2",
};

const grccommand: ThemeDefinition = {
  id: "grccommand",

  brand: {
    appName: "OSCAL Viewer",
    heading: "OSCAL Document Viewer",
    tagline: "GRC Command Center",
    footerText: "GRC Command Center — NIST OSCAL Workbench",
    pageTitle: "OSCAL Viewer — GRC Command Center",
    favicon: "./grccommand.svg",
    logoText: "G",
    logoUrl: "./grccommand.svg",
  },

  colors: lightColors,
  darkColors,
};

export default grccommand;
