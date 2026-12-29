"use client";

import React, { useRef, useState } from "react";
import {
  Eye,
  EyeOff,
  Flag,
  Lock,
  LockOpen,
  Magnet,
  MousePointer2,
  Plus,
  Scissors,
  Trash2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  CREW_COLORS,
  ProjectOp,
  TakebayProject,
  TimelineClip,
  cloneClipDefaults,
  createDefaultTracks,
  genId,
} from "@/lib/engine/types";
import { getActiveSequence, getSequenceDuration } from "@/lib/engine/ops";

interface TimelinePanelProps {
  project: TakebayProject;
  playheadTime: number;
  selectedClipId: string | null;
  mobileMode?: boolean;
  thumbMap?: Map<string, string[]>;
  mediaVersion?: number;
  onSeek: (timeSec: number) => void;
  onSelectClip: (clipId: string | null) => void;
  onDispatch: (ops: ProjectOp[], summary?: string) => void;
}

const CLIP_BASE_COLORS: Record<TimelineClip["kind"], string> = {
  video: "#244752",
  image: "#244752",
  text: "#35446B",
  caption: "#3A4E7A",
  effect: "#5A3342",
  filter: "#2C4D5D",
  audio: "#1E4B3B",
  shape: "#4A3F2B",
};

const HEADER_W = 86;

export function TimelinePanel({
  project,
  playheadTime,
  selectedClipId,
  mobileMode,
  thumbMap,
  onSeek,
  onSelectClip,
  onDispatch,
}: TimelinePanelProps) {
  const [pxPerSec, setPxPerSec] = useState(52);
  const [snap, setSnap] = useState(true);
  const dragRef = useRef<{
    clipId: string;
    mode: "move" | "trim-l" | "trim-r";
    startX: number;
    origStart: number;
    origDur: number;
    origIn: number;
  } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const seq = getActiveSequence(project);
  const duration = Math.max(20, getSequenceDuration(seq) + 6);
  const timelineWidth = Math.max(820, Math.round(duration * pxPerSec));

  const timeFromClientX = (clientX: number) => {
    const el = scrollRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft - HEADER_W;
    return Math.max(0, Math.min(duration, x / pxPerSec));
  };

  const snapTime = (t: number) => (snap ? Math.round(t * 10) / 10 : t);

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dt = dx / pxPerSec;

    if (d.mode === "move") {
      const nextStart = Math.max(0, snapTime(d.origStart + dt));
      onDispatch([{ type: "move_clip", clipId: d.clipId, start: nextStart }], undefined);
    } else if (d.mode === "trim-r") {
      const nextDur = Math.max(0.25, snapTime(d.origDur + dt));
      onDispatch([{ type: "trim_clip", clipId: d.clipId, duration: nextDur }], undefined);
    } else if (d.mode === "trim-l") {
      const clampedDt = Math.max(-d.origStart, Math.min(d.origDur - 0.25, dt));
      onDispatch(
        [
          {
            type: "trim_clip",
            clipId: d.clipId,
            start: snapTime(d.origStart + clampedDt),
            duration: Math.max(0.25, Number((d.origDur - clampedDt).toFixed(2))),
            inPoint: Math.max(0, Number((d.origIn + clampedDt).toFixed(2))),
          },
        ],
        undefined,
      );
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleSplit = () => {
    const candidate =
      seq.clips.find((c) => c.id === selectedClipId) ??
      seq.clips.find((c) => c.kind === "video" && playheadTime > c.start + 0.15 && playheadTime < c.start + c.duration - 0.15);
    if (!candidate) return;
    onDispatch([{ type: "split_clip", clipId: candidate.id, atTime: playheadTime }], `Split ${candidate.name}`);
  };

  const handleDelete = () => {
    if (!selectedClipId) return;
    onDispatch([{ type: "delete_clip", clipId: selectedClipId }], "Deleted clip");
    onSelectClip(null);
  };

  const handleRippleDelete = () => {
    if (!selectedClipId) return;
    onDispatch([{ type: "ripple_delete", clipId: selectedClipId }], "Ripple deleted");
    onSelectClip(null);
  };

  const rulerTicks: number[] = [];
  const step = pxPerSec >= 60 ? 1 : pxPerSec >= 35 ? 2 : 5;
  for (let t = 0; t <= Math.ceil(duration); t += step) rulerTicks.push(t);

  return (
    <section
      className={
        mobileMode
          ? "flex h-full min-h-0 w-full flex-col bg-[var(--bg-panel)]"
          : "flex h-[272px] shrink-0 flex-col border-t border-[var(--border-hairline)] bg-[var(--bg-panel)]"
      }
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      {/* Sequence Tabs + CapCut Toolbar */}
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-base)] px-2.5">
        <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
          {project.sequences.map((s) => {
            const active = s.id === seq.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onDispatch([{ type: "switch_sequence", sequenceId: s.id }])}
                className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium ${
                  active
                    ? "bg-[var(--bg-elevated)] text-[var(--ink-primary)] border border-[var(--border-strong)]"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <span>{s.name}</span>
              </button>
            );
          })}
          <button
            type="button"
            title="New sequence"
            onClick={() => {
              const id = genId("seq");
              onDispatch([
                {
                  type: "create_sequence",
                  sequence: {
                    id,
                    name: `Cut ${project.sequences.length + 1}`,
                    aspectRatio: seq.aspectRatio,
                    width: seq.width,
                    height: seq.height,
                    fps: 30,
                    tracks: createDefaultTracks(),
                    clips: [],
                    markers: [],
                  },
                  activate: true,
                },
              ]);
            }}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Editing Tools */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleSplit}
            title="Split at playhead (S)"
            className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <Scissors className="h-3.5 w-3.5 text-[var(--crew-editor)]" />
            <span className="hidden sm:inline">Split</span>
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={!selectedClipId}
            title="Delete clip"
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--danger)] disabled:opacity-35"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRippleDelete}
            disabled={!selectedClipId}
            title="Ripple delete (close gap)"
            className="hidden h-7 items-center rounded px-1.5 text-[10.5px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-35 sm:inline-flex"
          >
            Ripple
          </button>
          <button
            type="button"
            onClick={() =>
              onDispatch([
                {
                  type: "add_marker",
                  marker: { id: genId("mk"), time: playheadTime, label: `M${seq.markers.length + 1}`, color: "#E5A428" },
                },
              ])
            }
            title="Add marker (M)"
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
          >
            <Flag className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSnap((v) => !v)}
            title="Toggle magnetic snap"
            className={`flex h-7 w-7 items-center justify-center rounded ${
              snap ? "bg-[var(--bg-elevated)] text-[var(--accent)]" : "text-[var(--ink-muted)]"
            }`}
          >
            <Magnet className="h-3.5 w-3.5" />
          </button>
          <span className="mx-1 h-4 w-px bg-[var(--border-hairline)]" />
          <button
            type="button"
            onClick={() => setPxPerSec((z) => Math.max(22, z - 12))}
            aria-label="Zoom out timeline"
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setPxPerSec((z) => Math.min(120, z + 12))}
            aria-label="Zoom in timeline"
            className="flex h-7 w-7 items-center justify-center rounded text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)]"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Tracks Scroll Canvas */}
      <div ref={scrollRef} className="relative flex-1 overflow-auto">
        <div className="relative" style={{ width: HEADER_W + timelineWidth, minHeight: "100%" }}>
          {/* Sticky Ruler */}
          <div
            className="sticky top-0 z-20 flex h-6 border-b border-[var(--border-hairline)] bg-[var(--bg-panel)]"
            onPointerDown={(e) => onSeek(timeFromClientX(e.clientX))}
          >
            <div className="sticky left-0 z-30 flex h-full shrink-0 items-center border-r border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 font-mono text-[10px] text-[var(--ink-muted)]" style={{ width: HEADER_W }}>
              TIME
            </div>
            <div className="relative flex-1 cursor-pointer">
              {rulerTicks.map((sec) => (
                <div key={sec} className="absolute top-0 bottom-0" style={{ left: sec * pxPerSec }}>
                  <div className="h-2 w-px bg-[var(--border-strong)]" />
                  <span className="ml-1 font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
                    {String(Math.floor(sec / 60)).padStart(2, "0")}:{String(sec % 60).padStart(2, "0")}
                  </span>
                </div>
              ))}
              {seq.markers.map((mk) => (
                <div
                  key={mk.id}
                  title={mk.label}
                  className="absolute top-0 h-2.5 w-2.5 -translate-x-1/2 rotate-45"
                  style={{ left: mk.time * pxPerSec, backgroundColor: mk.color }}
                />
              ))}
            </div>
          </div>

          {/* Track Lanes */}
          {seq.tracks.map((tr) => {
            const laneClips = seq.clips.filter((c) => c.trackId === tr.id);
            const laneHeight = tr.kind === "video" ? 44 : 32;
            const cursorsOnTrack = project.cursors.filter((c) => c.active && c.trackId === tr.id);

            return (
              <div
                key={tr.id}
                className="relative flex border-b border-[#1c2028]"
                style={{ height: laneHeight }}
              >
                {/* Sticky Track Header */}
                <div
                  className="sticky left-0 z-10 flex shrink-0 items-center justify-between border-r border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2"
                  style={{ width: HEADER_W }}
                >
                  <span className="font-mono text-[11px] font-semibold text-[var(--ink-secondary)]">{tr.label}</span>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => onDispatch([{ type: "update_track", trackId: tr.id, patch: { locked: !tr.locked } }])}
                      className={`p-0.5 ${tr.locked ? "text-[var(--accent)]" : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"}`}
                      aria-label={`Toggle lock ${tr.label}`}
                    >
                      {tr.locked ? <Lock className="h-3 w-3" /> : <LockOpen className="h-3 w-3" />}
                    </button>
                    {tr.kind === "audio" ? (
                      <button
                        type="button"
                        onClick={() => onDispatch([{ type: "update_track", trackId: tr.id, patch: { muted: !tr.muted } }])}
                        className={`p-0.5 ${tr.muted ? "text-[var(--danger)]" : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"}`}
                        aria-label={`Toggle mute ${tr.label}`}
                      >
                        {tr.muted ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onDispatch([{ type: "update_track", trackId: tr.id, patch: { hidden: !tr.hidden } }])}
                        className={`p-0.5 ${tr.hidden ? "text-[var(--danger)]" : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"}`}
                        aria-label={`Toggle visibility ${tr.label}`}
                      >
                        {tr.hidden ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      </button>
                    )}
                  </div>
                </div>

                {/* Clip Area */}
                <div className={`relative flex-1 ${tr.hidden || tr.muted ? "opacity-40" : ""}`}>
                  {laneClips.map((clip) => {
                    const isSel = selectedClipId === clip.id;
                    const left = clip.start * pxPerSec;
                    const width = Math.max(18, clip.duration * pxPerSec);
                    const bg = clip.colorTag || CLIP_BASE_COLORS[clip.kind];
                    const agentAccent = clip.lastEditedBy && clip.lastEditedBy !== "human" ? CREW_COLORS[clip.lastEditedBy] : undefined;

                    return (
                      <div
                        key={clip.id}
                        role="button"
                        tabIndex={0}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectClip(clip.id);
                          if (tr.locked) return;
                          dragRef.current = {
                            clipId: clip.id,
                            mode: "move",
                            startX: e.clientX,
                            origStart: clip.start,
                            origDur: clip.duration,
                            origIn: clip.inPoint,
                          };
                        }}
                        className={`group absolute top-1 bottom-1 flex cursor-grab items-center overflow-hidden rounded-[6px] border px-2 text-[10.5px] font-medium text-[#F2F0EA] select-none ${
                          isSel
                            ? "z-10 border-[#F2F0EA] ring-1 ring-[var(--accent)]"
                            : "border-black/40 hover:border-white/40"
                        }`}
                        style={{
                          left,
                          width,
                          backgroundColor: bg,
                          boxShadow: agentAccent && !isSel ? `inset 0 0 0 1px ${agentAccent}88` : undefined,
                        }}
                      >
                        {/* Left trim handle */}
                        {!tr.locked && (
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              onSelectClip(clip.id);
                              dragRef.current = {
                                clipId: clip.id,
                                mode: "trim-l",
                                startX: e.clientX,
                                origStart: clip.start,
                                origDur: clip.duration,
                                origIn: clip.inPoint,
                              };
                            }}
                            className="absolute top-0 bottom-0 left-0 w-2 cursor-ew-resize bg-white/0 hover:bg-white/40"
                          />
                        )}

                        {/* Real extracted video filmstrip thumbnails */}
                        {(clip.kind === "video" || clip.kind === "image") && clip.assetId && (thumbMap?.get(clip.assetId)?.length ?? 0) > 0 && (
                          <div className="pointer-events-none absolute inset-0 flex overflow-hidden opacity-80">
                            {thumbMap!.get(clip.assetId)!.map((src, ti) => (
                              <img
                                key={`${clip.id}_th_${ti}`}
                                src={src}
                                alt=""
                                className="h-full flex-1 object-cover"
                              />
                            ))}
                          </div>
                        )}

                        {/* Audio waveform hint */}
                        {clip.kind === "audio" && (
                          <div className="pointer-events-none absolute right-0 bottom-0 left-0 h-3 opacity-35" style={{ backgroundImage: "repeating-linear-gradient(90deg,#F2F0EA 0 2px,transparent 2px 5px)" }} />
                        )}

                        <span className="relative z-10 truncate rounded bg-black/55 px-1 py-px text-[10px]">{clip.name}</span>

                        {/* Keyframe diamonds */}
                        {clip.keyframes.map((kf) => (
                          <span
                            key={kf.id}
                            className="pointer-events-none absolute bottom-0.5 h-2 w-2 -translate-x-1/2 rotate-45 bg-[var(--accent)]"
                            style={{ left: Math.max(4, Math.min(width - 4, kf.time * pxPerSec)) }}
                          />
                        ))}

                        {/* Right trim handle */}
                        {!tr.locked && (
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              onSelectClip(clip.id);
                              dragRef.current = {
                                clipId: clip.id,
                                mode: "trim-r",
                                startX: e.clientX,
                                origStart: clip.start,
                                origDur: clip.duration,
                                origIn: clip.inPoint,
                              };
                            }}
                            className="absolute top-0 right-0 bottom-0 w-2 cursor-ew-resize bg-white/0 hover:bg-white/40"
                          />
                        )}
                      </div>
                    );
                  })}

                  {/* Live multi-agent animated cursors on this track */}
                  {cursorsOnTrack.map((cur) => (
                    <div
                      key={cur.id}
                      className="pointer-events-none absolute top-0 left-0 z-30 flex items-center gap-1 transition-transform duration-200 ease-out will-change-transform"
                      style={{
                        transform: `translate3d(${Math.min(timelineWidth - 80, Math.max(0, cur.timeSec * pxPerSec)).toFixed(1)}px, 0, 0)`,
                      }}
                    >
                      <div className="flex flex-col items-start">
                        <div
                          className="flex h-4 w-4 items-center justify-center rounded-sm text-[#090A0C]"
                          style={{ backgroundColor: CREW_COLORS[cur.role] }}
                        >
                          {cur.tool === "scissors" ? (
                            <Scissors className="h-2.5 w-2.5" />
                          ) : (
                            <MousePointer2 className="h-2.5 w-2.5" />
                          )}
                        </div>
                        <span
                          className="mt-0.5 whitespace-nowrap rounded px-1 py-px font-mono text-[9.5px] font-semibold text-[#090A0C]"
                          style={{ backgroundColor: CREW_COLORS[cur.role] }}
                        >
                          {cur.label}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {/* Playhead Needle */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-30 w-px bg-[var(--accent)]"
            style={{ left: HEADER_W + playheadTime * pxPerSec }}
          >
            <div className="absolute -top-0.5 -left-1.5 h-3 w-3 rotate-45 rounded-[1px] bg-[var(--accent)]" />
          </div>

          {seq.clips.length === 0 && (
            <div className="sticky left-0 flex w-full items-center justify-center gap-3 px-4 py-6 text-xs text-[var(--ink-secondary)]">
              <span>No clips on this sequence yet.</span>
              <button
                type="button"
                onClick={() => {
                  const v1 = seq.tracks.find((t) => t.kind === "video") ?? seq.tracks[0];
                  const sampleAsset = project.assets[0];
                  onDispatch(
                    [
                      {
                        type: "add_clip",
                        clip: cloneClipDefaults({
                          id: genId("clip"),
                          trackId: v1.id,
                          kind: "video",
                          name: sampleAsset?.name ?? "S351.MOV",
                          assetId: sampleAsset?.id,
                          src: sampleAsset?.src ?? "procedural://cam-a",
                          start: 0,
                          duration: Math.min(6, sampleAsset?.duration ?? 6),
                          colorTag: "#26A9E0",
                        }),
                      },
                    ],
                    "Added sample take",
                  );
                }}
                className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)]"
              >
                Add sample take
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
