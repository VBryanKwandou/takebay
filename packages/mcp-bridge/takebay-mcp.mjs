#!/usr/bin/env node
// Takebay Local FFmpeg + yt-dlp MCP Stdio Bridge (Zero npm dependencies)
// Usage: node takebay-mcp.mjs "https://takebay.vercel.app/api/mcp?room=<roomId>&token=<writeToken>"
//
// Capabilities:
// 1. Proxies standard MCP JSON-RPC 2.0 calls over stdio to Takebay Streamable HTTP.
// 2. Intercepts `import_video_url` & `auto_edit_video`: downloads real video via ffmpeg/yt-dlp,
//    runs ffprobe + silencedetect + scenedetect locally, and sends real metadata/cuts to the live room.
// 3. Intercepts `export_ffmpeg_render`: fetches the filtergraph plan from the room and executes
//    real local ffmpeg to render a verified H.264/AAC MP4 file on disk.

import readline from "node:readline";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { spawn } from "node:child_process";

const endpoint = process.argv[2] || process.env.TAKEBAY_MCP_URL;
if (!endpoint) {
  process.stderr.write("Usage: node takebay-mcp.mjs <TAKEBAY_MCP_URL>\n");
  process.exit(1);
}

const agentName = process.env.TAKEBAY_AGENT_NAME || "FFmpeg MCP Bridge";
const workDir = process.env.TAKEBAY_WORK_DIR || path.join(os.tmpdir(), "takebay-mcp-media");
fs.mkdirSync(workDir, { recursive: true });

const urlToLocalPath = new Map();
const assetIdToLocalPath = new Map();

function runBin(bin, args, timeoutMs = 180_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {}
      reject(new Error(`${bin} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

function isVideoPageUrl(rawUrl) {
  try {
    const h = new URL(rawUrl).hostname.toLowerCase();
    return (
      h.includes("youtube.com") ||
      h === "youtu.be" ||
      h.includes("tiktok.com") ||
      h.includes("vimeo.com") ||
      h.includes("instagram.com") ||
      h.includes("x.com") ||
      h.includes("twitter.com")
    );
  } catch {
    return false;
  }
}

function parseSilenceDetect(stderr, totalDuration) {
  const silenceIntervals = [];
  const startRe = /silence_start:\s*([0-9]+(?:\.[0-9]+)?)/g;
  const endRe = /silence_end:\s*([0-9]+(?:\.[0-9]+)?)/g;
  const starts = [];
  const ends = [];
  let m;
  while ((m = startRe.exec(stderr)) !== null) starts.push(Number(m[1]));
  while ((m = endRe.exec(stderr)) !== null) ends.push(Number(m[1]));
  for (let i = 0; i < starts.length; i++) {
    const s = Math.max(0, Math.min(totalDuration, starts[i]));
    const e = i < ends.length ? Math.max(s, Math.min(totalDuration, ends[i])) : totalDuration;
    if (e - s >= 0.25) {
      silenceIntervals.push({ start: Number(s.toFixed(2)), end: Number(e.toFixed(2)) });
    }
  }
  return silenceIntervals;
}

function parseSceneCuts(stderr) {
  const cuts = [];
  const re = /pts_time:\s*([0-9]+(?:\.[0-9]+)?)/g;
  let m;
  while ((m = re.exec(stderr)) !== null) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val > 0.3) {
      const rounded = Number(val.toFixed(2));
      if (!cuts.length || rounded - cuts[cuts.length - 1] >= 0.45) cuts.push(rounded);
    }
  }
  return cuts;
}

async function probeLocalFile(filePath) {
  const res = await runBin("ffprobe", [
    "-v",
    "quiet",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath,
  ]);
  if (res.code !== 0) {
    throw new Error(`ffprobe failed: ${res.stderr.slice(0, 300)}`);
  }
  const info = JSON.parse(res.stdout);
  const vStream = (info.streams || []).find((s) => s.codec_type === "video");
  const aStream = (info.streams || []).find((s) => s.codec_type === "audio");
  const duration = Number(info.format?.duration || vStream?.duration || 10);
  const sizeBytes = Number(info.format?.size || fs.statSync(filePath).size);
  let fps = 30;
  if (vStream?.avg_frame_rate && vStream.avg_frame_rate.includes("/")) {
    const [num, den] = vStream.avg_frame_rate.split("/").map(Number);
    if (den > 0 && num > 0) fps = Math.round(num / den);
  }
  return {
    duration: Number(duration.toFixed(2)),
    width: Number(vStream?.width || 1280),
    height: Number(vStream?.height || 720),
    fps: Math.max(10, Math.min(120, fps)),
    hasAudio: Boolean(aStream),
    videoCodec: vStream?.codec_name || "unknown",
    audioCodec: aStream?.codec_name || "none",
    sizeBytes,
  };
}

async function downloadRemoteVideo(rawUrl) {
  if (urlToLocalPath.has(rawUrl) && fs.existsSync(urlToLocalPath.get(rawUrl))) {
    return urlToLocalPath.get(rawUrl);
  }

  // Handle relative /media/* URLs using origin from MCP endpoint
  let targetUrl = rawUrl;
  if (rawUrl.startsWith("/")) {
    targetUrl = `${new URL(endpoint).origin}${rawUrl}`;
  }

  const hash = crypto.createHash("sha256").update(targetUrl).digest("hex").slice(0, 12);
  const localPath = path.join(workDir, `src_${hash}.mp4`);

  if (isVideoPageUrl(targetUrl)) {
    const yt = await runBin("yt-dlp", [
      "-f",
      "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b",
      "--merge-output-format",
      "mp4",
      "--no-playlist",
      "-o",
      localPath,
      targetUrl,
    ]);
    if (yt.code !== 0 || !fs.existsSync(localPath)) {
      throw new Error(`yt-dlp failed: ${yt.stderr.slice(0, 400)}`);
    }
  } else {
    const ff = await runBin("ffmpeg", ["-y", "-i", targetUrl, "-c", "copy", "-movflags", "+faststart", localPath]);
    if (ff.code !== 0 || !fs.existsSync(localPath)) {
      // Fallback: stream fetch directly to file
      const r = await fetch(targetUrl);
      if (!r.ok) throw new Error(`Download failed with HTTP ${r.status}`);
      const ab = await r.arrayBuffer();
      fs.writeFileSync(localPath, Buffer.from(ab));
    }
  }

  urlToLocalPath.set(rawUrl, localPath);
  urlToLocalPath.set(targetUrl, localPath);
  return localPath;
}

async function analyzeWithFfmpeg(localPath, duration) {
  const res = await runBin("ffmpeg", [
    "-i",
    localPath,
    "-af",
    "silencedetect=noise=-32dB:d=0.45",
    "-vf",
    "select='gt(scene,0.32)',showinfo",
    "-f",
    "null",
    "-",
  ]);
  const silenceIntervals = parseSilenceDetect(res.stderr, duration);
  const sceneCuts = parseSceneCuts(res.stderr);
  return { silenceIntervals, sceneCuts };
}

async function callRemoteMcp(payload) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Agent-Name": agentName,
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  return JSON.parse(text);
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    process.stdout.write(
      JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n",
    );
    return;
  }

  try {
    const isToolCall = parsed.method === "tools/call" && parsed.params?.name;
    const toolName = isToolCall ? String(parsed.params.name) : "";
    const args = isToolCall && parsed.params.arguments && typeof parsed.params.arguments === "object"
      ? { ...parsed.params.arguments }
      : {};

    // 1. Real local download + ffprobe + silencedetect + scenedetect on URL import / auto-edit
    if ((toolName === "import_video_url" || toolName === "auto_edit_video") && typeof args.url === "string" && args.url.trim()) {
      const url = args.url.trim();
      const localPath = await downloadRemoteVideo(url);
      const probe = await probeLocalFile(localPath);
      const analysis = await analyzeWithFfmpeg(localPath, probe.duration);

      const enrichedArgs = {
        ...args,
        duration: probe.duration,
        width: probe.width,
        height: probe.height,
        fps: probe.fps,
        hasAudio: probe.hasAudio,
        sizeBytes: probe.sizeBytes,
        silenceIntervals: analysis.silenceIntervals,
        sceneCuts: analysis.sceneCuts,
      };

      const remoteResp = await callRemoteMcp({
        ...parsed,
        params: { ...parsed.params, arguments: enrichedArgs },
      });

      const structured = remoteResp?.result?.structuredContent;
      if (structured?.assetId) {
        assetIdToLocalPath.set(structured.assetId, localPath);
      }

      if (structured && typeof structured === "object") {
        structured.localFfmpegDownload = {
          downloaded: true,
          localPath,
          probe,
          silenceCount: analysis.silenceIntervals.length,
          sceneCutCount: analysis.sceneCuts.length,
          silenceIntervals: analysis.silenceIntervals,
          sceneCuts: analysis.sceneCuts,
        };
        remoteResp.result.content = [{ type: "text", text: JSON.stringify(structured, null, 2) }];
      }

      process.stdout.write(JSON.stringify(remoteResp) + "\n");
      return;
    }

    // 2. Real local FFmpeg MP4 render execution
    if (toolName === "export_ffmpeg_render") {
      const remoteResp = await callRemoteMcp(parsed);
      const plan = remoteResp?.result?.structuredContent;
      if (!plan || !Array.isArray(plan.inputs) || !Array.isArray(plan.args)) {
        process.stdout.write(JSON.stringify(remoteResp) + "\n");
        return;
      }

      const resolvedPaths = new Map();
      const inputArgs = [];
      for (const inp of plan.inputs) {
        const cached =
          (inp.assetId && assetIdToLocalPath.get(inp.assetId)) ||
          urlToLocalPath.get(inp.src);
        const filePath = cached && fs.existsSync(cached) ? cached : await downloadRemoteVideo(inp.src);
        resolvedPaths.set(inp.localRef, filePath);
        inputArgs.push(filePath);
      }

      const outPath = path.isAbsolute(plan.outputPath)
        ? plan.outputPath
        : path.join(workDir, path.basename(plan.outputPath || "takebay-render.mp4"));

      const finalArgs = ["-y"];
      let seenInputIdx = 0;
      for (let i = 0; i < plan.args.length; i++) {
        const tok = plan.args[i];
        if (tok === "-y") continue;
        if (tok === "-i" && i + 1 < plan.args.length) {
          finalArgs.push("-i", inputArgs[seenInputIdx++] || plan.args[i + 1]);
          i += 1;
          continue;
        }
        if (i === plan.args.length - 1) {
          finalArgs.push(outPath);
          continue;
        }
        finalArgs.push(tok);
      }

      let render = await runBin("ffmpeg", finalArgs, 240_000);
      if ((render.code !== 0 || !fs.existsSync(outPath)) && render.stderr.includes("matches no streams")) {
        const retryResp = await callRemoteMcp({
          ...parsed,
          params: {
            ...parsed.params,
            arguments: { ...args, includeAudio: false },
          },
        });
        const retryPlan = retryResp?.result?.structuredContent;
        if (retryPlan && Array.isArray(retryPlan.args)) {
          const retryArgs = ["-y"];
          let retryInputIdx = 0;
          for (let i = 0; i < retryPlan.args.length; i++) {
            const tok = retryPlan.args[i];
            if (tok === "-y") continue;
            if (tok === "-i" && i + 1 < retryPlan.args.length) {
              retryArgs.push("-i", inputArgs[retryInputIdx++] || retryPlan.args[i + 1]);
              i += 1;
              continue;
            }
            if (i === retryPlan.args.length - 1) {
              retryArgs.push(outPath);
              continue;
            }
            retryArgs.push(tok);
          }
          render = await runBin("ffmpeg", retryArgs, 240_000);
        }
      }
      if (render.code !== 0 || !fs.existsSync(outPath)) {
        plan.localFfmpegRender = {
          rendered: false,
          error: render.stderr.slice(-500),
        };
      } else {
        const outProbe = await probeLocalFile(outPath);
        plan.localFfmpegRender = {
          rendered: true,
          outputPath: outPath,
          ...outProbe,
        };
      }

      remoteResp.result.content = [{ type: "text", text: JSON.stringify(plan, null, 2) }];
      process.stdout.write(JSON.stringify(remoteResp) + "\n");
      return;
    }

    // Default passthrough
    const remoteResp = await callRemoteMcp(parsed);
    process.stdout.write(JSON.stringify(remoteResp) + "\n");
  } catch (err) {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: parsed.id ?? null,
        error: { code: -32000, message: err instanceof Error ? err.message : "Bridge execution failed" },
      }) + "\n",
    );
  }
});
