"use client";

import React, { useRef, useState } from "react";
import {
  Bot,
  ChevronRight,
  Film,
  Layers,
  Mic,
  MicOff,
  Music,
  Play,
  Plus,
  Scissors,
  Send,
  SlidersHorizontal,
  Sparkles,
  Square,
  Type,
  Upload,
} from "lucide-react";
import {
  CREW_COLORS,
  CaptionLook,
  ColorLut,
  EffectPreset,
  MediaAsset,
  ProjectOp,
  TakebayProject,
  TransitionPreset,
  cloneClipDefaults,
  genId,
} from "@/lib/engine/types";
import { getActiveSequence } from "@/lib/engine/ops";
import { SYNTH_SFX, SYNTH_TRACKS } from "@/lib/engine/music";
import { audioEngine } from "@/lib/client/audio-engine";

export type LeftTab = "crew" | "media" | "audio" | "text" | "effects" | "filters" | "transitions";

interface LeftDockProps {
  project: TakebayProject;
  selectedClipId: string | null;
  playheadTime: number;
  commandBusy: boolean;
  urlBusy?: boolean;
  urlProgress?: { pct: number; status: string } | null;
  mobileMode?: boolean;
  onDispatch: (ops: ProjectOp[], summary?: string) => void;
  onRunCommand: (prompt: string) => void;
  onImportUrl?: (url: string, autoEdit: boolean) => void;
  onOpenShort: (candidateId: string) => void;
  onRegisterMediaElement: (assetId: string, el: HTMLVideoElement | HTMLImageElement) => void;
}

const RAIL_ITEMS: Array<{ id: LeftTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "crew", label: "Crew", icon: Bot },
  { id: "media", label: "Media", icon: Film },
  { id: "audio", label: "Audio", icon: Music },
  { id: "text", label: "Text", icon: Type },
  { id: "effects", label: "Effects", icon: Sparkles },
  { id: "filters", label: "Filters", icon: SlidersHorizontal },
  { id: "transitions", label: "Trans.", icon: Layers },
];

const LUT_PRESETS: Array<{ id: ColorLut; label: string; swatch: string }> = [
  { id: "none", label: "Neutral", swatch: "#687080" },
  { id: "cinema-teal", label: "Cinema Teal", swatch: "#26A9E0" },
  { id: "warm-kodak", label: "Warm Kodak", swatch: "#D8893A" },
  { id: "noir-mono", label: "Noir Mono", swatch: "#9CA3AF" },
  { id: "vivid-clean", label: "Vivid Clean", swatch: "#26B87A" },
  { id: "muted-doc", label: "Muted Doc", swatch: "#8C938D" },
  { id: "cool-slate", label: "Cool Slate", swatch: "#5E8BE0" },
  { id: "amber-dusk", label: "Amber Dusk", swatch: "#E5A428" },
];

const FX_PRESETS: Array<{ id: EffectPreset; label: string }> = [
  { id: "vignette", label: "Vignette" },
  { id: "letterbox", label: "Letterbox" },
  { id: "grain", label: "Film Grain" },
  { id: "flash", label: "Pulse Flash" },
  { id: "glitch", label: "RGB Glitch" },
  { id: "zoom-punch", label: "Zoom Punch" },
];

const TRANS_PRESETS: Array<{ id: TransitionPreset; label: string }> = [
  { id: "crossfade", label: "Crossfade" },
  { id: "flash", label: "White Flash" },
  { id: "dip-black", label: "Dip Black" },
  { id: "whip-left", label: "Whip Left" },
  { id: "whip-right", label: "Whip Right" },
  { id: "zoom-in", label: "Zoom In" },
  { id: "glitch", label: "Glitch" },
];

const CAPTION_LOOKS: Array<{ id: CaptionLook; label: string }> = [
  { id: "bold-pop", label: "Bold Pop" },
  { id: "karaoke", label: "Karaoke" },
  { id: "clean", label: "Clean" },
  { id: "boxed", label: "Boxed" },
  { id: "editorial", label: "Editorial" },
];

export function LeftDock({
  project,
  selectedClipId,
  playheadTime,
  commandBusy,
  urlBusy = false,
  urlProgress = null,
  mobileMode,
  onDispatch,
  onRunCommand,
  onImportUrl,
  onOpenShort,
  onRegisterMediaElement,
}: LeftDockProps) {
  const [tab, setTab] = useState<LeftTab>("crew");
  const [prompt, setPrompt] = useState("");
  const [importUrlInput, setImportUrlInput] = useState("");
  const [expandedStep, setExpandedStep] = useState<string | null>(null);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [transcriptAssetId, setTranscriptAssetId] = useState<string>(project.assets[0]?.id ?? "");
  const [listening, setListening] = useState(false);
  const [speechNotice, setSpeechNotice] = useState("");
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const toggleVoiceCommand = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    type SpeechCtor = new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setSpeechNotice("Speech API unavailable in this browser");
      window.setTimeout(() => setSpeechNotice(""), 2800);
      return;
    }
    const rec = new Ctor();
    const docLang = (document.documentElement.lang || "en").toLowerCase();
    rec.lang = docLang.startsWith("id") ? "id-ID" : "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const text = ev.results?.[0]?.[0]?.transcript?.trim();
      if (text) {
        setPrompt(text);
        if (!commandBusy) {
          onRunCommand(text);
          setPrompt("");
        }
      }
    };
    rec.onerror = () => {
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = rec;
    setSpeechNotice("");
    setListening(true);
    rec.start();
  };

  const seq = getActiveSequence(project);
  const selectedClip = seq.clips.find((c) => c.id === selectedClipId) ?? null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || commandBusy) return;
    onRunCommand(prompt.trim());
    setPrompt("");
  };

  const handleFileUpload = (files: FileList | null) => {
    if (!files?.length) return;
    Array.from(files).forEach((file) => {
      const url = URL.createObjectURL(file);
      const isAudio = file.type.startsWith("audio/");
      const isImage = file.type.startsWith("image/");
      const assetId = genId("asset");

      if (isImage) {
        const img = new Image();
        img.onload = () => {
          onRegisterMediaElement(assetId, img);
          const asset: MediaAsset = {
            id: assetId,
            name: file.name,
            kind: "image",
            src: url,
            duration: 5,
            width: img.naturalWidth || 1920,
            height: img.naturalHeight || 1080,
            fps: 30,
            hasAudio: false,
            waveform: [],
            transcript: [],
            tags: ["upload"],
            addedAt: Date.now(),
          };
          onDispatch([{ type: "add_asset", asset }], `Uploaded ${file.name}`);
        };
        img.src = url;
      } else {
        const el = document.createElement(isAudio ? "audio" : "video");
        el.preload = "metadata";
        el.onloadedmetadata = () => {
          if (el instanceof HTMLVideoElement) onRegisterMediaElement(assetId, el);
          const asset: MediaAsset = {
            id: assetId,
            name: file.name,
            kind: isAudio ? "audio" : "video",
            src: url,
            duration: Math.max(1, Number((el.duration || 10).toFixed(2))),
            width: el instanceof HTMLVideoElement ? el.videoWidth || 1920 : 1920,
            height: el instanceof HTMLVideoElement ? el.videoHeight || 1080 : 1080,
            fps: 30,
            hasAudio: true,
            waveform: Array.from({ length: 64 }, (_, i) => Number((0.25 + 0.65 * Math.abs(Math.sin(i * 0.35))).toFixed(2))),
            transcript: [],
            tags: ["upload"],
            addedAt: Date.now(),
          };
          onDispatch([{ type: "add_asset", asset }], `Uploaded ${file.name}`);
        };
        el.src = url;
      }
    });
  };

  const activeTranscriptAsset =
    project.assets.find((a) => a.id === transcriptAssetId) ??
    project.assets.find((a) => a.transcript.length > 0) ??
    null;

  const renderUrlImportBox = () => (
    <div className="space-y-2 rounded-lg border border-[var(--accent)]/45 bg-[var(--bg-base)] p-2.5">
      <div className="text-[11px] font-semibold text-[var(--ink-primary)]">
        Import URL with FFmpeg
      </div>
      <input
        type="url"
        value={importUrlInput}
        onChange={(e) => setImportUrlInput(e.target.value)}
        placeholder="https://.../video.mp4"
        aria-label="Remote video URL"
        className="h-8 w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 font-mono text-[10.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
      />
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          disabled={urlBusy || !importUrlInput.trim()}
          onClick={() => onImportUrl?.(importUrlInput, false)}
          className="min-h-8 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-1.5 py-1 text-[10.5px] leading-tight font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] disabled:opacity-45"
        >
          {urlBusy ? "Working..." : "Download + Add"}
        </button>
        <button
          type="button"
          disabled={urlBusy || !importUrlInput.trim()}
          onClick={() => onImportUrl?.(importUrlInput, true)}
          className="min-h-8 rounded bg-[var(--accent)] px-1.5 py-1 text-[10.5px] leading-tight font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-45"
        >
          URL -&gt; Auto-Edit
        </button>
      </div>
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => setImportUrlInput("https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4")}
          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--ink-secondary)] hover:border-[var(--accent)]"
        >
          flower.mp4 (CC0)
        </button>
        <button
          type="button"
          onClick={() => setImportUrlInput("https://interactive-examples.mdn.mozilla.net/media/cc0-videos/friday.mp4")}
          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--ink-secondary)] hover:border-[var(--accent)]"
        >
          friday.mp4 (CC0)
        </button>
      </div>
      {urlProgress && (
        <div className="space-y-1 pt-0.5">
          {urlBusy && (
            <div className="h-1 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div className="h-full bg-[var(--accent)] transition-[width] duration-150" style={{ width: `${urlProgress.pct}%` }} />
            </div>
          )}
          <p className="font-mono text-[9.5px] leading-snug text-[var(--ink-secondary)]">{urlProgress.status}</p>
        </div>
      )}
    </div>
  );

  return (
    <aside
      className={
        mobileMode
          ? "flex h-full min-h-0 w-full flex-1 bg-[var(--bg-panel)]"
          : "flex min-h-0 shrink-0 border-r border-[var(--border-hairline)] bg-[var(--bg-panel)] md:w-[272px] xl:w-[308px]"
      }
    >
      {/* Narrow CapCut vertical tool rail */}
      <nav aria-label="Editor tools" className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-[var(--border-hairline)] bg-[var(--bg-base)] py-2">
        {RAIL_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex w-11 flex-col items-center gap-1 rounded-md py-1.5 text-[10px] font-medium transition-colors ${
                active
                  ? "bg-[var(--bg-elevated)] text-[var(--accent)]"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Content drawer */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
            {tab === "crew" ? "Agent Crew & Shorts" : tab}
          </span>
          {tab === "crew" && (
            <span className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
              {project.crewSteps.length} steps
            </span>
          )}
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          {tab === "crew" && (
            <>
              {renderUrlImportBox()}

              {/* Selects-style chronological step tree */}
              <div className="space-y-1">
                {project.crewSteps.slice(-8).map((st) => {
                  const open = expandedStep === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setExpandedStep(open ? null : st.id)}
                      className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2.5 py-2 text-left hover:border-[var(--border-strong)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: CREW_COLORS[st.role] }}
                          />
                          <span className="truncate text-xs font-medium text-[var(--ink-primary)]">
                            {st.label}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1 font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
                          {st.durationSec ? <span>{Math.round(st.durationSec)}s</span> : null}
                          <ChevronRight className={`h-3 w-3 transition-transform ${open ? "rotate-90" : ""}`} />
                        </div>
                      </div>
                      {open && (
                        <p className="mt-1.5 border-t border-[var(--border-hairline)] pt-1.5 text-[11px] text-[var(--ink-secondary)]">
                          {st.agentName}: {st.detail}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* 1-click Crew Pipelines */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={commandBusy}
                  onClick={() => onRunCommand("Run auto rough cut and remove filler words")}
                  className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1.5 text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] disabled:opacity-50"
                >
                  Auto Rough Cut
                </button>
                <button
                  type="button"
                  disabled={commandBusy}
                  onClick={() => onRunCommand("Generate 10 vertical 9:16 shorts")}
                  className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1.5 text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] disabled:opacity-50"
                >
                  Pull 10 Shorts
                </button>
                <button
                  type="button"
                  disabled={commandBusy}
                  onClick={() => onRunCommand("Sync multicam angles")}
                  className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1.5 text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] disabled:opacity-50"
                >
                  Sync Multicam
                </button>
                <button
                  type="button"
                  disabled={commandBusy}
                  onClick={() => onRunCommand("Apply cinema-teal style grade")}
                  className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1.5 text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] disabled:opacity-50"
                >
                  Match Style
                </button>
              </div>

              {/* Ranked Shorts Preview */}
              {project.shorts.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--ink-secondary)]">
                    <span>Ranked Shorts ({project.shorts.length})</span>
                    <span className="font-mono text-[10px] text-[var(--accent)]">9:16</span>
                  </div>
                  <div className="space-y-1.5">
                    {project.shorts.slice(0, 4).map((sh) => (
                      <div
                        key={sh.id}
                        className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] p-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-[var(--ink-primary)]">{sh.title}</span>
                          <span className="font-mono text-[10px] font-semibold text-[var(--accent)] tabular-nums">
                            {sh.score}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-[10.5px] text-[var(--ink-muted)]">{sh.hookQuote}</p>
                        <button
                          type="button"
                          onClick={() => onOpenShort(sh.id)}
                          className="mt-1.5 inline-flex items-center gap-1 rounded bg-[var(--bg-elevated)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
                        >
                          <Plus className="h-3 w-3" />
                          Open tab
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "media" && (
            <div className="space-y-2.5">
              {/* Paste Video URL -> Real FFmpeg Download & Auto-Edit */}
              {renderUrlImportBox()}

              <input
                ref={fileRef}
                type="file"
                accept="video/*,audio/*,image/*"
                multiple
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files)}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-base)] px-3 py-5 text-center hover:border-[var(--accent)]"
              >
                <Upload className="h-4 w-4 text-[var(--accent)]" />
                <span className="text-xs font-medium text-[var(--ink-primary)]">Import local media</span>
                <span className="text-[10.5px] text-[var(--ink-muted)]">MP4, MOV, WebM, MP3, PNG</span>
              </button>

              <div className="grid grid-cols-1 gap-2">
                {project.assets.map((asset) => (
                  <div
                    key={asset.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] p-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-[var(--ink-primary)]">{asset.name}</div>
                      <div className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
                        {asset.cameraLabel || asset.kind} · {asset.duration.toFixed(1)}s
                      </div>
                    </div>
                    <button
                      type="button"
                      title="Add to timeline"
                      onClick={() => {
                        const targetTrack =
                          asset.kind === "audio"
                            ? seq.tracks.find((t) => t.kind === "audio") ?? seq.tracks[0]
                            : seq.tracks.find((t) => t.kind === "video") ?? seq.tracks[0];
                        onDispatch(
                          [
                            {
                              type: "add_clip",
                              clip: cloneClipDefaults({
                                id: genId("clip"),
                                trackId: targetTrack.id,
                                kind: asset.kind,
                                name: asset.name,
                                assetId: asset.id,
                                src: asset.src,
                                start: playheadTime,
                                duration: Math.min(6, asset.duration),
                                colorTag: asset.kind === "audio" ? "#26B87A" : "#26A9E0",
                              }),
                            },
                          ],
                          `Added ${asset.name}`,
                        );
                      }}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "audio" && (
            <div className="space-y-3">
              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-[var(--ink-secondary)]">CC0 Music Library</div>
                <div className="space-y-1.5">
                  {SYNTH_TRACKS.map((tr) => {
                    const playing = playingAudioId === tr.id;
                    return (
                      <div
                        key={tr.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2.5 py-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (playing) {
                              audioEngine.stop();
                              setPlayingAudioId(null);
                            } else {
                              setPlayingAudioId(tr.id);
                              audioEngine.playSynthTrack(tr.id, 0.42, () => setPlayingAudioId(null));
                            }
                          }}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--bg-elevated)] text-[var(--ink-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
                        >
                          {playing ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-[var(--ink-primary)]">{tr.name}</div>
                          <div className="font-mono text-[10px] text-[var(--ink-muted)] tabular-nums">
                            {tr.mood} · {tr.bpm} BPM
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const a2 = seq.tracks.find((t) => t.label === "A2") ?? seq.tracks.find((t) => t.kind === "audio") ?? seq.tracks[0];
                            onDispatch(
                              [
                                {
                                  type: "add_clip",
                                  clip: cloneClipDefaults({
                                    id: genId("aud"),
                                    trackId: a2.id,
                                    kind: "audio",
                                    name: `${tr.name} (CC0)`,
                                    src: `synth://${tr.id}`,
                                    start: playheadTime,
                                    duration: tr.seconds,
                                    audio: { volume: 0.35, muted: false, fadeIn: 0.5, fadeOut: 1.0, duckUnderDialogue: true, voicePreset: "natural" },
                                  }),
                                },
                              ],
                              `Added music ${tr.name}`,
                            );
                          }}
                          className="rounded bg-[var(--bg-elevated)] px-2 py-1 text-[10px] font-medium text-[var(--ink-primary)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
                        >
                          Add
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-[var(--ink-secondary)]">SFX</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SYNTH_SFX.map((sf) => (
                    <button
                      key={sf.id}
                      type="button"
                      onClick={() => audioEngine.playSfx(sf.id, 0.5)}
                      className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2 py-1.5 text-left text-[11px] text-[var(--ink-primary)] hover:border-[var(--accent)]"
                    >
                      {sf.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === "text" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const t1 = seq.tracks.find((t) => t.kind === "text") ?? seq.tracks[0];
                    onDispatch(
                      [
                        {
                          type: "add_clip",
                          clip: cloneClipDefaults({
                            id: genId("txt"),
                            trackId: t1.id,
                            kind: "text",
                            name: "Title Card",
                            start: playheadTime,
                            duration: 3.2,
                            text: "HEADLINE TITLE",
                            subtext: "TAKEBAY",
                            transform: { ...cloneClipDefaults({ id: "x", trackId: t1.id, kind: "text", name: "", start: 0, duration: 1 }).transform, y: -0.4 },
                          }),
                        },
                      ],
                      "Added title card",
                    );
                  }}
                  className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
                >
                  + Add Title
                </button>
                <button
                  type="button"
                  onClick={() => onRunCommand("Add bold-pop captions")}
                  className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
                >
                  + Auto Captions
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-[var(--ink-secondary)]">Caption Styles</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {CAPTION_LOOKS.map((lk) => (
                    <button
                      key={lk.id}
                      type="button"
                      onClick={() => {
                        const ops: ProjectOp[] = seq.clips
                          .filter((c) => c.kind === "caption" && c.captionStyle)
                          .map((c) => ({
                            type: "update_clip",
                            clipId: c.id,
                            patch: { captionStyle: { ...c.captionStyle!, look: lk.id } },
                          }));
                        if (ops.length) onDispatch(ops, `Caption style: ${lk.label}`);
                      }}
                      className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2 py-1.5 text-[11px] text-[var(--ink-primary)] hover:border-[var(--accent)]"
                    >
                      {lk.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Interactive Transcript Editor */}
              {activeTranscriptAsset && (
                <div className="space-y-2 border-t border-[var(--border-hairline)] pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">Transcript Edit</span>
                    <button
                      type="button"
                      onClick={() => {
                        const fillerIds = activeTranscriptAsset.transcript.filter((w) => w.filler).map((w) => w.id);
                        if (fillerIds.length) {
                          onDispatch(
                            [{ type: "cut_transcript_words", assetId: activeTranscriptAsset.id, wordIds: fillerIds, cut: true }],
                            "Cut filler words",
                          );
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
                    >
                      <Scissors className="h-2.5 w-2.5" />
                      Drop fillers
                    </button>
                  </div>
                  <select
                    value={activeTranscriptAsset.id}
                    onChange={(e) => setTranscriptAssetId(e.target.value)}
                    className="h-7 w-full rounded border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2 font-mono text-[10.5px] text-[var(--ink-primary)]"
                  >
                    {project.assets.filter((a) => a.transcript.length > 0).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <div className="flex flex-wrap gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] p-2 leading-relaxed">
                    {activeTranscriptAsset.transcript.map((wd) => (
                      <button
                        key={wd.id}
                        type="button"
                        onClick={() =>
                          onDispatch(
                            [{ type: "cut_transcript_words", assetId: activeTranscriptAsset.id, wordIds: [wd.id], cut: !wd.cut }],
                            wd.cut ? `Restored "${wd.text}"` : `Cut "${wd.text}"`,
                          )
                        }
                        className={`rounded px-1 py-0.5 text-[11px] ${
                          wd.cut
                            ? "text-[var(--ink-muted)] line-through opacity-50"
                            : wd.filler
                              ? "bg-[#E04B6F26] text-[#F59AAA]"
                              : "text-[var(--ink-primary)] hover:bg-[var(--bg-elevated)]"
                        }`}
                      >
                        {wd.text}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "effects" && (
            <div className="grid grid-cols-2 gap-2">
              {FX_PRESETS.map((fx) => (
                <button
                  key={fx.id}
                  type="button"
                  onClick={() => {
                    const fxTrack = seq.tracks.find((t) => t.kind === "effect") ?? seq.tracks[0];
                    onDispatch(
                      [
                        {
                          type: "add_clip",
                          clip: cloneClipDefaults({
                            id: genId("fx"),
                            trackId: fxTrack.id,
                            kind: "effect",
                            name: fx.label,
                            start: playheadTime,
                            duration: 3.5,
                            effectPreset: fx.id,
                            effectIntensity: 0.7,
                          }),
                        },
                      ],
                      `Added ${fx.label}`,
                    );
                  }}
                  className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2.5 py-3 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
                >
                  {fx.label}
                </button>
              ))}
            </div>
          )}

          {tab === "filters" && (
            <div className="grid grid-cols-2 gap-2">
              {LUT_PRESETS.map((lut) => (
                <button
                  key={lut.id}
                  type="button"
                  onClick={() => {
                    const target = selectedClip && (selectedClip.kind === "video" || selectedClip.kind === "image")
                      ? [selectedClip]
                      : seq.clips.filter((c) => c.kind === "video");
                    onDispatch(
                      target.map((c) => ({
                        type: "update_clip",
                        clipId: c.id,
                        patch: { color: { ...c.color, lut: lut.id } },
                      })),
                      `Applied LUT ${lut.label}`,
                    );
                  }}
                  className="flex items-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2.5 py-2.5 text-left text-[11px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
                >
                  <span className="h-4 w-4 shrink-0 rounded-sm" style={{ backgroundColor: lut.swatch }} />
                  <span className="truncate">{lut.label}</span>
                </button>
              ))}
            </div>
          )}

          {tab === "transitions" && (
            <div className="space-y-2">
              <p className="text-[11px] text-[var(--ink-muted)]">
                {selectedClip ? `Apply entry transition to "${selectedClip.name}"` : "Select a video clip on the timeline first, or apply to all cuts."}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {TRANS_PRESETS.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => {
                      const targets = selectedClip ? [selectedClip] : seq.clips.filter((c) => c.kind === "video");
                      onDispatch(
                        targets.map((c) => ({
                          type: "update_clip",
                          clipId: c.id,
                          patch: { transitionIn: { preset: tr.id, duration: 0.3 } },
                        })),
                        `Transition ${tr.label}`,
                      );
                    }}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-base)] px-2.5 py-2.5 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--accent)]"
                  >
                    {tr.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom pinned Edit by Talking command box */}
        <form onSubmit={handleSubmit} className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-base)] p-2.5">
          {speechNotice && (
            <p className="mb-1.5 font-mono text-[10px] text-[var(--accent)]">{speechNotice}</p>
          )}
          <div className="flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 focus-within:border-[var(--accent)]">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={listening ? "Listening..." : "Edit by talking (e.g. cut fillers)"}
              className="h-8 min-w-0 flex-1 bg-transparent text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />
            <button
              type="button"
              onClick={toggleVoiceCommand}
              disabled={commandBusy}
              aria-label={listening ? "Stop voice command" : "Start voice command"}
              title={listening ? "Stop voice command" : "Voice edit by talking"}
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border transition-colors ${
                listening
                  ? "border-[var(--danger)] bg-[var(--danger)] text-[#F2F0EA]"
                  : "border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--ink-primary)]"
              } disabled:opacity-40`}
            >
              {listening ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
            </button>
            <button
              type="submit"
              disabled={!prompt.trim() || commandBusy}
              aria-label="Send edit command"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[var(--accent)] text-[var(--accent-ink)] disabled:opacity-40"
            >
              <Send className="h-3 w-3" />
            </button>
          </div>
        </form>
      </div>
    </aside>
  );
}
