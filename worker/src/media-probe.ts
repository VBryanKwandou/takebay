import type { ProbedMediaResult } from "../../src/lib/engine/mcp-core";

const MAX_PROXY_BYTES = 262_144_000; // 250 MB

export function validateExternalMediaUrl(rawUrl: string): { url?: URL; error?: string; status?: number } {
  if (!rawUrl || rawUrl.length > 2048) {
    return { error: "Invalid or oversized URL", status: 400 };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { error: "Malformed URL", status: 400 };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { error: "Only http and https URLs are permitted", status: 403 };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "::1" ||
    host === "::" ||
    host.includes(":")
  ) {
    return { error: "Private or loopback host blocked", status: 403 };
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    ) {
      return { error: "Private or reserved IPv4 range blocked", status: 403 };
    }
  }

  return { url: parsed };
}

function readUint32BE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) >>> 0) +
    (buf[offset + 1] << 16) +
    (buf[offset + 2] << 8) +
    buf[offset + 3]
  );
}

function readUint64BE(buf: Uint8Array, offset: number): number {
  const high = readUint32BE(buf, offset);
  const low = readUint32BE(buf, offset + 4);
  return high * 4294967296 + low;
}

function readBoxType(buf: Uint8Array, offset: number): string {
  return String.fromCharCode(buf[offset], buf[offset + 1], buf[offset + 2], buf[offset + 3]);
}

function parseMp4HeaderInfo(buf: Uint8Array): { duration?: number; width?: number; height?: number; hasAudio?: boolean } {
  let duration: number | undefined;
  let width: number | undefined;
  let height: number | undefined;
  let hasAudio = false;

  const scan = (start: number, end: number, depth: number) => {
    if (depth > 5) return;
    let pos = start;
    while (pos + 8 <= end) {
      let size = readUint32BE(buf, pos);
      const type = readBoxType(buf, pos + 4);
      let headerSize = 8;
      if (size === 1) {
        if (pos + 16 > end) break;
        size = readUint64BE(buf, pos + 8);
        headerSize = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < headerSize || pos + size > end + 16) break;
      const bodyStart = pos + headerSize;
      const bodyEnd = Math.min(end, pos + size);

      if (type === "moov" || type === "trak" || type === "mdia" || type === "minf" || type === "stbl") {
        scan(bodyStart, bodyEnd, depth + 1);
      } else if (type === "mvhd" && bodyStart + 20 <= bodyEnd) {
        const version = buf[bodyStart];
        if (version === 0 && bodyStart + 20 <= bodyEnd) {
          const timescale = readUint32BE(buf, bodyStart + 12);
          const dur = readUint32BE(buf, bodyStart + 16);
          if (timescale > 0 && dur > 0) duration = Number((dur / timescale).toFixed(2));
        } else if (version === 1 && bodyStart + 32 <= bodyEnd) {
          const timescale = readUint32BE(buf, bodyStart + 20);
          const dur = readUint64BE(buf, bodyStart + 24);
          if (timescale > 0 && dur > 0) duration = Number((dur / timescale).toFixed(2));
        }
      } else if (type === "tkhd" && bodyStart + 84 <= bodyEnd) {
        const version = buf[bodyStart];
        const wOff = version === 1 ? bodyStart + 88 : bodyStart + 76;
        if (wOff + 8 <= bodyEnd) {
          const w = readUint32BE(buf, wOff) / 65536;
          const h = readUint32BE(buf, wOff + 4) / 65536;
          if (w >= 64 && h >= 64 && w <= 8192 && h <= 8192) {
            if (!width || w * h > (width ?? 0) * (height ?? 0)) {
              width = Math.round(w);
              height = Math.round(h);
            }
          }
        }
      } else if (type === "hdlr" && bodyStart + 12 <= bodyEnd) {
        const handler = readBoxType(buf, bodyStart + 8);
        if (handler === "soun") hasAudio = true;
      }

      pos += size;
    }
  };

  scan(0, buf.length, 0);
  return { duration, width, height, hasAudio };
}

function isVideoPageHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h.includes("youtube.com") ||
    h === "youtu.be" ||
    h.includes("tiktok.com") ||
    h.includes("vimeo.com") ||
    h.includes("instagram.com") ||
    h.includes("x.com") ||
    h.includes("twitter.com")
  );
}

export async function probeRemoteMediaUrl(rawUrl: string): Promise<ProbedMediaResult> {
  const check = validateExternalMediaUrl(rawUrl);
  if (!check.url) {
    return { ok: false, url: rawUrl, error: check.error };
  }
  const url = check.url;
  const proxyBase = "https://takebay-edge.atlasquant-edge.workers.dev/api/media-proxy";
  const proxyUrl = `${proxyBase}?url=${encodeURIComponent(url.toString())}`;
  const pathName = url.pathname.split("/").filter(Boolean).pop() || "video.mp4";

  // Check HEAD first
  let mime = "";
  let sizeBytes: number | undefined;
  let acceptRanges = false;

  try {
    const head = await fetch(url.toString(), { method: "HEAD", redirect: "follow" });
    const finalCheck = validateExternalMediaUrl(head.url || url.toString());
    if (!finalCheck.url) {
      return { ok: false, url: rawUrl, error: finalCheck.error };
    }
    if (head.ok) {
      mime = (head.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const cl = Number(head.headers.get("content-length") || 0);
      if (Number.isFinite(cl) && cl > 0) sizeBytes = cl;
      acceptRanges = (head.headers.get("accept-ranges") || "").toLowerCase().includes("bytes");
    }
  } catch {
    // Fall through to GET Range probe
  }

  // Known video page host -> return oEmbed metadata + local yt-dlp/ffmpeg instruction
  if (isVideoPageHost(url.hostname) || mime === "text/html") {
    let oembedTitle: string | undefined;
    let oembedAuthor: string | undefined;
    try {
      const oembedEndpoint = url.hostname.includes("youtube") || url.hostname === "youtu.be"
        ? `https://www.youtube.com/oembed?url=${encodeURIComponent(url.toString())}&format=json`
        : url.hostname.includes("vimeo")
          ? `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url.toString())}`
          : null;
      if (oembedEndpoint) {
        const oe = await fetch(oembedEndpoint);
        if (oe.ok) {
          const oj = (await oe.json()) as { title?: string; author_name?: string };
          oembedTitle = oj.title;
          oembedAuthor = oj.author_name;
        }
      }
    } catch {
      // ignore oEmbed failure
    }
    return {
      ok: false,
      url: url.toString(),
      name: oembedTitle || pathName,
      mime: mime || "text/html",
      isDirectMedia: false,
      requiresLocalBridge: true,
      oembedTitle,
      oembedAuthor,
      suggestedCommand: `yt-dlp -f "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b" --merge-output-format mp4 -o input.mp4 "${url.toString()}"`,
      error: "Page URL detected. Use local FFmpeg/yt-dlp MCP bridge (packages/mcp-bridge/takebay-mcp.mjs) to download and auto-edit.",
    };
  }

  // Range probe first 64KB (and last 64KB if needed) to parse real MP4 dimensions & duration
  let parsed: { duration?: number; width?: number; height?: number; hasAudio?: boolean } = {};
  try {
    const r0 = await fetch(url.toString(), {
      method: "GET",
      headers: { Range: "bytes=0-65535" },
      redirect: "follow",
    });
    const finalCheck = validateExternalMediaUrl(r0.url || url.toString());
    if (!finalCheck.url) {
      return { ok: false, url: rawUrl, error: finalCheck.error };
    }
    const rMime = (r0.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (rMime) mime = rMime;
    const cr = r0.headers.get("content-range") || "";
    const totalMatch = cr.match(/\/(\d+)$/);
    if (totalMatch) sizeBytes = Number(totalMatch[1]);
    else if (!sizeBytes) {
      const cl = Number(r0.headers.get("content-length") || 0);
      if (cl > 0) sizeBytes = cl;
    }
    if (r0.status === 206) acceptRanges = true;

    if (rMime === "text/html") {
      return {
        ok: false,
        url: url.toString(),
        mime: rMime,
        isDirectMedia: false,
        requiresLocalBridge: true,
        suggestedCommand: `yt-dlp -f "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b" --merge-output-format mp4 -o input.mp4 "${url.toString()}"`,
        error: "HTML page returned instead of a direct video file.",
      };
    }

    const headBytes = new Uint8Array(await r0.arrayBuffer());
    parsed = parseMp4HeaderInfo(headBytes);

    if ((!parsed.duration || !parsed.width) && acceptRanges && sizeBytes && sizeBytes > 65536 && sizeBytes <= MAX_PROXY_BYTES) {
      const tailStart = Math.max(0, sizeBytes - 65536);
      const r1 = await fetch(url.toString(), {
        method: "GET",
        headers: { Range: `bytes=${tailStart}-${sizeBytes - 1}` },
        redirect: "follow",
      });
      if (r1.ok) {
        const tailBytes = new Uint8Array(await r1.arrayBuffer());
        const tailParsed = parseMp4HeaderInfo(tailBytes);
        parsed = {
          duration: parsed.duration ?? tailParsed.duration,
          width: parsed.width ?? tailParsed.width,
          height: parsed.height ?? tailParsed.height,
          hasAudio: parsed.hasAudio || tailParsed.hasAudio,
        };
      }
    }
  } catch (err) {
    if (!mime) {
      return { ok: false, url: rawUrl, error: err instanceof Error ? err.message : "Failed to fetch media header" };
    }
  }

  if (sizeBytes && sizeBytes > MAX_PROXY_BYTES) {
    return {
      ok: false,
      url: url.toString(),
      sizeBytes,
      mime,
      error: "Remote file exceeds 250 MB edge proxy cap.",
    };
  }

  return {
    ok: true,
    url: url.toString(),
    proxyUrl,
    name: pathName,
    mime: mime || "video/mp4",
    sizeBytes,
    duration: parsed.duration,
    width: parsed.width,
    height: parsed.height,
    fps: 30,
    hasAudio: parsed.duration ? Boolean(parsed.hasAudio) : true,
    acceptRanges,
    isDirectMedia: true,
    requiresLocalBridge: false,
  };
}

export async function handleMediaProxy(request: Request, targetUrlParam: string): Promise<Response> {
  const check = validateExternalMediaUrl(targetUrlParam);
  if (!check.url) {
    return new Response(JSON.stringify({ error: check.error }), {
      status: check.status ?? 400,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
    });
  }

  const upstreamHeaders = new Headers();
  const range = request.headers.get("range");
  if (range) upstreamHeaders.set("Range", range);

  let upstream: Response;
  try {
    upstream = await fetch(check.url.toString(), {
      method: request.method === "HEAD" ? "HEAD" : "GET",
      headers: upstreamHeaders,
      redirect: "follow",
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Upstream fetch failed" }),
      { status: 502, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } },
    );
  }

  const finalCheck = validateExternalMediaUrl(upstream.url || check.url.toString());
  if (!finalCheck.url) {
    return new Response(JSON.stringify({ error: "Redirect to blocked host denied" }), {
      status: 403,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
    });
  }

  const mime = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const allowed =
    mime.startsWith("video/") ||
    mime.startsWith("audio/") ||
    mime.startsWith("image/") ||
    mime === "application/octet-stream" ||
    mime === "binary/octet-stream";

  if (!allowed) {
    return new Response(JSON.stringify({ error: `Unsupported media content-type: ${mime || "unknown"}` }), {
      status: 415,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
    });
  }

  const cl = Number(upstream.headers.get("content-length") || 0);
  if (cl > MAX_PROXY_BYTES) {
    return new Response(JSON.stringify({ error: "Media exceeds 250 MB limit" }), {
      status: 413,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
    });
  }

  const outHeaders = new Headers();
  outHeaders.set("Content-Type", mime || "video/mp4");
  outHeaders.set("Access-Control-Allow-Origin", "*");
  outHeaders.set("Access-Control-Expose-Headers", "Accept-Ranges, Content-Range, Content-Length, Content-Type");
  outHeaders.set("Cross-Origin-Resource-Policy", "cross-origin");
  outHeaders.set("X-Takebay-Compute", "cloudflare-worker-proxy");
  outHeaders.set("Cache-Control", "public, max-age=3600");

  for (const h of ["accept-ranges", "content-range", "content-length"]) {
    const val = upstream.headers.get(h);
    if (val) outHeaders.set(h, val);
  }

  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers: outHeaders,
  });
}
