import { MediaAsset } from "../engine/types";

const WORKER_ORIGIN =
  process.env.NEXT_PUBLIC_WORKER_ORIGIN || "https://takebay-edge.atlasquant-edge.workers.dev";

export function resolvePlayableMediaUrl(src: string): string {
  if (!src) return "";
  if (src.startsWith("blob:") || src.startsWith("data:") || src.startsWith("/")) {
    return src;
  }
  if (src.startsWith(WORKER_ORIGIN)) return src;
  if (/^https?:\/\//i.test(src)) {
    return `${WORKER_ORIGIN}/api/media-proxy?url=${encodeURIComponent(src)}`;
  }
  return src;
}

const hydratingIds = new Set<string>();

export async function extractVideoThumbnails(
  src: string,
  duration: number,
  ecoMode: boolean,
): Promise<string[]> {
  if (typeof document === "undefined") return [];
  const count = ecoMode ? 3 : 4;
  const tw = ecoMode ? 72 : 96;
  const th = ecoMode ? 40 : 54;
  const safeDur = Math.max(0.8, duration || 4);

  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";

    const thumbs: string[] = [];
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        video.src = "";
        video.load();
      } catch {
        // ignore
      }
      resolve(thumbs);
    };

    const timeout = window.setTimeout(finish, 10_000);
    const canvas = document.createElement("canvas");
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      window.clearTimeout(timeout);
      finish();
      return;
    }

    const targets = Array.from({ length: count }, (_, i) =>
      Math.min(safeDur - 0.1, Math.max(0.05, ((i + 0.35) / count) * safeDur)),
    );
    let idx = 0;

    const seekNext = () => {
      if (idx >= targets.length) {
        window.clearTimeout(timeout);
        finish();
        return;
      }
      try {
        video.currentTime = targets[idx];
      } catch {
        window.clearTimeout(timeout);
        finish();
      }
    };

    video.onseeked = () => {
      try {
        const vw = video.videoWidth || tw;
        const vh = video.videoHeight || th;
        const scale = Math.max(tw / vw, th / vh);
        const sw = tw / scale;
        const sh = th / scale;
        const sx = (vw - sw) / 2;
        const sy = (vh - sh) / 2;
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, tw, th);
        thumbs.push(canvas.toDataURL("image/jpeg", 0.58));
      } catch {
        // tainted canvas or decode error
      }
      idx += 1;
      seekNext();
    };

    video.onerror = () => {
      window.clearTimeout(timeout);
      finish();
    };

    video.onloadedmetadata = () => {
      seekNext();
    };

    video.src = resolvePlayableMediaUrl(src);
  });
}

export function ensureVideoElement(
  asset: MediaAsset,
  mediaCache: Map<string, HTMLVideoElement | HTMLImageElement>,
  thumbCache: Map<string, string[]>,
  ecoMode: boolean,
  onReady: () => void,
  extractThumbs = true,
): void {
  if (typeof document === "undefined" || asset.kind !== "video") return;
  if (!asset.src || asset.src.startsWith("procedural://")) return;

  const existing = mediaCache.get(asset.id);
  const playable = resolvePlayableMediaUrl(asset.src);

  if (existing instanceof HTMLVideoElement) {
    if (existing.dataset.rawSrc === asset.src) {
      if (extractThumbs && !thumbCache.has(asset.id) && !hydratingIds.has(`th_${asset.id}`)) {
        hydratingIds.add(`th_${asset.id}`);
        void extractVideoThumbnails(asset.src, existing.duration || asset.duration, ecoMode).then((frames) => {
          hydratingIds.delete(`th_${asset.id}`);
          if (frames.length) {
            thumbCache.set(asset.id, frames);
            onReady();
          }
        });
      }
      return;
    }
  }

  if (hydratingIds.has(asset.id)) return;
  hydratingIds.add(asset.id);

  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.playsInline = true;
  video.muted = true;
  video.preload = "auto";
  video.dataset.rawSrc = asset.src;

  video.onloadeddata = () => {
    hydratingIds.delete(asset.id);
    onReady();
    if (extractThumbs && !thumbCache.has(asset.id) && !hydratingIds.has(`th_${asset.id}`)) {
      hydratingIds.add(`th_${asset.id}`);
      void extractVideoThumbnails(asset.src, video.duration || asset.duration, ecoMode).then((frames) => {
        hydratingIds.delete(`th_${asset.id}`);
        if (frames.length) {
          thumbCache.set(asset.id, frames);
          onReady();
        }
      });
    }
  };

  video.onerror = () => {
    hydratingIds.delete(asset.id);
  };

  mediaCache.set(asset.id, video);
  video.src = playable;
}
