import { ColorLut, TakebayProject, TimelineClip } from "./types";
import { getActiveSequence, getSequenceDuration } from "./ops";
import { runExport } from "./exporters";

export interface SilenceInterval {
  start: number;
  end: number;
}

export interface KeepSegment {
  start: number;
  end: number;
  duration: number;
}

export interface FfmpegRenderInput {
  index: number;
  assetId?: string;
  src: string;
  localRef: string;
  hasAudio: boolean;
}

export interface FfmpegRenderPlan {
  sequenceId: string;
  sequenceName: string;
  width: number;
  height: number;
  fps: number;
  clipCount: number;
  totalDurationSec: number;
  inputs: FfmpegRenderInput[];
  filterComplex: string;
  args: string[];
  outputPath: string;
  shellCommand: string;
  srtContent: string;
  filename: string;
}

const LUT_FFMPEG_FILTER: Record<ColorLut, string> = {
  none: "",
  "cinema-teal": "eq=contrast=1.08:saturation=0.92,hue=h=-8",
  "warm-kodak": "eq=contrast=1.06:saturation=1.12,colorbalance=rs=0.06:gs=0.02:bs=-0.06",
  "noir-mono": "format=gray,eq=contrast=1.24,format=yuv420p",
  "vivid-clean": "eq=contrast=1.08:saturation=1.25:brightness=0.03",
  "muted-doc": "eq=contrast=0.96:saturation=0.76:brightness=0.02",
  "cool-slate": "eq=contrast=1.10:saturation=0.84,hue=h=8",
  "amber-dusk": "eq=contrast=1.07:saturation=1.08:brightness=-0.03,colorbalance=rs=0.08:gs=0.03:bs=-0.08",
};

function round3(n: number): number {
  return Number(Math.max(0, n).toFixed(3));
}

function shellEscape(arg: string): string {
  if (/^[a-zA-Z0-9_./:-]+$/.test(arg)) return arg;
  return `"${arg.replace(/"/g, '\\"')}"`;
}

export function buildVideoColorFilter(clip: TimelineClip): string {
  const parts: string[] = [];
  const lut = LUT_FFMPEG_FILTER[clip.color.lut];
  if (lut) parts.push(lut);

  const brightness = clip.color.exposure / 200;
  const contrast = 1 + clip.color.contrast / 160;
  const saturation = Math.max(0, 1 + clip.color.saturation / 100);
  if (Math.abs(brightness) > 0.005 || Math.abs(contrast - 1) > 0.01 || Math.abs(saturation - 1) > 0.01) {
    parts.push(`eq=brightness=${brightness.toFixed(3)}:contrast=${contrast.toFixed(3)}:saturation=${saturation.toFixed(3)}`);
  }
  return parts.join(",");
}

export function buildFfmpegRenderPlan(
  project: TakebayProject,
  sequenceId?: string,
  options?: {
    inputMap?: Record<string, string>;
    outputPath?: string;
    preset?: "ultrafast" | "fast" | "medium";
    crf?: number;
    includeAudio?: boolean;
    audioPresentMap?: Record<string, boolean>;
  },
): FfmpegRenderPlan {
  const seq = getActiveSequence(project, sequenceId);
  const vTrack = seq.tracks.find((t) => t.kind === "video") ?? seq.tracks[0];
  const clips = seq.clips
    .filter((c) => c.trackId === vTrack.id && (c.kind === "video" || c.kind === "image"))
    .sort((a, b) => a.start - b.start);

  const targetW = seq.width % 2 === 0 ? seq.width : seq.width - 1;
  const targetH = seq.height % 2 === 0 ? seq.height : seq.height - 1;
  const fps = Math.max(15, Math.min(60, seq.fps || 30));
  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "takebay-edit";
  const filename = `${slug}-${seq.aspectRatio.replace(":", "x")}.mp4`;
  const outputPath = options?.outputPath || filename;
  const preset = options?.preset || "fast";
  const crf = Math.max(18, Math.min(35, options?.crf ?? 24));
  const includeAudio = options?.includeAudio !== false;

  const inputMap = options?.inputMap || {};
  const audioPresentMap = options?.audioPresentMap || {};
  const inputs: FfmpegRenderInput[] = [];
  const srcToInputIdx = new Map<string, number>();

  for (const clip of clips) {
    const asset = clip.assetId ? project.assets.find((a) => a.id === clip.assetId) : undefined;
    const rawSrc = clip.src || asset?.src || "/media/cam-a.mp4";
    const key = clip.assetId || rawSrc;
    if (!srcToInputIdx.has(key)) {
      const idx = inputs.length;
      const mappedLocal =
        (clip.assetId && inputMap[clip.assetId]) ||
        inputMap[rawSrc] ||
        `input_${idx}.mp4`;
      const hasAudio =
        typeof audioPresentMap[mappedLocal] === "boolean"
          ? audioPresentMap[mappedLocal]
          : clip.assetId && typeof audioPresentMap[clip.assetId] === "boolean"
            ? audioPresentMap[clip.assetId]
            : Boolean(asset?.hasAudio);
      inputs.push({
        index: idx,
        assetId: clip.assetId,
        src: rawSrc,
        localRef: mappedLocal,
        hasAudio,
      });
      srcToInputIdx.set(key, idx);
    }
  }

  const filterParts: string[] = [];
  const concatInputs: string[] = [];
  const hasAnyAudio = includeAudio && inputs.some((inp) => inp.hasAudio);
  let totalDuration = 0;

  clips.forEach((clip, i) => {
    const asset = clip.assetId ? project.assets.find((a) => a.id === clip.assetId) : undefined;
    const rawSrc = clip.src || asset?.src || "/media/cam-a.mp4";
    const key = clip.assetId || rawSrc;
    const inpIdx = srcToInputIdx.get(key) ?? 0;
    const inp = inputs[inpIdx];
    const inStart = round3(clip.inPoint);
    const rate = Math.max(0.25, Math.min(4, clip.speed.rate || 1));
    const srcDur = round3(Math.max(0.2, clip.duration * rate));
    const outDur = round3(Math.max(0.2, clip.duration));
    totalDuration += outDur;

    const colorFx = buildVideoColorFilter(clip);
    const vChain = [
      `trim=start=${inStart}:duration=${srcDur}`,
      `setpts=(PTS-STARTPTS)/${rate.toFixed(3)}`,
      `scale=${targetW}:${targetH}:force_original_aspect_ratio=increase`,
      `crop=${targetW}:${targetH}`,
      "setsar=1",
      `fps=${fps}`,
      "format=yuv420p",
    ];
    if (colorFx) vChain.push(colorFx);

    filterParts.push(`[${inpIdx}:v]${vChain.join(",")}[v${i}]`);
    concatInputs.push(`[v${i}]`);

    if (hasAnyAudio) {
      if (inp.hasAudio) {
        const atempoFilters: string[] = [];
        let remRate = rate;
        while (remRate > 2.0) {
          atempoFilters.push("atempo=2.0");
          remRate /= 2.0;
        }
        while (remRate < 0.5) {
          atempoFilters.push("atempo=0.5");
          remRate /= 0.5;
        }
        if (Math.abs(remRate - 1) > 0.02) {
          atempoFilters.push(`atempo=${remRate.toFixed(3)}`);
        }
        const aChain = [
          `atrim=start=${inStart}:duration=${srcDur}`,
          "asetpts=PTS-STARTPTS",
          ...atempoFilters,
          "aformat=sample_rates=44100:channel_layouts=stereo",
        ];
        filterParts.push(`[${inpIdx}:a]${aChain.join(",")}[a${i}]`);
      } else {
        filterParts.push(`anullsrc=r=44100:cl=stereo,atrim=duration=${outDur},asetpts=PTS-STARTPTS[a${i}]`);
      }
      concatInputs.push(`[a${i}]`);
    }
  });

  if (clips.length === 0) {
    filterParts.push(`color=c=#090a0c:s=${targetW}x${targetH}:d=2:r=${fps},format=yuv420p[vout]`);
  } else if (hasAnyAudio) {
    filterParts.push(`${concatInputs.join("")}concat=n=${clips.length}:v=1:a=1[vout][aout]`);
  } else {
    filterParts.push(`${concatInputs.join("")}concat=n=${clips.length}:v=1:a=0[vout]`);
  }

  const filterComplex = filterParts.join(";");
  const args: string[] = ["-y"];
  for (const inp of inputs) {
    args.push("-i", inp.localRef);
  }
  args.push("-filter_complex", filterComplex, "-map", "[vout]");
  if (clips.length > 0 && hasAnyAudio) {
    args.push("-map", "[aout]", "-c:a", "aac", "-b:a", "128k");
  }
  args.push(
    "-c:v",
    "libx264",
    "-preset",
    preset,
    "-crf",
    String(crf),
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    outputPath,
  );

  const shellCommand = ["ffmpeg", ...args.map(shellEscape)].join(" ");
  const srtContent = runExport(project, "srt", seq.id).content;

  return {
    sequenceId: seq.id,
    sequenceName: seq.name,
    width: targetW,
    height: targetH,
    fps,
    clipCount: clips.length,
    totalDurationSec: Number((clips.length ? totalDuration : getSequenceDuration(seq)).toFixed(2)),
    inputs,
    filterComplex,
    args,
    outputPath,
    shellCommand,
    srtContent,
    filename,
  };
}

export function parseSilenceDetectStderr(
  stderr: string,
  totalDuration: number,
  minKeepSec = 0.45,
): { silenceIntervals: SilenceInterval[]; keepSegments: KeepSegment[] } {
  const silenceIntervals: SilenceInterval[] = [];
  const startRe = /silence_start:\s*([0-9]+(?:\.[0-9]+)?)/g;
  const endRe = /silence_end:\s*([0-9]+(?:\.[0-9]+)?)/g;

  const starts: number[] = [];
  const ends: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = startRe.exec(stderr)) !== null) {
    starts.push(Number(m[1]));
  }
  while ((m = endRe.exec(stderr)) !== null) {
    ends.push(Number(m[1]));
  }

  for (let i = 0; i < starts.length; i++) {
    const s = Math.max(0, Math.min(totalDuration, starts[i]));
    const e = i < ends.length ? Math.max(s, Math.min(totalDuration, ends[i])) : totalDuration;
    if (e - s >= 0.25) {
      silenceIntervals.push({ start: Number(s.toFixed(2)), end: Number(e.toFixed(2)) });
    }
  }

  const keepSegments: KeepSegment[] = [];
  let cursor = 0;
  for (const gap of silenceIntervals) {
    if (gap.start - cursor >= minKeepSec) {
      keepSegments.push({
        start: Number(cursor.toFixed(2)),
        end: Number(gap.start.toFixed(2)),
        duration: Number((gap.start - cursor).toFixed(2)),
      });
    }
    cursor = Math.max(cursor, gap.end);
  }
  if (totalDuration - cursor >= minKeepSec) {
    keepSegments.push({
      start: Number(cursor.toFixed(2)),
      end: Number(totalDuration.toFixed(2)),
      duration: Number((totalDuration - cursor).toFixed(2)),
    });
  }

  return { silenceIntervals, keepSegments };
}

export function parseSceneDetectStderr(stderr: string): number[] {
  const cuts: number[] = [];
  const re = /pts_time:\s*([0-9]+(?:\.[0-9]+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(stderr)) !== null) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val > 0.3) {
      const rounded = Number(val.toFixed(2));
      if (!cuts.length || rounded - cuts[cuts.length - 1] >= 0.45) {
        cuts.push(rounded);
      }
    }
  }
  return cuts;
}
