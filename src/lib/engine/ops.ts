import {
  ASPECT_DIMENSIONS,
  AgentRole,
  FrameSceneInspection,
  Keyframe,
  ProjectOp,
  SceneDiagnostic,
  SceneLayerReport,
  Sequence,
  TakebayProject,
  TimelineClip,
  genId,
} from "./types";

export function cloneProject(project: TakebayProject): TakebayProject {
  return JSON.parse(JSON.stringify(project)) as TakebayProject;
}

export function getActiveSequence(project: TakebayProject, sequenceId?: string): Sequence {
  const id = sequenceId ?? project.activeSequenceId;
  return project.sequences.find((s) => s.id === id) ?? project.sequences[0];
}

export function getSequenceDuration(seq: Sequence): number {
  let maxEnd = 0;
  for (const clip of seq.clips) {
    const end = clip.start + clip.duration;
    if (end > maxEnd) maxEnd = end;
  }
  return Math.max(10, Number(maxEnd.toFixed(3)));
}

function round3(n: number): number {
  return Number(n.toFixed(3));
}

function applySingleOp(
  draft: TakebayProject,
  op: ProjectOp,
  actor: AgentRole,
  agentName: string,
  now: number,
): void {
  const seq =
    "sequenceId" in op && op.sequenceId
      ? draft.sequences.find((s) => s.id === op.sequenceId)
      : draft.sequences.find((s) => s.id === draft.activeSequenceId);

  const stampClip = (clip: TimelineClip) => {
    clip.lastEditedBy = actor;
    clip.lastEditedAgent = agentName;
    clip.lastEditedAt = now;
  };

  switch (op.type) {
    case "rename_project": {
      const clean = op.name.trim().slice(0, 80);
      if (clean) draft.name = clean;
      break;
    }
    case "add_asset": {
      const exists = draft.assets.findIndex((a) => a.id === op.asset.id);
      if (exists >= 0) draft.assets[exists] = op.asset;
      else draft.assets.push(op.asset);
      break;
    }
    case "remove_asset": {
      draft.assets = draft.assets.filter((a) => a.id !== op.assetId);
      for (const s of draft.sequences) {
        s.clips = s.clips.filter((c) => c.assetId !== op.assetId);
      }
      break;
    }
    case "create_sequence": {
      const idx = draft.sequences.findIndex((s) => s.id === op.sequence.id);
      if (idx >= 0) draft.sequences[idx] = op.sequence;
      else draft.sequences.push(op.sequence);
      if (op.activate !== false) draft.activeSequenceId = op.sequence.id;
      break;
    }
    case "switch_sequence": {
      if (draft.sequences.some((s) => s.id === op.sequenceId)) {
        draft.activeSequenceId = op.sequenceId;
      }
      break;
    }
    case "rename_sequence": {
      const target = draft.sequences.find((s) => s.id === op.sequenceId);
      if (target && op.name.trim()) target.name = op.name.trim().slice(0, 48);
      break;
    }
    case "set_aspect_ratio": {
      if (!seq) break;
      const dim = ASPECT_DIMENSIONS[op.aspectRatio];
      if (!dim) break;
      seq.aspectRatio = op.aspectRatio;
      seq.width = dim.width;
      seq.height = dim.height;
      break;
    }
    case "add_track": {
      if (!seq) break;
      if (!seq.tracks.some((t) => t.id === op.track.id)) {
        seq.tracks.push(op.track);
        seq.tracks.sort((a, b) => a.order - b.order);
      }
      break;
    }
    case "update_track": {
      if (!seq) break;
      const track = seq.tracks.find((t) => t.id === op.trackId);
      if (track) Object.assign(track, op.patch);
      break;
    }
    case "add_clip": {
      if (!seq) break;
      const clip = { ...op.clip, start: Math.max(0, round3(op.clip.start)), duration: Math.max(0.1, round3(op.clip.duration)) };
      stampClip(clip);
      seq.clips.push(clip);
      break;
    }
    case "update_clip": {
      if (!seq) break;
      const clip = seq.clips.find((c) => c.id === op.clipId);
      if (!clip) break;
      const { transform, color, speed, audio, transitionIn, transitionOut, captionStyle, ...rest } = op.patch;
      Object.assign(clip, rest);
      if (transform) {
        clip.transform = {
          ...clip.transform,
          ...transform,
          chromaKey: { ...clip.transform.chromaKey, ...(transform.chromaKey ?? {}) },
          crop: { ...clip.transform.crop, ...(transform.crop ?? {}) },
        };
      }
      if (color) clip.color = { ...clip.color, ...color };
      if (speed) clip.speed = { ...clip.speed, ...speed };
      if (audio) clip.audio = { ...clip.audio, ...audio };
      if (transitionIn) clip.transitionIn = { ...clip.transitionIn, ...transitionIn };
      if (transitionOut) clip.transitionOut = { ...clip.transitionOut, ...transitionOut };
      if (captionStyle && clip.captionStyle) clip.captionStyle = { ...clip.captionStyle, ...captionStyle };
      else if (captionStyle) clip.captionStyle = captionStyle;
      if (clip.start < 0) clip.start = 0;
      if (clip.duration < 0.1) clip.duration = 0.1;
      stampClip(clip);
      break;
    }
    case "move_clip": {
      if (!seq) break;
      const clip = seq.clips.find((c) => c.id === op.clipId);
      if (!clip) break;
      clip.start = Math.max(0, round3(op.start));
      if (op.trackId && seq.tracks.some((t) => t.id === op.trackId)) {
        clip.trackId = op.trackId;
      }
      stampClip(clip);
      break;
    }
    case "trim_clip": {
      if (!seq) break;
      const clip = seq.clips.find((c) => c.id === op.clipId);
      if (!clip) break;
      if (typeof op.start === "number") clip.start = Math.max(0, round3(op.start));
      if (typeof op.duration === "number") clip.duration = Math.max(0.1, round3(op.duration));
      if (typeof op.inPoint === "number") clip.inPoint = Math.max(0, round3(op.inPoint));
      stampClip(clip);
      break;
    }
    case "split_clip": {
      if (!seq) break;
      const idx = seq.clips.findIndex((c) => c.id === op.clipId);
      if (idx < 0) break;
      const orig = seq.clips[idx];
      const rel = round3(op.atTime - orig.start);
      if (rel <= 0.1 || rel >= orig.duration - 0.1) break;
      const rightDuration = round3(orig.duration - rel);
      const leftWords = orig.words?.filter((w) => w.start < orig.inPoint + rel * orig.speed.rate);
      const rightWords = orig.words?.filter((w) => w.start >= orig.inPoint + rel * orig.speed.rate);
      const right: TimelineClip = {
        ...JSON.parse(JSON.stringify(orig)),
        id: genId("clip"),
        name: `${orig.name} (pt2)`,
        start: round3(orig.start + rel),
        duration: rightDuration,
        inPoint: round3(orig.inPoint + rel * orig.speed.rate),
        words: rightWords,
        keyframes: orig.keyframes
          .filter((k) => k.time >= rel)
          .map((k) => ({ ...k, id: genId("kf"), time: round3(k.time - rel) })),
      };
      orig.duration = rel;
      orig.words = leftWords;
      orig.keyframes = orig.keyframes.filter((k) => k.time < rel);
      stampClip(orig);
      stampClip(right);
      seq.clips.splice(idx + 1, 0, right);
      break;
    }
    case "delete_clip": {
      if (!seq) break;
      seq.clips = seq.clips.filter((c) => c.id !== op.clipId);
      break;
    }
    case "ripple_delete": {
      if (!seq) break;
      const target = seq.clips.find((c) => c.id === op.clipId);
      if (!target) break;
      const gap = target.duration;
      const trackId = target.trackId;
      const cutoff = target.start;
      seq.clips = seq.clips.filter((c) => c.id !== op.clipId);
      for (const c of seq.clips) {
        if (c.trackId === trackId && c.start > cutoff) {
          c.start = Math.max(0, round3(c.start - gap));
          stampClip(c);
        }
      }
      break;
    }
    case "set_keyframe": {
      if (!seq) break;
      const clip = seq.clips.find((c) => c.id === op.clipId);
      if (!clip) break;
      const t = Math.max(0, Math.min(clip.duration, round3(op.keyframe.time)));
      const existing = clip.keyframes.findIndex(
        (k) => k.property === op.keyframe.property && Math.abs(k.time - t) < 0.06,
      );
      const next: Keyframe = { ...op.keyframe, time: t };
      if (existing >= 0) clip.keyframes[existing] = next;
      else clip.keyframes.push(next);
      clip.keyframes.sort((a, b) => a.time - b.time);
      stampClip(clip);
      break;
    }
    case "add_marker": {
      if (!seq) break;
      seq.markers.push({ ...op.marker, time: Math.max(0, round3(op.marker.time)) });
      seq.markers.sort((a, b) => a.time - b.time);
      break;
    }
    case "set_transcript": {
      const asset = draft.assets.find((a) => a.id === op.assetId);
      if (asset) asset.transcript = op.words;
      break;
    }
    case "cut_transcript_words": {
      const asset = draft.assets.find((a) => a.id === op.assetId);
      if (!asset) break;
      const set = new Set(op.wordIds);
      asset.transcript = asset.transcript.map((w) =>
        set.has(w.id) ? { ...w, cut: op.cut } : w,
      );
      break;
    }
    case "set_shorts": {
      draft.shorts = op.shorts;
      break;
    }
    case "set_style_profile": {
      draft.styleProfile = op.profile;
      break;
    }
    case "set_analyzing": {
      draft.analyzing = op.analyzing;
      break;
    }
    case "add_crew_step": {
      draft.crewSteps.push(op.step);
      if (draft.crewSteps.length > 48) {
        draft.crewSteps = draft.crewSteps.slice(draft.crewSteps.length - 48);
      }
      break;
    }
    case "update_crew_step": {
      const step = draft.crewSteps.find((s) => s.id === op.stepId);
      if (step) Object.assign(step, op.patch);
      break;
    }
    case "move_cursor": {
      const idx = draft.cursors.findIndex((c) => c.id === op.cursor.id);
      if (idx >= 0) draft.cursors[idx] = op.cursor;
      else draft.cursors.push(op.cursor);
      if (draft.cursors.length > 12) {
        draft.cursors = draft.cursors.slice(draft.cursors.length - 12);
      }
      break;
    }
    case "add_seal": {
      if (!draft.seals.some((s) => s.signature === op.seal.signature)) {
        draft.seals.unshift(op.seal);
      }
      break;
    }
  }
}

export function applyProjectOps(
  project: TakebayProject,
  ops: ProjectOp[],
  actor: AgentRole = "human",
  agentName = "Studio",
): TakebayProject {
  if (!ops.length) return project;
  const draft = cloneProject(project);
  const now = Date.now();
  for (const op of ops) {
    applySingleOp(draft, op, actor, agentName, now);
  }
  draft.revision = project.revision + 1;
  draft.updatedAt = now;
  return draft;
}

function easeValue(t: number, mode: Keyframe["easing"]): number {
  const c = Math.max(0, Math.min(1, t));
  if (mode === "ease-in") return c * c;
  if (mode === "ease-out") return 1 - (1 - c) * (1 - c);
  if (mode === "ease-in-out") return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
  return c;
}

export function interpolateKeyframe(
  keyframes: Keyframe[],
  property: Keyframe["property"],
  localTime: number,
  fallback: number,
): number {
  const list = keyframes.filter((k) => k.property === property).sort((a, b) => a.time - b.time);
  if (!list.length) return fallback;
  if (localTime <= list[0].time) return list[0].value;
  if (localTime >= list[list.length - 1].time) return list[list.length - 1].value;
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i];
    const b = list[i + 1];
    if (localTime >= a.time && localTime <= b.time) {
      const span = b.time - a.time;
      if (span <= 0.0001) return b.value;
      const ratio = easeValue((localTime - a.time) / span, b.easing);
      return a.value + (b.value - a.value) * ratio;
    }
  }
  return fallback;
}

export function speedCurveMultiplier(curve: TimelineClip["speed"]["curve"], progress: number): number {
  const p = Math.max(0, Math.min(1, progress));
  switch (curve) {
    case "hero":
      return p < 0.3 ? 1.8 : p < 0.7 ? 0.45 : 1.7;
    case "bullet":
      return p < 0.25 ? 2.4 : p < 0.65 ? 0.35 : 2.1;
    case "montage":
      return 0.6 + Math.sin(p * Math.PI) * 1.6;
    case "jump":
      return p > 0.42 && p < 0.58 ? 2.8 : 0.75;
    case "flash":
      return p < 0.2 || p > 0.8 ? 2.6 : 0.6;
    default:
      return 1;
  }
}

export interface EvaluatedClipState {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  volume: number;
  sourceTime: number;
  localTime: number;
  progress: number;
}

export function evaluateClipAtTime(clip: TimelineClip, timelineTime: number): EvaluatedClipState {
  const localTime = Math.max(0, Math.min(clip.duration, timelineTime - clip.start));
  const progress = clip.duration > 0 ? localTime / clip.duration : 0;

  let x = interpolateKeyframe(clip.keyframes, "x", localTime, clip.transform.x);
  const y = interpolateKeyframe(clip.keyframes, "y", localTime, clip.transform.y);
  let scale = interpolateKeyframe(clip.keyframes, "scale", localTime, clip.transform.scale);
  const rotation = interpolateKeyframe(clip.keyframes, "rotation", localTime, clip.transform.rotation);
  let opacity = interpolateKeyframe(clip.keyframes, "opacity", localTime, clip.transform.opacity);
  let volume = interpolateKeyframe(clip.keyframes, "volume", localTime, clip.audio.volume);

  // Audio fades
  if (clip.audio.fadeIn > 0 && localTime < clip.audio.fadeIn) {
    volume *= localTime / clip.audio.fadeIn;
  }
  const remaining = clip.duration - localTime;
  if (clip.audio.fadeOut > 0 && remaining < clip.audio.fadeOut) {
    volume *= Math.max(0, remaining / clip.audio.fadeOut);
  }

  // Transition In modulation
  if (clip.transitionIn.preset !== "none" && localTime < clip.transitionIn.duration) {
    const k = Math.max(0, Math.min(1, localTime / Math.max(0.05, clip.transitionIn.duration)));
    if (clip.transitionIn.preset === "crossfade" || clip.transitionIn.preset === "dip-black") {
      opacity *= easeValue(k, "ease-out");
    } else if (clip.transitionIn.preset === "whip-left") {
      x += (1 - easeValue(k, "ease-out")) * 0.85;
    } else if (clip.transitionIn.preset === "whip-right") {
      x -= (1 - easeValue(k, "ease-out")) * 0.85;
    } else if (clip.transitionIn.preset === "zoom-in") {
      scale *= 0.82 + 0.18 * easeValue(k, "ease-out");
      opacity *= k;
    }
  }

  // Transition Out modulation
  if (clip.transitionOut.preset !== "none" && remaining < clip.transitionOut.duration) {
    const k = Math.max(0, Math.min(1, remaining / Math.max(0.05, clip.transitionOut.duration)));
    if (clip.transitionOut.preset === "crossfade" || clip.transitionOut.preset === "dip-black") {
      opacity *= easeValue(k, "ease-in");
    }
  }

  // Speed curve integration (approx 16 steps for fast deterministic mapping)
  const curveMult = speedCurveMultiplier(clip.speed.curve, progress);
  const rawElapsed =
    clip.speed.freezeAt !== null
      ? clip.speed.freezeAt
      : localTime * clip.speed.rate * (clip.speed.curve === "none" ? 1 : (1 + curveMult) / 2);
  const sourceTime = clip.speed.reverse
    ? Math.max(0, clip.inPoint + clip.duration * clip.speed.rate - rawElapsed)
    : Math.max(0, clip.inPoint + rawElapsed);

  return {
    x,
    y,
    scale,
    rotation,
    opacity: clip.audio.muted && clip.kind === "audio" ? 0 : opacity,
    volume: clip.audio.muted ? 0 : volume,
    sourceTime,
    localTime,
    progress,
  };
}

export function getActiveCaptionPhrase(clip: TimelineClip, timelineTime: number): string {
  if (!clip.words?.length) return clip.text ?? "";
  const local = timelineTime - clip.start;
  const srcTime = clip.inPoint + local * clip.speed.rate;
  const activeIdx = clip.words.findIndex((w) => srcTime >= w.start - 0.12 && srcTime <= w.end + 0.25);
  const center = activeIdx >= 0 ? activeIdx : Math.min(clip.words.length - 1, Math.floor(Math.max(0, local / Math.max(0.1, clip.duration)) * clip.words.length));
  const start = Math.max(0, center - 2);
  const end = Math.min(clip.words.length, start + 5);
  return clip.words
    .slice(start, end)
    .map((w) => w.text)
    .join(" ");
}

export function inspectFrameScene(
  project: TakebayProject,
  timeSec: number,
  sequenceId?: string,
): FrameSceneInspection {
  const seq = getActiveSequence(project, sequenceId);
  const trackOrder = new Map(seq.tracks.map((t) => [t.id, t]));
  const hiddenTrackIds = new Set(seq.tracks.filter((t) => t.hidden).map((t) => t.id));

  const KIND_Z: Record<string, number> = {
    video: 0,
    overlay: 1,
    effect: 2,
    text: 3,
    audio: -1,
  };

  const active = seq.clips
    .filter(
      (c) =>
        !hiddenTrackIds.has(c.trackId) &&
        c.kind !== "audio" &&
        timeSec >= c.start &&
        timeSec < c.start + c.duration,
    )
    .sort((a, b) => {
      const ka = KIND_Z[trackOrder.get(a.trackId)?.kind ?? "video"] ?? 0;
      const kb = KIND_Z[trackOrder.get(b.trackId)?.kind ?? "video"] ?? 0;
      if (ka !== kb) return ka - kb;
      return (trackOrder.get(b.trackId)?.order ?? 0) - (trackOrder.get(a.trackId)?.order ?? 0);
    });

  const layers: SceneLayerReport[] = [];
  let activeCaptionText = "";

  for (const clip of active) {
    const tr = trackOrder.get(clip.trackId);
    const evalState = evaluateClipAtTime(clip, timeSec);
    let bounds = { x: 0, y: 0, w: 1, h: 1 };
    let text = clip.text;
    if (clip.kind === "text") {
      const cx = 0.5 + evalState.x * 0.5;
      const cy = 0.5 + evalState.y * 0.5;
      bounds = { x: round3(Math.max(0, cx - 0.35)), y: round3(Math.max(0, cy - 0.06)), w: 0.7, h: 0.12 };
    } else if (clip.kind === "caption") {
      const cy = clip.captionStyle?.y ?? 0.78;
      text = getActiveCaptionPhrase(clip, timeSec);
      activeCaptionText = text;
      bounds = { x: 0.08, y: round3(Math.max(0, cy - 0.06)), w: 0.84, h: 0.12 };
    } else if (clip.kind === "video" || clip.kind === "image") {
      const w = Math.min(1, 0.9 * evalState.scale);
      const h = Math.min(1, 0.9 * evalState.scale);
      bounds = { x: round3(0.5 - w / 2 + evalState.x * 0.5), y: round3(0.5 - h / 2 + evalState.y * 0.5), w: round3(w), h: round3(h) };
    }
    layers.push({
      clipId: clip.id,
      trackLabel: tr?.label ?? clip.trackId,
      kind: clip.kind,
      name: clip.name,
      text,
      bounds,
      opacity: round3(evalState.opacity),
      inClipSec: round3(evalState.localTime),
    });
  }

  const diagnostics: SceneDiagnostic[] = [];
  const textLayers = layers.filter((l) => l.kind === "text" || l.kind === "caption");
  for (let i = 0; i < textLayers.length; i++) {
    for (let j = i + 1; j < textLayers.length; j++) {
      const a = textLayers[i];
      const b = textLayers[j];
      const overlapX = a.bounds.x < b.bounds.x + b.bounds.w && a.bounds.x + a.bounds.w > b.bounds.x;
      const overlapY = a.bounds.y < b.bounds.y + b.bounds.h && a.bounds.y + a.bounds.h > b.bounds.y;
      if (overlapX && overlapY) {
        diagnostics.push({
          severity: "warn",
          code: "TEXT_OVERLAP",
          message: `"${a.name}" overlaps "${b.name}" at ${timeSec.toFixed(2)}s. Move y offset.`,
          clipIds: [a.clipId, b.clipId],
        });
      }
    }
  }
  for (const tl of textLayers) {
    if (tl.bounds.y < 0.06 || tl.bounds.y + tl.bounds.h > 0.94) {
      diagnostics.push({
        severity: "warn",
        code: "SAFE_ZONE",
        message: `"${tl.name}" sits near the outer 6% edge at ${timeSec.toFixed(2)}s.`,
        clipIds: [tl.clipId],
      });
    }
  }
  if (!layers.length) {
    diagnostics.push({
      severity: "info",
      code: "EMPTY_FRAME",
      message: `No visual clips active at ${timeSec.toFixed(2)}s.`,
      clipIds: [],
    });
  }

  const lines = [`At ${timeSec.toFixed(2)}s (${seq.name}, ${seq.aspectRatio}), bottom to top:`];
  for (const l of layers) {
    const label = l.text ? `"${l.text.slice(0, 48)}"` : l.name;
    lines.push(`  [${l.trackLabel}] ${l.kind.padEnd(7)} ${label} @ y=${l.bounds.y.toFixed(2)} op=${l.opacity}`);
  }
  for (const d of diagnostics) {
    lines.push(`  ${d.severity.toUpperCase()} ${d.code}: ${d.message}`);
  }

  return {
    sequenceId: seq.id,
    sequenceName: seq.name,
    timeSec: round3(timeSec),
    aspectRatio: seq.aspectRatio,
    layers,
    activeCaptionText,
    diagnostics,
    summaryText: lines.join("\n"),
  };
}
