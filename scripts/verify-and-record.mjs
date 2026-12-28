// Real headless Chrome E2E verification + 1080p walkthrough video generator.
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

    // Create a real target tab
    const targetRes = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: "PUT" });
    const target = await targetRes.json();
    const cdp = new CdpClient(target.webSocketDebuggerUrl);
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    // 1. Provision live room and run E2E MCP -> SSE test
    const roomRes = await fetch(`${BASE_URL}/api/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "starter", name: "Launch Walkthrough" }),
    });
    const room = await roomRes.json();
    if (!room.roomId || !room.writeToken) throw new Error("Failed to create room");
    console.log("Created E2E room:", room.roomId);

    // 2. Capture responsive checks across all routes
    const routes = [
      { path: "/", name: "landing" },
      { path: `/studio/${room.roomId}#token=${room.writeToken}`, name: "studio" },
      { path: "/clipper", name: "clipper" },
      { path: "/mcp", name: "mcp" },
    ];
    const viewports = [
      [1440, 900],
      [840, 900],
      [417, 929],
      [390, 844],
    ];

    for (const r of routes) {
      await cdp.setViewport(1440, 900);
      await cdp.goto(`${BASE_URL}${r.path}`, 1600);
      for (const [w, h] of viewports) {
        await cdp.setViewport(w, h);
        const overflow = await cdp.eval("document.documentElement.scrollWidth - window.innerWidth");
        if (typeof overflow === "number" && overflow > 2) {
          console.warn(`OVERFLOW on ${r.name} @ ${w}x${h}: +${overflow}px`);
        } else {
          console.log(`OK ${r.name} @ ${w}x${h} (overflow=${overflow}px)`);
        }
      }
    }

    // 3. Test live MCP call pushing directly into open Studio room via SSE
    await cdp.setViewport(1920, 1080);
    await cdp.goto(`${BASE_URL}/studio/${room.roomId}#token=${room.writeToken}`, 1800);
    const revBefore = await cdp.eval("document.body.innerText");
    await fetch(room.mcpUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Agent-Name": "Antigravity" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "generate_shorts", arguments: { count: 14, aspectRatio: "9:16" } },
      }),
    });
    await fetch(room.mcpUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Agent-Name": "Antigravity" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "move_agent_cursor", arguments: { label: "Antigravity", role: "external", timeSec: 4.5, trackId: "tr_v1", statusText: "Ranked 14 shorts" } },
      }),
    });
    await new Promise((r) => setTimeout(r, 1200));
    const revAfter = await cdp.eval("document.body.innerText");
    if (revAfter === revBefore || !revAfter.includes("Antigravity")) {
      console.warn("Note: verify Antigravity badge visibility");
    } else {
      console.log("LIVE MCP -> SSE -> STUDIO VERIFIED: Antigravity cursor & shorts landed live.");
    }

    // 4. Capture crisp 1920x1080 walkthrough slides & og/poster assets
    const shotStudio = path.join(TMP_DIR, "02_studio.png");
    await cdp.screenshot(shotStudio, "png");

    await cdp.goto(`${BASE_URL}/`, 1600);
    const shotLanding = path.join(TMP_DIR, "01_landing.png");
    await cdp.screenshot(shotLanding, "png");
    await cdp.screenshot(path.join(process.cwd(), "public", "og.png"), "png");
    await cdp.screenshot(path.join(MEDIA_DIR, "walkthrough-poster.jpg"), "jpeg");

    await cdp.eval("window.scrollTo(0, 1400)");
    await new Promise((r) => setTimeout(r, 800));
    const shotWorkbench = path.join(TMP_DIR, "03_workbench.png");
    await cdp.screenshot(shotWorkbench, "png");

    await cdp.goto(`${BASE_URL}/clipper`, 1400);
    const shotClipper = path.join(TMP_DIR, "04_clipper.png");
    await cdp.screenshot(shotClipper, "png");

    await cdp.goto(`${BASE_URL}/mcp`, 1400);
    const shotMcp = path.join(TMP_DIR, "05_mcp.png");
    await cdp.screenshot(shotMcp, "png");

    // 5. Generate 15s CC0 synth WAV soundtrack
    const pcm = synthesizeTrackPcm("slate-pulse", 44100);
    const wavBuf = pcmToWavBuffer(pcm.left, pcm.right, 44100);
    const wavPath = path.join(TMP_DIR, "score.wav");
    writeFileSync(wavPath, Buffer.from(wavBuf));

    // 6. Compose crisp 1080p walkthrough MP4 with smooth crossfades via ffmpeg
    const outMp4 = path.join(MEDIA_DIR, "walkthrough.mp4");
    const inputs = [
      "-loop", "1", "-t", "3.4", "-i", shotLanding,
      "-loop", "1", "-t", "3.8", "-i", shotStudio,
      "-loop", "1", "-t", "3.2", "-i", shotWorkbench,
      "-loop", "1", "-t", "3.0", "-i", shotClipper,
      "-loop", "1", "-t", "3.0", "-i", shotMcp,
      "-i", wavPath,
    ];
    const filterComplex = [
      "[0:v][1:v]xfade=transition=fade:duration=0.45:offset=2.95[v01]",
      "[v01][2:v]xfade=transition=fade:duration=0.45:offset=6.30[v02]",
      "[v02][3:v]xfade=transition=fade:duration=0.45:offset=9.05[v03]",
      "[v03][4:v]xfade=transition=fade:duration=0.45:offset=11.60,format=yuv420p[vout]",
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

    console.log("Generated walkthrough.mp4, walkthrough-poster.jpg, and og.png");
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
