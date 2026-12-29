import {
  ColorLut,
  MediaAsset,
  Sequence,
  TakebayProject,
  TimelineClip,
} from "../engine/types";
import { evaluateClipAtTime, getActiveSequence, getSequenceDuration } from "../engine/ops";
import { synthesizeTrackPcm } from "../engine/music";

const LUT_FILTERS: Record<ColorLut, string> = {
  none: "",
  "cinema-teal": "contrast(1.08) saturate(0.92) hue-rotate(-8deg)",
  "warm-kodak": "contrast(1.06) saturate(1.12) sepia(0.18)",
  "noir-mono": "grayscale(1) contrast(1.24)",
  "vivid-clean": "contrast(1.08) saturate(1.25) brightness(1.03)",
  "muted-doc": "contrast(0.96) saturate(0.76) brightness(1.02)",
  "cool-slate": "contrast(1.1) saturate(0.84) hue-rotate(8deg)",
  "amber-dusk": "contrast(1.07) saturate(1.08) sepia(0.26) brightness(0.97)",
};

export function buildCssFilter(clip: TimelineClip): string {
  const parts: string[] = [];
  if (clip.color.lut !== "none" && LUT_FILTERS[clip.color.lut]) {
    parts.push(LUT_FILTERS[clip.color.lut]);
  }
  if (clip.color.exposure !== 0) {
    parts.push(`brightness(${(1 + clip.color.exposure / 160).toFixed(2)})`);
  }
  if (clip.color.contrast !== 0) {
    parts.push(`contrast(${(1 + clip.color.contrast / 160).toFixed(2)})`);
  }
  if (clip.color.saturation !== 0) {
    parts.push(`saturate(${Math.max(0, 1 + clip.color.saturation / 100).toFixed(2)})`);
  }
  if (clip.color.temperature > 0) {
    parts.push(`sepia(${(clip.color.temperature / 240).toFixed(2)})`);
  } else if (clip.color.temperature < 0) {
    parts.push(`hue-rotate(${(clip.color.temperature / 4).toFixed(0)}deg)`);
  }
  return parts.length ? parts.join(" ") : "none";
}

function drawProceduralScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clip: TimelineClip,
  asset: MediaAsset | undefined,
  localTime: number,
  globalTime: number,
) {
  const src = clip.src || asset?.src || "procedural://cam-a";
  const palette = asset?.palette ?? (src.includes("cam-b") ? ["#152429", "#26A9E0", "#DCE7EE"] : src.includes("broll") ? ["#1B1D22", "#E5A428", "#C8CCD4"] : ["#1F2B38", "#D8893A", "#E9D9C3"]);

  // Subtle architectural studio backdrop (flat multi-plane, no purple glow)
  ctx.fillStyle = palette[0];
  ctx.fillRect(-w / 2, -h / 2, w, h);

  // Back wall acoustic slats
  const slatCount = src.includes("cam-b") ? 14 : 10;
  ctx.fillStyle = "rgba(255,255,255,0.035)";
  const slatW = w / (slatCount * 2.1);
  for (let i = 0; i < slatCount; i++) {
    const sx = -w / 2 + (w / slatCount) * i + slatW * 0.4;
    ctx.fillRect(sx, -h / 2, slatW, h);
  }

  // Horizon / desk surface plane
  ctx.fillStyle = "rgba(0,0,0,0.34)";
  ctx.fillRect(-w / 2, h * 0.16, w, h * 0.36);
  ctx.fillStyle = "rgba(255,255,255,0.09)";
  ctx.fillRect(-w / 2, h * 0.16, w, Math.max(2, h * 0.004));

  const breath = Math.sin(globalTime * 1.4) * (h * 0.008);

  if (src.includes("broll")) {
    // Macro hardware desk insert (waveform card + timeline monitor geometry)
    const cw = w * 0.62;
    const ch = h * 0.48;
    ctx.fillStyle = "#101216";
    ctx.strokeStyle = "#373D4B";
    ctx.lineWidth = Math.max(2, w * 0.003);
    ctx.beginPath();
    ctx.roundRect(-cw / 2, -ch / 2, cw, ch, Math.min(w, h) * 0.025);
    ctx.fill();
    ctx.stroke();

    // Animated frequency bars inside B-roll monitor
    const barCount = 28;
    const gap = cw * 0.012;
    const bw = (cw * 0.84 - gap * (barCount - 1)) / barCount;
    for (let i = 0; i < barCount; i++) {
      const amp = 0.18 + 0.72 * Math.abs(Math.sin(globalTime * 4.2 + i * 0.45));
      const bh = ch * 0.46 * amp;
      const bx = -cw * 0.42 + i * (bw + gap);
      ctx.fillStyle = i % 5 === 0 ? "#E5A428" : "#26A9E0";
      ctx.fillRect(bx, ch * 0.18 - bh, bw, bh);
    }

    ctx.fillStyle = "#F2F0EA";
    ctx.font = `600 ${Math.round(Math.min(w, h) * 0.04)}px monospace`;
    ctx.textAlign = "left";
    ctx.fillText("LIVE FEED // B-ROLL", -cw * 0.42, -ch * 0.28);
  } else {
    // Stylized documentary studio subject framing (Cam A close, Cam B wide)
    const isWide = src.includes("cam-b");
    const scaleFactor = isWide ? 0.72 : 1.0;

    // Key light soft circle behind subject
    ctx.fillStyle = `${palette[1]}18`;
    ctx.beginPath();
    ctx.arc(isWide ? -w * 0.14 : w * 0.08, -h * 0.08, Math.min(w, h) * 0.34, 0, Math.PI * 2);
    ctx.fill();

    // Subject silhouette (clean geometric cinema stand-in)
    const sx = isWide ? -w * 0.18 : 0;
    const bodyW = Math.min(w, h) * 0.36 * scaleFactor;
    const bodyH = h * 0.46 * scaleFactor;
    ctx.fillStyle = isWide ? "#1E2A32" : "#262321";
    ctx.beginPath();
    ctx.roundRect(sx - bodyW / 2, h * 0.04 + breath, bodyW, bodyH, bodyW * 0.42);
    ctx.fill();

    // Head silhouette
    const headR = Math.min(w, h) * 0.115 * scaleFactor;
    ctx.fillStyle = isWide ? "#C9B09A" : "#D3B9A3";
    ctx.beginPath();
    ctx.arc(sx, -h * 0.07 + breath, headR, 0, Math.PI * 2);
    ctx.fill();

    // Rim light edge
    ctx.strokeStyle = palette[1];
    ctx.lineWidth = Math.max(2, w * 0.004);
    ctx.beginPath();
    ctx.arc(sx, -h * 0.07 + breath, headR, -Math.PI * 0.7, Math.PI * 0.15);
    ctx.stroke();

    // Desk boom mic arm
    ctx.strokeStyle = "#111317";
    ctx.lineWidth = Math.max(4, Math.min(w, h) * 0.015);
    ctx.beginPath();
    ctx.moveTo(w * 0.45, h * 0.32);
    ctx.lineTo(sx + headR * 1.1, h * 0.05 + breath);
    ctx.stroke();
    ctx.fillStyle = "#E5A428";
    ctx.beginPath();
    ctx.arc(sx + headR * 1.1, h * 0.05 + breath, Math.max(4, Math.min(w, h) * 0.016), 0, Math.PI * 2);
    ctx.fill();

    if (isWide) {
      // Second chair/host silhouette for wide multicam angle
      const hx = w * 0.22;
      ctx.fillStyle = "#22262E";
      ctx.beginPath();
      ctx.roundRect(hx - bodyW * 0.42, h * 0.08 - breath * 0.5, bodyW * 0.84, bodyH * 0.9, bodyW * 0.35);
      ctx.fill();
      ctx.fillStyle = "#BFA792";
      ctx.beginPath();
      ctx.arc(hx, -h * 0.04 - breath * 0.5, headR * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Camera HUD corner metadata (clean technical register marks with safe inset for scaled 9:16 crops)
  const padX = Math.round(w * 0.085);
  const padY = Math.round(h * 0.085);
  const fSize = Math.max(10, Math.round(Math.min(w, h) * 0.024));
  ctx.font = `600 ${fSize}px monospace`;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(9,10,12,0.58)";
  const badgeText = `${asset?.cameraLabel ?? "CAM"} · ${asset?.name ?? clip.name}`;
  const tw = ctx.measureText(badgeText).width;
  ctx.fillRect(-w / 2 + padX, -h / 2 + padY, tw + 18, fSize + 12);
  ctx.fillStyle = "#F2F0EA";
  ctx.fillText(badgeText, -w / 2 + padX + 9, -h / 2 + padY + 6);

  // Subtle REC/TAKE marker right side
  const tcText = `${localTime.toFixed(2).padStart(5, "0")}s`;
  ctx.textAlign = "right";
  const tcw = ctx.measureText(tcText).width;
  ctx.fillStyle = "rgba(9,10,12,0.58)";
  ctx.fillRect(w / 2 - padX - tcw - 18, -h / 2 + padY, tcw + 18, fSize + 12);
  ctx.fillStyle = palette[1];
  ctx.fillText(tcText, w / 2 - padX - 9, -h / 2 + padY + 6);
}

function drawCaptionClip(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clip: TimelineClip,
  globalTime: number,
) {
  const style = clip.captionStyle ?? {
    look: "bold-pop" as const,
    fontSize: 54,
    color: "#F2F0EA",
    highlightColor: "#E5A428",
    bgColor: "rgba(9, 10, 12, 0.8)",
    y: 0.78,
    uppercase: true,
  };

  const local = globalTime - clip.start;
  const words = clip.words ?? [];
  let phraseWords: Array<{ text: string; active: boolean }> = [];

  if (words.length > 0) {
    const srcTime = clip.inPoint + local * clip.speed.rate;
    let activeIdx = words.findIndex((wd) => srcTime >= wd.start - 0.12 && srcTime <= wd.end + 0.2);
    if (activeIdx < 0) {
      activeIdx = Math.min(words.length - 1, Math.floor(Math.max(0, local / Math.max(0.1, clip.duration)) * words.length));
    }
    const startIdx = Math.max(0, Math.floor(activeIdx / 5) * 5);
    const slice = words.slice(startIdx, startIdx + 5);
    phraseWords = slice.map((wd, i) => ({
      text: style.uppercase ? wd.text.toUpperCase() : wd.text,
      active: startIdx + i === activeIdx,
    }));
  } else if (clip.text) {
    const parts = clip.text.split(/\s+/).slice(0, 6);
    const activeIdx = Math.min(parts.length - 1, Math.floor((local / Math.max(0.1, clip.duration)) * parts.length));
    phraseWords = parts.map((tx, i) => ({
      text: style.uppercase ? tx.toUpperCase() : tx,
      active: i === activeIdx,
    }));
  }
  if (!phraseWords.length) return;

  let baseFont = Math.max(15, Math.round((style.fontSize / 1080) * Math.min(w * 1.15, h)));
  const cy = h * style.y;
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `700 ${baseFont}px "Plus Jakarta Sans", system-ui, sans-serif`;

  const maxCapWidth = w * 0.84;
  let gap = baseFont * 0.34;
  let widths = phraseWords.map((pw) => ctx.measureText(pw.text).width);
  let totalW = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, phraseWords.length - 1);

  if (totalW > maxCapWidth && totalW > 0) {
    baseFont = Math.max(13, Math.floor(baseFont * (maxCapWidth / totalW)));
    ctx.font = `700 ${baseFont}px "Plus Jakarta Sans", system-ui, sans-serif`;
    gap = baseFont * 0.3;
    widths = phraseWords.map((pw) => ctx.measureText(pw.text).width);
    totalW = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, phraseWords.length - 1);
  }
  let x = (w - totalW) / 2;

  if (style.look === "boxed" || style.look === "editorial") {
    const padX = baseFont * 0.55;
    const padY = baseFont * 0.32;
    ctx.fillStyle = style.look === "editorial" ? "rgba(242,240,234,0.95)" : style.bgColor;
    ctx.beginPath();
    ctx.roundRect(x - padX, cy - baseFont * 0.55 - padY, totalW + padX * 2, baseFont + padY * 2, 8);
    ctx.fill();
  }

  phraseWords.forEach((pw, idx) => {
    const wordW = widths[idx];
    if (pw.active && style.look === "bold-pop") {
      ctx.fillStyle = style.highlightColor;
      ctx.beginPath();
      ctx.roundRect(x - baseFont * 0.14, cy - baseFont * 0.62, wordW + baseFont * 0.28, baseFont * 1.24, 6);
      ctx.fill();
      ctx.fillStyle = "#120E04";
      ctx.fillText(pw.text, x, cy);
    } else if (style.look === "editorial") {
      ctx.fillStyle = pw.active ? "#B87A0B" : "#15181E";
      ctx.fillText(pw.text, x, cy);
    } else {
      ctx.lineWidth = Math.max(3, baseFont * 0.14);
      ctx.strokeStyle = "rgba(9,10,12,0.9)";
      ctx.strokeText(pw.text, x, cy);
      ctx.fillStyle = pw.active && (style.look === "karaoke" || style.look === "boxed") ? style.highlightColor : style.color;
      ctx.fillText(pw.text, x, cy);
    }
    x += wordW + gap;
  });

  ctx.restore();
}

function drawTextOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clip: TimelineClip,
  evalState: { x: number; y: number; scale: number; rotation: number; opacity: number },
) {
  ctx.save();
  ctx.translate(w / 2 + evalState.x * (w / 2), h / 2 + evalState.y * (h / 2));
  ctx.rotate((evalState.rotation * Math.PI) / 180);
  ctx.scale(evalState.scale, evalState.scale);
  ctx.globalAlpha = evalState.opacity;

  const title = clip.text || clip.name;
  const maxWidth = w * 0.8;
  let fSize = Math.max(16, Math.round(Math.min(w, h) * 0.056));
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const wrapTwoLines = (text: string, size: number): string[] => {
    ctx.font = `700 ${size}px "Plus Jakarta Sans", system-ui, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) return [text];
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length <= 1) return [text];
    let bestSplit = 1;
    let bestDiff = Infinity;
    for (let i = 1; i < words.length; i++) {
      const l1 = ctx.measureText(words.slice(0, i).join(" ")).width;
      const l2 = ctx.measureText(words.slice(i).join(" ")).width;
      const diff = Math.abs(l1 - l2);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestSplit = i;
      }
    }
    return [words.slice(0, bestSplit).join(" "), words.slice(bestSplit).join(" ")];
  };

  let lines = wrapTwoLines(title, fSize);
  const widestLine = () => Math.max(...lines.map((l) => ctx.measureText(l).width), 1);
  while (widestLine() > maxWidth && fSize > 14) {
    fSize -= 2;
    lines = wrapTwoLines(title, fSize);
  }

  ctx.font = `700 ${fSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const lineHeight = fSize * 1.24;
  const tw = widestLine();
  const padX = Math.max(12, fSize * 0.5);
  const padY = Math.max(8, fSize * 0.3);
  const boxH = lines.length * lineHeight + padY * 2;
  ctx.fillStyle = "rgba(9,10,12,0.84)";
  ctx.strokeStyle = "rgba(229,164,40,0.7)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-tw / 2 - padX, -boxH / 2, tw + padX * 2, boxH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#F2F0EA";
  lines.forEach((line, idx) => {
    const ly = -((lines.length - 1) * lineHeight) / 2 + idx * lineHeight;
    ctx.fillText(line, 0, ly);
  });

  if (clip.subtext) {
    ctx.font = `600 ${Math.max(11, Math.round(fSize * 0.36))}px "JetBrains Mono", monospace`;
    ctx.fillStyle = "#E5A428";
    ctx.fillText(clip.subtext, 0, boxH / 2 + fSize * 0.58);
  }
  ctx.restore();
}

function applyGlobalEffect(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clip: TimelineClip,
  globalTime: number,
  ecoMode = false,
) {
  const intensity = clip.effectIntensity ?? 0.55;
  switch (clip.effectPreset) {
    case "vignette": {
      const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, `rgba(0,0,0,${(0.65 * intensity).toFixed(2)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case "letterbox": {
      const bar = h * 0.11 * intensity;
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, w, bar);
      ctx.fillRect(0, h - bar, w, bar);
      break;
    }
    case "flash": {
      const pulse = Math.max(0, Math.sin(globalTime * 10)) * 0.35 * intensity;
      ctx.fillStyle = `rgba(255,255,255,${pulse.toFixed(2)})`;
      ctx.fillRect(0, 0, w, h);
      break;
    }
    case "grain": {
      const grainDots = ecoMode ? 16 : 48;
      ctx.fillStyle = `rgba(255,255,255,${(0.05 * intensity).toFixed(3)})`;
      for (let i = 0; i < grainDots; i++) {
        const rx = ((Math.sin(globalTime * 120 + i * 71.1) + 1) / 2) * w;
        const ry = ((Math.cos(globalTime * 90 + i * 43.7) + 1) / 2) * h;
        ctx.fillRect(rx, ry, 2, 2);
      }
      break;
    }
    case "glitch": {
      const bandY = ((globalTime * 210) % h);
      ctx.fillStyle = `rgba(38,169,224,${(0.16 * intensity).toFixed(2)})`;
      ctx.fillRect(0, bandY, w, 12);
      ctx.fillStyle = `rgba(224,75,111,${(0.14 * intensity).toFixed(2)})`;
      ctx.fillRect(0, (bandY + 40) % h, w, 8);
      break;
    }
  }
}

export interface RenderOptions {
  project: TakebayProject;
  sequence?: Sequence;
  timeSec: number;
  selectedClipId?: string | null;
  showSafeZone?: boolean;
  ecoMode?: boolean;
  mediaCache?: Map<string, HTMLVideoElement | HTMLImageElement>;
}

export function renderSequenceFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: RenderOptions,
) {
  const seq = opts.sequence ?? getActiveSequence(opts.project);
  const trackMap = new Map(seq.tracks.map((t) => [t.id, t]));
  const hiddenIds = new Set(seq.tracks.filter((t) => t.hidden).map((t) => t.id));

  ctx.save();
  ctx.fillStyle = "#090A0C";
  ctx.fillRect(0, 0, w, h);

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
        !hiddenIds.has(c.trackId) &&
        c.kind !== "audio" &&
        opts.timeSec >= c.start &&
        opts.timeSec < c.start + c.duration,
    )
    .sort((a, b) => {
      const ka = KIND_Z[trackMap.get(a.trackId)?.kind ?? "video"] ?? 0;
      const kb = KIND_Z[trackMap.get(b.trackId)?.kind ?? "video"] ?? 0;
      if (ka !== kb) return ka - kb;
      return (trackMap.get(b.trackId)?.order ?? 0) - (trackMap.get(a.trackId)?.order ?? 0);
    });

  for (const clip of active) {
    const evalState = evaluateClipAtTime(clip, opts.timeSec);
    if (clip.kind === "effect") {
      applyGlobalEffect(ctx, w, h, clip, opts.timeSec, Boolean(opts.ecoMode));
      continue;
    }
    if (clip.kind === "caption") {
      drawCaptionClip(ctx, w, h, clip, opts.timeSec);
      continue;
    }
    if (clip.kind === "text") {
      drawTextOverlay(ctx, w, h, clip, evalState);
      continue;
    }

    // Video / image layer
    const asset = clip.assetId ? opts.project.assets.find((a) => a.id === clip.assetId) : undefined;
    const isOverlay = trackMap.get(clip.trackId)?.kind === "overlay";
    const dw = isOverlay ? w * 0.42 : w;
    const dh = isOverlay ? h * 0.42 : h;
    const ox = isOverlay ? w * 0.24 : 0;
    const oy = isOverlay ? -h * 0.22 : 0;

    ctx.save();
    ctx.translate(w / 2 + ox + evalState.x * (w / 2), h / 2 + oy + evalState.y * (h / 2));
    ctx.rotate((evalState.rotation * Math.PI) / 180);
    ctx.scale(evalState.scale, evalState.scale);
    ctx.globalAlpha = Math.max(0, Math.min(1, evalState.opacity));
    const filterStr = buildCssFilter(clip);
    if (filterStr !== "none") {
      ctx.filter = filterStr;
    }

    // Mask clipping
    if (clip.transform.mask === "circle") {
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(dw, dh) * 0.44, 0, Math.PI * 2);
      ctx.clip();
    } else if (clip.transform.mask === "rect" || isOverlay) {
      ctx.beginPath();
      ctx.roundRect(-dw / 2, -dh / 2, dw, dh, isOverlay ? 12 : 24);
      ctx.clip();
    }

    const mediaEl = clip.assetId ? opts.mediaCache?.get(clip.assetId) : undefined;
    if (mediaEl instanceof HTMLVideoElement && mediaEl.readyState >= 2) {
      ctx.drawImage(mediaEl, -dw / 2, -dh / 2, dw, dh);
    } else if (mediaEl instanceof HTMLImageElement && mediaEl.complete) {
      ctx.drawImage(mediaEl, -dw / 2, -dh / 2, dw, dh);
    } else {
      drawProceduralScene(ctx, dw, dh, clip, asset, evalState.sourceTime, opts.timeSec);
    }

    ctx.restore();

    if (isOverlay) {
      ctx.save();
      ctx.strokeStyle = "#E5A428";
      ctx.lineWidth = 2;
      ctx.strokeRect(
        w / 2 + ox + evalState.x * (w / 2) - (dw * evalState.scale) / 2,
        h / 2 + oy + evalState.y * (h / 2) - (dh * evalState.scale) / 2,
        dw * evalState.scale,
        dh * evalState.scale,
      );
      ctx.restore();
    }

    // Selected clip bounding box indicator
    if (opts.selectedClipId === clip.id) {
      ctx.save();
      ctx.strokeStyle = "#E5A428";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(
        w / 2 + ox + evalState.x * (w / 2) - (dw * evalState.scale) / 2 + 2,
        h / 2 + oy + evalState.y * (h / 2) - (dh * evalState.scale) / 2 + 2,
        dw * evalState.scale - 4,
        dh * evalState.scale - 4,
      );
      ctx.restore();
    }
  }

  // Broadcast safe-zone guide overlay
  if (opts.showSafeZone) {
    ctx.save();
    ctx.strokeStyle = "rgba(242,240,234,0.45)";
    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 1;
    ctx.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9);
    ctx.strokeStyle = "rgba(229,164,40,0.6)";
    ctx.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8);
    ctx.restore();
  }

  ctx.restore();
}

export async function renderSequenceToVideo(
  project: TakebayProject,
  options?: { sequenceId?: string; onProgress?: (pct: number) => void; width?: number; height?: number; fps?: number },
): Promise<{ blob: Blob; mime: string; duration: number }> {
  const seq = getActiveSequence(project, options?.sequenceId);
  const w = options?.width ?? Math.min(1280, seq.width);
  const h = options?.height ?? Math.round((w * seq.height) / seq.width);
  const fps = options?.fps ?? 30;
  const duration = Math.min(30, getSequenceDuration(seq));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  const canvasStream = canvas.captureStream(fps);
  const audioClip = seq.clips.find(
    (c) =>
      c.kind === "audio" &&
      !c.audio.muted &&
      typeof c.src === "string" &&
      c.src.startsWith("synth://"),
  );

  let audioCtx: AudioContext | null = null;
  let audioSrc: AudioBufferSourceNode | null = null;
  let stream: MediaStream = canvasStream;

  const AC =
    typeof window !== "undefined"
      ? window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;

  if (audioClip?.src && AC) {
    try {
      audioCtx = new AC();
      const trackId = audioClip.src.slice("synth://".length);
      const pcm = synthesizeTrackPcm(trackId, audioCtx.sampleRate);
      const buffer = audioCtx.createBuffer(2, pcm.left.length, audioCtx.sampleRate);
      buffer.copyToChannel(pcm.left as Float32Array<ArrayBuffer>, 0);
      buffer.copyToChannel(pcm.right as Float32Array<ArrayBuffer>, 1);

      audioSrc = audioCtx.createBufferSource();
      audioSrc.buffer = buffer;
      audioSrc.loop = true;

      const gain = audioCtx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, audioClip.audio.volume));

      const dest = audioCtx.createMediaStreamDestination();
      audioSrc.connect(gain);
      gain.connect(dest);

      stream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);
    } catch {
      if (audioCtx) {
        void audioCtx.close();
        audioCtx = null;
      }
      audioSrc = null;
      stream = canvasStream;
    }
  }

  const hasAudio = stream.getAudioTracks().length > 0;
  const mime = hasAudio && MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
    ? "video/webm;codecs=vp9,opus"
    : hasAudio && MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
      ? "video/webm;codecs=vp8,opus"
      : MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
          ? "video/webm;codecs=vp8"
          : "video/webm";

  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_500_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
    recorder.onerror = () => reject(new Error("MediaRecorder failed"));
  });

  try {
    recorder.start();
    if (audioSrc) {
      audioSrc.start();
    }
    const totalFrames = Math.ceil(duration * fps);
    const stepMs = 1000 / fps;
    const frameDelayMs = hasAudio ? stepMs : stepMs * 0.35;

    for (let i = 0; i <= totalFrames; i++) {
      const t = i / fps;
      renderSequenceFrame(ctx, w, h, { project, sequence: seq, timeSec: t });
      if (options?.onProgress && i % 4 === 0) {
        options.onProgress(Math.round((i / totalFrames) * 100));
      }
      await new Promise((r) => setTimeout(r, frameDelayMs));
    }

    recorder.stop();
    const blob = await done;
    options?.onProgress?.(100);
    return { blob, mime, duration };
  } finally {
    if (audioSrc) {
      try {
        audioSrc.stop();
      } catch {
        // already stopped
      }
    }
    if (audioCtx) {
      void audioCtx.close();
    }
  }
}
