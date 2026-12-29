"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Grid3x3,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { CREW_COLORS, TakebayProject } from "@/lib/engine/types";
import { getActiveSequence } from "@/lib/engine/ops";
import { renderSequenceFrame } from "@/lib/client/compositor";
import { getPerfProfile } from "@/lib/client/device-tier";

interface StagePlayerProps {
  project: TakebayProject;
  playheadTime: number;
  duration: number;
  isPlaying: boolean;
  muted: boolean;
  ecoMode: boolean;
  mediaVersion?: number;
  selectedClipId: string | null;
  mediaCache: React.MutableRefObject<Map<string, HTMLVideoElement | HTMLImageElement>>;
  onTogglePlay: () => void;
  onToggleMute: () => void;
  onToggleEco: () => void;
  onSeek: (timeSec: number) => void;
  onMoveSelectedOverlay?: (dxNorm: number, dyNorm: number) => void;
}

function fmtTimecode(sec: number, fps = 30): string {
  const s = Math.max(0, sec);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(Math.floor(s % 60)).padStart(2, "0");
  const ff = String(Math.floor((s - Math.floor(s)) * fps)).padStart(2, "0");
  return `${mm}:${ss},${ff}`;
}

export function StagePlayer({
  project,
  playheadTime,
  duration,
  isPlaying,
  muted,
  ecoMode,
  mediaVersion = 0,
  selectedClipId,
  mediaCache,
  onTogglePlay,
  onToggleMute,
  onToggleEco,
  onSeek,
  onMoveSelectedOverlay,
}: StagePlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const [safeZone, setSafeZone] = useState(false);
  const [seekTick, setSeekTick] = useState(0);

  const seq = getActiveSequence(project);
  const stageCursor = project.cursors.find((c) => c.active && typeof c.stageX === "number");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const profile = getPerfProfile(ecoMode);
    const isVert = seq.height > seq.width;
    const rw = isVert ? profile.maxWidthPortrait : profile.maxWidthLandscape;
    const rh = Math.round((rw * seq.height) / seq.width);
    if (canvas.width !== rw || canvas.height !== rh) {
      canvas.width = rw;
      canvas.height = rh;
    }

    // Sync real HTMLVideoElement playback & seeking cleanly
    const activeIds = new Set<string>();
    for (const clip of seq.clips) {
      if (clip.kind !== "audio" && clip.assetId && playheadTime >= clip.start && playheadTime < clip.start + clip.duration) {
        activeIds.add(clip.assetId);
        const el = mediaCache.current.get(clip.assetId);
        if (el instanceof HTMLVideoElement) {
          el.muted = muted;
          el.playbackRate = Math.max(0.25, Math.min(4, clip.speed.rate || 1));
          const maxDur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration - 0.05 : 9999;
          const rawTarget = clip.inPoint + (playheadTime - clip.start) * (clip.speed.rate || 1);
          const target = Math.max(0, Math.min(maxDur, rawTarget));
          if (!el.onseeked) {
            el.onseeked = () => setSeekTick((t) => t + 1);
          }
          if (Math.abs(el.currentTime - target) > (isPlaying ? 0.28 : 0.08)) {
            try {
              el.currentTime = target;
            } catch {
              // ignore seek before metadata
            }
          }
          if (isPlaying && el.paused && el.readyState >= 2) {
            void el.play().catch(() => {});
          } else if (!isPlaying && !el.paused) {
            el.pause();
          }
        }
      }
    }

    // Pause inactive videos to conserve memory/CPU
    for (const [id, el] of mediaCache.current.entries()) {
      if (!activeIds.has(id) && el instanceof HTMLVideoElement && !el.paused) {
        el.pause();
      }
    }

    renderSequenceFrame(ctx, rw, rh, {
      project,
      sequence: seq,
      timeSec: playheadTime,
      selectedClipId,
      showSafeZone: safeZone,
      ecoMode,
      mediaCache: mediaCache.current,
    });
  }, [project, seq, playheadTime, selectedClipId, safeZone, ecoMode, muted, isPlaying, mediaVersion, seekTick, mediaCache]);

  const handleFullscreen = () => {
    if (!wrapRef.current) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrapRef.current.requestFullscreen();
  };

  return (
    <section ref={wrapRef} className="flex min-h-0 flex-1 flex-col bg-[var(--bg-void)]">
      {/* Canvas stage viewport */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4">
        <div
          className="relative max-h-full max-w-full overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-black"
          style={{ aspectRatio: `${seq.width} / ${seq.height}`, maxHeight: "100%", height: seq.height >= seq.width ? "100%" : "auto", width: seq.width > seq.height ? "100%" : "auto" }}
        >
          <canvas
            ref={canvasRef}
            className={`block h-full w-full ${selectedClipId ? "cursor-move" : ""}`}
            onPointerDown={(e) => {
              if (!selectedClipId || !onMoveSelectedOverlay) return;
              dragRef.current = { x: e.clientX, y: e.clientY };
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!dragRef.current || !onMoveSelectedOverlay) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (!rect.width || !rect.height) return;
              const dxNorm = ((e.clientX - dragRef.current.x) / rect.width) * 2;
              const dyNorm = ((e.clientY - dragRef.current.y) / rect.height) * 2;
              dragRef.current = { x: e.clientX, y: e.clientY };
              onMoveSelectedOverlay(dxNorm, dyNorm);
            }}
            onPointerUp={() => {
              dragRef.current = null;
            }}
            onPointerCancel={() => {
              dragRef.current = null;
            }}
          />

          {/* Floating live agent cursor inside stage when active */}
          {stageCursor && (
            <div
              className="pointer-events-none absolute z-20 flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#090A0C] transition-transform duration-200"
              style={{
                ...(seq.height > seq.width
                  ? { right: "8px", left: "auto", bottom: "10px" }
                  : {
                      left: `${Math.min(68, Math.max(8, (stageCursor.stageX ?? 0.65) * 100))}%`,
                      top: `${Math.min(82, Math.max(10, (stageCursor.stageY ?? 0.72) * 100))}%`,
                    }),
                backgroundColor: CREW_COLORS[stageCursor.role],
              }}
            >
              <span>{stageCursor.label}</span>
            </div>
          )}

          {/* Analyzing clip pill (Selects style) */}
          {project.analyzing.active && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[rgba(9,10,12,0.88)] px-3 py-1 font-mono text-[11px] text-[var(--ink-primary)]">
              <span className="h-2.5 w-2.5 animate-spin rounded-full border-2 border-[var(--ink-muted)] border-t-[var(--accent)]" />
              <span>{project.analyzing.label}</span>
              {project.analyzing.etaSec > 0 && (
                <span className="text-[var(--ink-muted)]">· {project.analyzing.etaSec}s left</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Transport bar */}
      <div className="flex h-12 md:h-11 shrink-0 items-center justify-between border-t border-[var(--border-hairline)] bg-[var(--bg-panel)] px-3">
        <div className="font-mono text-xs tabular-nums">
          <span className="font-semibold text-[var(--ink-primary)]">{fmtTimecode(playheadTime, seq.fps)}</span>
          <span className="mx-1.5 text-[var(--ink-muted)]">/</span>
          <span className="text-[var(--ink-muted)]">{fmtTimecode(duration, seq.fps)}</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSeek(0)}
            aria-label="Jump to start"
            className="flex h-10 w-10 md:h-8 md:w-8 items-center justify-center rounded-md text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
          >
            <SkipBack className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? "Pause" : "Play"}
            className="flex h-10 w-11 md:h-8 md:w-10 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => onSeek(duration)}
            aria-label="Jump to end"
            className="flex h-10 w-10 md:h-8 md:w-8 items-center justify-center rounded-md text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
          >
            <SkipForward className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleEco}
            aria-label={ecoMode ? "Switch to HD preview" : "Switch to Eco preview"}
            title={ecoMode ? "Eco mode (low memory/CPU)" : "HD preview"}
            className={`h-7 rounded border px-1.5 font-mono text-[10px] font-semibold ${
              ecoMode
                ? "border-[var(--accent)] bg-[var(--bg-elevated)] text-[var(--accent)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-base)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {ecoMode ? "ECO" : "HD"}
          </button>
          <button
            type="button"
            onClick={() => setSafeZone((v) => !v)}
            aria-label="Toggle safe zone guides"
            className={`flex h-7 w-7 items-center justify-center rounded ${
              safeZone ? "bg-[var(--bg-elevated)] text-[var(--accent)]" : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <Grid3x3 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? "Unmute" : "Mute"}
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleFullscreen}
            aria-label="Fullscreen preview"
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
}
