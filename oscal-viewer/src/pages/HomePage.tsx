/* ═══════════════════════════════════════════════════════════════════════════
   Home Page — GRC Command Center OSCAL Viewer Dashboard
   Provides local JSON upload / drag-and-drop, remote URL loader, sample
   artifacts, and direct cards for all 7 OSCAL models.
   ═══════════════════════════════════════════════════════════════════════════ */

import { Link, useNavigate } from "react-router-dom";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type DragEvent, type FormEvent } from "react";
import { FileJson, FolderOpen, Globe, Grid3X3, Shield, TriangleAlert, Upload } from "lucide-react";
import { alpha, colors, fonts, oscalModels, shadows, radii, brand } from "../theme/tokens";
import useIsMobile from "../hooks/useIsMobile";
import { useOscal, type Catalog } from "../context/OscalContext";
import { useAuth, authFetch } from "../context/AuthContext";
import { fileNameFromUrl } from "../hooks/useUrlDocument";
import { resolveViewerAssetUrl } from "../utils/basePath";

type UploadModelKey = "catalog" | "profile" | "component-definition" | "ssp" | "assessment-plan" | "assessment-results" | "poam";

interface DetectedOscalDocument {
  modelKey: UploadModelKey;
  payload: unknown;
}

const MODEL_PATHS: Record<UploadModelKey, string> = {
  catalog: "/catalog",
  profile: "/profile",
  "component-definition": "/component-definition",
  ssp: "/ssp",
  "assessment-plan": "/assessment-plan",
  "assessment-results": "/assessment-results",
  poam: "/poam",
};

const SAMPLE_DOCUMENTS: { label: string; file: string }[] = [
  { label: "Catalog", file: "samples/catalog-basic.json" },
  { label: "Profile", file: "samples/profile-basic.json" },
  { label: "Component Def", file: "samples/component-definition-example.json" },
  { label: "SSP", file: "samples/ssp-example.json" },
  { label: "Assessment Plan", file: "samples/assessment-plan-ifa.json" },
  { label: "Assessment Results", file: "samples/assessment-results-ifa.json" },
  { label: "POA&M", file: "samples/poam-ifa.json" },
];

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function detectOscalDocument(json: unknown): DetectedOscalDocument | null {
  const obj = asObject(json);
  if (!obj) return null;

  if (asObject(obj.catalog)) return { modelKey: "catalog", payload: obj.catalog };
  if (asObject(obj.profile)) return { modelKey: "profile", payload: obj.profile };
  if (asObject(obj["component-definition"])) return { modelKey: "component-definition", payload: obj["component-definition"] };
  if (asObject(obj["system-security-plan"])) return { modelKey: "ssp", payload: json };
  if (asObject(obj["assessment-plan"])) return { modelKey: "assessment-plan", payload: json };
  if (asObject(obj["assessment-results"])) return { modelKey: "assessment-results", payload: obj["assessment-results"] };
  if (asObject(obj["plan-of-action-and-milestones"])) return { modelKey: "poam", payload: obj["plan-of-action-and-milestones"] };

  if (asObject(obj.metadata)) {
    if (Array.isArray(obj.groups) || Array.isArray(obj.controls)) return { modelKey: "catalog", payload: json };
    if (Array.isArray(obj.imports)) return { modelKey: "profile", payload: json };
    if (Array.isArray(obj.components) || Array.isArray(obj.capabilities)) return { modelKey: "component-definition", payload: json };
    if (obj["system-characteristics"] || obj["system-implementation"] || obj["control-implementation"] || obj["import-profile"]) return { modelKey: "ssp", payload: json };
    if (obj["import-ssp"] && (obj["reviewed-controls"] || obj.tasks || obj["assessment-assets"])) return { modelKey: "assessment-plan", payload: json };
    if (obj["import-ap"] || obj.results) return { modelKey: "assessment-results", payload: json };
    if (obj.risks || obj.findings || obj["poam-items"] || obj["local-definitions"]) return { modelKey: "poam", payload: json };
  }

  return null;
}

function hasDraggedFiles(dataTransfer: DataTransfer | null): boolean {
  return Boolean(dataTransfer && Array.from(dataTransfer.types).includes("Files"));
}

function isFileDrag(e: DragEvent): boolean {
  return hasDraggedFiles(e.dataTransfer);
}

export default function HomePage() {
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const oscal = useOscal();
  const { token } = useAuth();
  const [notesOpen, setNotesOpen] = useState(false);
  const [draggingFile, setDraggingFile] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [loadingRemote, setLoadingRemote] = useState(false);
  const dragDepth = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const storeDetectedDocument = useCallback((detected: DetectedOscalDocument, fileName: string, sourceUrl: string | null = null) => {
    switch (detected.modelKey) {
      case "catalog": oscal.setCatalog(detected.payload as Catalog, fileName, sourceUrl); break;
      case "profile": oscal.setProfile(detected.payload, fileName, sourceUrl); break;
      case "component-definition": oscal.setComponentDefinition(detected.payload, fileName, sourceUrl); break;
      case "ssp": oscal.setSsp(detected.payload, fileName, sourceUrl); break;
      case "assessment-plan": oscal.setAssessmentPlan(detected.payload, fileName, sourceUrl); break;
      case "assessment-results": oscal.setAssessmentResults(detected.payload, fileName, sourceUrl); break;
      case "poam": oscal.setPoam(detected.payload, fileName, sourceUrl); break;
    }
    navigate(MODEL_PATHS[detected.modelKey]);
  }, [navigate, oscal]);

  const uploadFile = useCallback((file: File) => {
    setUploadError("");
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const json = JSON.parse(String(e.target?.result ?? ""));
        const detected = detectOscalDocument(json);
        if (!detected) throw new Error("Could not identify the OSCAL model in this JSON file.");
        storeDetectedDocument(detected, file.name);
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : "Failed to upload OSCAL document.");
      }
    };
    reader.onerror = () => setUploadError("Failed to read file.");
    reader.readAsText(file);
  }, [storeDetectedDocument]);

  const loadRemoteUrl = useCallback(async (targetUrl: string, displayName?: string, recordSourceUrl = true) => {
    const cleanUrl = targetUrl.trim();
    if (!cleanUrl) return;
    setUploadError("");
    setLoadingRemote(true);
    try {
      const res = await authFetch(cleanUrl, token, { timeoutMs: 20_000 });
      if (!res.ok) {
        let msg = `HTTP ${res.status}: ${res.statusText}`;
        try {
          const errJson = await res.json() as { error?: string };
          if (errJson?.error) msg = errJson.error;
        } catch {
          /* ignore non-JSON error payload */
        }
        throw new Error(msg);
      }
      const json = await res.json();
      const detected = detectOscalDocument(json);
      if (!detected) throw new Error("Could not identify the OSCAL model in this remote JSON document.");
      storeDetectedDocument(detected, displayName || fileNameFromUrl(cleanUrl), recordSourceUrl ? cleanUrl : null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to load OSCAL document from URL.");
    } finally {
      setLoadingRemote(false);
    }
  }, [storeDetectedDocument, token]);

  const handleUrlSubmit = (e: FormEvent) => {
    e.preventDefault();
    void loadRemoteUrl(urlInput);
  };

  const handleDragEnter = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepth.current += 1;
    setDraggingFile(true);
  }, []);

  const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
    setDraggingFile(true);
  }, []);

  const handleDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDraggingFile(false);
  }, []);

  const handleDrop = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepth.current = 0;
    setDraggingFile(false);
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
  }, [uploadFile]);

  useEffect(() => {
    const handleWindowDragEnter = (e: globalThis.DragEvent) => {
      if (!hasDraggedFiles(e.dataTransfer)) return;
      e.preventDefault();
      setDraggingFile(true);
    };
    const handleWindowDragOver = (e: globalThis.DragEvent) => {
      if (!hasDraggedFiles(e.dataTransfer)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      setDraggingFile(true);
    };
    const handleWindowDrop = (e: globalThis.DragEvent) => {
      if (!hasDraggedFiles(e.dataTransfer)) return;
      e.preventDefault();
      dragDepth.current = 0;
      setDraggingFile(false);
      const file = e.dataTransfer?.files?.[0];
      if (file) uploadFile(file);
    };
    const handleWindowDragLeave = (e: globalThis.DragEvent) => {
      if (e.clientX > 0 && e.clientY > 0 && e.clientX < window.innerWidth && e.clientY < window.innerHeight) return;
      dragDepth.current = 0;
      setDraggingFile(false);
    };
    const handleWindowDragEnd = () => {
      dragDepth.current = 0;
      setDraggingFile(false);
    };

    window.addEventListener("dragenter", handleWindowDragEnter);
    window.addEventListener("dragover", handleWindowDragOver);
    window.addEventListener("drop", handleWindowDrop);
    window.addEventListener("dragleave", handleWindowDragLeave);
    window.addEventListener("dragend", handleWindowDragEnd);
    return () => {
      window.removeEventListener("dragenter", handleWindowDragEnter);
      window.removeEventListener("dragover", handleWindowDragOver);
      window.removeEventListener("drop", handleWindowDrop);
      window.removeEventListener("dragleave", handleWindowDragLeave);
      window.removeEventListener("dragend", handleWindowDragEnd);
    };
  }, [uploadFile]);

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={styles.pageWrap}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) uploadFile(file);
          e.target.value = "";
        }}
      />

      {draggingFile && (
        <div style={styles.dragOverlay}>
          <div style={styles.dragFrame}>
            <div style={styles.dropHint}>
              <Upload size={18} />
              <span>Drop OSCAL JSON to inspect</span>
            </div>
          </div>
        </div>
      )}

      {uploadError && <div style={styles.uploadError}>{uploadError}</div>}

      {/* ── Primary GRC Command Workbench Banner ── */}
      <section style={{ ...styles.banner, ...(isMobile ? { padding: "14px 16px", marginBottom: 16 } : {}) }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Shield size={isMobile ? 22 : 26} style={{ color: colors.orange, flexShrink: 0 }} />
            <div>
              <h1 style={{ ...styles.heading, ...(isMobile ? { fontSize: "1.15rem" } : {}) }}>{brand.heading}</h1>
              <p style={{ ...styles.subtitle, ...(isMobile ? { fontSize: 12.5 } : {}) }}>
                Inspect local or remote NIST OSCAL JSON documents across all seven OSCAL models inside GRC Command Center.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            style={styles.primaryBtn}
          >
            <FolderOpen size={15} />
            <span>Upload OSCAL JSON</span>
          </button>
        </div>

        {/* ── Remote URL Loader & Sample Strip ── */}
        <form onSubmit={handleUrlSubmit} style={styles.urlForm}>
          <div style={{ position: "relative", flex: 1, minWidth: isMobile ? "100%" : 280 }}>
            <Globe size={15} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: colors.textMuted, pointerEvents: "none" }} />
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste remote OSCAL JSON URL (e.g. https://raw.githubusercontent.com/.../catalog.json)"
              aria-label="Remote OSCAL JSON URL"
              style={styles.urlInput}
            />
          </div>
          <button
            type="submit"
            disabled={loadingRemote || !urlInput.trim()}
            style={{
              ...styles.secondaryBtn,
              opacity: loadingRemote || !urlInput.trim() ? 0.55 : 1,
            }}
          >
            {loadingRemote ? "Loading..." : "Open URL"}
          </button>
        </form>

        <div style={styles.sampleRow}>
          <span style={{ fontSize: 12, fontWeight: 700, color: colors.textMuted, display: "inline-flex", alignItems: "center", gap: 5 }}>
            <FileJson size={13} />
            Samples:
          </span>
          {SAMPLE_DOCUMENTS.map((sample) => (
            <button
              key={sample.file}
              type="button"
              disabled={loadingRemote}
              onClick={() => void loadRemoteUrl(resolveViewerAssetUrl(sample.file), sample.file.split("/").pop(), false)}
              style={styles.sampleBtn}
            >
              {sample.label}
            </button>
          ))}
        </div>

        {/* Notes — full on desktop, collapsible on mobile */}
        {isMobile ? (
          <div style={{ marginTop: 10 }}>
            <button
              type="button"
              onClick={() => setNotesOpen((v) => !v)}
              style={styles.notesToggle}
            >
              <Shield size={12} style={{ color: colors.orange, flexShrink: 0 }} />
              <span>Workspace &amp; Import Notes</span>
              <span style={{ marginLeft: "auto", fontSize: 10 }}>{notesOpen ? "\u25B2" : "\u25BC"}</span>
            </button>
            {notesOpen && (
              <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                <div style={{ ...styles.noteCard, padding: "8px 10px" }}>
                  <div style={styles.noteHeader}>
                    <Shield size={14} style={{ color: colors.orange, flexShrink: 0 }} />
                    <span style={styles.noteLabel}>Standalone Session</span>
                  </div>
                  <p style={{ ...styles.noteText, fontSize: 12 }}>
                    Uploaded files stay in your browser session and are not written to GRC Command databases.
                  </p>
                </div>
                <div style={{ ...styles.noteCard, padding: "8px 10px" }}>
                  <div style={styles.noteHeader}>
                    <TriangleAlert size={14} style={{ color: colors.yellow, flexShrink: 0 }} />
                    <span style={styles.noteLabel}>Import Resolution</span>
                  </div>
                  <p style={{ ...styles.noteText, fontSize: 12 }}>
                    Cross-origin remote URLs and nested upstream imports automatically route through GRC Command&apos;s server proxy.
                  </p>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div style={styles.notesRow}>
            <div style={styles.noteCard}>
              <div style={styles.noteHeader}>
                <Shield size={15} style={{ color: colors.orange, flexShrink: 0 }} />
                <span style={styles.noteLabel}>Standalone Session</span>
              </div>
              <p style={styles.noteText}>
                Local OSCAL uploads stay in browser session memory without altering your ISM, NIST, ZTA, or SoA database records. Drop any OSCAL JSON file anywhere on this screen to auto-detect its model.
              </p>
            </div>
            <div style={styles.noteCard}>
              <div style={styles.noteHeader}>
                <TriangleAlert size={15} style={{ color: colors.yellow, flexShrink: 0 }} />
                <span style={styles.noteLabel}>Import Resolution</span>
              </div>
              <p style={styles.noteText}>
                Downstream models (SSP, Component Definition, Assessment Plan) resolve upstream catalog references. Cross-origin remote URLs are fetched via the GRC Command server proxy.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* ── Model Cards Grid ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: isMobile ? 10 : 14 }}>
        <Grid3X3 size={16} style={{ color: colors.textMuted }} />
        <h2 style={{ fontSize: isMobile ? 14 : 15, fontWeight: 700, color: colors.textPrimary, margin: 0 }}>
          OSCAL Models
        </h2>
      </div>

      <div style={{ ...styles.grid, ...(isMobile ? { gridTemplateColumns: "1fr 1fr", gap: 10 } : {}) }}>
        {oscalModels.map((m) => {
          const loaded = oscal.isLoaded(m.key);
          const inner = (
            <div
              style={{
                ...(isMobile ? styles.cardMobile : styles.card),
                borderTop: `3px solid ${m.disabled ? colors.gray : m.color}`,
                ...(m.disabled ? { opacity: 0.45, cursor: "default", filter: "grayscale(50%)" } : {}),
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                <span
                  style={{
                    display: "inline-block",
                    width: 9,
                    height: 9,
                    borderRadius: "50%",
                    backgroundColor: m.disabled ? colors.gray : m.color,
                  }}
                />
                {loaded && (
                  <span style={styles.loadedTag}>Loaded</span>
                )}
              </div>
              <h3 style={{
                ...(isMobile ? styles.cardTitleMobile : styles.cardTitle),
                color: m.disabled ? colors.gray : colors.textPrimary,
              }}>{m.label}</h3>
              {!isMobile && <p style={styles.cardDesc}>{m.description}</p>}
              {m.disabled
                ? <span style={{ fontSize: isMobile ? 10 : 12, fontWeight: 500, color: colors.gray, fontStyle: "italic" }}>Coming soon</span>
                : <span style={{ ...(isMobile ? styles.cardLinkMobile : styles.cardLink) }}>Open Model &rarr;</span>}
            </div>
          );
          return m.disabled ? (
            <div key={m.key} style={{ textDecoration: "none" }}>{inner}</div>
          ) : (
            <Link key={m.key} to={m.path} style={{ textDecoration: "none" }}>{inner}</Link>
          );
        })}
      </div>

      {/* Subtle link to Docs */}
      <div style={{ textAlign: "center", marginTop: isMobile ? 18 : 26, paddingBottom: 8 }}>
        <Link
          to="/docs"
          style={{ fontSize: 12.5, color: colors.textMuted, textDecoration: "none", fontFamily: fonts.sans, fontWeight: 600 }}
        >
          View OSCAL Documentation &rarr;
        </Link>
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  pageWrap: {
    minHeight: "calc(100vh - 160px)",
    position: "relative",
  },
  dropHint: {
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    padding: "10px 16px",
    borderRadius: radii.md,
    backgroundColor: colors.orange,
    color: colors.white,
    boxShadow: shadows.lg,
    fontFamily: fonts.sans,
    fontSize: 13,
    fontWeight: 700,
  },
  dragOverlay: {
    position: "fixed",
    inset: 0,
    zIndex: 1000,
    padding: 18,
    backgroundColor: alpha(colors.orange, 12),
    pointerEvents: "none",
  },
  dragFrame: {
    width: "100%",
    height: "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    border: `2px dashed ${colors.orange}`,
    borderRadius: radii.lg,
    backgroundColor: alpha(colors.orange, 8),
  },
  uploadError: {
    marginBottom: 12,
    padding: "10px 12px",
    borderRadius: radii.sm,
    backgroundColor: colors.errorBg,
    border: `1px solid ${colors.statusFailBorder}`,
    color: colors.dangerFg,
    fontSize: 12.5,
    fontFamily: fonts.sans,
    fontWeight: 600,
  },
  banner: {
    backgroundColor: colors.card,
    border: `1px solid ${colors.border}`,
    borderLeft: `4px solid ${colors.orange}`,
    borderRadius: radii.md,
    padding: "20px 24px",
    marginBottom: 22,
    boxShadow: shadows.sm,
  },
  heading: {
    fontSize: "1.45rem",
    fontFamily: fonts.sans,
    fontWeight: 800,
    color: colors.textPrimary,
    margin: 0,
  },
  subtitle: {
    fontSize: 13.5,
    color: colors.textMuted,
    lineHeight: 1.5,
    marginTop: 2,
    marginBottom: 0,
  },
  primaryBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: 7,
    padding: "8px 14px",
    backgroundColor: colors.orange,
    color: colors.white,
    border: `1px solid ${colors.orange}`,
    borderRadius: radii.sm,
    fontSize: 13,
    fontWeight: 600,
    whiteSpace: "nowrap",
  },
  secondaryBtn: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "8px 14px",
    backgroundColor: colors.card,
    color: colors.textPrimary,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.sm,
    fontSize: 13,
    fontWeight: 600,
    whiteSpace: "nowrap",
  },
  urlForm: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 14,
  },
  urlInput: {
    width: "100%",
    padding: "8px 10px 8px 32px",
    border: `1px solid ${colors.border}`,
    borderRadius: radii.sm,
    fontSize: 13,
    fontFamily: fonts.sans,
    backgroundColor: colors.bg,
    color: colors.textPrimary,
  },
  sampleRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
  },
  sampleBtn: {
    padding: "4px 9px",
    border: `1px solid ${colors.border}`,
    borderRadius: radii.sm,
    backgroundColor: colors.surfaceMuted,
    color: colors.textSecondary,
    fontSize: 11.5,
    fontWeight: 600,
    fontFamily: fonts.sans,
  },
  notesRow: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 12,
    marginTop: 14,
  },
  noteCard: {
    backgroundColor: colors.surfaceMuted,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.sm,
    padding: "10px 12px",
  },
  noteHeader: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    marginBottom: 4,
  },
  noteLabel: {
    fontSize: 11.5,
    fontWeight: 700,
    textTransform: "uppercase" as const,
    letterSpacing: "0.04em",
    color: colors.textPrimary,
  },
  noteText: {
    fontSize: 12.5,
    lineHeight: 1.5,
    color: colors.textSecondary,
    margin: 0,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
    gap: 14,
  },
  card: {
    backgroundColor: colors.card,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.md,
    padding: "16px 18px",
    boxShadow: shadows.sm,
    transition: "border-color .15s, box-shadow .15s",
    cursor: "pointer",
    height: "100%",
  },
  loadedTag: {
    fontSize: 10.5,
    fontWeight: 700,
    padding: "2px 7px",
    borderRadius: radii.sm,
    backgroundColor: colors.statusPassBg,
    color: colors.statusPassFg,
    border: `1px solid ${colors.statusPassBorder}`,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: 700,
    fontFamily: fonts.sans,
    margin: 0,
    marginBottom: 6,
  },
  cardDesc: {
    fontSize: 12.5,
    color: colors.textMuted,
    lineHeight: 1.55,
    marginBottom: 10,
  },
  cardLink: {
    fontSize: 12.5,
    fontWeight: 600,
    color: colors.orange,
  },

  /* Mobile-specific */
  notesToggle: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    width: "100%",
    padding: "6px 10px",
    fontSize: 11,
    fontWeight: 600,
    fontFamily: fonts.sans,
    color: colors.textPrimary,
    backgroundColor: colors.surfaceMuted,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.sm,
    cursor: "pointer",
    textTransform: "uppercase" as const,
    letterSpacing: "0.04em",
  } as CSSProperties,
  cardMobile: {
    backgroundColor: colors.card,
    border: `1px solid ${colors.border}`,
    borderRadius: radii.sm,
    padding: "12px",
    boxShadow: shadows.sm,
    cursor: "pointer",
    height: "100%",
    display: "flex",
    flexDirection: "column" as const,
    justifyContent: "center",
    alignItems: "flex-start",
  } as CSSProperties,
  cardTitleMobile: {
    fontSize: 13,
    fontWeight: 700,
    fontFamily: fonts.sans,
    margin: "0 0 4px",
    lineHeight: 1.25,
  } as CSSProperties,
  cardLinkMobile: {
    fontSize: 11.5,
    fontWeight: 600,
    color: colors.orange,
  } as CSSProperties,
};
