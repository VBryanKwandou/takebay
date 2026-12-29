"use client";

import React, { useState } from "react";
import { Download, Film, X } from "lucide-react";
import { ExportFormat, runExport } from "@/lib/engine/exporters";
import { TakebayProject } from "@/lib/engine/types";
import { renderSequenceToVideo } from "@/lib/client/compositor";

interface ExportModalProps {
  project: TakebayProject;
  onClose: () => void;
}

const NLE_FORMATS: Array<{ id: ExportFormat; label: string; target: string }> = [
  { id: "fcpxml", label: "FCPXML 1.10", target: "Final Cut Pro · DaVinci Resolve" },
  { id: "premiere", label: "Premiere XML", target: "Adobe Premiere Pro" },
  { id: "edl", label: "CMX 3600 EDL", target: "Avid Media Composer" },
  { id: "capcut", label: "CapCut Draft", target: "CapCut Desktop (draft_content.json)" },
  { id: "otio", label: "OpenTimelineIO", target: "Pipeline adapters" },
  { id: "srt", label: "SRT Captions", target: "YouTube · players" },
  { id: "vtt", label: "WebVTT", target: "Web video" },
  { id: "json", label: "Project JSON", target: "Takebay backup" },
];

export function ExportModal({ project, onClose }: ExportModalProps) {
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");

  const downloadText = (format: ExportFormat) => {
    const out = runExport(project, format);
    const blob = new Blob([out.content], { type: `${out.mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = out.filename;
    a.click();
    URL.revokeObjectURL(url);
    setMessage(`Downloaded ${out.filename}`);
  };

  const renderVideo = async () => {
    setRendering(true);
    setProgress(0);
    setMessage("Rendering frames locally in browser...");
    try {
      const res = await renderSequenceToVideo(project, {
        onProgress: (p) => setProgress(p),
      });
      const url = URL.createObjectURL(res.blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "takebay"}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      setMessage(`Rendered ${res.duration.toFixed(1)}s WebM video (${Math.round(res.blob.size / 1024)} KB).`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Render failed.");
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg rounded-xl border border-[var(--border-strong)] bg-[var(--bg-panel)] p-5 shadow-[var(--shadow-popover)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--ink-primary)]">Export sequence</h2>
          <button type="button" onClick={onClose} aria-label="Close export dialog" className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Browser Video Render */}
        <div className="mb-4 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-base)] p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Film className="h-5 w-5 text-[var(--accent)]" />
              <div>
                <div className="text-sm font-semibold text-[var(--ink-primary)]">Render Video (WebM)</div>
                <div className="text-[11px] text-[var(--ink-muted)]">Rendered in your browser tab, zero upload.</div>
              </div>
            </div>
            <button
              type="button"
              onClick={renderVideo}
              disabled={rendering}
              className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {rendering ? `${progress}%` : "Render"}
            </button>
          </div>
          {rendering && (
            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div className="h-full bg-[var(--accent)] transition-[width] duration-150" style={{ width: `${progress}%` }} />
            </div>
          )}
        </div>

        {/* NLE Handoff Formats */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {NLE_FORMATS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => downloadText(f.id)}
              className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 py-2 text-left hover:border-[var(--accent)]"
            >
              <div>
                <div className="text-xs font-semibold text-[var(--ink-primary)]">{f.label}</div>
                <div className="text-[10.5px] text-[var(--ink-muted)]">{f.target}</div>
              </div>
              <Download className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
            </button>
          ))}
        </div>

        {message && (
          <p className="mt-3 rounded border border-[var(--border-hairline)] bg-[var(--bg-void)] px-3 py-2 font-mono text-[11px] text-[var(--ink-secondary)]">
            {message}
          </p>
        )}
      </div>
    </div>
  );
}
