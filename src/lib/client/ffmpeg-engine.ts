"use client";

import type { FFmpeg } from "@ffmpeg/ffmpeg";
import { TakebayProject } from "../engine/types";
import {
  SilenceInterval,
  KeepSegment,
  buildFfmpegRenderPlan,
  parseSilenceDetectStderr,
} from "../engine/ffmpeg-plan";
import { resolvePlayableMediaUrl } from "./media-loader";

let ffmpegInstance: FFmpeg | null = null;
let loadPromise: Promise<FFmpeg> | null = null;

async function getFfmpeg(onStatus?: (msg: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance) return ffmpegInstance;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    onStatus?.("Loading FFmpeg WebAssembly engine...");
    const [{ FFmpeg: FFmpegCtor }, { toBlobURL }] = await Promise.all([
      import("@ffmpeg/ffmpeg"),
      import("@ffmpeg/util"),
    ]);

    const ff = new FFmpegCtor();
    const baseUrl = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd";
    const [coreURL, wasmURL] = await Promise.all([
      toBlobURL(`${baseUrl}/ffmpeg-core.js`, "text/javascript"),
      toBlobURL(`${baseUrl}/ffmpeg-core.wasm`, "application/wasm"),
    ]);
    await ff.load({ coreURL, wasmURL });
    ffmpegInstance = ff;
    return ff;
  })();

  try {
    return await loadPromise;
  } catch (err) {
    loadPromise = null;
    throw err;
  }
}

export interface BrowserFfmpegIngestResult {
  blob: Blob;
  blobUrl: string;
  sizeBytes: number;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  silenceIntervals: SilenceInterval[];
  keepSegments: KeepSegment[];
  ffmpegLogTail: string;
}

function probeBlobMetadata(blobUrl: string): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    const timer = window.setTimeout(() => {
      resolve({ duration: 10, width: 1280, height: 720 });
    }, 8000);
    v.onloadedmetadata = () => {
      window.clearTimeout(timer);
      resolve({
        duration: Number(Math.max(0.5, v.duration || 10).toFixed(2)),
        width: v.videoWidth || 1280,
        height: v.videoHeight || 720,
      });
    };
    v.onerror = () => {
      window.clearTimeout(timer);
      resolve({ duration: 10, width: 1280, height: 720 });
    };
    v.src = blobUrl;
  });
}

export async function ingestUrlWithBrowserFfmpeg(
  rawUrl: string,
  onProgress?: (pct: number, status: string) => void,
): Promise<BrowserFfmpegIngestResult> {
  onProgress?.(10, "Downloading video via Cloudflare Edge proxy...");
  const playable = resolvePlayableMediaUrl(rawUrl);
  const resp = await fetch(playable);
  if (!resp.ok) {
    throw new Error(`Download failed (HTTP ${resp.status}). Use local FFmpeg MCP bridge for page URLs.`);
  }
  const ab = await resp.arrayBuffer();
  const sizeBytes = ab.byteLength;
  const mime = (resp.headers.get("content-type") || "video/mp4").split(";")[0];
  const blob = new Blob([ab], { type: mime });
  const blobUrl = URL.createObjectURL(blob);

  onProgress?.(35, "Probing video duration and dimensions...");
  const meta = await probeBlobMetadata(blobUrl);

  let silenceIntervals: SilenceInterval[] = [];
  let keepSegments: KeepSegment[] = [{ start: 0, end: meta.duration, duration: meta.duration }];
  const logLines: string[] = [];

  try {
    const ff = await getFfmpeg((msg) => onProgress?.(50, msg));
    const onLog = ({ message }: { message: string }) => {
      logLines.push(message);
      if (logLines.length > 200) logLines.shift();
    };
    ff.on("log", onLog);
    const inName = "ingest_in.mp4";
    onProgress?.(68, "Running FFmpeg silencedetect in browser...");
    await ff.writeFile(inName, new Uint8Array(ab));
    await ff.exec([
      "-i",
      inName,
      "-af",
      "silencedetect=noise=-32dB:d=0.45",
      "-f",
      "null",
      "-",
    ]);
    await ff.deleteFile(inName).catch(() => {});
    ff.off("log", onLog);

    const parsed = parseSilenceDetectStderr(logLines.join("\n"), meta.duration);
    silenceIntervals = parsed.silenceIntervals;
    if (parsed.keepSegments.length) keepSegments = parsed.keepSegments;
    onProgress?.(95, `FFmpeg analyzed ${meta.duration}s (${silenceIntervals.length} silences).`);
  } catch {
    onProgress?.(90, "Loaded video (FFmpeg silence scan skipped on this device).");
  }

  onProgress?.(100, "Ready.");
  return {
    blob,
    blobUrl,
    sizeBytes,
    duration: meta.duration,
    width: meta.width,
    height: meta.height,
    hasAudio: !logLines.join("\n").includes("does not contain any stream"),
    silenceIntervals,
    keepSegments,
    ffmpegLogTail: logLines.slice(-8).join("\n"),
  };
}

export async function renderSequenceMp4WithFfmpeg(
  project: TakebayProject,
  blobStore: Map<string, Blob>,
  onProgress?: (pct: number, status: string) => void,
): Promise<{ blob: Blob; filename: string; sizeBytes: number; durationSec: number; elapsedMs: number }> {
  const t0 = performance.now();
  const ff = await getFfmpeg((msg) => onProgress?.(8, msg));
  const initialPlan = buildFfmpegRenderPlan(project, undefined, { preset: "ultrafast", crf: 28 });

  if (!initialPlan.inputs.length) {
    throw new Error("Add at least one video clip to V1 before rendering MP4.");
  }

  const inputMap: Record<string, string> = {};
  const audioPresentMap: Record<string, boolean> = {};
  const writtenFiles: string[] = [];

  for (let i = 0; i < initialPlan.inputs.length; i++) {
    const inp = initialPlan.inputs[i];
    const virtualName = `in_${i}.mp4`;
    onProgress?.(15 + Math.round((i / initialPlan.inputs.length) * 35), `Preparing clip ${i + 1}/${initialPlan.inputs.length}...`);

    let bytes: Uint8Array | null = null;
    const cachedBlob =
      (inp.assetId && blobStore.get(inp.assetId)) || blobStore.get(inp.src);
    if (cachedBlob) {
      bytes = new Uint8Array(await cachedBlob.arrayBuffer());
    } else {
      const r = await fetch(resolvePlayableMediaUrl(inp.src));
      if (!r.ok) throw new Error(`Could not fetch source video (${r.status}): ${inp.src}`);
      bytes = new Uint8Array(await r.arrayBuffer());
    }

    await ff.writeFile(virtualName, bytes);
    writtenFiles.push(virtualName);
    if (inp.assetId) inputMap[inp.assetId] = virtualName;
    inputMap[inp.src] = virtualName;

    // Detect if source actually has an audio stream inside WASM FFmpeg log
    const probeLogs: string[] = [];
    const onProbeLog = ({ message }: { message: string }) => probeLogs.push(message);
    ff.on("log", onProbeLog);
    await ff.exec(["-i", virtualName]).catch(() => {});
    ff.off("log", onProbeLog);
    audioPresentMap[virtualName] = probeLogs.some((l) => /Stream #.*Audio:/i.test(l));
  }

  const finalPlan = buildFfmpegRenderPlan(project, undefined, {
    inputMap,
    audioPresentMap,
    outputPath: "out.mp4",
    preset: "ultrafast",
    crf: 28,
  });

  const onProg = ({ progress }: { progress: number }) => {
    const clamped = Math.max(0, Math.min(1, progress || 0));
    onProgress?.(52 + Math.round(clamped * 44), `Encoding H.264 MP4 (${Math.round(clamped * 100)}%)...`);
  };
  ff.on("progress", onProg);

  onProgress?.(52, "Running FFmpeg filter_complex render...");
  const exitCode = await ff.exec(finalPlan.args);
  ff.off("progress", onProg);

  if (exitCode !== 0) {
    for (const f of writtenFiles) await ff.deleteFile(f).catch(() => {});
    throw new Error(`FFmpeg render exited with code ${exitCode}`);
  }

  const data = await ff.readFile("out.mp4");
  const rawBytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
  const copy = new Uint8Array(rawBytes.byteLength);
  copy.set(rawBytes);
  const blob = new Blob([copy], { type: "video/mp4" });

  for (const f of [...writtenFiles, "out.mp4"]) {
    await ff.deleteFile(f).catch(() => {});
  }

  onProgress?.(100, "MP4 render complete.");
  return {
    blob,
    filename: finalPlan.filename,
    sizeBytes: blob.size,
    durationSec: finalPlan.totalDurationSec,
    elapsedMs: Math.round(performance.now() - t0),
  };
}
