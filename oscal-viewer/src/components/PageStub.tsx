/* ═══════════════════════════════════════════════════════════════════════════
   PageStub — GRC Command styled model header & upload prompt
   ═══════════════════════════════════════════════════════════════════════════ */

import type { CSSProperties, ReactNode } from "react";
import { Upload } from "lucide-react";
import { colors, fonts, shadows, radii } from "../theme/tokens";

interface PageStubProps {
  title: string;
  description: string;
  accentColor: string;
  icon: ReactNode;
  children?: ReactNode;
}

export default function PageStub({
  title,
  description,
  accentColor,
  icon,
  children,
}: PageStubProps) {
  return (
    <div>
      {/* Model Summary Header Card (matching .control-card / .dash-card) */}
      <div
        style={{
          ...styles.hero,
          borderLeft: `4px solid ${accentColor}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ color: accentColor }}>{icon}</span>
          <h1 style={styles.title}>{title}</h1>
        </div>
        <p style={styles.desc}>{description}</p>
      </div>

      {/* Content area — either children or a default upload prompt */}
      {children ?? (
        <div style={styles.uploadZone}>
          <Upload size={36} style={{ color: colors.textMuted }} />
          <p style={{ marginTop: 10, fontSize: 14, color: colors.textPrimary }}>
            Drop an OSCAL <strong>{title}</strong> JSON file here, or click to browse
          </p>
          <p style={{ fontSize: 12, color: colors.textMuted, marginTop: 4 }}>
            Supports OSCAL JSON format
          </p>
        </div>
      )}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  hero: {
    backgroundColor: colors.card,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.md,
    padding: "16px 20px",
    marginBottom: 16,
    boxShadow: shadows.sm,
  },
  title: {
    fontSize: "1.25rem",
    fontFamily: fonts.sans,
    fontWeight: 800,
    color: colors.textPrimary,
    margin: 0,
  },
  desc: {
    marginTop: 6,
    fontSize: 13.5,
    color: colors.textMuted,
    lineHeight: 1.5,
  },
  uploadZone: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    border: `2px dashed ${colors.border}`,
    borderRadius: radii.md,
    padding: "40px 24px",
    backgroundColor: colors.card,
    textAlign: "center",
    cursor: "pointer",
    transition: "border-color .15s",
  },
};
