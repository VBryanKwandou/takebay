"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Play, Search, Square } from "lucide-react";
import { CREW_COLORS, CaptionLook } from "@/lib/engine/types";
import { SYNTH_TRACKS } from "@/lib/engine/music";
import { audioEngine } from "@/lib/client/audio-engine";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { MCP_TOOL_SUMMARY } from "./tool-summary";

type WorkbenchTab = "rough" | "clipper" | "talk" | "audio" | "mcp" | "export";

export function LandingWorkbench() {
  const { t } = useLocale();
  const [tab, setTab] = useState<WorkbenchTab>("rough");
  const [toolFilter, setToolFilter] = useState("");
  const [playingTrack, setPlayingTrack] = useState<string | null>(null);
  const [captionLook, setCaptionLook] = useState<CaptionLook>("bold-pop");
  const [cutWords, setCutWords] = useState<Set<number>>(new Set([2, 8]));

  const sampleWords = ["Okay,", "take", "um", "five.", "Every", "agent", "edits", "the", "uh", "same", "timeline", "live."];

  const filteredTools = useMemo(() => {
    const q = toolFilter.trim().toLowerCase();
    if (!q) return MCP_TOOL_SUMMARY;
    return MCP_TOOL_SUMMARY.filter((tl) => tl.name.includes(q) || tl.desc.toLowerCase().includes(q) || tl.group.includes(q));
  }, [toolFilter]);

  const tabs: Array<{ id: WorkbenchTab; label: string }> = [
    { id: "rough", label: t("wb_tab_rough") },
    { id: "clipper", label: t("wb_tab_clipper") },
    { id: "talk", label: t("wb_tab_talk") },
    { id: "audio", label: t("wb_tab_audio") },
    { id: "mcp", label: t("wb_tab_mcp") },
    { id: "export", label: t("wb_tab_export") },
  ];

  return (
    <div className="overflow-hidden rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-panel)]">
      {/* Tab bar */}
      <div className="flex overflow-x-auto border-b border-[var(--border-hairline)] bg-[var(--bg-base)] px-2 pt-2">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`shrink-0 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
              tab === item.id
                ? "border-[var(--accent)] text-[var(--ink-primary)]"
                : "border-transparent text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Tab Body */}
      <div className="p-6">
        {tab === "rough" && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div>
              <h3 className="text-lg font-semibold text-[var(--ink-primary)]">Automated take logging and assembly</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                Drop raw multi-take recordings. Logger indexes spoken words and camera angles, Director picks the strongest take, Editor cuts dead air, and Captioner syncs word-level subtitles onto T1.
              </p>
              <Link
                href="/studio"
                className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
              >
                Open rough cut room
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="space-y-2">
              {[
                { role: "logger" as const, step: "S351.MOV", meta: "26s · 5 takes indexed" },
                { role: "director" as const, step: "Picking take 5", meta: "Best hook pacing" },
                { role: "editor" as const, step: "10 pieces cut", meta: "Removed 4 filler words" },
                { role: "captioner" as const, step: "captions synced", meta: "bold-pop on T1" },
                { role: "assistant" as const, step: "music ducked", meta: "Slate Pulse CC0 on A2" },
              ].map((row) => (
                <div
                  key={row.step}
                  className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: CREW_COLORS[row.role] }} />
                    <span className="text-xs font-medium text-[var(--ink-primary)]">{row.step}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">{row.meta}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "clipper" && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div>
              <h3 className="text-lg font-semibold text-[var(--ink-primary)]">Up to 30 vertical shorts from one recording</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                Rank long interviews, streams, or podcasts by hook score. Convert any candidate directly into a 9:16 sequence tab with framing, hook title, synced captions, and music bed.
              </p>
              <Link
                href="/clipper"
                className="mt-5 inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
              >
                Open AI Clipper
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { n: "01", score: 98, quote: "Wait until you see the cut speed" },
                { n: "02", score: 94, quote: "Three seconds before the reveal" },
                { n: "03", score: 91, quote: "Stop slicing clips by hand" },
              ].map((card) => (
                <div
                  key={card.n}
                  className="flex aspect-[9/14] flex-col justify-between rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-base)] p-3"
                >
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="text-[var(--ink-muted)]">#{card.n}</span>
                    <span className="font-semibold text-[var(--accent)] tabular-nums">{card.score}</span>
                  </div>
                  <p className="text-[11px] font-semibold leading-snug text-[var(--ink-primary)]">{card.quote}</p>
                  <span className="font-mono text-[9.5px] text-[var(--ink-muted)]">9:16 · 00:24</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "talk" && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div>
              <h3 className="text-lg font-semibold text-[var(--ink-primary)]">Click words to cut or prompt the crew</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                Every edit updates the shared timeline reducer. Click any filler word on the right to strike it from the playback transcript, or type natural language in English or Indonesian inside Studio.
              </p>
            </div>
            <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-base)] p-4">
              <div className="mb-2 font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                Click a word to toggle cut
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sampleWords.map((w, idx) => {
                  const isCut = cutWords.has(idx);
                  return (
                    <button
                      key={`${w}-${idx}`}
                      type="button"
                      onClick={() =>
                        setCutWords((prev) => {
                          const next = new Set(prev);
                          if (next.has(idx)) next.delete(idx);
                          else next.add(idx);
                          return next;
                        })
                      }
                      className={`rounded px-2 py-1 text-sm font-medium ${
                        isCut
                          ? "bg-[#E04B6F20] text-[var(--ink-muted)] line-through"
                          : "bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:border-[var(--accent)]"
                      }`}
                    >
                      {w}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === "audio" && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {(["bold-pop", "karaoke", "clean", "boxed", "editorial"] as CaptionLook[]).map((lk) => (
                  <button
                    key={lk}
                    type="button"
                    onClick={() => setCaptionLook(lk)}
                    className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-medium ${
                      captionLook === lk
                        ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                        : "bg-[var(--bg-base)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    {lk}
                  </button>
                ))}
              </div>
              <div className="flex h-36 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-void)] px-4">
                <div
                  className={`flex flex-wrap items-center justify-center gap-2 text-lg font-bold tracking-tight ${
                    captionLook === "boxed"
                      ? "rounded-md bg-black/80 px-4 py-2"
                      : captionLook === "editorial"
                        ? "rounded-md bg-[#F2F0EA] px-4 py-2 text-[#15181E]"
                        : ""
                  }`}
                >
                  <span>WATCH</span>
                  <span
                    className={
                      captionLook === "bold-pop"
                        ? "rounded bg-[var(--accent)] px-2 py-0.5 text-[var(--accent-ink)]"
                        : captionLook === "editorial"
                          ? "text-[#B87A0B]"
                          : "text-[var(--accent)]"
                    }
                  >
                    AGENTS
                  </span>
                  <span>CUT</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SYNTH_TRACKS.map((tr) => {
                const active = playingTrack === tr.id;
                return (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => {
                      if (active) {
                        audioEngine.stop();
                        setPlayingTrack(null);
                      } else {
                        setPlayingTrack(tr.id);
                        audioEngine.playSynthTrack(tr.id, 0.35, () => setPlayingTrack(null));
                      }
                    }}
                    className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3 py-2.5 text-left hover:border-[var(--accent)]"
                  >
                    <div>
                      <div className="text-xs font-semibold text-[var(--ink-primary)]">{tr.name}</div>
                      <div className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
                        {tr.mood} · {tr.bpm} BPM · CC0
                      </div>
                    </div>
                    {active ? <Square className="h-3.5 w-3.5 text-[var(--accent)]" /> : <Play className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === "mcp" && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-3">
              <Search className="h-4 w-4 text-[var(--ink-muted)]" />
              <input
                type="text"
                value={toolFilter}
                onChange={(e) => setToolFilter(e.target.value)}
                placeholder="Filter 32 MCP tools (e.g. rough, caption, multicam, export)"
                className="h-9 flex-1 bg-transparent text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
            </div>
            <div className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {filteredTools.map((tl) => (
                <div key={tl.name} className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <code className="font-mono text-xs font-semibold text-[var(--accent)]">{tl.name}</code>
                    <span className="font-mono text-[9.5px] uppercase text-[var(--ink-muted)]">{tl.group}</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-[var(--ink-secondary)]">{tl.desc}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "export" && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] font-mono text-[10.5px] uppercase text-[var(--ink-muted)]">
                  <th className="py-2 pr-4">Format</th>
                  <th className="py-2 pr-4">Opens in</th>
                  <th className="py-2">Carries over</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)] text-[var(--ink-secondary)]">
                {[
                  ["WebM Render", "Any browser or player", "Rendered frames directly inside your tab, zero upload"],
                  ["FCPXML 1.10", "DaVinci Resolve · Final Cut Pro", "Tracks, cuts, trims, titles, captions, sequence dimensions"],
                  ["XMEML v5", "Adobe Premiere Pro", "Video and audio tracks with frame-accurate in/out ranges"],
                  ["CMX 3600 EDL", "Avid Media Composer", "Standard non-drop frame edit decision list"],
                  ["CapCut Draft", "CapCut Desktop", "draft_content.json tracks, materials, transforms, text"],
                  ["OTIO", "OpenTimelineIO pipelines", "Stack, tracks, clips, source ranges, metadata"],
                  ["SRT / WebVTT", "YouTube · players · NLEs", "Time-synced captions and titles"],
                ].map(([fmt, app, note]) => (
                  <tr key={fmt}>
                    <td className="py-2.5 pr-4 font-mono font-semibold text-[var(--ink-primary)]">{fmt}</td>
                    <td className="py-2.5 pr-4">{app}</td>
                    <td className="py-2.5">{note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
