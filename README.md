# Takebay

**Real-time multi-agent MCP video editor, CapCut-style browser studio, AI Clipper, and Solana Devnet edit provenance.**

Live URL: `https://takebay.vercel.app`
Edge Compute Worker: `https://takebay-edge.atlasquant-edge.workers.dev`
Repository: `https://github.com/VBryanKwandou/takebay`

Takebay connects Antigravity, Claude Code, Cursor, Codex, and any MCP client directly to a live browser timeline over Streamable HTTP JSON-RPC (`POST /api/mcp`). Multiple agent cursors (`Director`, `Logger`, `Editor`, `Captioner`, `Assistant`, plus external MCP agents) edit the shared project state in real time while you watch and edit alongside them.

---

## Architecture (0.00s Vercel Static CDN + Cloudflare Workers & Durable Objects)

All frontend routes (`/`, `/studio`, `/clipper`, `/mcp`) compile to static HTML/JS/CSS via `output: "export"` on Vercel CDN with **0 serverless functions** and **0 edge functions** (`0.00s` Vercel Active CPU time). Every `/api/*` request is rewritten at the edge to the Cloudflare Worker (`takebay-edge`), which coordinates live state inside per-room **SQLite Durable Objects (`RoomHub`)** with **Hibernatable WebSockets** (and SSE fallback) for zero-polling real-time sync.

```mermaid
flowchart LR
  Browser[Browser / 2GB Mobile Eco Mode] -->|Static HTML/JS/CSS - 0s CPU| VercelCDN[Vercel Static CDN]
  VercelCDN -->|Rewrite /api/*| Worker[Cloudflare Worker: takebay-edge]
  Agents[Antigravity / Claude / Cursor / Codex] -->|Streamable HTTP JSON-RPC| Worker
  Worker -->|RPC| DO[(RoomHub Durable Object + SQLite)]
  DO <-->|Hibernatable WebSocket / SSE| Browser
  Browser -->|Canvas2D / FFmpeg WASM| ExportMedia[Local MP4 / WebM Render]
  Browser -->|FCPXML / XMEML / EDL / CapCut / OTIO| NLE[Premiere / Resolve / Avid / CapCut]
  Browser -->|SHA-256 Memo| Solana[Solana Devnet]
```

---

## Core Features (English)

- **Universal Remote MCP Server (`/api/mcp`)**: Implements MCP `2025-03-26` Streamable HTTP with 36 tools covering project creation, sequence tabs, media registration, remote video URL probing and auto-edit (`import_video_url`, `auto_edit_video`, `analyze_media_ffmpeg`, `export_ffmpeg_render`), take logging, automated rough cuts, up to 30 ranked vertical Shorts, multicam angle switching, transcript editing, caption styling, keyframes, speed curves, color LUTs, CC0 music, live cursor telemetry, `inspect_frame` overlap checks, and NLE exports. Powered by pure Web Standard TypeScript (`src/lib/engine/mcp-core.ts`) running inside Cloudflare Workers.
- **Real Video Playback, Streaming Proxy & Browser FFmpeg**:
  - Ships with real H.264/AAC open-license starter footage in `public/media/` (`cam-a.mp4`, `cam-b.mp4`, `broll-rig.mp4`) and real JPEG filmstrip thumbnails extracted onto timeline tracks (`V1`/`V2`).
  - Cloudflare Worker provides SSRF-guarded Range-capable streaming proxy (`GET /api/media-proxy?url=...`) and pure-JS MP4 header probe (`POST /api/media/probe`) without buffering full videos in Worker RAM.
  - Lazy-loaded `@ffmpeg/ffmpeg` WebAssembly runs client-side URL ingest (`silencedetect`) and H.264 MP4 rendering directly in the browser (0 bytes WASM downloaded on initial load).
- **Zero-Polling Real-Time Sync**: Each room runs in its own SQLite-backed Durable Object (`RoomHub`). Connected Studio tabs receive live updates over Hibernatable WebSockets (`wss://takebay-edge.atlasquant-edge.workers.dev/api/rooms/<roomId>/ws`) with automatic SSE fallback (`/api/rooms/<roomId>/stream`). Automatic `ping`/`pong` responses execute without waking the Durable Object.
- **Low-Memory Eco Mode (2GB RAM Phones)**: Automatically detects constrained devices (`deviceMemory <= 3`, `hardwareConcurrency <= 4`, reduced motion, or compact width <= 500px), caps internal preview resolution (`480x270` / `306x544`), throttles playback redraws (`20fps` Studio, `15fps` landing demo), pauses off-screen/hidden canvases via `IntersectionObserver` + `visibilitychange`, skips redundant thumbnail decoders on the landing demo, drops `backdrop-blur` filters, and keeps a manual `ECO` / `HD` toggle in Studio.
- **Local FFmpeg + yt-dlp MCP Stdio Bridge (`packages/mcp-bridge/takebay-mcp.mjs`)**: Zero-dependency Node 20+ CLI that forwards stdio JSON-RPC to Takebay `/api/mcp`, intercepts `import_video_url`/`auto_edit_video` to download video URLs (including YouTube/TikTok/Vimeo via `yt-dlp`) and run native `ffprobe` + `silencedetect` + `scenedetect`, and intercepts `export_ffmpeg_render` to render verified H.264 MP4 files to disk.
- **Real-Time Multi-Agent Studio (`/studio`, `/studio/<roomId>`)**:
  - CapCut-style layout: top bar, narrow icon rail, drawer panel (with `Import URL with FFmpeg` right in both Crew and Media tabs), live `<canvas>` stage, right tabbed inspector (visible from `1024px+` with live MCP URL auto-edit runner), and multi-track timeline (`V2`, `V1`, `T1`, `FX1`, `A1`, `A2`).
  - Dedicated compact mobile layout keeping the live canvas always visible above a 48px `Timeline` | `Crew & Tools` | `Inspector` switcher.
  - Drag to move, trim edges, split (`S`), delete, ripple delete, markers (`M`), lock/mute/hide tracks, magnetic snap, zoom, undo/redo (`Ctrl+Z` / `Ctrl+Shift+Z`).
  - Built-in Edit by Talking prompt box with Web Speech API voice trigger supporting English and Indonesian commands.
- **AI Clipper (`/clipper`)**: Probes pasted direct MP4 URLs via `/api/media/probe` or scans local uploaded videos, scores hooks, generates up to 30 vertical `9:16` Short candidates, and opens selected cuts as ready-to-edit sequence tabs in a live room.
- **6 Original CC0 Synth Tracks + 8 SFX**: Generated deterministically in pure TypeScript (`src/lib/engine/music.ts`) and played live via WebAudio API.
- **NLE Handoff Exports**:
  - Browser-native **H.264 MP4 render (FFmpeg WASM)** & **WebM render** (zero server upload)
  - **FFmpeg CLI render script (`.sh`)** with full `filter_complex`
  - **FCPXML 1.10** (Final Cut Pro, DaVinci Resolve)
  - **XMEML v5** (Adobe Premiere Pro)
  - **CMX 3600 EDL** (Avid Media Composer)
  - **CapCut Desktop Draft** (`draft_content.json`)
  - **OpenTimelineIO** (`.otio`)
  - **SRT / WebVTT / Project JSON**
- **Solana Devnet Memo Seals**: Computes canonical timeline SHA-256 hash in browser via Web Crypto and optionally writes a verifiable Memo transaction via Phantom or Solflare on Solana Devnet (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`). Private keys never touch Takebay servers.
- **Multi-Language + Edge Auto-Detection**: Defaults to English (`en`) and auto-detects visitor locale via `/api/locale` (Cloudflare `request.cf.country` + `Accept-Language`) with manual switcher for `en`, `id`, `es`, `ja`, and `de`.

---

## Ringkasan Fitur (Bahasa Indonesia)

- **Arsitektur 0.00s CPU Vercel + Cloudflare Workers & Durable Objects**: Seluruh frontend diekspor statis (`output: "export"`) sehingga Vercel melayani file statis murni tanpa serverless/edge function (`0` function). Seluruh endpoint `/api/*` diarahkan ke Cloudflare Worker (`takebay-edge`) dengan penyimpanan **SQLite Durable Object (`RoomHub`)** dan **Hibernatable WebSocket** tanpa polling database.
- **Video Nyata, Proxy Streaming & FFmpeg**: Klip awal H.264/AAC berlisensi terbuka (`public/media/`), thumbnail filmstrip JPEG asli di timeline, proxy streaming `GET /api/media-proxy` dengan proteksi SSRF, probe header MP4 (`POST /api/media/probe`), `@ffmpeg/ffmpeg` WASM lazy-load di browser (render MP4 H.264 + `silencedetect`), dan bridge lokal `packages/mcp-bridge/takebay-mcp.mjs` (`ffmpeg` + `yt-dlp` untuk YouTube/TikTok/Vimeo).
- **Mode Hemat RAM 2GB (`ECO` / `HD`)**: Deteksi otomatis perangkat hemat daya, resolusi kanvas adaptif, jeda otomatis saat kanvas tidak terlihat (`IntersectionObserver` & `visibilitychange`), tanpa `backdrop-blur`, dan tetap bisa diubah manual lewat tombol `ECO` / `HD` di Studio.
- **Server MCP Remote Universal (`/api/mcp`)**: Mendukung protokol MCP `2025-03-26` Streamable HTTP dengan 36 tool termasuk `import_video_url`, `auto_edit_video`, `analyze_media_ffmpeg`, dan `export_ffmpeg_render` untuk Antigravity, Claude Code, Cursor, dan Codex.
- **Studio Live Bergaya CapCut (`/studio`, `/studio/<roomId>`)**: Multi-track timeline (`V2`, `V1`, `T1`, `FX1`, `A1`, `A2`), Inspector kanan aktif mulai lebar `1024px+`, import URL FFmpeg langsung di tab Crew/Media, keyframe, LUT warna, kurva kecepatan, efek, transisi, teks/caption, editor transkrip interaktif, dan tombol suara Web Speech API.
- **AI Clipper (`/clipper`)**: Mengubah URL MP4 langsung atau video lokal menjadi hingga 30 kandidat video pendek vertikal `9:16` lengkap dengan skor hook.
- **Ekspor Lengkap**: Render MP4 H.264 (FFmpeg WASM), WebM lokal di browser, script FFmpeg CLI (`.sh`), FCPXML (DaVinci Resolve / Final Cut Pro), XMEML (Premiere Pro), CMX 3600 EDL (Avid), draft CapCut Desktop, OpenTimelineIO, SRT, WebVTT, dan JSON.
- **Segel SHA-256 di Solana Devnet**: Verifikasi revisi timeline langsung lewat SPL Memo Program dengan wallet pengguna sendiri (Phantom / Solflare).

---

## Connecting AI Agents

Provision a room first from the landing page, `/mcp`, or:

```bash
curl -X POST https://takebay.vercel.app/api/rooms \
  -H "Content-Type: application/json" \
  -d '{"mode":"starter","name":"Episode 1"}'
```

Use the returned `mcpUrl` in your client:

### Antigravity / Cursor / Windsurf

```json
{
  "mcpServers": {
    "takebay": {
      "type": "http",
      "url": "https://takebay.vercel.app/api/mcp?room=<ROOM_ID>&token=<WRITE_TOKEN>"
    }
  }
}
```

### Claude Code

```bash
claude mcp add --transport http takebay "https://takebay.vercel.app/api/mcp?room=<ROOM_ID>&token=<WRITE_TOKEN>"
```

### Codex CLI

```toml
[mcp_servers.takebay]
url = "https://takebay.vercel.app/api/mcp?room=<ROOM_ID>&token=<WRITE_TOKEN>"
```

### Legacy Stdio Bridge

```bash
node packages/mcp-bridge/takebay-mcp.mjs "https://takebay.vercel.app/api/mcp?room=<ROOM_ID>&token=<WRITE_TOKEN>"
```

---

## Complete 36-Tool MCP Reference

| Group | Tool | Purpose |
| --- | --- | --- |
| project | `get_project` | Read room state, sequences, clips, assets, shorts, and cursors |
| project | `create_sequence` | Create a timeline tab (`9:16`, `16:9`, `1:1`, `4:5`) |
| project | `switch_sequence` | Activate a sequence tab in Studio |
| project | `set_aspect_ratio` | Resize canvas aspect ratio |
| project | `export_timeline` | Export `fcpxml`, `premiere`, `edl`, `capcut`, `otio`, `srt`, `vtt`, `json` |
| media | `add_media` | Register a video, audio, or image asset |
| media | `log_takes` | Record indexed take metadata in crew steps |
| media | `search_footage` | Search transcripts, speakers, tags, and asset names |
| media | `set_transcript` | Attach word-level transcript timestamps |
| media | `edit_by_transcript` | Cut or restore transcript words |
| automation | `auto_rough_cut` | Strip fillers, assemble pieces on `V1`, sync captions on `T1` |
| automation | `generate_shorts` | Rank up to 30 vertical `9:16` short candidates |
| automation | `open_short_sequence` | Open a ranked Short as its own timeline tab |
| automation | `sync_multicam` | Sync multiple camera angles across `V1`/`V2` |
| automation | `switch_camera_angle` | Swap active camera angle for a clip |
| automation | `auto_reframe` | Switch aspect ratio and recenter video framing |
| automation | `match_style` | Apply LUT, transition, pacing, and caption look |
| timeline | `add_clip` | Add video, image, text, caption, audio, or effect clip |
| timeline | `move_clip` | Move clip start time or track |
| timeline | `trim_clip` | Trim start, duration, or source `inPoint` |
| timeline | `split_clip` | Blade a clip at a timestamp |
| timeline | `delete_clip` | Remove a clip |
| timeline | `ripple_delete` | Delete a clip and close the gap |
| timeline | `batch_ops` | Apply an atomic array of operations in one revision (max 100 ops) |
| style | `add_captions` | Place synced captions onto `T1` |
| style | `style_captions` | Restyle caption look, y offset, color, or casing |
| style | `set_transform_and_keyframe` | Update transform and attach a keyframe |
| style | `set_speed_and_color` | Update speed curve, LUT, exposure, contrast, saturation |
| style | `add_effect_or_transition` | Add `FX1` effect or entry transition |
| style | `add_music_or_text` | Add CC0 synth track or styled title overlay |
| crew | `move_agent_cursor` | Position live agent cursor badge on timeline |
| crew | `inspect_frame` | Inspect layer bounds and detect text overlap / safe-zone warnings |
| ffmpeg | `import_video_url` | Probe or download video URL via FFmpeg/`yt-dlp` and optionally auto-edit |
| ffmpeg | `auto_edit_video` | Auto-cut footage by silences, scene cuts, or pacing preset (`viral-shorts`, `youtube-fast`, `podcast-clean`, `cinematic`) |
| ffmpeg | `analyze_media_ffmpeg` | Persist `silencedetect` and `scenedetect` timestamps onto a media asset |
| ffmpeg | `export_ffmpeg_render` | Generate full FFmpeg `filter_complex` command and render verified H.264 MP4 via local bridge |

---

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / Pause |
| `S` | Split selected clip at playhead |
| `Delete` / `Backspace` | Delete selected clip |
| `Left` / `Right` | Step playhead 0.1s |
| `Ctrl+Z` / `Cmd+Z` | Undo |
| `Ctrl+Shift+Z` / `Cmd+Shift+Z` | Redo |

---

## Local Development & Deployment

```bash
# Frontend static build & checks
npm install
npm run audit:slop
npm run typecheck
npm test
npm run build

# Cloudflare Worker + Durable Object backend
cd worker
npx wrangler deploy
```

### Response Proof Headers (`/api/*`)

- `X-Takebay-Compute: cloudflare-worker-do`
- `X-Takebay-Storage: cloudflare-do-sqlite`
- `X-Takebay-Worker-Ms: <ms>`

---

## Security Model

- Room mutations require a 24-byte random hex `writeToken` generated via Web Crypto (`crypto.getRandomValues`) and validated with constant-time XOR byte comparison.
- `GET /api/rooms/<roomId>` never returns `writeToken`.
- Room IDs are validated strictly against `/^[a-zA-Z0-9_-]{4,48}$/`.
- Strict numeric validation and clamping on all MCP mutation parameters prevent `NaN`/`Infinity` or extreme out-of-range corruption.
- Batch JSON-RPC arrays are capped at 20 requests; `batch_ops` is capped at 100 ops.
- Parameterized SQLite queries are used for all Durable Object persistence.
- Zero private keys or wallet secrets are accepted, stored, or logged.

---

## Honest Limits

- Direct MP4/WebM URLs can be streamed via Cloudflare `/api/media-proxy`, probed via `/api/media/probe`, and scanned/rendered locally in the browser with `@ffmpeg/ffmpeg` WASM. Video page URLs (YouTube, TikTok, Vimeo) require the local `packages/mcp-bridge/takebay-mcp.mjs` bridge with `yt-dlp` and `ffmpeg` installed.
- Starter footage ships as real H.264/AAC open-license MP4 clips under `public/media/` (`cam-a.mp4`, `cam-b.mp4`, `broll-rig.mp4`).
- Speech-to-text transcription is populated from structured multi-take sample transcripts unless word timestamps are supplied through `set_transcript`.
- CapCut Desktop draft export writes community `draft_content.json` format; newer encrypted CapCut versions may reject external draft imports.
- Solana Memo sealing targets `devnet` (`https://api.devnet.solana.com`) and requires a browser wallet extension (Phantom or Solflare).

---

## License

MIT. Original built-in synthesized music tracks are released under CC0.
