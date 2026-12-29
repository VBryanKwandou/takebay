"use client";

import React, { useState } from "react";
import { Download, Film, Terminal, X } from "lucide-react";
import { ExportFormat, runExport } from "@/lib/engine/exporters";
import { buildFfmpegRenderPlan } from "@/lib/engine/ffmpeg-plan";
import { TakebayProject } from "@/lib/engine/types";
import { renderSequenceToVideo } from "@/lib/client/compositor";
import { renderSequenceMp4WithFfmpeg } from "@/lib/client/ffmpeg-engine";

interface ExportModalProps {
  project: TakebayProject;
  blobStore?: Map<string, Blob>;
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

export function ExportModal({ project, blobStore, onClose }: ExportModalProps) {
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadText = (format: ExportFormat) => {
    const out = runExport(project, format);
    downloadBlob(new Blob([out.content], { type: `${out.mime};charset=utf-8` }), out.filename);
    setMessage(`Downloaded ${out.filename}`);
  };

  const downloadFfmpegScript = () => {
    const plan = buildFfmpegRenderPlan(project);
    const script = `#!/usr/bin/env bash\n# Takebay FFmpeg render plan for ${plan.sequenceName}\nset -euo pipefail\n${plan.shellCommand}\n`;
    downloadBlob(new Blob([script], { type: "text/x-shellscript;charset=utf-8" }), `${plan.filename.replace(/\.mp4$/, "")}.sh`);
    setMessage(`Downloaded ${plan.filename.replace(/\.mp4$/, "")}.sh`);
  };

  const renderMp4Ffmpeg = async () => {
    setRendering(true);
    setProgress(5);
    setMessage("Loading FFmpeg WebAssembly...");
    try {
      const res = await renderSequenceMp4WithFfmpeg(project, blobStore ?? new Map(), (pct, status) => {
        setProgress(pct);
        setMessage(status);
      });
      downloadBlob(res.blob, res.filename);
      setMessage(
        `Rendered ${res.filename} (${Math.round(res.sizeBytes / 1024)} KB, ${res.durationSec}s) in ${(res.elapsedMs / 1000).toFixed(1)}s via FFmpeg.`,
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "FFmpeg MP4 render failed.");
    } finally {
      setRendering(false);
    }
  };

  const renderWebm = async () => {
    setRendering(true);
    setProgress(0);
    setMessage("Rendering WebM frames in browser...");
    try {
      const res = await renderSequenceToVideo(project, {
        onProgress: (p) => setProgress(p),
      });
      const filename = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "takebay"}.webm`;
      downloadBlob(res.blob, filename);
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

        {/* Real FFmpeg H.264 MP4 Render */}
        <div className="mb-3 rounded-lg border border-[var(--accent)]/50 bg-[var(--bg-base)] p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Film className="h-5 w-5 text-[var(--accent)]" />
              <div>
                <div className="text-sm font-semibold text-[var(--ink-primary)]">Render MP4 (FFmpeg)</div>
                <div className="text-[11px] text-[var(--ink-muted)]">Real H.264/AAC encode in browser WASM, zero server upload.</div>
              </div>
            </div>
            <button
              type="button"
              onClick={renderMp4Ffmpeg}
              disabled={rendering}
              className="rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {rendering ? `${progress}%` : "Render MP4"}
            </button>
          </div>
          {rendering && (
            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div className="h-full bg-[var(--accent)] transition-[width] duration-150" style={{ width: `${progress}%` }} />
            </div>
          )}
        </div>

        {/* Quick WebM + FFmpeg CLI script */}
        <div className="mb-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={renderWebm}
            disabled={rendering}
            className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 py-2 text-left hover:border-[var(--accent)] disabled:opacity-50"
          >
            <div>
              <div className="text-xs font-semibold text-[var(--ink-primary)]">Render WebM</div>
              <div className="text-[10.5px] text-[var(--ink-muted)]">Canvas + MediaRecorder</div>
            </div>
            <Download className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
          </button>
          <button
            type="button"
            onClick={downloadFfmpegScript}
            className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 py-2 text-left hover:border-[var(--accent)]"
          >
            <div>
              <div className="text-xs font-semibold text-[var(--ink-primary)]">FFmpeg CLI (.sh)</div>
              <div className="text-[10.5px] text-[var(--ink-muted)]">Filtergraph render script</div>
            </div>
            <Terminal className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
          </button>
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
