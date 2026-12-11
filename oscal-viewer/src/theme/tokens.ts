/* ═══════════════════════════════════════════════════════════════════════════
   Design Tokens — GRC Command Center Palette & Layout Alignment
   Colors resolve to CSS custom properties injected by applyTheme().
   ═══════════════════════════════════════════════════════════════════════════ */

import { buildCssVarColors } from "./applyTheme";
import { brand } from "./themeConfig";

/* ── Colors (CSS variable references) ── */
export const colors = buildCssVarColors();

/**
 * Create a transparent variant of any CSS variable color.
 */
export function alpha(cssVar: string, pct: number = 5): string {
  return `color-mix(in srgb, ${cssVar} ${pct}%, transparent)`;
}

/* ── Typography (exact match to public/styles2.css) ── */
export const fonts = {
  sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace',
} as const;

/* ── Spacing scale (px) ── */
export const space = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

/* ── Border radii (matching GRC Command) ── */
export const radii = {
  sm: 6,
  md: 8,
  lg: 12,
  pill: 9999,
} as const;

/* ── Shadows (flat GRC Command card depth) ── */
export const shadows = {
  sm: "0 1px 2px rgba(0, 0, 0, 0.03)",
  md: "0 1px 3px rgba(15, 23, 42, 0.06)",
  lg: "0 10px 24px rgba(15, 23, 42, 0.12)",
};

/* ── OSCAL model metadata ── */
export interface OscalModel {
  key: string;
  label: string;
  path: string;
  description: string;
  color: string;
  disabled?: boolean;
}

export const oscalModels: OscalModel[] = [
  {
    key: "catalog",
    label: "Catalog",
    path: "/catalog",
    description: "Browse security and privacy control hierarchies, statements, guidance, and parameters.",
    color: colors.brightBlue,
  },
  {
    key: "profile",
    label: "Profile",
    path: "/profile",
    description: "Inspect control selections, tailoring, and upstream catalog imports.",
    color: colors.cobalt,
  },
  {
    key: "component-definition",
    label: "Component Definition",
    path: "/component-definition",
    description: "Review reusable technical components, capabilities, and implemented control narratives.",
    color: colors.brightCyan,
  },
  {
    key: "ssp",
    label: "SSP",
    path: "/ssp",
    description: "System Security Plan — inspect system characteristics, leveraged authorizations, and control implementation.",
    color: colors.darkGreen,
  },
  {
    key: "assessment-plan",
    label: "Assessment Plan",
    path: "/assessment-plan",
    description: "Examine planned scope, objectives, tasks, and reviewed controls from an imported SSP.",
    color: colors.navy,
  },
  {
    key: "assessment-results",
    label: "Assessment Results",
    path: "/assessment-results",
    description: "Audit control observations, findings, and pass/fail status across assessment runs.",
    color: colors.darkGreen,
  },
  {
    key: "poam",
    label: "POA&M",
    path: "/poam",
    description: "Plan of Action and Milestones — track open findings, risks, and remediation milestones.",
    color: colors.yellow,
  },
];

/* ── Re-export brand info for convenience ── */
export { brand };
