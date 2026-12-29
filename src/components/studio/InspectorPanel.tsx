"use client";

import React, { useState } from "react";
import { Check, Copy, Play } from "lucide-react";
import {
  ColorLut,
  MaskShape,
  ProjectOp,
  SpeedCurvePreset,
  TakebayProject,
  VoicePreset,
  genId,
} from "@/lib/engine/types";
import { getActiveSequence } from "@/lib/engine/ops";

type InspTab = "video" | "color" | "speed" | "audio" | "mcp";

interface InspectorPanelProps {
  project: TakebayProject;
  selectedClipId: string | null;
  playheadTime: number;
  roomId: string | null;
  writeToken: string | null;
  mobileMode?: boolean;
  onDispatch: (ops: ProjectOp[], summary?: string) => void;
}

export function InspectorPanel({
  project,
  selectedClipId,
  playheadTime,
  roomId,
  writeToken,
  mobileMode,
  onDispatch,
}: InspectorPanelProps) {
  const [tab, setTab] = useState<InspTab>("video");
  const [copied, setCopied] = useState(false);
  const [testResult, setTestResult] = useState<string>("");
  const [testing, setTesting] = useState(false);
  const [mcpAutoEditUrl, setMcpAutoEditUrl] = useState(
    "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/friday.mp4",
  );
  const [origin, setOrigin] = useState("https://takebay.vercel.app");

  React.useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const seq = getActiveSequence(project);
  const clip = seq.clips.find((c) => c.id === selectedClipId) ?? seq.clips.find((c) => c.kind === "video") ?? null;

  const mcpUrl = roomId && writeToken ? `${origin}/api/mcp?room=${roomId}&token=${writeToken}` : `${origin}/api/mcp`;

  const copyUrl = () => {
    void navigator.clipboard?.writeText(mcpUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const runLiveMcpTest = async () => {
    if (!roomId || !writeToken) {
      setTestResult("Create a synced room first.");
      return;
    }
    setTesting(true);
    setTestResult("Calling POST /api/mcp...");
    try {
      const target = seq.clips.find((c) => c.kind === "video" && c.duration > 1.2);
      const rpc = target
        ? {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: {
              name: "split_clip",
              arguments: { clipId: target.id, atTime: Number((target.start + target.duration / 2).toFixed(2)) },
            },
          }
        : {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "add_music_or_text", arguments: { kind: "text", text: "MCP LIVE EDIT", start: 0.5, duration: 3 } },
          };

      const res = await fetch(mcpUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Agent-Name": "Antigravity Test" },
        body: JSON.stringify(rpc),
      });
      const json = await res.json();
      setTestResult(JSON.stringify(json.result?.structuredContent ?? json, null, 2));
    } catch (err) {
      setTestResult(err instanceof Error ? err.message : "MCP test failed");
    } finally {
      setTesting(false);
    }
  };

  const runLiveMcpUrlAutoEdit = async () => {
    if (!roomId || !writeToken) {
      setTestResult("Create a synced room first.");
      return;
    }
    const targetUrl = mcpAutoEditUrl.trim();
    if (!targetUrl) {
      setTestResult("Enter a video URL first.");
      return;
    }
    setTesting(true);
    setTestResult("Calling MCP import_video_url (autoEdit: true)...");
    try {
      const rpc = {
        jsonrpc: "2.0",
        id: Date.now(),
        method: "tools/call",
        params: {
          name: "import_video_url",
          arguments: {
            url: targetUrl,
            autoEdit: true,
            style: "viral-shorts",
            aspectRatio: "9:16",
          },
        },
      };
      const res = await fetch(mcpUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Agent-Name": "Inspector MCP Test" },
        body: JSON.stringify(rpc),
      });
      const json = await res.json();
      setTestResult(JSON.stringify(json.result?.structuredContent ?? json, null, 2));
    } catch (err) {
      setTestResult(err instanceof Error ? err.message : "MCP URL auto-edit failed");
    } finally {
      setTesting(false);
    }
  };

  const addKeyframe = (property: "x" | "y" | "scale" | "rotation" | "opacity" | "volume", value: number) => {
    if (!clip) return;
    const localTime = Math.max(0, Math.min(clip.duration, playheadTime - clip.start));
    onDispatch([
      {
        type: "set_keyframe",
        clipId: clip.id,
        keyframe: { id: genId("kf"), time: localTime, property, value, easing: "ease-in-out" },
      },
    ]);
  };

  return (
    <aside
      className={
        mobileMode
          ? "flex h-full min-h-0 w-full flex-col bg-[var(--bg-panel)]"
          : "hidden w-[256px] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-panel)] lg:flex xl:w-[292px]"
      }
    >
      <div className="flex h-9 shrink-0 items-center border-b border-[var(--border-hairline)] bg-[var(--bg-base)] px-1">
        {(["video", "color", "speed", "audio", "mcp"] as InspTab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`flex-1 rounded py-1.5 text-[11px] font-semibold uppercase tracking-wide ${
              tab === t ? "bg-[var(--bg-elevated)] text-[var(--accent)]" : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {tab === "mcp" ? (
          <div className="space-y-3">
            <div>
              <div className="mb-1 text-xs font-semibold text-[var(--ink-primary)]">Room MCP Endpoint</div>
              <p className="mb-2 text-[11px] text-[var(--ink-muted)]">
                Paste into Antigravity, Claude Code, Cursor, or Codex. Edits push live over WebSocket.
              </p>
              <div className="flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] p-1.5">
                <code className="min-w-0 flex-1 truncate font-mono text-[10px] text-[var(--ink-secondary)]">
                  {mcpUrl}
                </code>
                <button
                  type="button"
                  onClick={copyUrl}
                  aria-label="Copy MCP URL"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:text-[var(--accent)]"
                >
                  {copied ? <Check className="h-3 w-3 text-[var(--ok)]" /> : <Copy className="h-3 w-3" />}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={runLiveMcpTest}
              disabled={testing}
              className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-[var(--accent)] text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {testing ? "Running MCP Call..." : "Run Live MCP Split Call"}
            </button>

            <div className="space-y-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] p-2">
              <label className="block text-[10.5px] font-semibold text-[var(--ink-secondary)]">
                Live MCP URL Auto-Edit
              </label>
              <input
                type="url"
                value={mcpAutoEditUrl}
                onChange={(e) => setMcpAutoEditUrl(e.target.value)}
                placeholder="https://.../video.mp4"
                aria-label="MCP auto-edit video URL"
                className="h-7 w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 font-mono text-[10px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={runLiveMcpUrlAutoEdit}
                disabled={testing || !mcpAutoEditUrl.trim()}
                className="flex h-7 w-full items-center justify-center gap-1.5 rounded border border-[var(--accent)]/60 bg-[var(--bg-elevated)] text-[11px] font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)] disabled:opacity-50"
              >
                <Play className="h-3 w-3 text-[var(--accent)]" />
                {testing ? "Running..." : "Run Live MCP URL Auto-Edit"}
              </button>
            </div>

            {testResult && (
              <pre className="max-h-48 overflow-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-void)] p-2 font-mono text-[10px] text-[var(--ink-secondary)]">
                {testResult}
              </pre>
            )}

            <div className="border-t border-[var(--border-hairline)] pt-2">
              <div className="mb-1 text-[11px] font-semibold text-[var(--ink-secondary)]">Recent Crew Activity</div>
              <div className="space-y-1">
                {project.crewSteps.slice(-4).reverse().map((st) => (
                  <div key={st.id} className="rounded bg-[var(--bg-base)] px-2 py-1 text-[10.5px]">
                    <span className="font-semibold text-[var(--ink-primary)]">{st.agentName}</span>
                    <span className="text-[var(--ink-muted)]"> · {st.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : !clip ? (
          <p className="text-xs text-[var(--ink-muted)]">Select a clip on the timeline to inspect properties.</p>
        ) : (
          <>
            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2.5 py-2">
              <div className="truncate text-xs font-semibold text-[var(--ink-primary)]">{clip.name}</div>
              <div className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
                {clip.kind.toUpperCase()} · {clip.start.toFixed(2)}s → {(clip.start + clip.duration).toFixed(2)}s
              </div>
            </div>

            {tab === "video" && (
              <div className="space-y-3">
                <PropSlider
                  label="Scale"
                  min={0.2}
                  max={2.5}
                  step={0.05}
                  value={clip.transform.scale}
                  onChange={(v) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { transform: { ...clip.transform, scale: v } } }])}
                  onKeyframe={() => addKeyframe("scale", clip.transform.scale)}
                />
                <PropSlider
                  label="Position X"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={clip.transform.x}
                  onChange={(v) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { transform: { ...clip.transform, x: v } } }])}
                  onKeyframe={() => addKeyframe("x", clip.transform.x)}
                />
                <PropSlider
                  label="Position Y"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={clip.transform.y}
                  onChange={(v) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { transform: { ...clip.transform, y: v } } }])}
                  onKeyframe={() => addKeyframe("y", clip.transform.y)}
                />
                <PropSlider
                  label="Rotation"
                  min={-180}
                  max={180}
                  step={1}
                  value={clip.transform.rotation}
                  onChange={(v) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { transform: { ...clip.transform, rotation: v } } }])}
                  onKeyframe={() => addKeyframe("rotation", clip.transform.rotation)}
                />
                <PropSlider
                  label="Opacity"
                  min={0}
                  max={1}
                  step={0.02}
                  value={clip.transform.opacity}
                  onChange={(v) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { transform: { ...clip.transform, opacity: v } } }])}
                  onKeyframe={() => addKeyframe("opacity", clip.transform.opacity)}
                />

                <div>
                  <label className="mb-1 block text-[11px] text-[var(--ink-secondary)]">Mask</label>
                  <select
                    value={clip.transform.mask}
                    onChange={(e) =>
                      onDispatch([
                        {
                          type: "update_clip",
                          clipId: clip.id,
                          patch: { transform: { ...clip.transform, mask: e.target.value as MaskShape } },
                        },
                      ])
                    }
                    className="h-8 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2 text-xs text-[var(--ink-primary)]"
                  >
                    {["none", "rect", "circle", "film", "split", "star"].map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {tab === "color" && (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] text-[var(--ink-secondary)]">LUT Preset</label>
                  <select
                    value={clip.color.lut}
                    onChange={(e) =>
                      onDispatch([
                        { type: "update_clip", clipId: clip.id, patch: { color: { ...clip.color, lut: e.target.value as ColorLut } } },
                      ])
                    }
                    className="h-8 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2 text-xs text-[var(--ink-primary)]"
                  >
                    {["none", "cinema-teal", "warm-kodak", "noir-mono", "vivid-clean", "muted-doc", "cool-slate", "amber-dusk"].map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <PropSlider label="Exposure" min={-50} max={50} step={1} value={clip.color.exposure} onChange={(v) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { color: { ...clip.color, exposure: v } } }])} />
                <PropSlider label="Contrast" min={-50} max={50} step={1} value={clip.color.contrast} onChange={(v) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { color: { ...clip.color, contrast: v } } }])} />
                <PropSlider label="Saturation" min={-50} max={50} step={1} value={clip.color.saturation} onChange={(v) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { color: { ...clip.color, saturation: v } } }])} />
                <PropSlider label="Temp" min={-50} max={50} step={1} value={clip.color.temperature} onChange={(v) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { color: { ...clip.color, temperature: v } } }])} />
              </div>
            )}

            {tab === "speed" && (
              <div className="space-y-3">
                <PropSlider
                  label="Rate (x)"
                  min={0.25}
                  max={4}
                  step={0.05}
                  value={clip.speed.rate}
                  onChange={(v) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { speed: { ...clip.speed, rate: v } } }])}
                />
                <div>
                  <label className="mb-1 block text-[11px] text-[var(--ink-secondary)]">Speed Curve</label>
                  <select
                    value={clip.speed.curve}
                    onChange={(e) =>
                      onDispatch([
                        { type: "update_clip", clipId: clip.id, patch: { speed: { ...clip.speed, curve: e.target.value as SpeedCurvePreset } } },
                      ])
                    }
                    className="h-8 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2 text-xs text-[var(--ink-primary)]"
                  >
                    {["none", "hero", "bullet", "montage", "jump", "flash"].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center justify-between rounded border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2.5 py-2 text-xs text-[var(--ink-primary)]">
                  <span>Reverse clip</span>
                  <input
                    type="checkbox"
                    checked={clip.speed.reverse}
                    onChange={(e) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { speed: { ...clip.speed, reverse: e.target.checked } } }])}
                  />
                </label>
              </div>
            )}

            {tab === "audio" && (
              <div className="space-y-3">
                <PropSlider
                  label="Volume"
                  min={0}
                  max={2}
                  step={0.05}
                  value={clip.audio.volume}
                  onChange={(v) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { audio: { ...clip.audio, volume: v } } }])}
                  onKeyframe={() => addKeyframe("volume", clip.audio.volume)}
                />
                <PropSlider label="Fade In (s)" min={0} max={3} step={0.1} value={clip.audio.fadeIn} onChange={(v) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { audio: { ...clip.audio, fadeIn: v } } }])} />
                <PropSlider label="Fade Out (s)" min={0} max={3} step={0.1} value={clip.audio.fadeOut} onChange={(v) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { audio: { ...clip.audio, fadeOut: v } } }])} />
                <div>
                  <label className="mb-1 block text-[11px] text-[var(--ink-secondary)]">Voice EQ</label>
                  <select
                    value={clip.audio.voicePreset}
                    onChange={(e) =>
                      onDispatch([
                        { type: "update_clip", clipId: clip.id, patch: { audio: { ...clip.audio, voicePreset: e.target.value as VoicePreset } } },
                      ])
                    }
                    className="h-8 w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2 text-xs text-[var(--ink-primary)]"
                  >
                    {["natural", "broadcast", "podcast", "deep", "bright"].map((vp) => (
                      <option key={vp} value={vp}>
                        {vp}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center justify-between rounded border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2.5 py-2 text-xs text-[var(--ink-primary)]">
                  <span>Duck under dialogue</span>
                  <input
                    type="checkbox"
                    checked={clip.audio.duckUnderDialogue}
                    onChange={(e) => onDispatch([{ type: "update_clip", clipId: clip.id, patch: { audio: { ...clip.audio, duckUnderDialogue: e.target.checked } } }])}
                  />
                </label>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

function PropSlider({
  label,
  min,
  max,
  step,
  value,
  onChange,
  onKeyframe,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  onKeyframe?: () => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[var(--ink-secondary)]">{label}</span>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10.5px] text-[var(--ink-primary)] tabular-nums">{value.toFixed(step < 1 ? 2 : 0)}</span>
          {onKeyframe && (
            <button
              type="button"
              onClick={onKeyframe}
              title={`Add ${label} keyframe at playhead`}
              className="h-3 w-3 rotate-45 border border-[var(--accent)] bg-transparent hover:bg-[var(--accent)]"
            />
          )}
        </div>
      </div>
      <input
        type="range"
        className="tb-slider w-full"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}
