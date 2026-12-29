"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ProjectOp, TakebayProject } from "@/lib/engine/types";
import { applyProjectOps, getActiveSequence, getSequenceDuration } from "@/lib/engine/ops";
import { interpretEditCommand, materializeShortSequence } from "@/lib/engine/automation";
import { createStarterProject } from "@/lib/engine/sample-project";
import { audioEngine } from "@/lib/client/audio-engine";
import { detectEcoDevice, getPerfProfile } from "@/lib/client/device-tier";
import { ensureVideoElement } from "@/lib/client/media-loader";
import { ingestUrlWithBrowserFfmpeg } from "@/lib/client/ffmpeg-engine";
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

const ROOM_ID_RE = /^[a-zA-Z0-9_-]{4,48}$/;
const WORKER_WS_ORIGIN =
  process.env.NEXT_PUBLIC_WORKER_WS_ORIGIN || "wss://takebay-edge.atlasquant-edge.workers.dev";

function resolveRoomIdFromLocation(propRoomId?: string): string | null {
  if (propRoomId && ROOM_ID_RE.test(propRoomId)) return propRoomId;
  if (typeof window === "undefined") return null;
  const pathMatch = window.location.pathname.match(/^\/studio\/([a-zA-Z0-9_-]{4,48})\/?$/);
  if (pathMatch && ROOM_ID_RE.test(pathMatch[1])) return pathMatch[1];
  const qp = new URLSearchParams(window.location.search).get("room");
  if (qp && ROOM_ID_RE.test(qp)) return qp;
  return null;
}

export function StudioWorkspace({ initialRoomId }: StudioWorkspaceProps) {
  const [project, setProject] = useState<TakebayProject>(() => createStarterProject(initialRoomId ?? "local_demo"));
  const [roomId, setRoomId] = useState<string | null>(initialRoomId ?? null);
  const [writeToken, setWriteToken] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<"live" | "syncing" | "local">("local");
  const [roomNotice, setRoomNotice] = useState<"none" | "not_found" | "offline">("none");
  const [provisioningNew, setProvisioningNew] = useState(false);
  const [playheadTime, setPlayheadTime] = useState(2.2);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [ecoMode, setEcoMode] = useState(false);
  const [selectedClipId, setSelectedClipId] = useState<string | null>("clip_v1_2");
  const [commandBusy, setCommandBusy] = useState(false);
  const [urlBusy, setUrlBusy] = useState(false);
  const [urlProgress, setUrlProgress] = useState<{ pct: number; status: string } | null>(null);
  const [mediaVersion, setMediaVersion] = useState(0);
  const [toast, setToast] = useState<string>("");
  const [modal, setModal] = useState<"none" | "mcp" | "export" | "seal">("none");
  const [mobilePane, setMobilePane] = useState<"timeline" | "crew" | "inspector">("timeline");

  const undoStack = useRef<TakebayProject[]>([]);
  const redoStack = useRef<TakebayProject[]>([]);
  const mediaCache = useRef<Map<string, HTMLVideoElement | HTMLImageElement>>(new Map());
  const thumbCache = useRef<Map<string, string[]>>(new Map());
  const blobStore = useRef<Map<string, Blob>>(new Map());
  const projectRef = useRef(project);
  projectRef.current = project;
  const pendingOpsRef = useRef<ProjectOp[]>([]);
  const pendingSummaryRef = useRef<string | undefined>(undefined);
  const flushTimerRef = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const wsUrlRef = useRef<string | null>(null);
  const ecoModeRef = useRef(false);
  ecoModeRef.current = ecoMode;

  useEffect(() => {
    setEcoMode(detectEcoDevice());
    const onVisibility = () => {
      if (document.hidden) setIsPlaying(false);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Hydrate real video elements & timeline filmstrip thumbnails for EVERY asset (starter, upload, or MCP-imported URL!)
  useEffect(() => {
    for (const asset of project.assets) {
      if (asset.kind === "video" && asset.src && !asset.src.startsWith("procedural://")) {
        ensureVideoElement(asset, mediaCache.current, thumbCache.current, ecoMode, () => {
          setMediaVersion((v) => v + 1);
        });
      }
    }
  }, [project.assets, ecoMode]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 2600);
  }, []);

  const provisionLiveRoom = useCallback(async () => {
    setProvisioningNew(true);
    setSyncStatus("syncing");
    try {
      const r = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "starter", name: projectRef.current.name || "Launch Cut · Episode 12" }),
      });
      if (!r.ok) {
        setSyncStatus("local");
        setRoomNotice(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "not_found");
        return;
      }
      const data = (await r.json()) as {
        roomId: string;
        writeToken: string;
        wsUrl?: string;
        project?: TakebayProject;
      };
      try {
        window.localStorage.setItem(`takebay_tok_${data.roomId}`, data.writeToken);
        window.history.replaceState(null, "", `/studio/${data.roomId}#token=${data.writeToken}`);
      } catch {
        // ignore
      }
      if (data.wsUrl) wsUrlRef.current = data.wsUrl;
      if (data.project) setProject(data.project);
      setRoomId(data.roomId);
      setWriteToken(data.writeToken);
      setRoomNotice("none");
      showToast("Connected to new live room");
    } catch {
      setSyncStatus("local");
      setRoomNotice("offline");
    } finally {
      setProvisioningNew(false);
    }
  }, [showToast]);

  // Resolve room from static /studio/:roomId rewrite or auto-provision a new room on Cloudflare DO
  useEffect(() => {
    const resolved = resolveRoomIdFromLocation(initialRoomId);
    if (resolved) {
      let tok: string | null = null;
      const m = window.location.hash.match(/token=([a-zA-Z0-9]+)/);
      if (m) {
        tok = m[1];
        try {
          window.localStorage.setItem(`takebay_tok_${resolved}`, tok);
        } catch {
          // ignore
        }
      } else {
        try {
          tok = window.localStorage.getItem(`takebay_tok_${resolved}`);
        } catch {
          tok = null;
        }
      }
      setRoomId(resolved);
      setWriteToken(tok);
      setSyncStatus("syncing");
      void fetch(`/api/rooms/${resolved}`)
        .then(async (r) => {
          if (r.status === 404) {
            setSyncStatus("local");
            setRoomNotice("not_found");
            return null;
          }
          if (!r.ok) return null;
          return (await r.json()) as { project?: TakebayProject };
        })
        .then((data) => {
          if (data?.project) {
            setProject(data.project);
            setSyncStatus("live");
            setRoomNotice("none");
          }
        })
        .catch(() => {
          setSyncStatus("local");
          if (typeof navigator !== "undefined" && !navigator.onLine) setRoomNotice("offline");
        });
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
      .then((data: { roomId: string; writeToken: string; wsUrl?: string; project?: TakebayProject } | null) => {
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
        if (data.wsUrl) wsUrlRef.current = data.wsUrl;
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

  // Hibernatable WebSocket primary sync directly to Cloudflare Durable Object, with SSE fallback
  useEffect(() => {
    if (!roomId) return;

    let disposed = false;
    let ws: WebSocket | null = null;
    let es: EventSource | null = null;
    let pingTimer: number | null = null;
    let retryTimer: number | null = null;
    let retryAttempt = 0;

    const applyIncoming = (raw: string) => {
      try {
        const data = JSON.parse(raw) as { project?: TakebayProject; revision?: number };
        if (!data.project) return;
        const incomingRev = data.project.revision ?? 0;
        if ((pendingOpsRef.current.length > 0 || inFlightRef.current) && incomingRev <= projectRef.current.revision) {
          return;
        }
        setProject(data.project);
        setSyncStatus("live");
      } catch {
        // ignore malformed frame
      }
    };

    const startSseFallback = () => {
      if (disposed || es || (typeof navigator !== "undefined" && !navigator.onLine)) return;
      es = new EventSource(`/api/rooms/${roomId}/stream`);
      const onEv = (ev: MessageEvent) => applyIncoming(ev.data);
      es.addEventListener("sync", onEv);
      es.addEventListener("update", onEv);
      es.onerror = () => {
        setSyncStatus("local");
      };
    };

    const connectWs = () => {
      if (disposed) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setSyncStatus("local");
        return;
      }
      setSyncStatus("syncing");
      const targetUrl = wsUrlRef.current || `${WORKER_WS_ORIGIN}/api/rooms/${roomId}/ws`;
      try {
        ws = new WebSocket(targetUrl);
      } catch {
        startSseFallback();
        return;
      }

      ws.onopen = () => {
        if (disposed) return;
        retryAttempt = 0;
        setSyncStatus("live");
        if (es) {
          es.close();
          es = null;
        }
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN && (typeof navigator === "undefined" || navigator.onLine)) {
            ws.send("ping");
          }
        }, 25000);
      };

      ws.onmessage = (ev) => {
        if (typeof ev.data === "string" && ev.data === "pong") return;
        if (typeof ev.data === "string") applyIncoming(ev.data);
      };

      ws.onerror = () => {
        if (disposed) return;
        setSyncStatus("local");
      };

      ws.onclose = () => {
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        ws = null;
        if (disposed) return;
        setSyncStatus("local");
        retryAttempt += 1;
        if (retryAttempt >= 2) {
          startSseFallback();
        }
        const delayMs = Math.min(10000, 1000 * Math.pow(2, retryAttempt - 1));
        retryTimer = window.setTimeout(connectWs, delayMs);
      };
    };

    const onOnline = () => {
      setRoomNotice((cur) => (cur === "offline" ? "none" : cur));
      if (!ws && !disposed) {
        retryAttempt = 0;
        connectWs();
      }
    };
    const onOffline = () => {
      setSyncStatus("local");
      setRoomNotice((cur) => (cur === "not_found" ? cur : "offline"));
      if (pingTimer !== null) {
        window.clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    connectWs();

    return () => {
      disposed = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      ws?.close();
      es?.close();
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
      const cap = getPerfProfile(ecoModeRef.current).maxUndo;
      undoStack.current.push(projectRef.current);
      while (undoStack.current.length > cap) undoStack.current.shift();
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

  const handleImportUrl = useCallback(
    async (rawUrl: string, autoEdit: boolean) => {
      const url = rawUrl.trim();
      if (!url) return;
      setUrlBusy(true);
      setUrlProgress({ pct: 5, status: "Probing remote video URL..." });
      try {
        // 1. Probe first via Cloudflare Edge
        let probed: { ok?: boolean; requiresLocalBridge?: boolean; message?: string; error?: string; name?: string } | null = null;
        try {
          const pr = await fetch("/api/media/probe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ url }),
          });
          probed = (await pr.json()) as { ok?: boolean; requiresLocalBridge?: boolean; message?: string; error?: string; name?: string };
        } catch {
          probed = null;
        }

        if (probed?.requiresLocalBridge) {
          showToast("Page URL requires local yt-dlp/FFmpeg bridge.");
          setUrlProgress({
            pct: 0,
            status: "Page URL (YouTube/TikTok/Vimeo): run via packages/mcp-bridge/takebay-mcp.mjs",
          });
          return;
        }

        // 2. Download real bytes & run FFmpeg silencedetect in browser WASM
        const ingested = await ingestUrlWithBrowserFfmpeg(url, (pct, status) => {
          setUrlProgress({ pct, status });
        });

        const fileName = (() => {
          try {
            return new URL(url, window.location.origin).pathname.split("/").filter(Boolean).pop() || "imported.mp4";
          } catch {
            return "imported.mp4";
          }
        })();

        // 3. Call live room MCP `import_video_url` so the Worker DO + any connected clients stay in sync!
        if (roomId && writeToken) {
          const mcpRes = await fetch(`/api/mcp?room=${roomId}&token=${writeToken}`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Agent-Name": "Studio URL Importer" },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: Date.now(),
              method: "tools/call",
              params: {
                name: "import_video_url",
                arguments: {
                  url,
                  name: fileName,
                  autoEdit,
                  style: "viral-shorts",
                  aspectRatio: autoEdit ? "9:16" : "16:9",
                  duration: ingested.duration,
                  width: ingested.width,
                  height: ingested.height,
                  hasAudio: ingested.hasAudio,
                  sizeBytes: ingested.sizeBytes,
                  silenceIntervals: ingested.silenceIntervals,
                },
              },
            }),
          });
          const json = await mcpRes.json();
          const newAssetId = json?.result?.structuredContent?.assetId as string | undefined;
          if (newAssetId) {
            blobStore.current.set(newAssetId, ingested.blob);
          }
          blobStore.current.set(url, ingested.blob);

          // Also refresh project immediately and playhead to 0
          const roomFetch = await fetch(`/api/rooms/${roomId}`);
          if (roomFetch.ok) {
            const roomData = (await roomFetch.json()) as { project?: TakebayProject };
            if (roomData.project) setProject(roomData.project);
          }
          setPlayheadTime(0);
          showToast(
            autoEdit
              ? `Downloaded & auto-edited ${fileName} (${ingested.duration}s)`
              : `Downloaded ${fileName} (${ingested.duration}s)`,
          );
          setUrlProgress({
            pct: 100,
            status: `Done: ${fileName} (${Math.round(ingested.sizeBytes / 1024)} KB, ${ingested.duration}s, ${ingested.silenceIntervals.length} silences)`,
          });
          return;
        }

        // Local-only fallback if no synced room exists
        const localAssetId = `asset_${Date.now().toString(36)}`;
        blobStore.current.set(localAssetId, ingested.blob);
        dispatchOps(
          [
            {
              type: "add_asset",
              asset: {
                id: localAssetId,
                name: fileName,
                kind: "video",
                src: ingested.blobUrl,
                sourceUrl: url,
                sizeBytes: ingested.sizeBytes,
                mime: "video/mp4",
                duration: ingested.duration,
                width: ingested.width,
                height: ingested.height,
                fps: 30,
                hasAudio: ingested.hasAudio,
                cameraLabel: "URL",
                waveform: Array.from({ length: 64 }, (_, i) => Number((0.28 + 0.55 * Math.abs(Math.sin(i * 0.4))).toFixed(2))),
                silenceIntervals: ingested.silenceIntervals,
                transcript: [],
                tags: ["url-import"],
                addedAt: Date.now(),
              },
            },
          ],
          `Downloaded ${fileName} (${ingested.duration}s)`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "URL import failed";
        setUrlProgress({ pct: 0, status: msg });
        showToast(msg);
      } finally {
        setUrlBusy(false);
      }
    },
    [roomId, writeToken, dispatchOps, showToast],
  );

  const seq = getActiveSequence(project);
  const duration = getSequenceDuration(seq);

  // Throttled playback RAF loop (20fps in Eco, 30fps in HD)
  useEffect(() => {
    if (!isPlaying) return;
    let raf = 0;
    let last = performance.now();
    let accum = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      accum += dt;
      const frameInterval = 1 / getPerfProfile(ecoModeRef.current).previewFps;
      if (accum >= frameInterval) {
        const step = accum;
        accum = 0;
        setPlayheadTime((t) => {
          const next = t + step;
          if (next >= duration) {
            setIsPlaying(false);
            return 0;
          }
          return next;
        });
      }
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
        const clip =
          curSeq.clips.find((c) => c.id === selectedClipId) ??
          curSeq.clips.find((c) => c.kind === "video" && playheadTime > c.start + 0.15 && playheadTime < c.start + c.duration - 0.15);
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

      {roomNotice !== "none" && (
        <div
          role="status"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--ink-primary)]"
        >
          <span>
            {roomNotice === "not_found"
              ? "Room not found — editing locally."
              : "Offline — edits saved in this tab until reconnected."}
          </span>
          {roomNotice === "not_found" && (
            <button
              type="button"
              disabled={provisioningNew}
              onClick={() => void provisionLiveRoom()}
              className="rounded bg-[var(--accent)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {provisioningNew ? "Creating..." : "Create live room"}
            </button>
          )}
        </div>
      )}

      {/* Desktop CapCut 4-zone layout (md+) */}
      <div className="hidden min-h-0 flex-1 overflow-hidden md:flex">
        <LeftDock
          project={project}
          selectedClipId={selectedClipId}
          playheadTime={playheadTime}
          commandBusy={commandBusy}
          urlBusy={urlBusy}
          urlProgress={urlProgress}
          onDispatch={dispatchOps}
          onRunCommand={handleRunCommand}
          onImportUrl={handleImportUrl}
          onOpenShort={handleOpenShort}
          onRegisterMediaElement={(id, el) => {
            mediaCache.current.set(id, el);
            setMediaVersion((v) => v + 1);
          }}
        />
        <StagePlayer
          project={project}
          playheadTime={playheadTime}
          duration={duration}
          isPlaying={isPlaying}
          muted={muted}
          ecoMode={ecoMode}
          mediaVersion={mediaVersion}
          selectedClipId={selectedClipId}
          mediaCache={mediaCache}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onToggleMute={() => setMuted((m) => !m)}
          onToggleEco={() => setEcoMode((e) => !e)}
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
          thumbMap={thumbCache.current}
          mediaVersion={mediaVersion}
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
            ecoMode={ecoMode}
            mediaVersion={mediaVersion}
            selectedClipId={selectedClipId}
            mediaCache={mediaCache}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onToggleMute={() => setMuted((m) => !m)}
            onToggleEco={() => setEcoMode((e) => !e)}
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
              thumbMap={thumbCache.current}
              mediaVersion={mediaVersion}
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
              urlBusy={urlBusy}
              urlProgress={urlProgress}
              onDispatch={dispatchOps}
              onRunCommand={handleRunCommand}
              onImportUrl={handleImportUrl}
              onOpenShort={handleOpenShort}
              onRegisterMediaElement={(id, el) => {
                mediaCache.current.set(id, el);
                setMediaVersion((v) => v + 1);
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

      {modal === "export" && (
        <ExportModal project={project} blobStore={blobStore.current} onClose={() => setModal("none")} />
      )}
      {modal === "mcp" && <McpConnectModal roomId={roomId} writeToken={writeToken} onClose={() => setModal("none")} />}
      {modal === "seal" && <SolanaSealModal project={project} onDispatch={dispatchOps} onClose={() => setModal("none")} />}
    </div>
  );
}
