# Takebay

**Real-time multi-agent MCP video editor, CapCut-style browser studio, AI Clipper, and Solana Devnet edit provenance.**

Live URL: `https://takebay.vercel.app`
Repository: `https://github.com/VBryanKwandou/takebay`

Takebay connects Antigravity, Claude Code, Cursor, Codex, and any MCP client directly to a live browser timeline over Streamable HTTP JSON-RPC (`POST /api/mcp`). Multiple agent cursors (`Director`, `Logger`, `Editor`, `Captioner`, `Assistant`, plus external MCP agents) edit the shared project state in real time while you watch and edit alongside them.

---

## Architecture

```mermaid
flowchart LR
  Agents[Antigravity / Claude / Cursor / Codex] -->|Streamable HTTP JSON-RPC| MCP["/api/mcp"]
  MCP --> Handler[mcp-handler.ts - 32 Tools]
  Handler --> Reducer[Pure NLE Reducer - ops.ts]
  Reducer --> Store[(Neon Postgres / Local FS)]
  Store -->|SSE update stream| Studio[CapCut-Style Live Studio]
  Studio -->|Optimistic Ops + Write Token| OpsAPI["/api/rooms/[roomId]/ops"]
  OpsAPI --> Store
  Studio -->|Browser Canvas + MediaRecorder| WebM[Local WebM Render]
  Studio -->|FCPXML / XMEML / EDL / CapCut / OTIO| NLE[Premiere / Resolve / Avid / CapCut]
  Studio -->|SHA-256 Memo| Solana[Solana Devnet]
```

---

## Core Features (English)

- **Universal Remote MCP Server (`/api/mcp`)**: Implements MCP `2025-03-26` Streamable HTTP with 32 tools covering project creation, sequence tabs, media registration, take logging, automated rough cuts, up to 30 ranked vertical Shorts, multicam angle switching, transcript editing, caption styling, keyframes, speed curves, color LUTs, CC0 music, live cursor telemetry, `inspect_frame` overlap checks, and NLE exports.
- **Legacy Stdio Bridge (`packages/mcp-bridge/takebay-mcp.mjs`)**: Zero-dependency Node 20+ CLI that forwards stdio JSON-RPC lines to any Takebay `/api/mcp` room URL.
- **Real-Time Multi-Agent Studio (`/studio`, `/studio/[roomId]`)**:
  - CapCut-style layout: top bar, narrow icon rail, drawer panel, live `<canvas>` stage, right tabbed inspector, and multi-track timeline (`V2`, `V1`, `T1`, `FX1`, `A1`, `A2`).
  - Live SSE synchronization (`/api/rooms/[roomId]/stream`) pushes every MCP edit straight into open browser tabs with animated cursor badges and crew activity logs.
  - Drag to move, trim edges, split (`S`), delete, ripple delete, markers (`M`), lock/mute/hide tracks, magnetic snap, zoom, undo/redo (`Ctrl+Z` / `Ctrl+Shift+Z`).
  - Built-in Edit by Talking prompt box supporting English and Indonesian commands.
- **AI Clipper (`/clipper`)**: Scans multi-take footage, scores hooks, generates up to 30 vertical `9:16` Short candidates, and opens selected cuts as ready-to-edit sequence tabs in a live room.
- **6 Original CC0 Synth Tracks + 8 SFX**: Generated deterministically in pure TypeScript (`src/lib/engine/music.ts`) and played live via WebAudio API.
- **NLE Handoff Exports**:
  - Browser-native **WebM render** (zero upload)
  - **FCPXML 1.10** (Final Cut Pro, DaVinci Resolve)
  - **XMEML v5** (Adobe Premiere Pro)
  - **CMX 3600 EDL** (Avid Media Composer)
  - **CapCut Desktop Draft** (`draft_content.json`)
  - **OpenTimelineIO** (`.otio`)
  - **SRT / WebVTT / Project JSON**
- **Solana Devnet Memo Seals**: Computes canonical timeline SHA-256 hash in browser via Web Crypto and optionally writes a verifiable Memo transaction via Phantom or Solflare on Solana Devnet (`MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr`). Private keys never touch Takebay servers.
- **Multi-Language + Auto-Detection**: Defaults to English (`en`) and auto-detects visitor locale via `/api/locale` (`x-vercel-ip-country` and `Accept-Language`) with manual switcher for `en`, `id`, `es`, `ja`, and `de`.

---

## Ringkasan Fitur (Bahasa Indonesia)

- **Server MCP Remote Universal (`/api/mcp`)**: Mendukung protokol MCP `2025-03-26` Streamable HTTP dengan 32 tool untuk Antigravity, Claude Code, Cursor, dan Codex tanpa instal Python lokal.
- **Studio Live Bergaya CapCut (`/studio`, `/studio/[roomId]`)**: Multi-track timeline (`V2`, `V1`, `T1`, `FX1`, `A1`, `A2`), keyframe, LUT warna, kurva kecepatan, efek, transisi, teks/caption, dan editor transkrip interaktif.
- **Sinkronisasi Multi-Agen Real-Time**: Setiap panggilan MCP otomatis menggerakkan kursor agen (`Director`, `Logger`, `Editor`, `Captioner`, `Assistant`) dan memperbarui timeline browser lewat Server-Sent Events (SSE).
- **AI Clipper (`/clipper`)**: Mengubah rekaman panjang menjadi hingga 30 kandidat video pendek vertikal `9:16` lengkap dengan skor hook.
- **Ekspor Lengkap**: Render WebM lokal di browser, FCPXML (DaVinci Resolve / Final Cut Pro), XMEML (Premiere Pro), CMX 3600 EDL (Avid), draft CapCut Desktop, OpenTimelineIO, SRT, WebVTT, dan JSON.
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

## Complete 32-Tool MCP Reference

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
| timeline | `batch_ops` | Apply an atomic array of operations in one revision |
| style | `add_captions` | Place synced captions onto `T1` |
| style | `style_captions` | Restyle caption look, y offset, color, or casing |
| style | `set_transform_and_keyframe` | Update transform and attach a keyframe |
| style | `set_speed_and_color` | Update speed curve, LUT, exposure, contrast, saturation |
| style | `add_effect_or_transition` | Add `FX1` effect or entry transition |
| style | `add_music_or_text` | Add CC0 synth track or styled title overlay |
| crew | `move_agent_cursor` | Position live agent cursor badge on timeline |
| crew | `inspect_frame` | Inspect layer bounds and detect text overlap / safe-zone warnings |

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

## Local Development & Verification

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run audit:slop
npm run build
npm run start
```

### Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Production | Neon Postgres connection string for durable multi-instance room sync |
| `POSTGRES_URL` | Optional | Fallback Postgres connection string alias |

Without `DATABASE_URL`, Takebay stores rooms locally under `.data/rooms/` and broadcasts instantly via an in-process `EventEmitter`.

---

## Security Model

- Room mutations require a 24-byte random hex `writeToken` validated with `crypto.timingSafeEqual`.
- `GET /api/rooms/[roomId]` never returns `writeToken`.
- Room IDs are validated strictly against `/^[a-zA-Z0-9_-]{4,48}$/`.
- Zero private keys or wallet secrets are accepted, stored, or logged.
- Parameterized SQL queries are used for all Neon Postgres operations.

---

## Honest Limits

- Local browser WebM rendering composites procedural studio footage and user-uploaded local media directly in your tab. External copyrighted URLs are not downloaded server-side.
- Speech-to-text transcription is mocked via structured multi-take sample transcripts unless word timestamps are supplied through `set_transcript`.
- CapCut Desktop draft export writes community `draft_content.json` format; newer encrypted CapCut versions may reject external draft imports.
- Solana Memo sealing targets `devnet` (`https://api.devnet.solana.com`) and requires a browser wallet extension (Phantom or Solflare).

---

## License

MIT. Original built-in synthesized music tracks are released under CC0.
