/* ═══════════════════════════════════════════════════════════════════════════
   Home Page — GRC Command Center OSCAL Viewer Overview
   Mirrors public/index2.html Snapshot hero banner and intro cards.
   ═══════════════════════════════════════════════════════════════════════════ */

import { Link, useNavigate } from "react-router-dom";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type DragEvent, type FormEvent } from "react";
import { FolderOpen, Upload } from "lucide-react";
import { alpha, colors, oscalModels, radii, shadows } from "../theme/tokens";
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

const MODEL_TAGS: Record<string, string> = {
  catalog: "Controls & Parameters",
  profile: "Baseline Tailoring",
  "component-definition": "Architecture & Modules",
  ssp: "System Security Plan",
  "assessment-plan": "Audit Scope",
  "assessment-results": "Findings & Evidence",
  poam: "Remediation Plan",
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
  const navigate = useNavigate();
  const oscal = useOscal();
  const { token } = useAuth();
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

  const loadedCount = oscalModels.filter((m) => oscal.isLoaded(m.key)).length;

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="grc-intro-shell"
      style={{ position: "relative" }}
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

      {/* ── Hero Banner (matches public/index2.html Snapshot hero-banner) ── */}
      <section className="grc-hero-banner">
        <div className="grc-hero-pill">&#9670; Standalone NIST OSCAL Workbench</div>
        <h1 className="grc-hero-title">OSCAL Document Viewer</h1>
        <p className="grc-hero-sub">
          Inspect local or remote NIST OSCAL JSON artifacts across all seven core models, drag and drop files directly into your browser session, and resolve upstream Profile &amp; Catalog import chains via the built-in server proxy.
        </p>

        <div className="grc-hero-controls">
          <form onSubmit={handleUrlSubmit} className="grc-hero-search-form">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="Paste remote OSCAL JSON URL (e.g. https://raw.githubusercontent.com/.../catalog.json)"
              aria-label="Remote OSCAL JSON URL"
              className="grc-hero-search-input"
            />
            <button
              type="submit"
              disabled={loadingRemote || !urlInput.trim()}
              className="grc-btn primary"
              style={loadingRemote || !urlInput.trim() ? { opacity: 0.6, cursor: "not-allowed" } : undefined}
            >
              {loadingRemote ? "Loading..." : "Open URL"}
            </button>
          </form>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="grc-hero-btn-white"
          >
            <FolderOpen size={15} />
            <span>Upload OSCAL JSON</span>
          </button>
        </div>

        <div className="grc-hero-chips">
          <span>Quick samples:</span>
          {SAMPLE_DOCUMENTS.map((sample) => (
            <button
              key={sample.file}
              type="button"
              disabled={loadingRemote}
              onClick={() => void loadRemoteUrl(resolveViewerAssetUrl(sample.file), sample.file.split("/").pop(), false)}
              className="grc-hero-chip"
            >
              {sample.label}
            </button>
          ))}
        </div>

        <div className="grc-hero-metrics">
          <div>
            <div className="grc-hero-metric-val">7 OSCAL Models</div>
            <div className="grc-hero-metric-lbl">Catalog, Profile, Component, SSP, AP, AR &amp; POA&amp;M</div>
          </div>
          <div>
            <div className="grc-hero-metric-val">Session Privacy</div>
            <div className="grc-hero-metric-lbl">Local uploads stay in-browser ({loadedCount} active)</div>
          </div>
          <div>
            <div className="grc-hero-metric-val">Import Graph Resolution</div>
            <div className="grc-hero-metric-lbl">Traces SSP &rarr; Profile &rarr; Catalog dependencies</div>
          </div>
          <div>
            <div className="grc-hero-metric-val">Server URL Proxy</div>
            <div className="grc-hero-metric-lbl">Cross-origin GitHub &amp; registry URL support</div>
          </div>
        </div>
      </section>

      {/* ── Model Cards Section (matches public/index2.html intro-grid cards) ── */}
      <div className="grc-section-head">
        <h2>OSCAL Document Models</h2>
        <span>Select a model workspace or drop any OSCAL JSON file anywhere on this page</span>
      </div>

      <section className="grc-intro-grid">
        {oscalModels.map((m) => {
          const loaded = oscal.isLoaded(m.key);
          return (
            <article key={m.key} className="grc-intro-card">
              <div>
                <div className="grc-intro-card-top">
                  <span className={`grc-intro-tag${loaded ? " loaded" : ""}`}>
                    {loaded ? "Loaded in Session" : (MODEL_TAGS[m.key] || "OSCAL Model")}
                  </span>
                  <span style={{ fontSize: "0.75rem", color: colors.textMuted }}>JSON / URL</span>
                </div>
                <h3>{m.label}</h3>
                <p>{m.description}</p>
              </div>
              <div className="grc-intro-foot">
                <span style={{ fontSize: "0.75rem", color: colors.textMuted }}>
                  {loaded ? "Ready to inspect" : "Drop file or open"}
                </span>
                <Link to={m.path} className="grc-btn primary">
                  Open &rarr;
                </Link>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  dropHint: {
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    padding: "10px 16px",
    borderRadius: radii.md,
    backgroundColor: colors.orange,
    color: colors.white,
    boxShadow: shadows.lg,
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
    padding: "10px 12px",
    borderRadius: radii.sm,
    backgroundColor: colors.errorBg,
    border: `1px solid ${colors.statusFailBorder}`,
    color: colors.dangerFg,
    fontSize: 12.5,
    fontWeight: 600,
  },
};
