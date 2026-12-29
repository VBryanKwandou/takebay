import {
  AgentRole,
  AspectRatio,
  CaptionLook,
  ColorLut,
  DEFAULT_CAPTION_STYLE,
  EffectPreset,
  ProjectOp,
  TakebayProject,
  TransitionPreset,
  cloneClipDefaults,
  createDefaultTracks,
  genId,
} from "./types";
import { getActiveSequence, getSequenceDuration, inspectFrameScene } from "./ops";
import {
  AutoEditStyle,
  buildAutoEditPlan,
  buildMulticamOps,
  buildRoughCutPlan,
  buildStyleProfileOps,
  generateShortCandidates,
  materializeShortSequence,
} from "./automation";
import { ExportFormat, runExport } from "./exporters";
import { buildFfmpegRenderPlan } from "./ffmpeg-plan";

export interface ProbedMediaResult {
  ok: boolean;
  url: string;
  proxyUrl?: string;
  name?: string;
  mime?: string;
  sizeBytes?: number;
  duration?: number;
  width?: number;
  height?: number;
  fps?: number;
  hasAudio?: boolean;
  acceptRanges?: boolean;
  isDirectMedia?: boolean;
  requiresLocalBridge?: boolean;
  oembedTitle?: string;
  oembedAuthor?: string;
  suggestedCommand?: string;
  error?: string;
}

export interface RoomRecordLike {
  roomId: string;
  writeToken: string;
  revision: number;
  project: TakebayProject;
  updatedAt: number;
}

export interface RoomStoreAdapter {
  isValidRoomId(roomId: string): boolean;
  verifyWriteToken(expected: string, supplied?: string | null): boolean;
  createRoom(options?: {
    roomId?: string;
    mode?: "starter" | "blank" | "clipper";
    name?: string;
  }): Promise<RoomRecordLike>;
  getRoom(roomId: string): Promise<RoomRecordLike | null>;
  mutateRoom(
    roomId: string,
    ops: ProjectOp[],
    actor: AgentRole,
    agentName: string,
    summary?: string,
  ): Promise<RoomRecordLike>;
  probeMediaUrl?(rawUrl: string): Promise<ProbedMediaResult>;
}

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface McpToolDef {
  name: string;
  group: "project" | "media" | "automation" | "timeline" | "style" | "crew";
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpCallContext {
  roomId?: string | null;
  token?: string | null;
  agentName?: string;
  agentRole?: "director" | "logger" | "editor" | "captioner" | "assistant" | "external";
}

function clampFinite(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function parseFinite(value: unknown): number | null {
  if (typeof value !== "number") return null;
  return Number.isFinite(value) ? value : null;
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  return Math.round(clampFinite(value, fallback, min, max));
}

const VALID_ASPECT_RATIOS = new Set<AspectRatio>(["9:16", "16:9", "1:1", "4:5"]);
const VALID_CAPTION_LOOKS = new Set<CaptionLook>(["bold-pop", "karaoke", "clean", "boxed", "editorial"]);
const VALID_EXPORT_FORMATS = new Set<ExportFormat>(["fcpxml", "premiere", "edl", "capcut", "otio", "srt", "vtt", "json"]);
const VALID_CLIP_KINDS = new Set(["video", "image", "text", "caption", "audio", "effect"]);
const VALID_LUTS = new Set<ColorLut>([
  "none",
  "cinema-teal",
  "warm-kodak",
  "noir-mono",
  "vivid-clean",
  "muted-doc",
  "cool-slate",
  "amber-dusk",
]);
const VALID_SPEED_CURVES = new Set(["none", "hero", "bullet", "montage", "jump", "flash"]);
const VALID_EFFECTS = new Set<EffectPreset>([
  "vignette",
  "grain",
  "chromatic",
  "shake",
  "zoom-punch",
  "letterbox",
  "halation",
  "glitch",
  "blur",
  "flash",
]);
const VALID_TRANSITIONS = new Set<TransitionPreset>([
  "none",
  "crossfade",
  "flash",
  "dip-black",
  "whip-left",
  "whip-right",
  "zoom-in",
  "glitch",
]);
const VALID_ROLES = new Set(["director", "logger", "editor", "captioner", "assistant", "external"]);
const VALID_KEYFRAME_PROPS = new Set(["x", "y", "scale", "rotation", "opacity", "volume"]);

export const MCP_TOOLS: McpToolDef[] = [
  {
    name: "get_project",
    group: "project",
    description: "Read the active Takebay room project, sequences, tracks, clips, assets, shorts, and crew cursors.",
    inputSchema: { type: "object", properties: { roomId: { type: "string" } } },
  },
  {
    name: "create_sequence",
    group: "project",
    description: "Create a new timeline sequence tab (e.g., Rough cut, Short #1, Teaser) and optionally activate it.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        aspectRatio: { type: "string", enum: ["9:16", "16:9", "1:1", "4:5"] },
        activate: { type: "boolean" },
      },
      required: ["name"],
    },
  },
  {
    name: "switch_sequence",
    group: "project",
    description: "Switch the active sequence tab visible in the live Studio.",
    inputSchema: {
      type: "object",
      properties: { sequenceId: { type: "string" } },
      required: ["sequenceId"],
    },
  },
  {
    name: "set_aspect_ratio",
    group: "project",
    description: "Change the active sequence canvas ratio (9:16, 16:9, 1:1, 4:5).",
    inputSchema: {
      type: "object",
      properties: { aspectRatio: { type: "string", enum: ["9:16", "16:9", "1:1", "4:5"] } },
      required: ["aspectRatio"],
    },
  },
  {
    name: "add_media",
    group: "media",
    description: "Register a media asset (video, audio, or image URL) into the project media bin.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        kind: { type: "string", enum: ["video", "audio", "image"] },
        src: { type: "string" },
        duration: { type: "number" },
        speaker: { type: "string" },
        cameraLabel: { type: "string" },
      },
      required: ["name", "kind", "duration"],
    },
  },
  {
    name: "log_takes",
    group: "media",
    description: "Index raw takes on an asset and record a Logger crew step visible in Studio.",
    inputSchema: {
      type: "object",
      properties: { assetId: { type: "string" }, takes: { type: "number" }, notes: { type: "string" } },
      required: ["assetId"],
    },
  },
  {
    name: "search_footage",
    group: "media",
    description: "Search transcripts, tags, speakers, and clip names across all room footage.",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
  },
  {
    name: "auto_rough_cut",
    group: "automation",
    description: "Run the multi-agent rough cut pipeline: log takes, drop filler words, assemble pieces on V1, and sync captions on T1.",
    inputSchema: {
      type: "object",
      properties: {
        assetId: { type: "string" },
        removeFillers: { type: "boolean" },
        addCaptions: { type: "boolean" },
        targetPacingSec: { type: "number" },
        captionLook: { type: "string", enum: ["bold-pop", "karaoke", "clean", "boxed", "editorial"] },
      },
    },
  },
  {
    name: "generate_shorts",
    group: "automation",
    description: "AI Clipper: scan long-form footage and rank up to 30 vertical 9:16 short candidates.",
    inputSchema: {
      type: "object",
      properties: {
        count: { type: "number", minimum: 1, maximum: 30 },
        aspectRatio: { type: "string", enum: ["9:16", "1:1", "4:5"] },
        captionLook: { type: "string", enum: ["bold-pop", "karaoke", "clean", "boxed", "editorial"] },
        assetId: { type: "string" },
      },
    },
  },
  {
    name: "open_short_sequence",
    group: "automation",
    description: "Convert a ranked Short candidate into its own reframed 9:16 timeline sequence tab with hook title and music.",
    inputSchema: {
      type: "object",
      properties: { candidateId: { type: "string" } },
      required: ["candidateId"],
    },
  },
  {
    name: "add_clip",
    group: "timeline",
    description: "Place a video, image, text, audio, or effect clip onto a timeline track.",
    inputSchema: {
      type: "object",
      properties: {
        trackId: { type: "string" },
        kind: { type: "string", enum: ["video", "image", "text", "caption", "audio", "effect"] },
        name: { type: "string" },
        start: { type: "number" },
        duration: { type: "number" },
        assetId: { type: "string" },
        src: { type: "string" },
        text: { type: "string" },
        inPoint: { type: "number" },
      },
      required: ["kind", "name", "start", "duration"],
    },
  },
  {
    name: "move_clip",
    group: "timeline",
    description: "Move an existing clip to a new start time and optionally another track.",
    inputSchema: {
      type: "object",
      properties: { clipId: { type: "string" }, start: { type: "number" }, trackId: { type: "string" } },
      required: ["clipId", "start"],
    },
  },
  {
    name: "trim_clip",
    group: "timeline",
    description: "Trim a clip start, duration, or source inPoint.",
    inputSchema: {
      type: "object",
      properties: {
        clipId: { type: "string" },
        start: { type: "number" },
        duration: { type: "number" },
        inPoint: { type: "number" },
      },
      required: ["clipId"],
    },
  },
  {
    name: "split_clip",
    group: "timeline",
    description: "Blade/split a clip at a timeline timestamp (seconds) and move the Editor scissors cursor there.",
    inputSchema: {
      type: "object",
      properties: { clipId: { type: "string" }, atTime: { type: "number" } },
      required: ["clipId", "atTime"],
    },
  },
  {
    name: "delete_clip",
    group: "timeline",
    description: "Delete a clip from the active sequence.",
    inputSchema: {
      type: "object",
      properties: { clipId: { type: "string" } },
      required: ["clipId"],
    },
  },
  {
    name: "ripple_delete",
    group: "timeline",
    description: "Delete a clip and close the resulting gap on its track.",
    inputSchema: {
      type: "object",
      properties: { clipId: { type: "string" } },
      required: ["clipId"],
    },
  },
  {
    name: "batch_ops",
    group: "timeline",
    description: "Apply an atomic array of timeline ProjectOp objects in a single revision.",
    inputSchema: {
      type: "object",
      properties: { ops: { type: "array", items: { type: "object" } }, label: { type: "string" } },
      required: ["ops"],
    },
  },
  {
    name: "sync_multicam",
    group: "automation",
    description: "Sync camera angles across V1/V2 and cut between active speakers automatically.",
    inputSchema: {
      type: "object",
      properties: { assetIds: { type: "array", items: { type: "string" } } },
    },
  },
  {
    name: "switch_camera_angle",
    group: "automation",
    description: "Swap the source asset/angle used by a specific video clip.",
    inputSchema: {
      type: "object",
      properties: { clipId: { type: "string" }, assetId: { type: "string" } },
      required: ["clipId", "assetId"],
    },
  },
  {
    name: "auto_reframe",
    group: "automation",
    description: "Reframe the sequence to a target aspect ratio and center active subject framing.",
    inputSchema: {
      type: "object",
      properties: { aspectRatio: { type: "string", enum: ["9:16", "16:9", "1:1", "4:5"] } },
      required: ["aspectRatio"],
    },
  },
  {
    name: "set_transcript",
    group: "media",
    description: "Attach word-level transcript timestamps to a media asset.",
    inputSchema: {
      type: "object",
      properties: { assetId: { type: "string" }, words: { type: "array", items: { type: "object" } } },
      required: ["assetId", "words"],
    },
  },
  {
    name: "edit_by_transcript",
    group: "media",
    description: "Mark transcript words as cut or restored.",
    inputSchema: {
      type: "object",
      properties: {
        assetId: { type: "string" },
        wordIds: { type: "array", items: { type: "string" } },
        cut: { type: "boolean" },
      },
      required: ["assetId", "wordIds", "cut"],
    },
  },
  {
    name: "add_captions",
    group: "style",
    description: "Generate or place synced caption overlays across the active sequence on T1.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string" },
        start: { type: "number" },
        duration: { type: "number" },
        look: { type: "string", enum: ["bold-pop", "karaoke", "clean", "boxed", "editorial"] },
      },
    },
  },
  {
    name: "style_captions",
    group: "style",
    description: "Restyle every caption clip on the active sequence (look, y offset, uppercase).",
    inputSchema: {
      type: "object",
      properties: {
        look: { type: "string", enum: ["bold-pop", "karaoke", "clean", "boxed", "editorial"] },
        y: { type: "number" },
        uppercase: { type: "boolean" },
        highlightColor: { type: "string" },
      },
    },
  },
  {
    name: "set_transform_and_keyframe",
    group: "style",
    description: "Update a clip transform (x, y, scale, rotation, opacity) and optionally add a keyframe.",
    inputSchema: {
      type: "object",
      properties: {
        clipId: { type: "string" },
        x: { type: "number" },
        y: { type: "number" },
        scale: { type: "number" },
        rotation: { type: "number" },
        opacity: { type: "number" },
        keyframeAt: { type: "number" },
        keyframeProp: { type: "string", enum: ["x", "y", "scale", "rotation", "opacity", "volume"] },
        keyframeValue: { type: "number" },
      },
      required: ["clipId"],
    },
  },
  {
    name: "set_speed_and_color",
    group: "style",
    description: "Adjust clip playback rate, speed curve preset, color LUT, exposure, contrast, or saturation.",
    inputSchema: {
      type: "object",
      properties: {
        clipId: { type: "string" },
        rate: { type: "number" },
        curve: { type: "string", enum: ["none", "hero", "bullet", "montage", "jump", "flash"] },
        lut: { type: "string", enum: ["none", "cinema-teal", "warm-kodak", "noir-mono", "vivid-clean", "muted-doc", "cool-slate", "amber-dusk"] },
        exposure: { type: "number" },
        contrast: { type: "number" },
        saturation: { type: "number" },
      },
      required: ["clipId"],
    },
  },
  {
    name: "add_effect_or_transition",
    group: "style",
    description: "Place a video effect on FX1 or apply an entry/exit transition onto a clip.",
    inputSchema: {
      type: "object",
      properties: {
        clipId: { type: "string" },
        effectPreset: { type: "string", enum: ["vignette", "grain", "chromatic", "shake", "zoom-punch", "letterbox", "halation", "glitch", "blur", "flash"] },
        transitionPreset: { type: "string", enum: ["none", "crossfade", "flash", "dip-black", "whip-left", "whip-right", "zoom-in", "glitch"] },
        start: { type: "number" },
        duration: { type: "number" },
      },
    },
  },
  {
    name: "add_music_or_text",
    group: "style",
    description: "Drop a CC0 synthesized music bed onto A2 or add a styled title card on T1.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["music", "text"] },
        trackId: { type: "string" },
        musicId: { type: "string" },
        text: { type: "string" },
        start: { type: "number" },
        duration: { type: "number" },
        y: { type: "number" },
      },
      required: ["kind"],
    },
  },
  {
    name: "match_style",
    group: "automation",
    description: "Match pacing, color LUT, transition preset, and caption look from a reference URL or preset.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string" },
        sourceUrl: { type: "string" },
        lut: { type: "string" },
        captionLook: { type: "string" },
        transition: { type: "string" },
      },
    },
  },
  {
    name: "move_agent_cursor",
    group: "crew",
    description: "Move this agent's live cursor badge to a track and timestamp in the Studio timeline.",
    inputSchema: {
      type: "object",
      properties: {
        label: { type: "string" },
        role: { type: "string", enum: ["director", "logger", "editor", "captioner", "assistant", "external"] },
        timeSec: { type: "number" },
        trackId: { type: "string" },
        statusText: { type: "string" },
      },
      required: ["timeSec"],
    },
  },
  {
    name: "inspect_frame",
    group: "crew",
    description: "Inspect the rendered frame scene graph at timeSec: layers, normalized bounds, active caption text, and overlap warnings.",
    inputSchema: {
      type: "object",
      properties: { timeSec: { type: "number" }, sequenceId: { type: "string" } },
      required: ["timeSec"],
    },
  },
  {
    name: "export_timeline",
    group: "project",
    description: "Generate a standards-compliant NLE handoff export (fcpxml, premiere, edl, capcut, otio, srt, vtt, json).",
    inputSchema: {
      type: "object",
      properties: {
        format: { type: "string", enum: ["fcpxml", "premiere", "edl", "capcut", "otio", "srt", "vtt", "json"] },
        sequenceId: { type: "string" },
      },
      required: ["format"],
    },
  },
  {
    name: "import_video_url",
    group: "media",
    description: "Probe/download a remote video URL (direct MP4/WebM via FFmpeg or page URL via yt-dlp on local bridge), register it as a real MediaAsset, and optionally auto-edit it onto the active timeline.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string" },
        name: { type: "string" },
        autoEdit: { type: "boolean" },
        style: { type: "string", enum: ["viral-shorts", "youtube-fast", "podcast-clean", "cinematic"] },
        aspectRatio: { type: "string", enum: ["9:16", "16:9", "1:1", "4:5"] },
        duration: { type: "number" },
        width: { type: "number" },
        height: { type: "number" },
        fps: { type: "number" },
        hasAudio: { type: "boolean" },
        sizeBytes: { type: "number" },
        silenceIntervals: { type: "array", items: { type: "object" } },
        sceneCuts: { type: "array", items: { type: "number" } },
      },
      required: ["url"],
    },
  },
  {
    name: "auto_edit_video",
    group: "automation",
    description: "One-call AI auto-editor: optionally imports a video URL first, cuts silence gaps or aligns scene transitions, applies LUT, transitions, aspect ratio reframe, hook title, captions, and ducked CC0 music.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string" },
        assetId: { type: "string" },
        style: { type: "string", enum: ["viral-shorts", "youtube-fast", "podcast-clean", "cinematic"] },
        aspectRatio: { type: "string", enum: ["9:16", "16:9", "1:1", "4:5"] },
        targetDurationSec: { type: "number" },
        captionLook: { type: "string", enum: ["bold-pop", "karaoke", "clean", "boxed", "editorial"] },
        addMusic: { type: "boolean" },
        duration: { type: "number" },
        width: { type: "number" },
        height: { type: "number" },
        hasAudio: { type: "boolean" },
        silenceIntervals: { type: "array", items: { type: "object" } },
        sceneCuts: { type: "array", items: { type: "number" } },
      },
    },
  },
  {
    name: "analyze_media_ffmpeg",
    group: "media",
    description: "Return exact FFmpeg silencedetect/scenedetect CLI commands for an asset and store supplied real silence intervals or scene cut timestamps.",
    inputSchema: {
      type: "object",
      properties: {
        assetId: { type: "string" },
        silenceIntervals: { type: "array", items: { type: "object" } },
        sceneCuts: { type: "array", items: { type: "number" } },
      },
      required: ["assetId"],
    },
  },
  {
    name: "export_ffmpeg_render",
    group: "project",
    description: "Generate the exact FFmpeg H.264/AAC filtergraph plan to render the active sequence to MP4 (executed automatically by takebay-mcp.mjs bridge or browser FFmpeg.wasm).",
    inputSchema: {
      type: "object",
      properties: {
        sequenceId: { type: "string" },
        outputPath: { type: "string" },
        preset: { type: "string", enum: ["ultrafast", "fast", "medium"] },
        crf: { type: "number" },
      },
    },
  },
];

const READ_ONLY_TOOLS = new Set(["get_project", "search_footage", "inspect_frame", "export_timeline", "export_ffmpeg_render"]);

export async function handleMcpRequestWithStore(
  req: JsonRpcRequest,
  ctx: McpCallContext,
  store: RoomStoreAdapter,
): Promise<JsonRpcResponse> {
  const id = req.id ?? null;

  try {
    switch (req.method) {
      case "initialize": {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2025-03-26",
            serverInfo: { name: "takebay", version: "1.1.0" },
            capabilities: {
              tools: { listChanged: false },
              resources: { subscribe: false, listChanged: false },
              prompts: { listChanged: false },
            },
          },
        };
      }
      case "notifications/initialized":
      case "ping": {
        return { jsonrpc: "2.0", id, result: { ok: true } };
      }
      case "tools/list": {
        return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
      }
      case "resources/list": {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            resources: [
              {
                uri: "takebay://room/project",
                name: "Active Takebay Room Project",
                mimeType: "application/json",
              },
              {
                uri: "takebay://tools/catalog",
                name: "Takebay Tool Catalog",
                mimeType: "application/json",
              },
            ],
          },
        };
      }
      case "resources/read": {
        const uri = String(req.params?.uri ?? "");
        if (uri === "takebay://tools/catalog") {
          return {
            jsonrpc: "2.0",
            id,
            result: { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(MCP_TOOLS, null, 2) }] },
          };
        }
        const room = ctx.roomId && store.isValidRoomId(ctx.roomId) ? await store.getRoom(ctx.roomId) : null;
        return {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: "application/json",
                text: JSON.stringify(room?.project ?? { note: "Provide ?room=<roomId>" }, null, 2),
              },
            ],
          },
        };
      }
      case "prompts/list": {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            prompts: [
              {
                name: "rough_cut_and_captions",
                description: "Log takes, cut fillers, assemble rough cut, and add bold-pop captions.",
              },
              {
                name: "clip_to_shorts",
                description: "Rank 10 vertical 9:16 shorts and open the top hook in its own sequence.",
              },
            ],
          },
        };
      }
      case "prompts/get": {
        const name = String(req.params?.name ?? "rough_cut_and_captions");
        const text =
          name === "clip_to_shorts"
            ? "Call get_project, then generate_shorts(count: 10, aspectRatio: '9:16'), then open_short_sequence on the highest-scoring candidate, and call inspect_frame at t=1.5 to verify no text overlap."
            : "Call get_project, then auto_rough_cut(removeFillers: true, addCaptions: true, captionLook: 'bold-pop'), then inspect_frame at t=2.0 to check safe zones and caption placement.";
        return {
          jsonrpc: "2.0",
          id,
          result: { messages: [{ role: "user", content: { type: "text", text } }] },
        };
      }
      case "tools/call": {
        const toolName = String(req.params?.name ?? "");
        const rawArgs = req.params?.arguments;
        const args = (rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? rawArgs : {}) as Record<string, unknown>;
        const toolDef = MCP_TOOLS.find((t) => t.name === toolName);
        if (!toolDef) {
          return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${toolName}` } };
        }

        const hasExplicitRoomArg = typeof args.roomId === "string" && args.roomId.length > 0;
        const requestedRoom = hasExplicitRoomArg ? String(args.roomId) : (ctx.roomId ?? null);

        if (requestedRoom && !store.isValidRoomId(requestedRoom)) {
          return { jsonrpc: "2.0", id, error: { code: -32004, message: "Invalid room identifier." } };
        }

        let room = requestedRoom ? await store.getRoom(requestedRoom) : null;

        if (!room) {
          if (!requestedRoom) {
            room = await store.createRoom({ mode: "starter", name: "MCP Live Session" });
          } else {
            return { jsonrpc: "2.0", id, error: { code: -32004, message: `Room "${requestedRoom}" not found.` } };
          }
        }

        // Enforce write token on mutations when caller supplied an existing room
        if (!READ_ONLY_TOOLS.has(toolName) && requestedRoom) {
          const valid = store.verifyWriteToken(room.writeToken, ctx.token);
          if (!valid) {
            return {
              jsonrpc: "2.0",
              id,
              error: {
                code: -32001,
                message: "Write token missing or invalid for this room. Pass ?token=<writeToken> or Authorization: Bearer <writeToken>.",
              },
            };
          }
        }

        const agentName = (ctx.agentName || "MCP Agent").slice(0, 28);
        const agentRole = ctx.agentRole && VALID_ROLES.has(ctx.agentRole) ? ctx.agentRole : "external";
        const project = room.project;
        const seq = getActiveSequence(project);

        const commit = async (
          ops: ProjectOp[],
          summary: string,
          cursorTime?: number,
          cursorTrackId?: string,
          toolIcon: "pointer" | "scissors" | "caption" | "logger" | "assistant" = "pointer",
        ) => {
          const safeCursorTime =
            typeof cursorTime === "number" && Number.isFinite(cursorTime)
              ? Math.max(0, Math.min(3600, cursorTime))
              : Math.min(2, getSequenceDuration(seq));

          const withCursor: ProjectOp[] = [
            ...ops,
            {
              type: "move_cursor",
              cursor: {
                id: `cur_${agentName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10) || "ext"}`,
                role: agentRole,
                label: agentName,
                timeSec: safeCursorTime,
                trackId: cursorTrackId ?? seq.tracks[1]?.id ?? seq.tracks[0]?.id ?? "tr_v1",
                tool: toolIcon,
                statusText: summary.slice(0, 28),
                active: true,
                updatedAt: Date.now(),
              },
            },
          ];
          const next = await store.mutateRoom(room!.roomId, withCursor, agentRole, agentName, summary);
          return {
            roomId: next.roomId,
            revision: next.revision,
            studioPath: `/studio/${next.roomId}`,
            summary,
          };
        };

        let payload: unknown;

        switch (toolName) {
          case "get_project": {
            payload = {
              roomId: room.roomId,
              revision: room.revision,
              studioPath: `/studio/${room.roomId}`,
              name: project.name,
              activeSequenceId: project.activeSequenceId,
              sequences: project.sequences.map((s) => ({
                id: s.id,
                name: s.name,
                aspectRatio: s.aspectRatio,
                duration: getSequenceDuration(s),
                tracks: s.tracks.map((t) => ({ id: t.id, label: t.label, kind: t.kind })),
                clips: s.clips.map((c) => ({
                  id: c.id,
                  trackId: c.trackId,
                  kind: c.kind,
                  name: c.name,
                  start: c.start,
                  duration: c.duration,
                  text: c.text,
                  lut: c.color.lut,
                })),
              })),
              assets: project.assets.map((a) => ({
                id: a.id,
                name: a.name,
                kind: a.kind,
                duration: a.duration,
                takes: a.takes,
                words: a.transcript.length,
              })),
              shortsCount: project.shorts.length,
              topShorts: project.shorts.slice(0, 5),
              crewSteps: project.crewSteps.slice(-8),
            };
            break;
          }
          case "create_sequence": {
            const rawAr = args.aspectRatio as AspectRatio;
            const ar: AspectRatio = VALID_ASPECT_RATIOS.has(rawAr) ? rawAr : "9:16";
            const seqName = String(args.name ?? "Sequence").trim().slice(0, 40) || "Sequence";
            const newSeq = {
              id: genId("seq"),
              name: seqName,
              aspectRatio: ar,
              width: ar === "16:9" ? 1920 : 1080,
              height: ar === "9:16" ? 1920 : ar === "4:5" ? 1350 : 1080,
              fps: 30,
              tracks: createDefaultTracks(),
              clips: [],
              markers: [],
            };
            const res = await commit(
              [{ type: "create_sequence", sequence: newSeq, activate: args.activate !== false }],
              `Created sequence ${newSeq.name}`,
              0,
            );
            payload = { ...res, sequenceId: newSeq.id };
            break;
          }
          case "switch_sequence": {
            payload = await commit([{ type: "switch_sequence", sequenceId: String(args.sequenceId ?? "") }], "Switched sequence");
            break;
          }
          case "set_aspect_ratio": {
            const rawAr = args.aspectRatio as AspectRatio;
            if (!VALID_ASPECT_RATIOS.has(rawAr)) {
              return { jsonrpc: "2.0", id, error: { code: -32602, message: "Invalid aspectRatio" } };
            }
            payload = await commit([{ type: "set_aspect_ratio", aspectRatio: rawAr }], `Ratio ${rawAr}`);
            break;
          }
          case "add_media": {
            const assetId = genId("asset");
            const kind: "video" | "audio" | "image" = args.kind === "audio" || args.kind === "image" ? args.kind : "video";
            const duration = clampFinite(args.duration, 15, 0.5, 36000);
            const asset = {
              id: assetId,
              name: String(args.name ?? "media").slice(0, 60),
              kind,
              src: typeof args.src === "string" && args.src ? args.src.slice(0, 512) : "procedural://cam-a",
              duration,
              width: 1920,
              height: 1080,
              fps: 30,
              hasAudio: kind !== "image",
              speaker: typeof args.speaker === "string" ? args.speaker.slice(0, 40) : "Speaker 1",
              cameraLabel: typeof args.cameraLabel === "string" ? args.cameraLabel.slice(0, 24) : "Cam",
              waveform: Array.from({ length: 48 }, (_, i) => Number((0.3 + 0.5 * Math.abs(Math.sin(i * 0.4))).toFixed(2))),
              transcript: [],
              tags: ["mcp-added"],
              addedAt: Date.now(),
            };
            const res = await commit([{ type: "add_asset", asset }], `Added ${asset.name}`, 0, undefined, "logger");
            payload = { ...res, assetId };
            break;
          }
          case "log_takes": {
            const asset = project.assets.find((a) => a.id === args.assetId);
            const takes = clampInt(args.takes, asset?.takes ?? 3, 1, 999);
            const step = {
              id: genId("step"),
              role: "logger" as const,
              agentName,
              label: `${asset?.name ?? String(args.assetId ?? "asset").slice(0, 24)}: ${takes} takes`,
              detail: String(args.notes ?? "Indexed via MCP").slice(0, 160),
              status: "done" as const,
              timestamp: Date.now(),
            };
            payload = await commit([{ type: "add_crew_step", step }], "Logged takes", 1.0, seq.tracks[0]?.id, "logger");
            break;
          }
          case "search_footage": {
            const q = String(args.query ?? "").slice(0, 100).toLowerCase();
            const hits = project.assets
              .map((a) => ({
                assetId: a.id,
                name: a.name,
                matches: a.transcript.filter((w) => w.text.toLowerCase().includes(q)).slice(0, 12),
                tagMatch: a.tags.some((t) => t.toLowerCase().includes(q)) || a.name.toLowerCase().includes(q),
              }))
              .filter((h) => h.matches.length > 0 || h.tagMatch);
            payload = { query: q, count: hits.length, hits };
            break;
          }
          case "auto_rough_cut": {
            const captionLook = VALID_CAPTION_LOOKS.has(args.captionLook as CaptionLook)
              ? (args.captionLook as CaptionLook)
              : undefined;
            const pacing = parseFinite(args.targetPacingSec);
            const plan = buildRoughCutPlan(project, typeof args.assetId === "string" ? args.assetId : undefined, {
              removeFillers: args.removeFillers !== false,
              addCaptions: args.addCaptions !== false,
              targetPacingSec: pacing !== null ? clampFinite(pacing, 3, 0.5, 60) : undefined,
              captionLook,
            });
            payload = await commit(plan.ops, plan.summary, 3.0, "tr_v1", "scissors");
            break;
          }
          case "generate_shorts": {
            const count = clampInt(args.count, 10, 1, 30);
            const rawAr = args.aspectRatio as AspectRatio;
            const aspectRatio: AspectRatio = rawAr === "1:1" || rawAr === "4:5" ? rawAr : "9:16";
            const captionLook: CaptionLook = VALID_CAPTION_LOOKS.has(args.captionLook as CaptionLook)
              ? (args.captionLook as CaptionLook)
              : "bold-pop";
            const shorts = generateShortCandidates(project, {
              count,
              aspectRatio,
              captionLook,
              assetId: typeof args.assetId === "string" ? args.assetId : undefined,
            });
            const step = {
              id: genId("step"),
              role: "director" as const,
              agentName,
              label: `${shorts.length} shorts ranked`,
              detail: "Generated via MCP Clipper",
              status: "done" as const,
              timestamp: Date.now(),
            };
            const res = await commit(
              [{ type: "set_shorts", shorts }, { type: "add_crew_step", step }],
              `Generated ${shorts.length} shorts`,
              2.0,
              "tr_v1",
              "assistant",
            );
            payload = { ...res, count: shorts.length, shorts: shorts.slice(0, 10) };
            break;
          }
          case "open_short_sequence": {
            const mat = materializeShortSequence(project, String(args.candidateId ?? ""));
            if (!mat) return { jsonrpc: "2.0", id, error: { code: -32602, message: "Short candidate not found" } };
            const res = await commit(mat.ops, `Opened ${mat.sequence.name}`, 0.5, "tr_v1", "scissors");
            payload = { ...res, sequenceId: mat.sequence.id };
            break;
          }
          case "add_clip": {
            const rawKind = String(args.kind ?? "video");
            const kind = (VALID_CLIP_KINDS.has(rawKind) ? rawKind : "video") as
              | "video"
              | "image"
              | "text"
              | "caption"
              | "audio"
              | "effect";
            const start = clampFinite(args.start, 0, 0, 3600);
            const duration = clampFinite(args.duration, 3, 0.2, 600);
            const inPoint = clampFinite(args.inPoint, 0, 0, 36000);
            const fallbackTrack =
              kind === "audio"
                ? seq.tracks.find((t) => t.kind === "audio")
                : kind === "text" || kind === "caption"
                  ? seq.tracks.find((t) => t.kind === "text")
                  : kind === "effect"
                    ? seq.tracks.find((t) => t.kind === "effect")
                    : seq.tracks.find((t) => t.kind === "video");
            const trackId =
              typeof args.trackId === "string" && seq.tracks.some((t) => t.id === args.trackId)
                ? args.trackId
                : (fallbackTrack?.id ?? seq.tracks[0].id);
            const clip = cloneClipDefaults({
              id: genId("clip"),
              trackId,
              kind,
              name: String(args.name ?? "Clip").slice(0, 48),
              start,
              duration,
              inPoint,
              assetId: typeof args.assetId === "string" ? args.assetId : undefined,
              src: typeof args.src === "string" ? args.src.slice(0, 512) : undefined,
              text: typeof args.text === "string" ? args.text.slice(0, 200) : undefined,
              captionStyle: kind === "caption" ? { ...DEFAULT_CAPTION_STYLE } : undefined,
            });
            const res = await commit(
              [{ type: "add_clip", clip }],
              `Added ${clip.name}`,
              clip.start,
              trackId,
              kind === "caption" ? "caption" : "pointer",
            );
            payload = { ...res, clipId: clip.id };
            break;
          }
          case "move_clip": {
            const start = parseFinite(args.start);
            if (start === null) {
              return { jsonrpc: "2.0", id, error: { code: -32602, message: "move_clip requires finite numeric start" } };
            }
            const clampedStart = clampFinite(start, 0, 0, 3600);
            payload = await commit(
              [
                {
                  type: "move_clip",
                  clipId: String(args.clipId ?? ""),
                  start: clampedStart,
                  trackId: typeof args.trackId === "string" ? args.trackId : undefined,
                },
              ],
              `Moved clip to ${clampedStart.toFixed(1)}s`,
              clampedStart,
            );
            break;
          }
          case "trim_clip": {
            const start = args.start !== undefined ? parseFinite(args.start) : null;
            const duration = args.duration !== undefined ? parseFinite(args.duration) : null;
            const inPoint = args.inPoint !== undefined ? parseFinite(args.inPoint) : null;
            payload = await commit(
              [
                {
                  type: "trim_clip",
                  clipId: String(args.clipId ?? ""),
                  start: start !== null ? clampFinite(start, 0, 0, 3600) : undefined,
                  duration: duration !== null ? clampFinite(duration, 1, 0.2, 600) : undefined,
                  inPoint: inPoint !== null ? clampFinite(inPoint, 0, 0, 36000) : undefined,
                },
              ],
              "Trimmed clip",
              start !== null ? clampFinite(start, 0, 0, 3600) : undefined,
              undefined,
              "scissors",
            );
            break;
          }
          case "split_clip": {
            const atTime = parseFinite(args.atTime);
            if (atTime === null) {
              return { jsonrpc: "2.0", id, error: { code: -32602, message: "split_clip requires finite numeric atTime" } };
            }
            const safeAt = clampFinite(atTime, 0, 0, 3600);
            const target = seq.clips.find((c) => c.id === args.clipId);
            payload = await commit(
              [{ type: "split_clip", clipId: String(args.clipId ?? ""), atTime: safeAt }],
              `Split at ${safeAt.toFixed(1)}s`,
              safeAt,
              target?.trackId,
              "scissors",
            );
            break;
          }
          case "delete_clip": {
            payload = await commit(
              [{ type: "delete_clip", clipId: String(args.clipId ?? "") }],
              "Deleted clip",
              undefined,
              undefined,
              "scissors",
            );
            break;
          }
          case "ripple_delete": {
            payload = await commit(
              [{ type: "ripple_delete", clipId: String(args.clipId ?? "") }],
              "Ripple deleted clip",
              undefined,
              undefined,
              "scissors",
            );
            break;
          }
          case "batch_ops": {
            const rawOps = Array.isArray(args.ops) ? args.ops : [];
            const validOps = rawOps
              .slice(0, 100)
              .filter(
                (item): item is ProjectOp =>
                  Boolean(item) && typeof item === "object" && !Array.isArray(item) && typeof (item as { type?: unknown }).type === "string",
              );
            payload = await commit(validOps, String(args.label ?? `Applied ${validOps.length} ops`).slice(0, 60));
            break;
          }
          case "sync_multicam": {
            const plan = buildMulticamOps(
              project,
              Array.isArray(args.assetIds) ? (args.assetIds as string[]) : undefined,
            );
            payload = await commit(plan.ops, plan.summary, 3.2, "tr_v2", "scissors");
            break;
          }
          case "switch_camera_angle": {
            const asset = project.assets.find((a) => a.id === args.assetId);
            if (!asset) return { jsonrpc: "2.0", id, error: { code: -32602, message: "Asset not found" } };
            payload = await commit(
              [
                {
                  type: "update_clip",
                  clipId: String(args.clipId ?? ""),
                  patch: { assetId: asset.id, src: asset.src, name: asset.name },
                },
              ],
              `Switched to ${asset.name}`,
            );
            break;
          }
          case "auto_reframe": {
            const rawAr = args.aspectRatio as AspectRatio;
            if (!VALID_ASPECT_RATIOS.has(rawAr)) {
              return { jsonrpc: "2.0", id, error: { code: -32602, message: "Invalid aspectRatio" } };
            }
            const ops: ProjectOp[] = [{ type: "set_aspect_ratio", aspectRatio: rawAr }];
            for (const c of seq.clips) {
              if (c.kind === "video") {
                ops.push({
                  type: "update_clip",
                  clipId: c.id,
                  patch: { transform: { ...c.transform, x: 0, y: 0, scale: rawAr === "9:16" ? 1.15 : 1 } },
                });
              }
            }
            payload = await commit(ops, `Auto-reframed ${rawAr}`, 0.5, "tr_v1", "assistant");
            break;
          }
          case "set_transcript": {
            const words = Array.isArray(args.words) ? (args.words.slice(0, 2000) as never[]) : [];
            payload = await commit(
              [{ type: "set_transcript", assetId: String(args.assetId ?? ""), words }],
              "Updated transcript",
              0,
              "tr_t1",
              "logger",
            );
            break;
          }
          case "edit_by_transcript": {
            const wordIds = Array.isArray(args.wordIds) ? args.wordIds.slice(0, 2000).map(String) : [];
            payload = await commit(
              [{ type: "cut_transcript_words", assetId: String(args.assetId ?? ""), wordIds, cut: Boolean(args.cut) }],
              args.cut ? "Cut transcript words" : "Restored transcript words",
              0,
              "tr_t1",
              "scissors",
            );
            break;
          }
          case "add_captions": {
            const t1 = seq.tracks.find((t) => t.kind === "text") ?? seq.tracks[0];
            const look: CaptionLook = VALID_CAPTION_LOOKS.has(args.look as CaptionLook)
              ? (args.look as CaptionLook)
              : "bold-pop";
            const start = clampFinite(args.start, 0, 0, 3600);
            const duration = clampFinite(args.duration, Math.min(8, Math.max(0.5, getSequenceDuration(seq))), 0.2, 600);
            const asset = project.assets.find((a) => a.transcript.length > 0);
            const clip = cloneClipDefaults({
              id: genId("cap"),
              trackId: t1.id,
              kind: "caption",
              name: `Captions (${look})`,
              assetId: asset?.id,
              start,
              duration,
              text:
                typeof args.text === "string"
                  ? args.text.slice(0, 240)
                  : (asset?.transcript.slice(0, 12).map((w) => w.text).join(" ") ?? "Takebay live captions"),
              words: asset?.transcript,
              captionStyle: { ...DEFAULT_CAPTION_STYLE, look },
            });
            payload = await commit([{ type: "add_clip", clip }], `Captions: ${look}`, start, t1.id, "caption");
            break;
          }
          case "style_captions": {
            const ops: ProjectOp[] = [];
            for (const c of seq.clips) {
              if (c.kind === "caption" && c.captionStyle) {
                const nextLook = VALID_CAPTION_LOOKS.has(args.look as CaptionLook)
                  ? (args.look as CaptionLook)
                  : c.captionStyle.look;
                const yVal = parseFinite(args.y);
                ops.push({
                  type: "update_clip",
                  clipId: c.id,
                  patch: {
                    captionStyle: {
                      ...c.captionStyle,
                      look: nextLook,
                      y: yVal !== null ? clampFinite(yVal, c.captionStyle.y, 0.05, 0.95) : c.captionStyle.y,
                      uppercase: typeof args.uppercase === "boolean" ? args.uppercase : c.captionStyle.uppercase,
                      highlightColor:
                        typeof args.highlightColor === "string" && /^#[0-9a-fA-F]{3,8}$/.test(args.highlightColor)
                          ? args.highlightColor
                          : c.captionStyle.highlightColor,
                    },
                  },
                });
              }
            }
            payload = await commit(ops, "Restyled captions", 1.0, "tr_t1", "caption");
            break;
          }
          case "set_transform_and_keyframe": {
            const clip = seq.clips.find((c) => c.id === args.clipId);
            if (!clip) return { jsonrpc: "2.0", id, error: { code: -32602, message: "Clip not found" } };
            const xVal = parseFinite(args.x);
            const yVal = parseFinite(args.y);
            const scaleVal = parseFinite(args.scale);
            const rotVal = parseFinite(args.rotation);
            const opVal = parseFinite(args.opacity);
            const ops: ProjectOp[] = [
              {
                type: "update_clip",
                clipId: clip.id,
                patch: {
                  transform: {
                    ...clip.transform,
                    x: xVal !== null ? clampFinite(xVal, clip.transform.x, -2, 2) : clip.transform.x,
                    y: yVal !== null ? clampFinite(yVal, clip.transform.y, -2, 2) : clip.transform.y,
                    scale: scaleVal !== null ? clampFinite(scaleVal, clip.transform.scale, 0.1, 4) : clip.transform.scale,
                    rotation: rotVal !== null ? clampFinite(rotVal, clip.transform.rotation, -360, 360) : clip.transform.rotation,
                    opacity: opVal !== null ? clampFinite(opVal, clip.transform.opacity, 0, 1) : clip.transform.opacity,
                  },
                },
              },
            ];
            const kfAt = parseFinite(args.keyframeAt);
            const kfVal = parseFinite(args.keyframeValue);
            if (kfAt !== null && kfVal !== null && typeof args.keyframeProp === "string" && VALID_KEYFRAME_PROPS.has(args.keyframeProp)) {
              ops.push({
                type: "set_keyframe",
                clipId: clip.id,
                keyframe: {
                  id: genId("kf"),
                  time: clampFinite(kfAt, 0, 0, clip.duration),
                  property: args.keyframeProp as "x" | "y" | "scale" | "rotation" | "opacity" | "volume",
                  value: clampFinite(kfVal, 1, -360, 360),
                  easing: "ease-in-out",
                },
              });
            }
            payload = await commit(ops, "Updated transform", clip.start, clip.trackId);
            break;
          }
          case "set_speed_and_color": {
            const clip = seq.clips.find((c) => c.id === args.clipId);
            if (!clip) return { jsonrpc: "2.0", id, error: { code: -32602, message: "Clip not found" } };
            const rateVal = parseFinite(args.rate);
            const expVal = parseFinite(args.exposure);
            const conVal = parseFinite(args.contrast);
            const satVal = parseFinite(args.saturation);
            const lut = VALID_LUTS.has(args.lut as ColorLut) ? (args.lut as ColorLut) : clip.color.lut;
            const curve =
              typeof args.curve === "string" && VALID_SPEED_CURVES.has(args.curve)
                ? (args.curve as typeof clip.speed.curve)
                : clip.speed.curve;
            payload = await commit(
              [
                {
                  type: "update_clip",
                  clipId: clip.id,
                  patch: {
                    speed: {
                      ...clip.speed,
                      rate: rateVal !== null ? clampFinite(rateVal, clip.speed.rate, 0.25, 8) : clip.speed.rate,
                      curve,
                    },
                    color: {
                      ...clip.color,
                      lut,
                      exposure: expVal !== null ? clampFinite(expVal, clip.color.exposure, -100, 100) : clip.color.exposure,
                      contrast: conVal !== null ? clampFinite(conVal, clip.color.contrast, -100, 100) : clip.color.contrast,
                      saturation: satVal !== null ? clampFinite(satVal, clip.color.saturation, -100, 100) : clip.color.saturation,
                    },
                  },
                },
              ],
              "Graded clip",
              clip.start,
              clip.trackId,
            );
            break;
          }
          case "add_effect_or_transition": {
            const ops: ProjectOp[] = [];
            const start = clampFinite(args.start, 0, 0, 3600);
            const duration = clampFinite(args.duration, 4, 0.2, 600);
            if (typeof args.effectPreset === "string" && VALID_EFFECTS.has(args.effectPreset as EffectPreset)) {
              const fxTrack = seq.tracks.find((t) => t.kind === "effect") ?? seq.tracks[0];
              ops.push({
                type: "add_clip",
                clip: cloneClipDefaults({
                  id: genId("fx"),
                  trackId: fxTrack.id,
                  kind: "effect",
                  name: args.effectPreset,
                  start,
                  duration,
                  effectPreset: args.effectPreset as EffectPreset,
                  effectIntensity: 0.7,
                }),
              });
            }
            if (
              typeof args.clipId === "string" &&
              typeof args.transitionPreset === "string" &&
              VALID_TRANSITIONS.has(args.transitionPreset as TransitionPreset)
            ) {
              ops.push({
                type: "update_clip",
                clipId: args.clipId,
                patch: { transitionIn: { preset: args.transitionPreset as TransitionPreset, duration: 0.35 } },
              });
            }
            payload = await commit(ops, "Added effect/transition", start, "tr_fx1");
            break;
          }
          case "add_music_or_text": {
            const start = clampFinite(args.start, args.kind === "music" ? 0 : 0.5, 0, 3600);
            const duration = clampFinite(args.duration, args.kind === "music" ? 10 : 3.5, 0.2, 600);
            if (args.kind === "music") {
              const a2 =
                seq.tracks.find((t) => t.label === "A2") ?? seq.tracks.find((t) => t.kind === "audio") ?? seq.tracks[0];
              const mId = typeof args.musicId === "string" ? args.musicId.slice(0, 40) : "slate-pulse";
              payload = await commit(
                [
                  {
                    type: "add_clip",
                    clip: cloneClipDefaults({
                      id: genId("aud"),
                      trackId:
                        typeof args.trackId === "string" && seq.tracks.some((t) => t.id === args.trackId)
                          ? args.trackId
                          : a2.id,
                      kind: "audio",
                      name: `${mId} (CC0)`,
                      src: `synth://${mId}`,
                      start,
                      duration,
                      audio: {
                        volume: 0.35,
                        muted: false,
                        fadeIn: 0.5,
                        fadeOut: 1.0,
                        duckUnderDialogue: true,
                        voicePreset: "natural",
                      },
                    }),
                  },
                ],
                `Added music ${mId}`,
                start,
                a2.id,
                "assistant",
              );
            } else {
              const t1 = seq.tracks.find((t) => t.kind === "text") ?? seq.tracks[0];
              const txt = String(args.text ?? "Takebay Overlay").slice(0, 80);
              const yVal = parseFinite(args.y);
              payload = await commit(
                [
                  {
                    type: "add_clip",
                    clip: cloneClipDefaults({
                      id: genId("txt"),
                      trackId:
                        typeof args.trackId === "string" && seq.tracks.some((t) => t.id === args.trackId)
                          ? args.trackId
                          : t1.id,
                      kind: "text",
                      name: txt.slice(0, 18),
                      start,
                      duration,
                      text: txt,
                      transform: {
                        ...cloneClipDefaults({ id: "t", trackId: t1.id, kind: "text", name: "", start: 0, duration: 1 })
                          .transform,
                        y: yVal !== null ? clampFinite(yVal, -0.4, -1, 1) : -0.4,
                      },
                    }),
                  },
                ],
                `Placed text "${txt.slice(0, 16)}"`,
                start,
                t1.id,
                "caption",
              );
            }
            break;
          }
          case "match_style": {
            const plan = buildStyleProfileOps(project, {
              name: typeof args.name === "string" ? args.name.slice(0, 40) : undefined,
              sourceUrl: typeof args.sourceUrl === "string" ? args.sourceUrl.slice(0, 200) : undefined,
              lut: VALID_LUTS.has(args.lut as ColorLut) ? (args.lut as ColorLut) : undefined,
              captionLook: VALID_CAPTION_LOOKS.has(args.captionLook as CaptionLook)
                ? (args.captionLook as CaptionLook)
                : undefined,
              transition: VALID_TRANSITIONS.has(args.transition as TransitionPreset)
                ? (args.transition as TransitionPreset)
                : undefined,
            });
            payload = await commit(plan.ops, plan.summary, 2.0, "tr_fx1", "assistant");
            break;
          }
          case "move_agent_cursor": {
            const tSecRaw = parseFinite(args.timeSec);
            if (tSecRaw === null) {
              return { jsonrpc: "2.0", id, error: { code: -32602, message: "move_agent_cursor requires finite numeric timeSec" } };
            }
            const tSec = clampFinite(tSecRaw, 0, 0, 3600);
            const label = typeof args.label === "string" ? args.label.slice(0, 28) : agentName;
            const role = typeof args.role === "string" && VALID_ROLES.has(args.role) ? (args.role as typeof agentRole) : agentRole;
            const trackId =
              typeof args.trackId === "string" && seq.tracks.some((t) => t.id === args.trackId)
                ? args.trackId
                : (seq.tracks[1]?.id ?? seq.tracks[0].id);
            const next = await store.mutateRoom(
              room.roomId,
              [
                {
                  type: "move_cursor",
                  cursor: {
                    id: `cur_${label.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10) || "ext"}`,
                    role,
                    label,
                    timeSec: tSec,
                    trackId,
                    tool:
                      role === "editor"
                        ? "scissors"
                        : role === "captioner"
                          ? "caption"
                          : role === "logger"
                            ? "logger"
                            : "pointer",
                    statusText: typeof args.statusText === "string" ? args.statusText.slice(0, 28) : "Active",
                    active: true,
                    updatedAt: Date.now(),
                  },
                },
              ],
              role,
              label,
              `Moved cursor to ${tSec.toFixed(1)}s`,
            );
            payload = { roomId: next.roomId, revision: next.revision, cursor: { label, timeSec: tSec, trackId } };
            break;
          }
          case "inspect_frame": {
            const tSec = clampFinite(args.timeSec, 0, 0, 3600);
            payload = inspectFrameScene(
              project,
              tSec,
              typeof args.sequenceId === "string" ? args.sequenceId : undefined,
            );
            break;
          }
          case "export_timeline": {
            const rawFmt = args.format as ExportFormat;
            const format: ExportFormat = VALID_EXPORT_FORMATS.has(rawFmt) ? rawFmt : "fcpxml";
            const out = runExport(project, format, typeof args.sequenceId === "string" ? args.sequenceId : undefined);
            payload = {
              filename: out.filename,
              mime: out.mime,
              bytes: out.content.length,
              preview: out.content.slice(0, 1200),
            };
            break;
          }
          case "import_video_url":
          case "auto_edit_video": {
            const isImport = toolName === "import_video_url";
            const rawUrl = typeof args.url === "string" ? args.url.trim() : "";
            let targetAssetId = typeof args.assetId === "string" ? args.assetId : undefined;
            let probed: ProbedMediaResult | null = null;
            const ops: ProjectOp[] = [];
            let workingProject = project;

            const safeSilences = Array.isArray(args.silenceIntervals)
              ? args.silenceIntervals
                  .slice(0, 300)
                  .map((s) => s as { start?: unknown; end?: unknown })
                  .filter((s) => typeof s.start === "number" && typeof s.end === "number" && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
                  .map((s) => ({ start: Number(s.start), end: Number(s.end) }))
              : undefined;
            const safeScenes = Array.isArray(args.sceneCuts)
              ? args.sceneCuts
                  .slice(0, 300)
                  .filter((n): n is number => typeof n === "number" && Number.isFinite(n) && n > 0)
                  .map((n) => Number(n.toFixed(2)))
              : undefined;

            if (rawUrl) {
              if (!/^https?:\/\//i.test(rawUrl) && !rawUrl.startsWith("/media/")) {
                return { jsonrpc: "2.0", id, error: { code: -32602, message: "Only http(s):// or /media/ video URLs are supported." } };
              }
              if (/^https?:\/\//i.test(rawUrl) && store.probeMediaUrl) {
                try {
                  probed = await store.probeMediaUrl(rawUrl);
                } catch (probeErr) {
                  probed = { ok: false, url: rawUrl, error: probeErr instanceof Error ? probeErr.message : "Probe failed" };
                }
              }

              if (probed && !probed.ok && probed.requiresLocalBridge) {
                payload = {
                  ok: false,
                  requiresLocalBridge: true,
                  url: rawUrl,
                  oembedTitle: probed.oembedTitle,
                  suggestedCommand: probed.suggestedCommand,
                  message: "This page URL requires local yt-dlp + FFmpeg download via packages/mcp-bridge/takebay-mcp.mjs.",
                };
                break;
              }
              if (probed && !probed.ok && typeof args.duration !== "number") {
                return { jsonrpc: "2.0", id, error: { code: -32602, message: probed.error || "Unable to probe remote video URL." } };
              }

              const assetId = genId("asset");
              const urlPathName = (() => {
                try {
                  const u = new URL(rawUrl, "https://takebay.vercel.app");
                  return u.pathname.split("/").filter(Boolean).pop() || "imported-video.mp4";
                } catch {
                  return "imported-video.mp4";
                }
              })();
              const assetName = (
                typeof args.name === "string" && args.name.trim()
                  ? args.name.trim()
                  : (probed?.oembedTitle || probed?.name || urlPathName)
              ).slice(0, 60);
              const duration = clampFinite(args.duration ?? probed?.duration, 15, 0.5, 36000);
              const width = Math.round(clampFinite(args.width ?? probed?.width, 1280, 160, 4096));
              const height = Math.round(clampFinite(args.height ?? probed?.height, 720, 160, 4096));
              const fps = Math.round(clampFinite(args.fps ?? probed?.fps, 30, 10, 120));
              const hasAudio = typeof args.hasAudio === "boolean" ? args.hasAudio : (probed?.hasAudio ?? true);
              const sizeBytes = typeof args.sizeBytes === "number" && Number.isFinite(args.sizeBytes) ? args.sizeBytes : probed?.sizeBytes;

              const importedAsset = {
                id: assetId,
                name: assetName,
                kind: "video" as const,
                src: rawUrl,
                sourceUrl: rawUrl,
                sizeBytes,
                mime: probed?.mime || "video/mp4",
                duration,
                width,
                height,
                fps,
                hasAudio,
                speaker: "Speaker 1",
                cameraLabel: "URL",
                takes: 1,
                waveform: Array.from({ length: 64 }, (_, i) => Number((0.28 + 0.55 * Math.abs(Math.sin(i * 0.4))).toFixed(2))),
                silenceIntervals: safeSilences,
                sceneCuts: safeScenes,
                transcript: [],
                tags: ["url-import"],
                addedAt: Date.now(),
              };

              ops.push({ type: "add_asset", asset: importedAsset });
              workingProject = {
                ...project,
                assets: [...project.assets, importedAsset],
              };
              targetAssetId = assetId;
            }

            const shouldAutoEdit = isImport ? args.autoEdit !== false : true;
            let summary = rawUrl ? `Imported ${rawUrl}` : "No-op";
            let clipsCreated = 0;

            if (shouldAutoEdit) {
              const rawStyle = String(args.style ?? "viral-shorts");
              const style: AutoEditStyle =
                rawStyle === "youtube-fast" || rawStyle === "podcast-clean" || rawStyle === "cinematic"
                  ? rawStyle
                  : "viral-shorts";
              const rawAr = args.aspectRatio as AspectRatio;
              const aspectRatio: AspectRatio | undefined = VALID_ASPECT_RATIOS.has(rawAr) ? rawAr : undefined;
              const captionLook: CaptionLook | undefined = VALID_CAPTION_LOOKS.has(args.captionLook as CaptionLook)
                ? (args.captionLook as CaptionLook)
                : undefined;
              const plan = buildAutoEditPlan(workingProject, {
                assetId: targetAssetId,
                style,
                aspectRatio,
                targetDurationSec: parseFinite(args.targetDurationSec) ?? undefined,
                captionLook,
                addMusic: args.addMusic !== false,
                silenceIntervals: safeSilences,
                sceneCuts: safeScenes,
                clearExisting: true,
              });
              ops.push(...plan.ops);
              summary = plan.summary;
              clipsCreated = plan.ops.filter((o) => o.type === "add_clip" && o.clip.kind === "video").length;
            }

            const res = await commit(ops, summary, 0.2, "tr_v1", shouldAutoEdit ? "scissors" : "logger");
            const freshRoom = await store.getRoom(res.roomId);
            const ffmpegPlan = freshRoom ? buildFfmpegRenderPlan(freshRoom.project) : null;
            payload = {
              ...res,
              assetId: targetAssetId,
              probed,
              clipsCreated,
              ffmpegCommand: ffmpegPlan?.shellCommand,
              totalDurationSec: ffmpegPlan?.totalDurationSec,
            };
            break;
          }
          case "analyze_media_ffmpeg": {
            const asset = project.assets.find((a) => a.id === args.assetId);
            if (!asset) return { jsonrpc: "2.0", id, error: { code: -32602, message: "Asset not found" } };
            const safeSilences = Array.isArray(args.silenceIntervals)
              ? args.silenceIntervals
                  .slice(0, 300)
                  .map((s) => s as { start?: unknown; end?: unknown })
                  .filter((s) => typeof s.start === "number" && typeof s.end === "number" && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
                  .map((s) => ({ start: Number(s.start), end: Number(s.end) }))
              : asset.silenceIntervals ?? [];
            const safeScenes = Array.isArray(args.sceneCuts)
              ? args.sceneCuts
                  .slice(0, 300)
                  .filter((n): n is number => typeof n === "number" && Number.isFinite(n) && n > 0)
                  .map((n) => Number(n.toFixed(2)))
              : asset.sceneCuts ?? [];

            const updatedAsset = { ...asset, silenceIntervals: safeSilences, sceneCuts: safeScenes };
            const res = await commit(
              [
                { type: "add_asset", asset: updatedAsset },
                {
                  type: "add_crew_step",
                  step: {
                    id: genId("step"),
                    role: "logger",
                    agentName,
                    label: `FFmpeg analyzed ${asset.name}`,
                    detail: `${safeSilences.length} silences · ${safeScenes.length} scene cuts`,
                    status: "done",
                    timestamp: Date.now(),
                  },
                },
              ],
              `Analyzed ${asset.name}`,
              0,
              "tr_v1",
              "logger",
            );
            payload = {
              ...res,
              assetId: asset.id,
              silenceCount: safeSilences.length,
              sceneCutCount: safeScenes.length,
              ffmpegArgs: [
                "-i",
                asset.sourceUrl || asset.src,
                "-af",
                "silencedetect=noise=-32dB:d=0.45",
                "-vf",
                "select='gt(scene,0.32)',showinfo",
                "-f",
                "null",
                "-",
              ],
            };
            break;
          }
          case "export_ffmpeg_render": {
            const preset =
              args.preset === "ultrafast" || args.preset === "medium" ? args.preset : "fast";
            const plan = buildFfmpegRenderPlan(
              project,
              typeof args.sequenceId === "string" ? args.sequenceId : undefined,
              {
                outputPath: typeof args.outputPath === "string" ? args.outputPath.slice(0, 200) : undefined,
                preset,
                crf: parseFinite(args.crf) ?? 24,
                includeAudio: typeof args.includeAudio === "boolean" ? args.includeAudio : undefined,
              },
            );
            payload = {
              filename: plan.filename,
              outputPath: plan.outputPath,
              width: plan.width,
              height: plan.height,
              fps: plan.fps,
              clipCount: plan.clipCount,
              totalDurationSec: plan.totalDurationSec,
              inputs: plan.inputs,
              args: plan.args,
              filterComplex: plan.filterComplex,
              shellCommand: plan.shellCommand,
              srtPreview: plan.srtContent.slice(0, 800),
            };
            break;
          }
        }

        const text = typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text }],
            structuredContent: payload,
            isError: false,
          },
        };
      }
      default: {
        return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${req.method}` } };
      }
    }
  } catch (err) {
    return {
      jsonrpc: "2.0",
      id,
      error: {
        code: -32000,
        message: err instanceof Error ? err.message : "Internal MCP handler error",
      },
    };
  }
}
