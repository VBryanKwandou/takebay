"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { MousePointer2, Pause, Play, Scissors } from "lucide-react";
import { CREW_COLORS } from "@/lib/engine/types";
import { createStarterProject } from "@/lib/engine/sample-project";
import { getActiveSequence, getSequenceDuration } from "@/lib/engine/ops";
import { renderSequenceFrame } from "@/lib/client/compositor";
import { detectEcoDevice, getPerfProfile } from "@/lib/client/device-tier";
import { ensureVideoElement } from "@/lib/client/media-loader";
import { useLocale } from "@/lib/i18n/LocaleProvider";

export function MiniStudioDemo() {
  const { t } = useLocale();
  const project = useMemo(() => createStarterProject("landing_preview"), []);
  const seq = getActiveSequence(project);
  const duration = getSequenceDuration(seq);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const timeTextRef = useRef<HTMLSpanElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const editorCursorRef = useRef<HTMLDivElement | null>(null);
  const loggerCursorRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const timeRef = useRef(2.2);
  const ecoRef = useRef(false);
  const inViewRef = useRef(true);
  const visibleRef = useRef(true);
  const mediaCacheRef = useRef<Map<string, HTMLVideoElement | HTMLImageElement>>(new Map());
  const thumbCacheRef = useRef<Map<string, string[]>>(new Map());
  const [playing, setPlaying] = useState(true);

  const syncDom = (tSec: number) => {
    const clamped = Math.max(0, Math.min(duration, tSec));
    const pct = duration > 0 ? Math.min(100, (clamped / duration) * 100) : 0;
    if (timeTextRef.current) {
      timeTextRef.current.textContent = `${clamped.toFixed(1)}s / ${duration.toFixed(1)}s`;
    }
    const trackW = trackRef.current?.clientWidth ?? 0;
    if (playheadRef.current && trackW > 32) {
      const px = (trackW - 32) * (pct / 100);
      playheadRef.current.style.transform = `translate3d(${px.toFixed(1)}px, 0, 0)`;
    }
    if (editorCursorRef.current && trackW > 80) {
      const ex = (Math.min(82, Math.max(8, 12 + pct * 0.7)) / 100) * (trackW - 80);
      editorCursorRef.current.style.transform = `translate3d(${ex.toFixed(1)}px, 0, 0)`;
    }
    if (loggerCursorRef.current && trackW > 80) {
      const lx = (Math.min(82, Math.max(10, 74 - pct * 0.55)) / 100) * (trackW - 80);
      loggerCursorRef.current.style.transform = `translate3d(${lx.toFixed(1)}px, 0, 0)`;
    }
  };

  const drawFrame = (tSec: number) => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d", { alpha: false });
    if (!ctx) return;
    const eco = ecoRef.current;
    const targetW = eco ? 480 : 960;
    const targetH = eco ? 270 : 540;
    if (c.width !== targetW || c.height !== targetH) {
      c.width = targetW;
      c.height = targetH;
    }
    renderSequenceFrame(ctx, targetW, targetH, {
      project,
      sequence: seq,
      timeSec: tSec,
      ecoMode: eco,
      mediaCache: mediaCacheRef.current,
    });
  };

  useEffect(() => {
    ecoRef.current = detectEcoDevice();
    for (const asset of project.assets) {
      if (asset.kind === "video" && asset.src && !asset.src.startsWith("procedural://")) {
        ensureVideoElement(
          asset,
          mediaCacheRef.current,
          thumbCacheRef.current,
          ecoRef.current,
          () => {
            drawFrame(timeRef.current);
          },
          false,
        );
      }
    }
    drawFrame(timeRef.current);
    syncDom(timeRef.current);

    const onVisibility = () => {
      visibleRef.current = !document.hidden;
    };
    document.addEventListener("visibilitychange", onVisibility);

    let observer: IntersectionObserver | null = null;
    if (rootRef.current && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          inViewRef.current = Boolean(entry?.isIntersecting);
        },
        { threshold: 0.05 },
      );
      observer.observe(rootRef.current);
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    let accum = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;

      if (inViewRef.current && visibleRef.current) {
        const profile = getPerfProfile(ecoRef.current);
        const frameInterval = 1 / profile.miniDemoFps;
        accum += dt;
        if (accum >= frameInterval) {
          timeRef.current = timeRef.current + accum >= duration ? 0 : timeRef.current + accum;
          accum = 0;
          // Sync active demo <video> element gently for real live-action motion
          for (const clip of seq.clips) {
            if (clip.kind === "video" && clip.assetId && timeRef.current >= clip.start && timeRef.current < clip.start + clip.duration) {
              const el = mediaCacheRef.current.get(clip.assetId);
              if (el instanceof HTMLVideoElement && el.readyState >= 2) {
                const maxD = Number.isFinite(el.duration) && el.duration > 0 ? el.duration - 0.1 : 10;
                const tgt = Math.max(0, Math.min(maxD, clip.inPoint + (timeRef.current - clip.start)));
                if (!el.onseeked) {
                  el.onseeked = () => drawFrame(timeRef.current);
                }
                if (Math.abs(el.currentTime - tgt) > 0.35) {
                  try {
                    el.currentTime = tgt;
                  } catch {}
                }
              }
            }
          }
          drawFrame(timeRef.current);
          syncDom(timeRef.current);
        }
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, duration]);

  return (
    <div ref={rootRef} className="overflow-hidden rounded-[14px] border border-[var(--border-strong)] bg-[var(--bg-panel)]">
      {/* Window chrome */}
      <div className="flex h-10 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-base)] px-3">
        <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--ink-secondary)]">
          <span className="h-2 w-2 rounded-full bg-[var(--ok)]" />
          <span>takebay.vercel.app/studio</span>
          <span className="hidden text-[var(--ink-muted)] sm:inline">· 5 {t("mini_active_cursors")}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? t("mini_pause") : t("mini_play")}
            className="inline-flex h-7 items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 font-mono text-[10px] text-[var(--ink-primary)] hover:border-[var(--accent)]"
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {playing ? t("mini_pause") : t("mini_play")}
          </button>
          <span ref={timeTextRef} className="font-mono text-[11px] text-[var(--accent)] tabular-nums">
            2.2s / {duration.toFixed(1)}s
          </span>
        </div>
      </div>

      {/* Main split: Crew Steps + Live Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr]">
        <div className="hidden border-r border-[var(--border-hairline)] bg-[var(--bg-panel)] p-3 lg:block">
          <div className="mb-2 flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
            <span>{t("mini_crew_log")}</span>
            <span>{project.crewSteps.length}</span>
          </div>
          <div className="space-y-1.5">
            {project.crewSteps.map((st) => (
              <div
                key={st.id}
                className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2.5 py-2 text-[11.5px]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: CREW_COLORS[st.role] }}
                  />
                  <span className="truncate text-[var(--ink-primary)]">{st.label}</span>
                </div>
                <span className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
                  {st.durationSec ? `${Math.round(st.durationSec)}s` : ""}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Live canvas */}
        <div className="relative bg-black">
          <canvas
            ref={canvasRef}
            width={960}
            height={540}
            className="block aspect-video w-full"
          />
          <div className="pointer-events-none absolute right-3 bottom-3 flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[rgba(9,10,12,0.86)] px-2.5 py-1 font-mono text-[10px] text-[var(--ink-primary)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            <span>{t("mini_captioner_live")}</span>
          </div>
        </div>
      </div>

      {/* Interactive Timeline Strip */}
      <div
        ref={trackRef}
        className="relative cursor-pointer border-t border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 py-3"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          timeRef.current = frac * duration;
          drawFrame(timeRef.current);
          syncDom(timeRef.current);
        }}
      >
        <div className="space-y-1.5">
          {/* V2 */}
          <div className="relative flex h-4 items-center rounded bg-[#12151B]">
            <span className="w-8 shrink-0 px-1 font-mono text-[9.5px] text-[var(--ink-muted)]">V2</span>
            <div className="relative h-full flex-1">
              {seq.clips.filter((c) => c.trackId === "tr_v2").map((c) => (
                <div
                  key={c.id}
                  className="absolute top-0.5 bottom-0.5 rounded-sm bg-[#5E8BE0]"
                  style={{ left: `${(c.start / duration) * 100}%`, width: `${(c.duration / duration) * 100}%` }}
                />
              ))}
            </div>
          </div>
          {/* V1 */}
          <div className="relative flex h-7 items-center rounded bg-[#12151B]">
            <span className="w-8 shrink-0 px-1 font-mono text-[9.5px] text-[var(--ink-muted)]">V1</span>
            <div className="relative h-full flex-1">
              {seq.clips.filter((c) => c.trackId === "tr_v1").map((c) => (
                <div
                  key={c.id}
                  className="absolute top-0.5 bottom-0.5 flex items-center overflow-hidden rounded-sm border border-black/40 px-1.5 font-mono text-[9.5px] text-[#090A0C]"
                  style={{
                    left: `${(c.start / duration) * 100}%`,
                    width: `${(c.duration / duration) * 100}%`,
                    backgroundColor: c.colorTag || "#26A9E0",
                  }}
                >
                  <span className="truncate font-semibold">{c.name}</span>
                </div>
              ))}
            </div>
          </div>
          {/* A1 */}
          <div className="relative flex h-4 items-center rounded bg-[#12151B]">
            <span className="w-8 shrink-0 px-1 font-mono text-[9.5px] text-[var(--ink-muted)]">A1</span>
            <div className="relative h-full flex-1">
              {seq.clips.filter((c) => c.trackId === "tr_a2").map((c) => (
                <div
                  key={c.id}
                  className="absolute top-0.5 bottom-0.5 rounded-sm bg-[#26B87A]/80"
                  style={{ left: `${(c.start / duration) * 100}%`, width: `${(c.duration / duration) * 100}%` }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Animated agent cursors gliding via GPU transform only */}
        <div
          ref={editorCursorRef}
          className="pointer-events-none absolute top-1 left-3 z-20 flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#090A0C] transition-transform duration-150 will-change-transform"
          style={{ backgroundColor: CREW_COLORS.editor }}
        >
          <Scissors className="h-2.5 w-2.5" />
          Editor
        </div>
        <div
          ref={loggerCursorRef}
          className="pointer-events-none absolute bottom-1 left-3 z-20 flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#090A0C] transition-transform duration-150 will-change-transform"
          style={{ backgroundColor: CREW_COLORS.logger }}
        >
          <MousePointer2 className="h-2.5 w-2.5" />
          Logger
        </div>

        {/* Playhead needle */}
        <div
          ref={playheadRef}
          className="pointer-events-none absolute top-0 bottom-0 left-8 z-10 w-px bg-[var(--accent)] will-change-transform"
        />
      </div>
    </div>
  );
}
