// Studio-first English 1080p walkthrough generator + headless Chrome E2E verification.
// Uses Node 24 native WebSocket + Chrome DevTools Protocol (zero extra deps).

import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { synthesizeTrackPcm, pcmToWavBuffer } from "../src/lib/engine/music.ts";

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];
const CHROME = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!CHROME) throw new Error("Chrome or Edge executable not found");

const PORT = 3411;
const CDP_PORT = 9333;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const TMP_DIR = path.join(process.cwd(), "tmp", "verify");
const MEDIA_DIR = path.join(process.cwd(), "public", "media");

rmSync(TMP_DIR, { recursive: true, force: true });
mkdirSync(TMP_DIR, { recursive: true });
mkdirSync(MEDIA_DIR, { recursive: true });

async function waitForHttp(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = () => resolve();
      this.ws.onerror = (e) => reject(e);
    });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
        const txt = msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ");
        this.consoleErrors.push(txt);
      } else if (msg.method === "Runtime.exceptionThrown") {
        const d = msg.params.exceptionDetails;
        this.pageErrors.push(`${d?.text || "exception"}: ${d?.exception?.description || ""}`.trim());
      }
    };
  }
  async send(method, params = {}) {
    await this.ready;
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async goto(url, waitMs = 1500) {
    await this.send("Page.navigate", { url });
    await new Promise((r) => setTimeout(r, waitMs));
  }
  async eval(expression) {
    const res = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    return res?.result?.value;
  }
  async setViewport(width, height) {
    await this.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width < 600,
    });
    await new Promise((r) => setTimeout(r, 350));
  }
  async screenshot(filePath, format = "png") {
    const res = await this.send("Page.captureScreenshot", { format, quality: format === "jpeg" ? 90 : undefined });
    writeFileSync(filePath, Buffer.from(res.data, "base64"));
  }
  close() {
    this.ws.close();
  }
}

async function main() {
  const nextProc = spawn(
    process.execPath,
    [path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next"), "start", "-p", String(PORT)],
    { cwd: process.cwd(), stdio: "pipe" },
  );
  const chromeProfile = path.join(TMP_DIR, "profile");
  mkdirSync(chromeProfile, { recursive: true });
  const chromeProc = spawn(
    CHROME,
    [
      "--headless=new",
      `--remote-debugging-port=${CDP_PORT}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu-sandbox",
      `--user-data-dir=${chromeProfile}`,
      "about:blank",
    ],
    { stdio: "pipe" },
  );

  try {
    await waitForHttp(`${BASE_URL}/api/locale`, 35000);
    await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`, 20000);

    const targetRes = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: "PUT" });
    const target = await targetRes.json();
    const cdp = new CdpClient(target.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    // Force English default locale for the recorded walkthrough video & OG image
    await cdp.goto(`${BASE_URL}/`, 800);
    await cdp.eval(`localStorage.setItem('takebay_lang', 'en')`);

    const roomRes = await fetch(`${BASE_URL}/api/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "starter", name: "Launch Walkthrough" }),
    });
    const room = await roomRes.json();
    if (!room.roomId || !room.writeToken) throw new Error("Failed to create room");

    // 1. Capture crisp 1920x1080 Studio-first frame (16:9 Rough Cut) -> ALSO used as walkthrough-poster.jpg!
    await cdp.setViewport(1920, 1080);
    await cdp.goto(`${BASE_URL}/studio/${room.roomId}#token=${room.writeToken}`, 1800);
    const shotStudio16x9 = path.join(TMP_DIR, "01_studio_16x9.png");
    await cdp.screenshot(shotStudio16x9, "png");
    await cdp.screenshot(path.join(MEDIA_DIR, "walkthrough-poster.jpg"), "jpeg");

    // 2. Drive real live MCP edits pushing via SSE into the open Studio tab (NO reload!)
    const callMcp = async (id, name, args) => {
      await fetch(room.mcpUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Agent-Name": "Antigravity" },
        body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }),
      });
    };
    await callMcp(1, "generate_shorts", { count: 16, aspectRatio: "9:16", captionLook: "bold-pop" });
    const proj = await (await fetch(`${BASE_URL}/api/rooms/${room.roomId}`)).json();
    const topShort = proj.project.shorts[0];
    await callMcp(2, "open_short_sequence", { candidateId: topShort.id });
    await callMcp(3, "move_agent_cursor", { label: "Antigravity", role: "external", timeSec: 2.8, trackId: "tr_v1", statusText: "Reframed 9:16" });
    await new Promise((r) => setTimeout(r, 1500));
    const shotStudio9x16 = path.join(TMP_DIR, "02_studio_9x16.png");
    await cdp.screenshot(shotStudio9x16, "png");

    // 3. Capture English AI Clipper, MCP Playground, and Interactive Workbench
    await cdp.goto(`${BASE_URL}/clipper`, 1400);
    const shotClipper = path.join(TMP_DIR, "03_clipper.png");
    await cdp.screenshot(shotClipper, "png");

    await cdp.goto(`${BASE_URL}/mcp`, 1400);
    const shotMcp = path.join(TMP_DIR, "04_mcp.png");
    await cdp.screenshot(shotMcp, "png");

    await cdp.goto(`${BASE_URL}/`, 1600);
    await cdp.screenshot(path.join(process.cwd(), "public", "og.png"), "png");
    await cdp.eval("window.scrollTo(0, 1850)");
    await new Promise((r) => setTimeout(r, 700));
    const shotWorkbench = path.join(TMP_DIR, "05_workbench.png");
    await cdp.screenshot(shotWorkbench, "png");

    // 4. Generate 15s CC0 synth WAV soundtrack and encode crisp 1080p MP4 (Studio-first!)
    const pcm = synthesizeTrackPcm("slate-pulse", 44100);
    const wavBuf = pcmToWavBuffer(pcm.left, pcm.right, 44100);
    const wavPath = path.join(TMP_DIR, "score.wav");
    writeFileSync(wavPath, Buffer.from(wavBuf));

    const outMp4 = path.join(MEDIA_DIR, "walkthrough.mp4");
    const inputs = [
      "-loop", "1", "-t", "3.6", "-i", shotStudio16x9,
      "-loop", "1", "-t", "3.6", "-i", shotStudio9x16,
      "-loop", "1", "-t", "3.0", "-i", shotClipper,
      "-loop", "1", "-t", "3.0", "-i", shotMcp,
      "-loop", "1", "-t", "3.2", "-i", shotWorkbench,
      "-i", wavPath,
    ];
    const filterComplex = [
      "[0:v][1:v]xfade=transition=fade:duration=0.45:offset=3.15[v01]",
      "[v01][2:v]xfade=transition=fade:duration=0.45:offset=6.30[v02]",
      "[v02][3:v]xfade=transition=fade:duration=0.45:offset=8.85[v03]",
      "[v03][4:v]xfade=transition=fade:duration=0.45:offset=11.40,format=yuv420p[vout]",
    ].join(";");

    execFileSync(
      "ffmpeg",
      [
        "-y",
        ...inputs,
        "-filter_complex", filterComplex,
        "-map", "[vout]",
        "-map", "5:a",
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "20",
        "-c:a", "aac",
        "-b:a", "128k",
        "-shortest",
        "-movflags", "+faststart",
        outMp4,
      ],
      { stdio: "inherit" },
    );

    console.log("Generated Studio-first English walkthrough.mp4, walkthrough-poster.jpg, and og.png");
    console.log(`Console errors: ${cdp.consoleErrors.length}, Page errors: ${cdp.pageErrors.length}`);
    if (cdp.consoleErrors.length) console.log("CONSOLE:", cdp.consoleErrors);
    if (cdp.pageErrors.length) console.log("PAGEERR:", cdp.pageErrors);

    cdp.close();
  } finally {
    chromeProc.kill();
    nextProc.kill();
    setTimeout(() => process.exit(0), 250);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
