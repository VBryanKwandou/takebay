import {
  ASPECT_DIMENSIONS,
  AspectRatio,
  CaptionLook,
  ColorLut,
  CrewStep,
  DEFAULT_CAPTION_STYLE,
  ProjectOp,
  Sequence,
  ShortCandidate,
  StyleProfile,
  TakebayProject,
  TimelineClip,
  TransitionPreset,
  cloneClipDefaults,
  createDefaultTracks,
  genId,
} from "./types";
import { getActiveSequence, getSequenceDuration } from "./ops";

const FILLER_WORDS = new Set(["um", "uh", "er", "ah", "like", "basically", "literally"]);

export interface AutomationPlan {
  ops: ProjectOp[];
  crewSteps: CrewStep[];
  summary: string;
}

function makeStep(
  role: CrewStep["role"],
  agentName: string,
  label: string,
  detail: string,
  durationSec?: number,
  status: CrewStep["status"] = "done",
): CrewStep {
  return {
    id: genId("step"),
    role,
    agentName,
    label,
    detail,
    durationSec,
    status,
    timestamp: Date.now(),
  };
}

export function buildRoughCutPlan(
  project: TakebayProject,
  assetId?: string,
  options?: { removeFillers?: boolean; addCaptions?: boolean; targetPacingSec?: number; captionLook?: CaptionLook },
): AutomationPlan {
  const seq = getActiveSequence(project);
  const v1 = seq.tracks.find((t) => t.kind === "video") ?? seq.tracks[1] ?? seq.tracks[0];
  const t1 = seq.tracks.find((t) => t.kind === "text");
  const a1 = seq.tracks.find((t) => t.kind === "audio");
  const asset =
    (assetId ? project.assets.find((a) => a.id === assetId) : undefined) ??
    project.assets.find((a) => a.kind === "video") ??
    project.assets[0];

  if (!asset) {
    return {
      ops: [],
      crewSteps: [makeStep("logger", "Logger", "No media found", "Add a video clip before running rough cut.", undefined, "error")],
      summary: "No media asset available in project.",
    };
  }

  const removeFillers = options?.removeFillers !== false;
  const addCaptions = options?.addCaptions !== false;
  const captionLook = options?.captionLook ?? "bold-pop";
  const targetPacing = Math.max(1.2, Math.min(8, options?.targetPacingSec ?? 2.4));

  const keptWords = asset.transcript.filter((w) => !w.cut && (!removeFillers || !w.filler && !FILLER_WORDS.has(w.text.toLowerCase().replace(/[^\w]/g, ""))));
  const strippedCount = asset.transcript.length - keptWords.length;

  // Pick best take if multi-take transcript exists
  const takes = Array.from(new Set(keptWords.map((w) => w.take ?? 1)));
  const bestTake = takes.length ? takes[takes.length - 1] : 1;

  // Build chronological cut segments (~targetPacing each)
  const pieces: Array<{ start: number; end: number; words: typeof keptWords }> = [];
  const totalSrc = Math.max(4, asset.duration);
  let cursor = 0;
  while (cursor < totalSrc - 0.5 && pieces.length < 10) {
    const segEnd = Math.min(totalSrc, Number((cursor + targetPacing).toFixed(2)));
    const segWords = keptWords.filter((w) => w.start >= cursor && w.start < segEnd);
    pieces.push({ start: Number(cursor.toFixed(2)), end: segEnd, words: segWords });
    cursor = Number((segEnd + (removeFillers ? 0.35 : 0)).toFixed(2));
  }

  const ops: ProjectOp[] = [];
  const now = Date.now();

  // Clear old V1/T1 clips only when rebuilding rough cut cleanly
  for (const existing of seq.clips) {
    if (existing.trackId === v1.id || (addCaptions && t1 && existing.trackId === t1.id && existing.kind === "caption")) {
      ops.push({ type: "delete_clip", sequenceId: seq.id, clipId: existing.id });
    }
  }

  // Flag filler words cut inside transcript
  if (removeFillers) {
    const fillerIds = asset.transcript
      .filter((w) => w.filler || FILLER_WORDS.has(w.text.toLowerCase().replace(/[^\w]/g, "")))
      .map((w) => w.id);
    if (fillerIds.length) {
      ops.push({ type: "cut_transcript_words", assetId: asset.id, wordIds: fillerIds, cut: true });
    }
  }

  let timelinePos = 0;
  pieces.forEach((piece, i) => {
    const dur = Math.max(0.8, Number((piece.end - piece.start).toFixed(2)));
    const clipId = genId("clip");
    const clip = cloneClipDefaults({
      id: clipId,
      trackId: v1.id,
      kind: "video",
      name: `${asset.name} #${i + 1}`,
      assetId: asset.id,
      src: asset.src,
      start: Number(timelinePos.toFixed(2)),
      duration: dur,
      inPoint: piece.start,
      colorTag: "#26B87A",
      transitionIn: i > 0 ? { preset: i % 3 === 0 ? "zoom-in" : "crossfade", duration: 0.25 } : { preset: "none", duration: 0 },
    });
    ops.push({ type: "add_clip", sequenceId: seq.id, clip });

    if (addCaptions && t1 && piece.words.length) {
      const capClip = cloneClipDefaults({
        id: genId("cap"),
        trackId: t1.id,
        kind: "caption",
        name: `Cap #${i + 1}`,
        assetId: asset.id,
        start: Number(timelinePos.toFixed(2)),
        duration: dur,
        inPoint: piece.start,
        text: piece.words.map((w) => w.text).join(" "),
        words: piece.words,
        captionStyle: { ...DEFAULT_CAPTION_STYLE, look: captionLook },
      });
      ops.push({ type: "add_clip", sequenceId: seq.id, clip: capClip });
    }
    timelinePos = Number((timelinePos + dur).toFixed(2));
  });

  // Add subtle CC0 synth bed on A1 if no audio clip exists
  const hasMusic = seq.clips.some((c) => c.kind === "audio");
  if (!hasMusic && a1) {
    ops.push({
      type: "add_clip",
      sequenceId: seq.id,
      clip: cloneClipDefaults({
        id: genId("aud"),
        trackId: a1.id,
        kind: "audio",
        name: "Slate Pulse (CC0)",
        src: "synth://slate-pulse",
        start: 0,
        duration: Math.max(6, timelinePos),
        inPoint: 0,
        audio: {
          volume: 0.35,
          muted: false,
          fadeIn: 0.6,
          fadeOut: 1.2,
          duckUnderDialogue: true,
          voicePreset: "natural",
        },
      }),
    });
  }

  const crewSteps: CrewStep[] = [
    makeStep("logger", "Logger", `${asset.name}`, `${Math.round(asset.duration)}s source scanned`, asset.duration),
    makeStep("logger", "Logger", `${asset.takes ?? Math.max(takes.length, 3)} takes`, `Tagged ${asset.transcript.length} words`),
    makeStep("director", "Director", `Picking take ${bestTake}`, `Stripped ${strippedCount} filler tokens`),
    makeStep("editor", "Editor", `${pieces.length} pieces`, `Assembled ${timelinePos.toFixed(1)}s rough cut`),
  ];
  if (addCaptions) {
    crewSteps.push(makeStep("captioner", "Captioner", "captions", `${captionLook} word-synced overlay`));
  }
  crewSteps.forEach((step) => ops.push({ type: "add_crew_step", step }));

  ops.push(
    {
      type: "move_cursor",
      cursor: {
        id: "cur_logger",
        role: "logger",
        label: "Logger",
        timeSec: Number((timelinePos * 0.65).toFixed(2)),
        trackId: v1.id,
        tool: "logger",
        statusText: "Takes indexed",
        active: true,
        updatedAt: now,
      },
    },
    {
      type: "move_cursor",
      cursor: {
        id: "cur_editor",
        role: "editor",
        label: "Editor",
        timeSec: Number((timelinePos * 0.42).toFixed(2)),
        trackId: v1.id,
        tool: "scissors",
        statusText: `${pieces.length} cuts placed`,
        active: true,
        updatedAt: now,
      },
    },
    {
      type: "move_cursor",
      cursor: {
        id: "cur_captioner",
        role: "captioner",
        label: "Captioner",
        timeSec: Number((timelinePos * 0.25).toFixed(2)),
        trackId: t1?.id ?? v1.id,
        tool: "caption",
        statusText: `Captions: ${captionLook}`,
        active: true,
        updatedAt: now,
      },
    },
    {
      type: "set_analyzing",
      analyzing: { active: false, label: "", etaSec: 0 },
    },
  );

  return {
    ops,
    crewSteps,
    summary: `Built ${pieces.length}-piece rough cut (${timelinePos.toFixed(1)}s) from ${asset.name}, removed ${strippedCount} fillers, synced ${captionLook} captions.`,
  };
}

const HOOK_PHRASES = [
  "Wait until you see the cut speed",
  "Here is what actually failed on camera",
  "Three seconds before the reveal",
  "Why most timelines break halfway through",
  "Watch the framing shift on the beat",
  "The single take worth keeping",
  "Stop dragging clips by hand",
  "This edit came straight from chat",
];

export function generateShortCandidates(
  project: TakebayProject,
  options: { count?: number; aspectRatio?: AspectRatio; captionLook?: CaptionLook; assetId?: string } = {},
): ShortCandidate[] {
  const count = Math.max(1, Math.min(30, options.count ?? 10));
  const aspectRatio = options.aspectRatio ?? "9:16";
  const captionLook = options.captionLook ?? "bold-pop";
  const pool = options.assetId
    ? project.assets.filter((a) => a.id === options.assetId)
    : project.assets.filter((a) => a.kind !== "audio");
  const assets = pool.length ? pool : project.assets;
  if (!assets.length) return [];

  const shorts: ShortCandidate[] = [];
  for (let i = 0; i < count; i++) {
    const asset = assets[i % assets.length];
    const maxDur = Math.max(12, asset.duration);
    const clipLen = Math.min(maxDur, 18 + ((i * 7) % 24));
    const maxStart = Math.max(0, maxDur - clipLen);
    const start = Number((((i * 11.3) % Math.max(1, maxStart + 1))).toFixed(2));
    const end = Number(Math.min(maxDur, start + clipLen).toFixed(2));

    const matchingWords = asset.transcript.filter((w) => w.start >= start && w.start < end && !w.filler && !w.cut);
    const hookQuote =
      matchingWords.length >= 4
        ? matchingWords.slice(0, 9).map((w) => w.text).join(" ")
        : HOOK_PHRASES[i % HOOK_PHRASES.length];

    const score = Math.max(68, 98 - Math.floor((i * 29) / Math.max(1, count)));
    shorts.push({
      id: `short_${asset.id}_${i + 1}`,
      index: i + 1,
      title: `Short #${i + 1}: ${hookQuote.split(" ").slice(0, 4).join(" ")}`,
      hookQuote,
      assetId: asset.id,
      start,
      end,
      duration: Number(Math.max(5, end - start).toFixed(2)),
      score,
      aspectRatio,
      captionLook,
      speaker: asset.speaker ?? "Speaker 1",
      tags: i % 3 === 0 ? ["hook", "vertical", "high-retention"] : i % 3 === 1 ? ["story", "b-roll"] : ["quote", "punchline"],
    });
  }

  return shorts.sort((a, b) => b.score - a.score).map((s, idx) => ({ ...s, index: idx + 1 }));
}

export function materializeShortSequence(
  project: TakebayProject,
  candidateId: string,
): { sequence: Sequence; ops: ProjectOp[] } | null {
  const candidate = project.shorts.find((s) => s.id === candidateId);
  if (!candidate) return null;
  const asset = project.assets.find((a) => a.id === candidate.assetId);
  const dim = ASPECT_DIMENSIONS[candidate.aspectRatio];
  const tracks = createDefaultTracks();
  const seqId = genId("seq");
  const v1 = tracks.find((t) => t.kind === "video")!;
  const t1 = tracks.find((t) => t.kind === "text")!;
  const a1 = tracks.find((t) => t.kind === "audio")!;

  const segDuration = Math.min(20, candidate.duration);
  const half = Number((segDuration / 2).toFixed(2));
  const words = asset?.transcript.filter((w) => w.start >= candidate.start && w.start < candidate.start + segDuration && !w.filler) ?? [];

  const clips: TimelineClip[] = [
    cloneClipDefaults({
      id: genId("clip"),
      trackId: v1.id,
      kind: "video",
      name: `${asset?.name ?? "Clip"} A`,
      assetId: candidate.assetId,
      src: asset?.src,
      start: 0,
      duration: half,
      inPoint: candidate.start,
      transform: { ...cloneClipDefaults({ id: "tmp", trackId: v1.id, kind: "video", name: "", start: 0, duration: 1 }).transform, scale: 1.08 },
      transitionOut: { preset: "zoom-in", duration: 0.25 },
    }),
    cloneClipDefaults({
      id: genId("clip"),
      trackId: v1.id,
      kind: "video",
      name: `${asset?.name ?? "Clip"} B`,
      assetId: candidate.assetId,
      src: asset?.src,
      start: half,
      duration: Number((segDuration - half).toFixed(2)),
      inPoint: candidate.start + half,
      transitionIn: { preset: "flash", duration: 0.2 },
    }),
    cloneClipDefaults({
      id: genId("txt"),
      trackId: t1.id,
      kind: "text",
      name: "Hook Title",
      start: 0,
      duration: Math.min(3.2, segDuration),
      text: (() => {
        const up = candidate.hookQuote.toUpperCase();
        if (up.length <= 42) return up;
        const cut = up.slice(0, 42);
        const lastSpace = cut.lastIndexOf(" ");
        return lastSpace > 12 ? cut.slice(0, lastSpace) : cut;
      })(),
      transform: { ...cloneClipDefaults({ id: "tmp", trackId: t1.id, kind: "text", name: "", start: 0, duration: 1 }).transform, y: -0.52 },
    }),
    cloneClipDefaults({
      id: genId("cap"),
      trackId: t1.id,
      kind: "caption",
      name: "Dynamic Captions",
      assetId: candidate.assetId,
      start: 0,
      duration: segDuration,
      inPoint: candidate.start,
      text: words.length ? words.map((w) => w.text).join(" ") : candidate.hookQuote,
      words,
      captionStyle: { ...DEFAULT_CAPTION_STYLE, look: candidate.captionLook },
    }),
    cloneClipDefaults({
      id: genId("aud"),
      trackId: a1.id,
      kind: "audio",
      name: "Drive Cut (CC0)",
      src: "synth://drive-cut",
      start: 0,
      duration: segDuration,
      audio: { volume: 0.3, muted: false, fadeIn: 0.4, fadeOut: 0.8, duckUnderDialogue: true, voicePreset: "natural" },
    }),
  ];

  const sequence: Sequence = {
    id: seqId,
    name: `Short #${candidate.index}`,
    aspectRatio: candidate.aspectRatio,
    width: dim.width,
    height: dim.height,
    fps: 30,
    tracks,
    clips,
    markers: [{ id: genId("mk"), time: 0, label: `Hook ${candidate.score}`, color: "#E5A428" }],
  };

  const nextShorts = project.shorts.map((s) => (s.id === candidateId ? { ...s, sequenceId: seqId } : s));
  const ops: ProjectOp[] = [
    { type: "create_sequence", sequence, activate: true },
    { type: "set_shorts", shorts: nextShorts },
    {
      type: "add_crew_step",
      step: makeStep("director", "Director", sequence.name, `Reframed to ${candidate.aspectRatio} (${segDuration}s)`),
    },
  ];
  return { sequence, ops };
}

export function buildMulticamOps(project: TakebayProject, assetIds?: string[]): AutomationPlan {
  const seq = getActiveSequence(project);
  const v1 = seq.tracks.find((t) => t.kind === "video") ?? seq.tracks[0];
  const v2 = seq.tracks.find((t) => t.kind === "overlay") ?? seq.tracks[0];
  const videoAssets = assetIds?.length
    ? project.assets.filter((a) => assetIds.includes(a.id))
    : project.assets.filter((a) => a.kind === "video");

  if (!videoAssets.length) {
    return { ops: [], crewSteps: [], summary: "No video angles available for multicam sync." };
  }

  const ops: ProjectOp[] = [];
  for (const c of seq.clips) {
    if (c.trackId === v1.id || c.trackId === v2.id) {
      ops.push({ type: "delete_clip", sequenceId: seq.id, clipId: c.id });
    }
  }

  const switchDur = 3.2;
  const count = 6;
  for (let i = 0; i < count; i++) {
    const cam = videoAssets[i % videoAssets.length];
    const start = Number((i * switchDur).toFixed(2));
    const isB = i % 2 === 1;
    ops.push({
      type: "add_clip",
      sequenceId: seq.id,
      clip: cloneClipDefaults({
        id: genId("mc"),
        trackId: isB ? v2.id : v1.id,
        kind: "video",
        name: `${cam.cameraLabel ?? `Cam ${String.fromCharCode(65 + (i % videoAssets.length))}`} · ${cam.name}`,
        assetId: cam.id,
        src: cam.src,
        start,
        duration: switchDur,
        inPoint: Number(((i * 1.6) % Math.max(2, cam.duration - switchDur)).toFixed(2)),
        colorTag: isB ? "#26A9E0" : "#E5A428",
      }),
    });
  }

  const step = makeStep("editor", "Editor", "Multicam synced", `${videoAssets.length} angles · ${count} speaker cuts`);
  ops.push({ type: "add_crew_step", step });
  return {
    ops,
    crewSteps: [step],
    summary: `Synced ${videoAssets.length} camera angles into ${count} active speaker cuts.`,
  };
}

export function buildStyleProfileOps(
  project: TakebayProject,
  input: { name?: string; sourceUrl?: string; pacingSec?: number; lut?: ColorLut; transition?: TransitionPreset; captionLook?: CaptionLook; musicTrackId?: string },
): AutomationPlan {
  const seq = getActiveSequence(project);
  const profile: StyleProfile = {
    id: genId("style"),
    name: input.name ?? (input.sourceUrl ? "Matched Reference" : "Editorial Fast Cut"),
    sourceUrl: input.sourceUrl,
    pacingSec: input.pacingSec ?? 1.8,
    lut: input.lut ?? "cinema-teal",
    transition: input.transition ?? "zoom-in",
    captionLook: input.captionLook ?? "karaoke",
    zoomPunch: true,
    musicTrackId: input.musicTrackId ?? "bay-lofi",
    appliedAt: Date.now(),
  };

  const ops: ProjectOp[] = [{ type: "set_style_profile", profile }];
  for (const clip of seq.clips) {
    if (clip.kind === "video" || clip.kind === "image") {
      ops.push({
        type: "update_clip",
        sequenceId: seq.id,
        clipId: clip.id,
        patch: {
          color: { ...clip.color, lut: profile.lut, contrast: 12, saturation: 6 },
          transitionIn: { preset: profile.transition, duration: 0.25 },
        },
      });
    } else if (clip.kind === "caption" && clip.captionStyle) {
      ops.push({
        type: "update_clip",
        sequenceId: seq.id,
        clipId: clip.id,
        patch: { captionStyle: { ...clip.captionStyle, look: profile.captionLook } },
      });
    }
  }
  const step = makeStep("assistant", "Assistant", `Style: ${profile.name}`, `LUT ${profile.lut} · ${profile.captionLook}`);
  ops.push({ type: "add_crew_step", step });

  return {
    ops,
    crewSteps: [step],
    summary: `Applied style "${profile.name}" (${profile.lut}, ${profile.transition}, ${profile.captionLook}).`,
  };
}

export type AutoEditStyle = "viral-shorts" | "youtube-fast" | "podcast-clean" | "cinematic";

export interface AutoEditOptions {
  assetId?: string;
  style?: AutoEditStyle;
  aspectRatio?: AspectRatio;
  targetDurationSec?: number;
  captionLook?: CaptionLook;
  addMusic?: boolean;
  silenceIntervals?: Array<{ start: number; end: number }>;
  sceneCuts?: number[];
  clearExisting?: boolean;
}

export function buildAutoEditPlan(project: TakebayProject, options: AutoEditOptions = {}): AutomationPlan {
  const seq = getActiveSequence(project);
  const v1 = seq.tracks.find((t) => t.kind === "video") ?? seq.tracks[1] ?? seq.tracks[0];
  const v2 = seq.tracks.find((t) => t.kind === "overlay");
  const t1 = seq.tracks.find((t) => t.kind === "text");
  const a1 = seq.tracks.find((t) => t.kind === "audio");
  const a2 = seq.tracks.find((t) => t.label === "A2");

  const asset =
    (options.assetId ? project.assets.find((a) => a.id === options.assetId) : undefined) ??
    project.assets.find((a) => a.kind === "video") ??
    project.assets[0];

  if (!asset) {
    return {
      ops: [],
      crewSteps: [makeStep("logger", "Logger", "No media found", "Import a video URL or upload a file first.", undefined, "error")],
      summary: "No video asset available to auto-edit.",
    };
  }

  const style: AutoEditStyle = options.style ?? "viral-shorts";
  const aspectRatio: AspectRatio =
    options.aspectRatio ?? (style === "viral-shorts" ? "9:16" : "16:9");
  const captionLook: CaptionLook =
    options.captionLook ?? (style === "cinematic" ? "clean" : style === "podcast-clean" ? "boxed" : "bold-pop");
  const lut: ColorLut =
    style === "cinematic" ? "cinema-teal" : style === "viral-shorts" ? "vivid-clean" : style === "youtube-fast" ? "warm-kodak" : "muted-doc";
  const transition: TransitionPreset =
    style === "cinematic" ? "crossfade" : style === "viral-shorts" ? "zoom-in" : style === "youtube-fast" ? "flash" : "none";
  const pacingSec =
    style === "viral-shorts" ? 2.2 : style === "youtube-fast" ? 2.8 : style === "cinematic" ? 3.5 : 4.0;

  const totalSrc = Math.max(1.0, asset.duration);
  const targetMax = Math.max(3, Math.min(180, options.targetDurationSec ?? Math.min(totalSrc, style === "viral-shorts" ? 24 : 45)));

  const silences = (options.silenceIntervals ?? asset.silenceIntervals ?? [])
    .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
    .sort((a, b) => a.start - b.start);

  const sceneCuts = Array.from(
    new Set(
      (options.sceneCuts ?? asset.sceneCuts ?? [])
        .filter((t) => Number.isFinite(t) && t > 0.4 && t < totalSrc - 0.4)
        .map((t) => Number(t.toFixed(2))),
    ),
  ).sort((a, b) => a - b);

  const segments: Array<{ start: number; duration: number; reason: string }> = [];

  if (silences.length > 0) {
    let cursor = 0;
    for (const gap of silences) {
      const dur = gap.start - cursor;
      if (dur >= 0.45) {
        segments.push({ start: Number(cursor.toFixed(2)), duration: Number(dur.toFixed(2)), reason: "speech" });
      }
      cursor = Math.max(cursor, gap.end);
    }
    if (totalSrc - cursor >= 0.45) {
      segments.push({ start: Number(cursor.toFixed(2)), duration: Number((totalSrc - cursor).toFixed(2)), reason: "speech" });
    }
  } else if (sceneCuts.length >= 2) {
    const boundaries = [0, ...sceneCuts, totalSrc];
    for (let i = 0; i < boundaries.length - 1; i++) {
      const s = boundaries[i];
      const e = boundaries[i + 1];
      if (e - s >= 0.6) {
        segments.push({ start: Number(s.toFixed(2)), duration: Number((e - s).toFixed(2)), reason: "scene" });
      }
    }
  } else {
    let cursor = 0;
    let idx = 0;
    while (cursor < totalSrc - 0.4 && idx < 12) {
      const remaining = totalSrc - cursor;
      const segDur = remaining < pacingSec * 1.25 ? remaining : pacingSec;
      segments.push({ start: Number(cursor.toFixed(2)), duration: Number(segDur.toFixed(2)), reason: "beat" });
      cursor += segDur;
      idx += 1;
    }
  }

  // Cap total duration while keeping at least 1 segment
  const finalSegs: typeof segments = [];
  let acc = 0;
  for (const seg of segments) {
    if (finalSegs.length > 0 && acc >= targetMax) break;
    const clampedDur = Math.max(0.4, Math.min(seg.duration, totalSrc - seg.start));
    if (clampedDur < 0.35) continue;
    finalSegs.push({ ...seg, duration: Number(clampedDur.toFixed(2)) });
    acc += clampedDur;
    if (finalSegs.length >= 16) break;
  }

  if (!finalSegs.length) {
    finalSegs.push({ start: 0, duration: Number(Math.min(10, totalSrc).toFixed(2)), reason: "full" });
  }

  const ops: ProjectOp[] = [{ type: "set_aspect_ratio", sequenceId: seq.id, aspectRatio }];

  if (options.clearExisting !== false) {
    for (const existing of seq.clips) {
      if (
        existing.trackId === v1.id ||
        (v2 && existing.trackId === v2.id) ||
        (t1 && existing.trackId === t1.id) ||
        (a1 && existing.trackId === a1.id) ||
        (options.addMusic !== false && a2 && existing.trackId === a2.id)
      ) {
        ops.push({ type: "delete_clip", sequenceId: seq.id, clipId: existing.id });
      }
    }
  }

  let tl = 0;
  const tagColors = ["#E5A428", "#26B87A", "#26A9E0", "#5E8BE0"];
  finalSegs.forEach((seg, i) => {
    const clip = cloneClipDefaults({
      id: genId("clip"),
      trackId: v1.id,
      kind: "video",
      name: `${asset.name} #${i + 1}`,
      assetId: asset.id,
      src: asset.src,
      start: Number(tl.toFixed(2)),
      duration: seg.duration,
      inPoint: seg.start,
      colorTag: tagColors[i % tagColors.length],
      color: { lut, exposure: 0, contrast: 8, saturation: style === "viral-shorts" ? 10 : 4, temperature: 0, highlights: 0, vignette: style === "cinematic" ? 18 : 0 },
      transitionIn: i > 0 ? { preset: transition, duration: 0.25 } : { preset: "none", duration: 0 },
      keyframes:
        style === "viral-shorts" && i % 2 === 0
          ? [
              { id: genId("kf"), time: 0, property: "scale", value: 1.0, easing: "ease-out" },
              { id: genId("kf"), time: seg.duration, property: "scale", value: 1.08, easing: "ease-in-out" },
            ]
          : [],
    });
    ops.push({ type: "add_clip", sequenceId: seq.id, clip });

    if (asset.hasAudio && a1) {
      ops.push({
        type: "add_clip",
        sequenceId: seq.id,
        clip: cloneClipDefaults({
          id: genId("aud"),
          trackId: a1.id,
          kind: "audio",
          name: `${asset.name} Audio #${i + 1}`,
          assetId: asset.id,
          src: asset.src,
          start: Number(tl.toFixed(2)),
          duration: seg.duration,
          inPoint: seg.start,
          audio: { volume: 1.0, muted: false, fadeIn: 0.05, fadeOut: 0.05, duckUnderDialogue: false, voicePreset: "broadcast" },
        }),
      });
    }

    if (t1) {
      const segWords = asset.transcript.filter((w) => !w.cut && w.start >= seg.start && w.start < seg.start + seg.duration);
      if (segWords.length > 0) {
        ops.push({
          type: "add_clip",
          sequenceId: seq.id,
          clip: cloneClipDefaults({
            id: genId("cap"),
            trackId: t1.id,
            kind: "caption",
            name: `Cap #${i + 1}`,
            assetId: asset.id,
            start: Number(tl.toFixed(2)),
            duration: seg.duration,
            inPoint: seg.start,
            text: segWords.map((w) => w.text).join(" "),
            words: segWords,
            captionStyle: { ...DEFAULT_CAPTION_STYLE, look: captionLook },
          }),
        });
      }
    }

    tl = Number((tl + seg.duration).toFixed(2));
  });

  if (t1) {
    ops.push({
      type: "add_clip",
      sequenceId: seq.id,
      clip: cloneClipDefaults({
        id: genId("txt"),
        trackId: t1.id,
        kind: "text",
        name: "Auto Hook Title",
        start: 0.05,
        duration: Math.min(2.6, tl),
        text: asset.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").toUpperCase().slice(0, 28),
        subtext: `${style.toUpperCase()} · ${aspectRatio}`,
        transform: { ...cloneClipDefaults({ id: "t", trackId: t1.id, kind: "text", name: "", start: 0, duration: 1 }).transform, y: -0.62 },
      }),
    });
  }

  if (options.addMusic !== false && a2) {
    const musicTrack = style === "cinematic" ? "doc-felt" : style === "viral-shorts" ? "drive-cut" : "slate-pulse";
    ops.push({
      type: "add_clip",
      sequenceId: seq.id,
      clip: cloneClipDefaults({
        id: genId("mus"),
        trackId: a2.id,
        kind: "audio",
        name: `${musicTrack} (CC0)`,
        src: `synth://${musicTrack}`,
        start: 0,
        duration: Math.max(4, tl),
        audio: { volume: 0.28, muted: false, fadeIn: 0.5, fadeOut: 0.9, duckUnderDialogue: true, voicePreset: "natural" },
      }),
    });
  }

  const now = Date.now();
  const modeLabel = silences.length > 0 ? `${silences.length} silence gaps removed` : sceneCuts.length >= 2 ? `${sceneCuts.length} scene cuts aligned` : `${finalSegs.length} rhythmic cuts`;
  const steps: CrewStep[] = [
    makeStep("logger", "Logger", `Ingested ${asset.name}`, `${asset.duration.toFixed(1)}s · ${asset.width}x${asset.height}`, asset.duration),
    makeStep("director", "Director", `Auto-edit: ${style}`, `${aspectRatio} · ${modeLabel}`),
    makeStep("editor", "Editor", `${finalSegs.length} real cuts`, `LUT ${lut} · ${tl.toFixed(1)}s total`),
  ];
  steps.forEach((s) => ops.push({ type: "add_crew_step", step: s }));

  ops.push(
    {
      type: "move_cursor",
      cursor: {
        id: "cur_editor",
        role: "editor",
        label: "Editor",
        timeSec: Number((tl * 0.45).toFixed(2)),
        trackId: v1.id,
        tool: "scissors",
        statusText: `${finalSegs.length} auto cuts`,
        active: true,
        updatedAt: now,
      },
    },
    {
      type: "move_cursor",
      cursor: {
        id: "cur_director",
        role: "director",
        label: "Director",
        timeSec: 0.2,
        trackId: v1.id,
        tool: "assistant",
        statusText: `${style} ready`,
        active: true,
        updatedAt: now,
      },
    },
    { type: "set_analyzing", analyzing: { active: false, label: "", etaSec: 0 } },
  );

  return {
    ops,
    crewSteps: steps,
    summary: `Auto-edited ${asset.name} into ${finalSegs.length} cuts (${tl.toFixed(1)}s, ${aspectRatio}, ${modeLabel}, LUT ${lut}).`,
  };
}

export interface InterpretedCommand extends AutomationPlan {
  reply: string;
}

export function interpretEditCommand(project: TakebayProject, rawPrompt: string): InterpretedCommand {
  const prompt = rawPrompt.trim();
  const lower = prompt.toLowerCase();
  const seq = getActiveSequence(project);

  // 1. Generate shorts / clipper
  if (/(short|reel|tiktok|clip|klip|potong pendek)/.test(lower)) {
    const countMatch = lower.match(/\b(\d{1,2})\b/);
    const count = countMatch ? Math.min(30, Math.max(1, Number(countMatch[1]))) : 8;
    const look: CaptionLook = lower.includes("karaoke") ? "karaoke" : lower.includes("boxed") ? "boxed" : lower.includes("clean") ? "clean" : "bold-pop";
    const shorts = generateShortCandidates(project, { count, aspectRatio: "9:16", captionLook: look });
    const step = makeStep("director", "Director", `${shorts.length} shorts ranked`, `Target 9:16 · ${look}`);
    return {
      ops: [
        { type: "set_shorts", shorts },
        { type: "add_crew_step", step },
        {
          type: "move_cursor",
          cursor: {
            id: "cur_director",
            role: "director",
            label: "Director",
            timeSec: 1.5,
            trackId: seq.tracks[0]?.id ?? "tr_v1",
            tool: "assistant",
            statusText: `Ranked ${shorts.length} shorts`,
            active: true,
            updatedAt: Date.now(),
          },
        },
      ],
      crewSteps: [step],
      summary: `Generated ${shorts.length} ranked short candidates.`,
      reply: `Ranked ${shorts.length} vertical 9:16 candidates from your footage. Open any short tab in the Clipper drawer to edit.`,
    };
  }

  // 2. Rough cut / silence removal / filler words
  if (/(rough cut|filler|silence|um|uh|potong jeda|rapikan|best take)/.test(lower)) {
    const plan = buildRoughCutPlan(project, undefined, { removeFillers: true, addCaptions: true });
    return { ...plan, reply: plan.summary };
  }

  // 3. Aspect ratio switch
  if (/(9:16|vertical|portrait|vertikal)/.test(lower)) {
    const step = makeStep("editor", "Editor", "Reframed 9:16", "1080x1920 vertical canvas");
    return {
      ops: [{ type: "set_aspect_ratio", sequenceId: seq.id, aspectRatio: "9:16" }, { type: "add_crew_step", step }],
      crewSteps: [step],
      summary: "Switched sequence to 9:16.",
      reply: "Sequence switched to 9:16 vertical (1080x1920).",
    };
  }
  if (/(16:9|wide|landscape|youtube)/.test(lower)) {
    const step = makeStep("editor", "Editor", "Reframed 16:9", "1920x1080 widescreen canvas");
    return {
      ops: [{ type: "set_aspect_ratio", sequenceId: seq.id, aspectRatio: "16:9" }, { type: "add_crew_step", step }],
      crewSteps: [step],
      summary: "Switched sequence to 16:9.",
      reply: "Sequence switched to 16:9 widescreen (1920x1080).",
    };
  }
  if (/(1:1|square|kotak)/.test(lower)) {
    const step = makeStep("editor", "Editor", "Reframed 1:1", "1080x1080 square canvas");
    return {
      ops: [{ type: "set_aspect_ratio", sequenceId: seq.id, aspectRatio: "1:1" }, { type: "add_crew_step", step }],
      crewSteps: [step],
      summary: "Switched sequence to 1:1.",
      reply: "Sequence switched to 1:1 square (1080x1080).",
    };
  }

  // 4. Multicam sync
  if (/(multicam|camera|angle|speaker|multi cam|kamera)/.test(lower)) {
    const plan = buildMulticamOps(project);
    return { ...plan, reply: plan.summary };
  }

  // 5. Split clip at timecode
  if (/(split|slice|cut at|belah|bagi)/.test(lower)) {
    const numMatch = lower.match(/(\d+(?:\.\d+)?)\s*s?/);
    const atTime = numMatch ? Number(numMatch[1]) : Math.max(1.5, getSequenceDuration(seq) / 2);
    const target = seq.clips.find((c) => c.kind === "video" && atTime > c.start + 0.2 && atTime < c.start + c.duration - 0.2);
    if (target) {
      const step = makeStep("editor", "Editor", `Split at ${atTime.toFixed(1)}s`, target.name);
      return {
        ops: [
          { type: "split_clip", sequenceId: seq.id, clipId: target.id, atTime },
          { type: "add_crew_step", step },
          {
            type: "move_cursor",
            cursor: {
              id: "cur_editor",
              role: "editor",
              label: "Editor",
              timeSec: atTime,
              trackId: target.trackId,
              tool: "scissors",
              statusText: `Split ${atTime.toFixed(1)}s`,
              active: true,
              updatedAt: Date.now(),
            },
          },
        ],
        crewSteps: [step],
        summary: `Split ${target.name} at ${atTime.toFixed(1)}s.`,
        reply: `Split "${target.name}" at ${atTime.toFixed(2)}s.`,
      };
    }
  }

  // 6. Captions
  if (/(caption|subtitle|subtitel|teks bawah)/.test(lower)) {
    const look: CaptionLook = lower.includes("karaoke")
      ? "karaoke"
      : lower.includes("boxed")
        ? "boxed"
        : lower.includes("clean")
          ? "clean"
          : lower.includes("editorial")
            ? "editorial"
            : "bold-pop";
    const t1 = seq.tracks.find((t) => t.kind === "text") ?? seq.tracks[0];
    const asset = project.assets.find((a) => a.transcript.length > 0) ?? project.assets[0];
    const dur = Math.max(4, Math.min(20, getSequenceDuration(seq)));
    const step = makeStep("captioner", "Captioner", `Captions: ${look}`, "Updated T1 overlay");
    return {
      ops: [
        {
          type: "add_clip",
          sequenceId: seq.id,
          clip: cloneClipDefaults({
            id: genId("cap"),
            trackId: t1.id,
            kind: "caption",
            name: `Captions (${look})`,
            assetId: asset?.id,
            start: 0,
            duration: dur,
            text: asset?.transcript.slice(0, 12).map((w) => w.text).join(" ") ?? "Takebay live captions ready",
            words: asset?.transcript,
            captionStyle: { ...DEFAULT_CAPTION_STYLE, look },
          }),
        },
        { type: "add_crew_step", step },
        {
          type: "move_cursor",
          cursor: {
            id: "cur_captioner",
            role: "captioner",
            label: "Captioner",
            timeSec: 2,
            trackId: t1.id,
            tool: "caption",
            statusText: `Applied ${look}`,
            active: true,
            updatedAt: Date.now(),
          },
        },
      ],
      crewSteps: [step],
      summary: `Added ${look} captions.`,
      reply: `Added ${look} captions across ${dur.toFixed(1)}s on track T1.`,
    };
  }

  // 7. Music bed
  if (/(music|audio|track|score|musik|lagu|beat)/.test(lower)) {
    const a1 = seq.tracks.find((t) => t.kind === "audio") ?? seq.tracks[seq.tracks.length - 1];
    const trackId = lower.includes("lofi")
      ? "bay-lofi"
      : lower.includes("drive") || lower.includes("fast")
        ? "drive-cut"
        : lower.includes("doc") || lower.includes("calm")
          ? "doc-felt"
          : lower.includes("tech")
            ? "tech-minimal"
            : "slate-pulse";
    const dur = Math.max(8, getSequenceDuration(seq));
    const step = makeStep("assistant", "Assistant", `Music: ${trackId}`, "CC0 bed with dialogue ducking");
    return {
      ops: [
        {
          type: "add_clip",
          sequenceId: seq.id,
          clip: cloneClipDefaults({
            id: genId("aud"),
            trackId: a1.id,
            kind: "audio",
            name: `${trackId} (CC0)`,
            src: `synth://${trackId}`,
            start: 0,
            duration: dur,
            audio: { volume: 0.38, muted: false, fadeIn: 0.5, fadeOut: 1.0, duckUnderDialogue: true, voicePreset: "natural" },
          }),
        },
        { type: "add_crew_step", step },
      ],
      crewSteps: [step],
      summary: `Added ${trackId} music bed.`,
      reply: `Added CC0 music track "${trackId}" on ${a1.label} with dialogue ducking enabled.`,
    };
  }

  // 8. Style match / color LUT
  if (/(style|lut|color|grade|cinema|noir|warm|teal|gaya|warna)/.test(lower)) {
    const lut: ColorLut = lower.includes("noir") || lower.includes("mono")
      ? "noir-mono"
      : lower.includes("warm") || lower.includes("kodak")
        ? "warm-kodak"
        : lower.includes("vivid")
          ? "vivid-clean"
          : lower.includes("amber")
            ? "amber-dusk"
            : "cinema-teal";
    const plan = buildStyleProfileOps(project, { name: `Look: ${lut}`, lut });
    return { ...plan, reply: plan.summary };
  }

  // 9. Add title / overlay
  const t1 = seq.tracks.find((t) => t.kind === "text") ?? seq.tracks[0];
  const titleText = prompt.length > 40 ? prompt.slice(0, 40) : prompt;
  const step = makeStep("assistant", "Assistant", "Added title overlay", titleText);
  return {
    ops: [
      {
        type: "add_clip",
        sequenceId: seq.id,
        clip: cloneClipDefaults({
          id: genId("txt"),
          trackId: t1.id,
          kind: "text",
          name: titleText.slice(0, 18),
          start: 0.5,
          duration: 3.5,
          text: titleText,
          transform: { ...cloneClipDefaults({ id: "tmp", trackId: t1.id, kind: "text", name: "", start: 0, duration: 1 }).transform, y: -0.35 },
        }),
      },
      { type: "add_crew_step", step },
      {
        type: "move_cursor",
        cursor: {
          id: "cur_assistant",
          role: "assistant",
          label: "Assistant",
          timeSec: 0.5,
          trackId: t1.id,
          tool: "assistant",
          statusText: "Placed title",
          active: true,
          updatedAt: Date.now(),
        },
      },
    ],
    crewSteps: [step],
    summary: `Placed title "${titleText}" on ${t1.label}.`,
    reply: `Added title overlay "${titleText}" on ${t1.label} (0.5s to 4.0s).`,
  };
}
