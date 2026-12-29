export type AspectRatio = "9:16" | "16:9" | "1:1" | "4:5";

export type TrackKind = "video" | "overlay" | "text" | "effect" | "audio";

export type ClipKind = "video" | "image" | "text" | "caption" | "audio" | "effect" | "filter" | "shape";

export type AgentRole =
  | "director"
  | "logger"
  | "editor"
  | "captioner"
  | "assistant"
  | "external"
  | "human";

export type CaptionLook = "bold-pop" | "karaoke" | "clean" | "boxed" | "editorial";

export type SpeedCurvePreset = "none" | "hero" | "bullet" | "montage" | "jump" | "flash";

export type MaskShape = "none" | "rect" | "circle" | "film" | "split" | "star";

export type ColorLut =
  | "none"
  | "cinema-teal"
  | "warm-kodak"
  | "noir-mono"
  | "vivid-clean"
  | "muted-doc"
  | "cool-slate"
  | "amber-dusk";

export type EffectPreset =
  | "vignette"
  | "grain"
  | "chromatic"
  | "shake"
  | "zoom-punch"
  | "letterbox"
  | "halation"
  | "glitch"
  | "blur"
  | "flash";

export type TransitionPreset =
  | "none"
  | "crossfade"
  | "flash"
  | "dip-black"
  | "whip-left"
  | "whip-right"
  | "zoom-in"
  | "glitch";

export type VoicePreset = "natural" | "broadcast" | "podcast" | "deep" | "bright";

export interface Keyframe {
  id: string;
  time: number; // relative to clip start in seconds
  property: "x" | "y" | "scale" | "rotation" | "opacity" | "volume";
  value: number;
  easing: "linear" | "ease-in" | "ease-out" | "ease-in-out";
}

export interface ClipTransform {
  x: number; // normalized -1..1 offset from center (0 = center)
  y: number; // normalized -1..1 offset from center (0 = center)
  scale: number; // 0.1..4
  rotation: number; // degrees
  opacity: number; // 0..1
  mask: MaskShape;
  chromaKey: {
    enabled: boolean;
    color: string;
    tolerance: number;
  };
  crop: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
}

export interface ClipColor {
  lut: ColorLut;
  exposure: number; // -100..100
  contrast: number; // -100..100
  saturation: number; // -100..100
  temperature: number; // -100..100
  highlights: number; // -100..100
  vignette: number; // 0..100
}

export interface ClipSpeed {
  rate: number; // 0.25..8
  curve: SpeedCurvePreset;
  reverse: boolean;
  freezeAt: number | null;
}

export interface ClipAudio {
  volume: number; // 0..2
  muted: boolean;
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  duckUnderDialogue: boolean;
  voicePreset: VoicePreset;
}

export interface ClipTransition {
  preset: TransitionPreset;
  duration: number; // seconds
}

export interface CaptionStyle {
  look: CaptionLook;
  fontSize: number; // relative px at 1080p height
  color: string;
  highlightColor: string;
  bgColor: string;
  y: number; // normalized 0..1 vertical center (0.78 default)
  uppercase: boolean;
}

export interface TranscriptWord {
  id: string;
  text: string;
  start: number; // seconds inside asset
  end: number;
  speaker: string;
  take?: number;
  filler?: boolean;
  cut?: boolean;
}

export interface MediaAsset {
  id: string;
  name: string;
  kind: "video" | "audio" | "image";
  src: string; // URL, blob URL, data URL, or /media/<file>
  sourceUrl?: string; // original remote URL if imported from web
  sizeBytes?: number;
  mime?: string;
  duration: number; // seconds
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  speaker?: string;
  cameraLabel?: string; // "Cam A", "Cam B", "Wide"
  takes?: number;
  waveform: number[]; // normalized 0..1 peaks
  palette?: [string, string, string];
  silenceIntervals?: Array<{ start: number; end: number }>;
  sceneCuts?: number[];
  transcript: TranscriptWord[];
  tags: string[];
  addedAt: number;
}

export interface TimelineClip {
  id: string;
  trackId: string;
  kind: ClipKind;
  name: string;
  assetId?: string;
  src?: string;
  start: number; // seconds on timeline
  duration: number; // seconds on timeline
  inPoint: number; // source offset seconds
  colorTag?: string;
  text?: string;
  subtext?: string;
  captionStyle?: CaptionStyle;
  words?: TranscriptWord[];
  effectPreset?: EffectPreset;
  effectIntensity?: number; // 0..1
  transform: ClipTransform;
  color: ClipColor;
  speed: ClipSpeed;
  audio: ClipAudio;
  transitionIn: ClipTransition;
  transitionOut: ClipTransition;
  keyframes: Keyframe[];
  lastEditedBy?: AgentRole;
  lastEditedAgent?: string;
  lastEditedAt?: number;
}

export interface TimelineTrack {
  id: string;
  label: string; // "V2", "V1", "T1", "FX1", "A1", "A2"
  kind: TrackKind;
  locked: boolean;
  hidden: boolean;
  muted: boolean;
  order: number;
}

export interface Marker {
  id: string;
  time: number;
  label: string;
  color: string;
}

export interface Sequence {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  width: number;
  height: number;
  fps: number;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  markers: Marker[];
}

export interface CrewStep {
  id: string;
  role: AgentRole;
  agentName: string;
  label: string;
  detail: string;
  durationSec?: number;
  status: "queued" | "running" | "done" | "error";
  timestamp: number;
}

export interface AgentCursor {
  id: string;
  role: AgentRole;
  label: string;
  timeSec: number;
  trackId: string;
  tool: "pointer" | "scissors" | "caption" | "logger" | "assistant";
  statusText: string;
  stageX?: number; // 0..1 optional canvas focus
  stageY?: number;
  active: boolean;
  updatedAt: number;
}

export interface ShortCandidate {
  id: string;
  index: number;
  title: string;
  hookQuote: string;
  assetId: string;
  start: number;
  end: number;
  duration: number;
  score: number; // 0..100
  aspectRatio: AspectRatio;
  captionLook: CaptionLook;
  speaker: string;
  tags: string[];
  sequenceId?: string;
}

export interface StyleProfile {
  id: string;
  name: string;
  sourceUrl?: string;
  pacingSec: number; // target avg cut duration
  lut: ColorLut;
  transition: TransitionPreset;
  captionLook: CaptionLook;
  zoomPunch: boolean;
  musicTrackId: string;
  appliedAt: number;
}

export interface ProvenanceSeal {
  id: string;
  signature: string;
  sha256: string;
  revision: number;
  wallet: string;
  network: "devnet";
  explorerUrl: string;
  createdAt: number;
}

export interface AnalyzingState {
  active: boolean;
  label: string;
  etaSec: number;
}

export interface TakebayProject {
  id: string;
  name: string;
  revision: number;
  activeSequenceId: string;
  sequences: Sequence[];
  assets: MediaAsset[];
  shorts: ShortCandidate[];
  styleProfile: StyleProfile | null;
  crewSteps: CrewStep[];
  cursors: AgentCursor[];
  seals: ProvenanceSeal[];
  analyzing: AnalyzingState;
  createdAt: number;
  updatedAt: number;
}

export type ProjectOp =
  | { type: "rename_project"; name: string }
  | { type: "add_asset"; asset: MediaAsset }
  | { type: "remove_asset"; assetId: string }
  | { type: "create_sequence"; sequence: Sequence; activate?: boolean }
  | { type: "switch_sequence"; sequenceId: string }
  | { type: "rename_sequence"; sequenceId: string; name: string }
  | { type: "set_aspect_ratio"; sequenceId?: string; aspectRatio: AspectRatio }
  | { type: "add_track"; sequenceId?: string; track: TimelineTrack }
  | { type: "update_track"; sequenceId?: string; trackId: string; patch: Partial<TimelineTrack> }
  | { type: "add_clip"; sequenceId?: string; clip: TimelineClip }
  | { type: "update_clip"; sequenceId?: string; clipId: string; patch: Partial<TimelineClip> }
  | { type: "move_clip"; sequenceId?: string; clipId: string; start: number; trackId?: string }
  | { type: "trim_clip"; sequenceId?: string; clipId: string; start?: number; duration?: number; inPoint?: number }
  | { type: "split_clip"; sequenceId?: string; clipId: string; atTime: number }
  | { type: "delete_clip"; sequenceId?: string; clipId: string }
  | { type: "ripple_delete"; sequenceId?: string; clipId: string }
  | { type: "set_keyframe"; sequenceId?: string; clipId: string; keyframe: Keyframe }
  | { type: "add_marker"; sequenceId?: string; marker: Marker }
  | { type: "set_transcript"; assetId: string; words: TranscriptWord[] }
  | { type: "cut_transcript_words"; assetId: string; wordIds: string[]; cut: boolean }
  | { type: "set_shorts"; shorts: ShortCandidate[] }
  | { type: "set_style_profile"; profile: StyleProfile | null }
  | { type: "set_analyzing"; analyzing: AnalyzingState }
  | { type: "add_crew_step"; step: CrewStep }
  | { type: "update_crew_step"; stepId: string; patch: Partial<CrewStep> }
  | { type: "move_cursor"; cursor: AgentCursor }
  | { type: "add_seal"; seal: ProvenanceSeal };

export interface SceneLayerReport {
  clipId: string;
  trackLabel: string;
  kind: ClipKind;
  name: string;
  text?: string;
  bounds: { x: number; y: number; w: number; h: number };
  opacity: number;
  inClipSec: number;
}

export interface SceneDiagnostic {
  severity: "info" | "warn";
  code: string;
  message: string;
  clipIds: string[];
}

export interface FrameSceneInspection {
  sequenceId: string;
  sequenceName: string;
  timeSec: number;
  aspectRatio: AspectRatio;
  layers: SceneLayerReport[];
  activeCaptionText: string;
  diagnostics: SceneDiagnostic[];
  summaryText: string;
}

export const ASPECT_DIMENSIONS: Record<AspectRatio, { width: number; height: number; label: string }> = {
  "9:16": { width: 1080, height: 1920, label: "9:16 Vertical" },
  "16:9": { width: 1920, height: 1080, label: "16:9 Wide" },
  "1:1": { width: 1080, height: 1080, label: "1:1 Square" },
  "4:5": { width: 1080, height: 1350, label: "4:5 Portrait" },
};

export const DEFAULT_TRANSFORM: ClipTransform = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  opacity: 1,
  mask: "none",
  chromaKey: { enabled: false, color: "#00b140", tolerance: 0.28 },
  crop: { top: 0, right: 0, bottom: 0, left: 0 },
};

export const DEFAULT_COLOR: ClipColor = {
  lut: "none",
  exposure: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  highlights: 0,
  vignette: 0,
};

export const DEFAULT_SPEED: ClipSpeed = {
  rate: 1,
  curve: "none",
  reverse: false,
  freezeAt: null,
};

export const DEFAULT_AUDIO: ClipAudio = {
  volume: 1,
  muted: false,
  fadeIn: 0,
  fadeOut: 0,
  duckUnderDialogue: false,
  voicePreset: "natural",
};

export const DEFAULT_CAPTION_STYLE: CaptionStyle = {
  look: "bold-pop",
  fontSize: 54,
  color: "#F2F0EA",
  highlightColor: "#E5A428",
  bgColor: "rgba(9, 10, 12, 0.78)",
  y: 0.78,
  uppercase: true,
};

export const CREW_COLORS: Record<AgentRole, string> = {
  director: "#E5A428",
  logger: "#26A9E0",
  editor: "#E04B6F",
  captioner: "#5E8BE0",
  assistant: "#26B87A",
  external: "#D97736",
  human: "#A6AAB5",
};

export function genId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36).slice(-4);
  return `${prefix}_${ts}${rand}`;
}

export function cloneClipDefaults(partial: Partial<TimelineClip> & Pick<TimelineClip, "id" | "trackId" | "kind" | "name" | "start" | "duration">): TimelineClip {
  return {
    inPoint: 0,
    ...partial,
    transform: {
      ...DEFAULT_TRANSFORM,
      chromaKey: { ...DEFAULT_TRANSFORM.chromaKey },
      crop: { ...DEFAULT_TRANSFORM.crop },
      ...(partial.transform ?? {}),
    },
    color: { ...DEFAULT_COLOR, ...(partial.color ?? {}) },
    speed: { ...DEFAULT_SPEED, ...(partial.speed ?? {}) },
    audio: { ...DEFAULT_AUDIO, ...(partial.audio ?? {}) },
    transitionIn: { preset: "none", duration: 0.35, ...(partial.transitionIn ?? {}) },
    transitionOut: { preset: "none", duration: 0.35, ...(partial.transitionOut ?? {}) },
    keyframes: partial.keyframes ? [...partial.keyframes] : [],
  };
}

export function createDefaultTracks(): TimelineTrack[] {
  return [
    { id: "tr_v2", label: "V2", kind: "overlay", locked: false, hidden: false, muted: false, order: 0 },
    { id: "tr_v1", label: "V1", kind: "video", locked: false, hidden: false, muted: false, order: 1 },
    { id: "tr_t1", label: "T1", kind: "text", locked: false, hidden: false, muted: false, order: 2 },
    { id: "tr_fx1", label: "FX1", kind: "effect", locked: false, hidden: false, muted: false, order: 3 },
    { id: "tr_a1", label: "A1", kind: "audio", locked: false, hidden: false, muted: false, order: 4 },
    { id: "tr_a2", label: "A2", kind: "audio", locked: false, hidden: false, muted: false, order: 5 },
  ];
}
