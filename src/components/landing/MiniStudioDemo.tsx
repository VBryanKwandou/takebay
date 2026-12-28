"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { MousePointer2, Pause, Play, Scissors } from "lucide-react";
import { CREW_COLORS } from "@/lib/engine/types";
import { createStarterProject } from "@/lib/engine/sample-project";
import { getActiveSequence, getSequenceDuration } from "@/lib/engine/ops";
import { renderSequenceFrame } from "@/lib/client/compositor";
import { useLocale } from "@/lib/i18n/LocaleProvider";

export function MiniStudioDemo() {
  const { t } = useLocale();
  const project = useMemo(() => createStarterProject("landing_preview"), []);
  const seq = getActiveSequence(project);
  const duration = getSequenceDuration(seq);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [time, setTime] = useState(2.2);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setTime((t) => (t + dt >= duration ? 0 : t + dt));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, duration]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    renderSequenceFrame(ctx, 960, 540, { project, sequence: seq, timeSec: time });
  }, [project, seq, time]);

  const progressPct = Math.min(100, (time / duration) * 100);

  return (
    <div className="overflow-hidden rounded-[14px] border border-[var(--border-strong)] bg-[var(--bg-panel)]">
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
          <span className="font-mono text-[11px] text-[var(--accent)] tabular-nums">
            {time.toFixed(1)}s / {duration.toFixed(1)}s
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
          <div className="pointer-events-none absolute right-3 bottom-3 flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[rgba(9,10,12,0.82)] px-2.5 py-1 font-mono text-[10px] text-[var(--ink-primary)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            <span>{t("mini_captioner_live")}</span>
          </div>
        </div>
      </div>

      {/* Interactive Timeline Strip */}
      <div
        className="relative cursor-pointer border-t border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 py-3"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          setTime(frac * duration);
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

        {/* Animated agent cursors gliding across the mini timeline */}
        <div
          className="pointer-events-none absolute top-1 z-20 flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#090A0C] transition-all duration-300"
          style={{
            left: `${Math.min(82, Math.max(8, 12 + progressPct * 0.7))}%`,
            backgroundColor: CREW_COLORS.editor,
          }}
        >
          <Scissors className="h-2.5 w-2.5" />
          Editor
        </div>
        <div
          className="pointer-events-none absolute bottom-1 z-20 flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#090A0C] transition-all duration-500"
          style={{
            left: `${Math.min(82, Math.max(10, 74 - progressPct * 0.55))}%`,
            backgroundColor: CREW_COLORS.logger,
          }}
        >
          <MousePointer2 className="h-2.5 w-2.5" />
          Logger
        </div>

        {/* Playhead needle */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 z-10 w-px bg-[var(--accent)]"
          style={{ left: `calc(32px + ${(100 - 4) * (progressPct / 100)}%)` }}
        />
      </div>
    </div>
  );
}
