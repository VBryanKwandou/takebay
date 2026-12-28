"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ProjectOp, TakebayProject } from "@/lib/engine/types";
import { applyProjectOps, getActiveSequence, getSequenceDuration } from "@/lib/engine/ops";
import { interpretEditCommand, materializeShortSequence } from "@/lib/engine/automation";
import { createStarterProject } from "@/lib/engine/sample-project";
import { audioEngine } from "@/lib/client/audio-engine";
import { TopBar } from "./TopBar";
import { LeftDock } from "./LeftDock";
import { StagePlayer } from "./StagePlayer";
import { TimelinePanel } from "./TimelinePanel";
import { InspectorPanel } from "./InspectorPanel";
import { ExportModal } from "./ExportModal";
import { McpConnectModal } from "./McpConnectModal";
import { SolanaSealModal } from "./SolanaSealModal";

interface StudioWorkspaceProps {
  initialRoomId?: string;
}

export function StudioWorkspace({ initialRoomId }: StudioWorkspaceProps) {
  const [project, setProject] = useState<TakebayProject>(() => createStarterProject(initialRoomId ?? "local_demo"));
  const [roomId, setRoomId] = useState<string | null>(initialRoomId ?? null);
  const [writeToken, setWriteToken] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<"live" | "syncing" | "local">("local");
  const [playheadTime, setPlayheadTime] = useState(2.2);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [selectedClipId, setSelectedClipId] = useState<string | null>("clip_v1_2");
  const [commandBusy, setCommandBusy] = useState(false);
  const [toast, setToast] = useState<string>("");
  const [modal, setModal] = useState<"none" | "mcp" | "export" | "seal">("none");
  const [mobilePane, setMobilePane] = useState<"timeline" | "crew" | "inspector">("timeline");

  const undoStack = useRef<TakebayProject[]>([]);
  const redoStack = useRef<TakebayProject[]>([]);
  const mediaCache = useRef<Map<string, HTMLVideoElement | HTMLImageElement>>(new Map());
  const projectRef = useRef(project);
  projectRef.current = project;
  const pendingOpsRef = useRef<ProjectOp[]>([]);
  const pendingSummaryRef = useRef<string | undefined>(undefined);
  const flushTimerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 2600);
  }, []);

  // Auto-provision a real live room when opening /studio without a roomId
  useEffect(() => {
    if (initialRoomId) {
      let tok: string | null = null;
      if (typeof window !== "undefined") {
        const m = window.location.hash.match(/token=([a-zA-Z0-9]+)/);
        if (m) {
          tok = m[1];
          try {
            window.localStorage.setItem(`takebay_tok_${initialRoomId}`, tok);
          } catch {
            // ignore
          }
        } else {
          try {
            tok = window.localStorage.getItem(`takebay_tok_${initialRoomId}`);
          } catch {
            tok = null;
          }
        }
      }
      setRoomId(initialRoomId);
      setWriteToken(tok);
      return;
    }

    let cancelled = false;
    setSyncStatus("syncing");
    void fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "starter", name: "Launch Cut · Episode 12" }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { roomId: string; writeToken: string; project?: TakebayProject } | null) => {
        if (cancelled || !data?.roomId) {
          if (!cancelled) setSyncStatus("local");
          return;
        }
        try {
          window.localStorage.setItem(`takebay_tok_${data.roomId}`, data.writeToken);
          window.history.replaceState(null, "", `/studio/${data.roomId}#token=${data.writeToken}`);
        } catch {
          // ignore
        }
        if (data.project) setProject(data.project);
        setRoomId(data.roomId);
        setWriteToken(data.writeToken);
      })
      .catch(() => {
        if (!cancelled) setSyncStatus("local");
      });

    return () => {
      cancelled = true;
    };
  }, [initialRoomId]);

  // Shared live SSE subscription for both auto-provisioned /studio and /studio/[roomId]
  useEffect(() => {
    if (!roomId) return;
    setSyncStatus("syncing");
    const es = new EventSource(`/api/rooms/${roomId}/stream`);
    const onPayload = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data) as { project?: TakebayProject; revision?: number };
        if (!data.project) return;
        const incomingRev = data.project.revision ?? 0;
        if ((pendingOpsRef.current.length > 0 || inFlightRef.current) && incomingRev <= projectRef.current.revision) {
          return;
        }
        setProject(data.project);
        setSyncStatus("live");
      } catch {
        // ignore parse error
      }
    };
    es.addEventListener("sync", onPayload);
    es.addEventListener("update", onPayload);
    es.onerror = () => setSyncStatus("local");
    return () => {
      es.close();
    };
  }, [roomId]);

  const flushPendingOps = useCallback(() => {
    if (flushTimerRef.current !== null) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    if (!roomId || !writeToken || !pendingOpsRef.current.length || inFlightRef.current) return;
    const batch = pendingOpsRef.current.splice(0, pendingOpsRef.current.length);
    const summary = pendingSummaryRef.current;
    pendingSummaryRef.current = undefined;
    inFlightRef.current = true;
    setSyncStatus("syncing");
    void fetch(`/api/rooms/${roomId}/ops`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Write-Token": writeToken },
      body: JSON.stringify({ ops: batch, actor: "human", agentName: "Studio", summary }),
    })
      .then((r) => {
        if (r.ok) setSyncStatus("live");
      })
      .catch(() => setSyncStatus("local"))
      .finally(() => {
        inFlightRef.current = false;
        if (pendingOpsRef.current.length > 0) {
          flushTimerRef.current = window.setTimeout(() => flushPendingOps(), 180);
        }
      });
  }, [roomId, writeToken]);

  useEffect(() => {
    return () => {
      if (flushTimerRef.current !== null) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
    };
  }, []);

  const dispatchOps = useCallback(
    (ops: ProjectOp[], summary?: string) => {
      if (!ops.length) return;
      undoStack.current.push(projectRef.current);
      if (undoStack.current.length > 40) undoStack.current.shift();
      redoStack.current = [];
      const next = applyProjectOps(projectRef.current, ops, "human", "Studio");
      setProject(next);
      if (summary) showToast(summary);

      if (roomId && writeToken) {
        pendingOpsRef.current.push(...ops);
        if (summary) pendingSummaryRef.current = summary;
        if (flushTimerRef.current !== null) window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = window.setTimeout(() => flushPendingOps(), 180);
      }
    },
    [roomId, writeToken, showToast, flushPendingOps],
  );

  const handleUndo = useCallback(() => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    redoStack.current.push(projectRef.current);
    setProject(prev);
    showToast("Undone");
  }, [showToast]);

  const handleRedo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(projectRef.current);
    setProject(next);
    showToast("Redone");
  }, [showToast]);

  const handleRunCommand = useCallback(
    async (prompt: string) => {
      setCommandBusy(true);
      try {
        if (roomId && writeToken) {
          const res = await fetch(`/api/rooms/${roomId}/command`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Write-Token": writeToken },
            body: JSON.stringify({ prompt }),
          });
          if (res.ok) {
            const data = (await res.json()) as { project: TakebayProject; reply: string };
            setProject(data.project);
            showToast(data.reply);
            return;
          }
        }
        const plan = interpretEditCommand(projectRef.current, prompt);
        dispatchOps(plan.ops, plan.reply);
      } finally {
        setCommandBusy(false);
      }
    },
    [roomId, writeToken, dispatchOps, showToast],
  );

  const handleOpenShort = useCallback(
    (candidateId: string) => {
      const mat = materializeShortSequence(projectRef.current, candidateId);
      if (!mat) return;
      dispatchOps(mat.ops, `Opened ${mat.sequence.name}`);
      setPlayheadTime(0);
    },
    [dispatchOps],
  );

  const seq = getActiveSequence(project);
  const duration = getSequenceDuration(seq);

  // Playback RAF loop
  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setPlayheadTime((t) => {
        const next = t + dt;
        if (next >= duration) {
          setIsPlaying(false);
          return 0;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlaying, duration]);

  // Synchronized CC0 synth audio playback
  useEffect(() => {
    if (!isPlaying || muted) {
      audioEngine.stop();
      return;
    }
    const curSeq = getActiveSequence(projectRef.current);
    const audioClip = curSeq.clips.find(
      (c) =>
        c.kind === "audio" &&
        !c.audio.muted &&
        typeof c.src === "string" &&
        c.src.startsWith("synth://"),
    );
    if (audioClip?.src) {
      const trackId = audioClip.src.slice("synth://".length);
      audioEngine.playSynthTrack(trackId, Math.min(1, audioClip.audio.volume));
    }
    return () => {
      audioEngine.stop();
    };
  }, [isPlaying, muted]);

  const handleMoveSelectedOverlay = useCallback(
    (dxNorm: number, dyNorm: number) => {
      if (!selectedClipId) return;
      const curSeq = getActiveSequence(projectRef.current);
      const clip = curSeq.clips.find((c) => c.id === selectedClipId);
      if (!clip) return;
      const nextX = Math.max(-1, Math.min(1, Number((clip.transform.x + dxNorm).toFixed(3))));
      const nextY = Math.max(-1, Math.min(1, Number((clip.transform.y + dyNorm).toFixed(3))));
      dispatchOps([
        {
          type: "update_clip",
          clipId: clip.id,
          patch: { transform: { ...clip.transform, x: nextX, y: nextY } },
        },
      ]);
    },
    [selectedClipId, dispatchOps],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === "z" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (e.key.toLowerCase() === "s" && !e.ctrlKey && !e.metaKey) {
        const curSeq = getActiveSequence(projectRef.current);
        const clip = curSeq.clips.find((c) => c.id === selectedClipId) ?? curSeq.clips.find((c) => c.kind === "video" && playheadTime > c.start + 0.15 && playheadTime < c.start + c.duration - 0.15);
        if (clip) dispatchOps([{ type: "split_clip", clipId: clip.id, atTime: playheadTime }], "Split clip");
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedClipId) {
          dispatchOps([{ type: "delete_clip", clipId: selectedClipId }], "Deleted clip");
          setSelectedClipId(null);
        }
      } else if (e.key === "ArrowLeft") {
        setPlayheadTime((t) => Math.max(0, t - 0.1));
      } else if (e.key === "ArrowRight") {
        setPlayheadTime((t) => Math.min(duration, t + 0.1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedClipId, playheadTime, duration, dispatchOps, handleUndo, handleRedo]);

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[var(--bg-void)] text-[var(--ink-primary)]">
      <TopBar
        project={project}
        aspectRatio={seq.aspectRatio}
        syncStatus={syncStatus}
        canUndo={undoStack.current.length > 0}
        canRedo={redoStack.current.length > 0}
        onRename={(name) => dispatchOps([{ type: "rename_project", name }])}
        onAspectRatio={(ar) => dispatchOps([{ type: "set_aspect_ratio", aspectRatio: ar }], `Ratio ${ar}`)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenMcp={() => setModal("mcp")}
        onOpenSeal={() => setModal("seal")}
        onOpenExport={() => setModal("export")}
      />

      {/* Desktop CapCut 4-zone layout (md+) */}
      <div className="hidden min-h-0 flex-1 overflow-hidden md:flex">
        <LeftDock
          project={project}
          selectedClipId={selectedClipId}
          playheadTime={playheadTime}
          commandBusy={commandBusy}
          onDispatch={dispatchOps}
          onRunCommand={handleRunCommand}
          onOpenShort={handleOpenShort}
          onRegisterMediaElement={(id, el) => {
            mediaCache.current.set(id, el);
          }}
        />
        <StagePlayer
          project={project}
          playheadTime={playheadTime}
          duration={duration}
          isPlaying={isPlaying}
          muted={muted}
          selectedClipId={selectedClipId}
          mediaCache={mediaCache}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onToggleMute={() => setMuted((m) => !m)}
          onSeek={setPlayheadTime}
          onMoveSelectedOverlay={handleMoveSelectedOverlay}
        />
        <InspectorPanel
          project={project}
          selectedClipId={selectedClipId}
          playheadTime={playheadTime}
          roomId={roomId}
          writeToken={writeToken}
          onDispatch={dispatchOps}
        />
      </div>

      <div className="hidden md:block">
        <TimelinePanel
          project={project}
          playheadTime={playheadTime}
          selectedClipId={selectedClipId}
          onSeek={setPlayheadTime}
          onSelectClip={setSelectedClipId}
          onDispatch={dispatchOps}
        />
      </div>

      {/* Compact mobile layout (< md): Live Canvas ALWAYS visible + 48px tab switcher */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:hidden">
        <div className="flex h-[42%] min-h-[210px] shrink-0 flex-col border-b border-[var(--border-hairline)]">
          <StagePlayer
            project={project}
            playheadTime={playheadTime}
            duration={duration}
            isPlaying={isPlaying}
            muted={muted}
            selectedClipId={selectedClipId}
            mediaCache={mediaCache}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onToggleMute={() => setMuted((m) => !m)}
            onSeek={setPlayheadTime}
            onMoveSelectedOverlay={handleMoveSelectedOverlay}
          />
        </div>
        <div className="grid h-12 shrink-0 grid-cols-3 border-b border-[var(--border-hairline)] bg-[var(--bg-base)]">
          {(
            [
              ["timeline", "Timeline"],
              ["crew", "Crew & Tools"],
              ["inspector", "Inspector"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMobilePane(id)}
              className={`flex h-12 items-center justify-center border-b-2 text-xs font-semibold ${
                mobilePane === id
                  ? "border-[var(--accent)] text-[var(--ink-primary)]"
                  : "border-transparent text-[var(--ink-muted)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {mobilePane === "timeline" && (
            <TimelinePanel
              mobileMode
              project={project}
              playheadTime={playheadTime}
              selectedClipId={selectedClipId}
              onSeek={setPlayheadTime}
              onSelectClip={setSelectedClipId}
              onDispatch={dispatchOps}
            />
          )}
          {mobilePane === "crew" && (
            <LeftDock
              mobileMode
              project={project}
              selectedClipId={selectedClipId}
              playheadTime={playheadTime}
              commandBusy={commandBusy}
              onDispatch={dispatchOps}
              onRunCommand={handleRunCommand}
              onOpenShort={handleOpenShort}
              onRegisterMediaElement={(id, el) => {
                mediaCache.current.set(id, el);
              }}
            />
          )}
          {mobilePane === "inspector" && (
            <InspectorPanel
              mobileMode
              project={project}
              selectedClipId={selectedClipId}
              playheadTime={playheadTime}
              roomId={roomId}
              writeToken={writeToken}
              onDispatch={dispatchOps}
            />
          )}
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--ink-primary)] shadow-[var(--shadow-popover)]"
        >
          {toast}
        </div>
      )}

      {modal === "export" && <ExportModal project={project} onClose={() => setModal("none")} />}
      {modal === "mcp" && <McpConnectModal roomId={roomId} writeToken={writeToken} onClose={() => setModal("none")} />}
      {modal === "seal" && <SolanaSealModal project={project} onDispatch={dispatchOps} onClose={() => setModal("none")} />}
    </div>
  );
}
