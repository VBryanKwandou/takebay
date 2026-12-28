import {
  AspectRatio,
  CaptionLook,
  ColorLut,
  DEFAULT_CAPTION_STYLE,
  EffectPreset,
  ProjectOp,
  TransitionPreset,
  cloneClipDefaults,
  createDefaultTracks,
  genId,
} from "../engine/types";
import { getActiveSequence, getSequenceDuration, inspectFrameScene } from "../engine/ops";
import {
  buildMulticamOps,
  buildRoughCutPlan,
  buildStyleProfileOps,
  generateShortCandidates,
  materializeShortSequence,
} from "../engine/automation";
import { ExportFormat, runExport } from "../engine/exporters";
import { createRoom, getRoom, isValidRoomId, mutateRoom, verifyWriteToken } from "./store";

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
];

export interface McpCallContext {
  roomId?: string | null;
  token?: string | null;
  agentName?: string;
  agentRole?: "director" | "logger" | "editor" | "captioner" | "assistant" | "external";
}

const READ_ONLY_TOOLS = new Set(["get_project", "search_footage", "inspect_frame", "export_timeline"]);

export async function handleMcpRequest(req: JsonRpcRequest, ctx: McpCallContext): Promise<JsonRpcResponse> {
  const id = req.id ?? null;

  try {
    switch (req.method) {
      case "initialize": {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2025-03-26",
            serverInfo: { name: "takebay", version: "1.0.0" },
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
        const room = ctx.roomId && isValidRoomId(ctx.roomId) ? await getRoom(ctx.roomId) : null;
        return {
          jsonrpc: "2.0",
          id,
          result: {
            contents: [{ uri, mimeType: "application/json", text: JSON.stringify(room?.project ?? { note: "Provide ?room=<roomId>" }, null, 2) }],
          },
        };
      }
      case "prompts/list": {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            prompts: [
              { name: "rough_cut_and_captions", description: "Log takes, cut fillers, assemble rough cut, and add bold-pop captions." },
              { name: "clip_to_shorts", description: "Rank 10 vertical 9:16 shorts and open the top hook in its own sequence." },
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
        const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
        const toolDef = MCP_TOOLS.find((t) => t.name === toolName);
        if (!toolDef) {
          return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${toolName}` } };
        }

        const requestedRoom = typeof args.roomId === "string" && isValidRoomId(args.roomId) ? args.roomId : ctx.roomId;
        let room = requestedRoom && isValidRoomId(requestedRoom) ? await getRoom(requestedRoom) : null;

        if (!room) {
          if (!requestedRoom) {
            room = await createRoom({ mode: "starter", name: "MCP Live Session" });
          } else {
            return { jsonrpc: "2.0", id, error: { code: -32004, message: `Room "${requestedRoom}" not found.` } };
          }
        }

        // Enforce write token on mutations when caller supplied an existing room
        if (!READ_ONLY_TOOLS.has(toolName) && requestedRoom) {
          const valid = verifyWriteToken(room.writeToken, ctx.token);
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
        const agentRole = ctx.agentRole ?? "external";
        const project = room.project;
        const seq = getActiveSequence(project);

        const commit = async (ops: ProjectOp[], summary: string, cursorTime?: number, cursorTrackId?: string, toolIcon: "pointer" | "scissors" | "caption" | "logger" | "assistant" = "pointer") => {
          const withCursor: ProjectOp[] = [
            ...ops,
            {
              type: "move_cursor",
              cursor: {
                id: `cur_${agentName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10) || "ext"}`,
                role: agentRole,
                label: agentName,
                timeSec: typeof cursorTime === "number" ? cursorTime : Math.min(2, getSequenceDuration(seq)),
                trackId: cursorTrackId ?? seq.tracks[1]?.id ?? seq.tracks[0]?.id ?? "tr_v1",
                tool: toolIcon,
                statusText: summary.slice(0, 28),
                active: true,
                updatedAt: Date.now(),
              },
            },
          ];
          const next = await mutateRoom(room!.roomId, withCursor, agentRole, agentName, summary);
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
              assets: project.assets.map((a) => ({ id: a.id, name: a.name, kind: a.kind, duration: a.duration, takes: a.takes, words: a.transcript.length })),
              shortsCount: project.shorts.length,
              topShorts: project.shorts.slice(0, 5),
              crewSteps: project.crewSteps.slice(-8),
            };
            break;
          }
          case "create_sequence": {
            const ar = (args.aspectRatio as AspectRatio) ?? "9:16";
            const newSeq = {
              id: genId("seq"),
              name: String(args.name).slice(0, 40),
              aspectRatio: ar,
              width: ar === "16:9" ? 1920 : 1080,
              height: ar === "9:16" ? 1920 : ar === "4:5" ? 1350 : 1080,
              fps: 30,
              tracks: createDefaultTracks(),
              clips: [],
              markers: [],
            };
            const res = await commit([{ type: "create_sequence", sequence: newSeq, activate: args.activate !== false }], `Created sequence ${newSeq.name}`, 0);
            payload = { ...res, sequenceId: newSeq.id };
            break;
          }
          case "switch_sequence": {
            payload = await commit([{ type: "switch_sequence", sequenceId: String(args.sequenceId) }], "Switched sequence");
            break;
          }
          case "set_aspect_ratio": {
            const ar = args.aspectRatio as AspectRatio;
            payload = await commit([{ type: "set_aspect_ratio", aspectRatio: ar }], `Ratio ${ar}`);
            break;
          }
          case "add_media": {
            const assetId = genId("asset");
            const kind = (args.kind as "video" | "audio" | "image") ?? "video";
            const asset = {
              id: assetId,
              name: String(args.name).slice(0, 60),
              kind,
              src: typeof args.src === "string" && args.src ? args.src : "procedural://cam-a",
              duration: Math.max(1, Number(args.duration ?? 15)),
              width: 1920,
              height: 1080,
              fps: 30,
              hasAudio: kind !== "image",
              speaker: typeof args.speaker === "string" ? args.speaker : "Speaker 1",
              cameraLabel: typeof args.cameraLabel === "string" ? args.cameraLabel : "Cam",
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
            const step = {
              id: genId("step"),
              role: "logger" as const,
              agentName,
              label: `${asset?.name ?? args.assetId}: ${Number(args.takes ?? asset?.takes ?? 3)} takes`,
              detail: String(args.notes ?? "Indexed via MCP"),
              status: "done" as const,
              timestamp: Date.now(),
            };
            payload = await commit([{ type: "add_crew_step", step }], `Logged takes`, 1.0, seq.tracks[0]?.id, "logger");
            break;
          }
          case "search_footage": {
            const q = String(args.query ?? "").toLowerCase();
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
            const plan = buildRoughCutPlan(project, typeof args.assetId === "string" ? args.assetId : undefined, {
              removeFillers: args.removeFillers !== false,
              addCaptions: args.addCaptions !== false,
              targetPacingSec: typeof args.targetPacingSec === "number" ? args.targetPacingSec : undefined,
              captionLook: args.captionLook as CaptionLook | undefined,
            });
            payload = await commit(plan.ops, plan.summary, 3.0, "tr_v1", "scissors");
            break;
          }
          case "generate_shorts": {
            const shorts = generateShortCandidates(project, {
              count: typeof args.count === "number" ? args.count : 10,
              aspectRatio: (args.aspectRatio as AspectRatio) ?? "9:16",
              captionLook: (args.captionLook as CaptionLook) ?? "bold-pop",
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
            const res = await commit([{ type: "set_shorts", shorts }, { type: "add_crew_step", step }], `Generated ${shorts.length} shorts`, 2.0, "tr_v1", "assistant");
            payload = { ...res, count: shorts.length, shorts: shorts.slice(0, 10) };
            break;
          }
          case "open_short_sequence": {
            const mat = materializeShortSequence(project, String(args.candidateId));
            if (!mat) return { jsonrpc: "2.0", id, error: { code: -32602, message: "Short candidate not found" } };
            const res = await commit(mat.ops, `Opened ${mat.sequence.name}`, 0.5, "tr_v1", "scissors");
            payload = { ...res, sequenceId: mat.sequence.id };
            break;
          }
          case "add_clip": {
            const kind = args.kind as "video" | "image" | "text" | "caption" | "audio" | "effect";
            const fallbackTrack =
              kind === "audio"
                ? seq.tracks.find((t) => t.kind === "audio")
                : kind === "text" || kind === "caption"
                  ? seq.tracks.find((t) => t.kind === "text")
                  : kind === "effect"
                    ? seq.tracks.find((t) => t.kind === "effect")
                    : seq.tracks.find((t) => t.kind === "video");
            const trackId = typeof args.trackId === "string" && seq.tracks.some((t) => t.id === args.trackId) ? args.trackId : (fallbackTrack?.id ?? seq.tracks[0].id);
            const clip = cloneClipDefaults({
              id: genId("clip"),
              trackId,
              kind,
              name: String(args.name).slice(0, 48),
              start: Number(args.start ?? 0),
              duration: Math.max(0.2, Number(args.duration ?? 3)),
              inPoint: Number(args.inPoint ?? 0),
              assetId: typeof args.assetId === "string" ? args.assetId : undefined,
              src: typeof args.src === "string" ? args.src : undefined,
              text: typeof args.text === "string" ? args.text : undefined,
              captionStyle: kind === "caption" ? { ...DEFAULT_CAPTION_STYLE } : undefined,
            });
            const res = await commit([{ type: "add_clip", clip }], `Added ${clip.name}`, clip.start, trackId, kind === "caption" ? "caption" : "pointer");
            payload = { ...res, clipId: clip.id };
            break;
          }
          case "move_clip": {
            payload = await commit(
              [{ type: "move_clip", clipId: String(args.clipId), start: Number(args.start), trackId: typeof args.trackId === "string" ? args.trackId : undefined }],
              `Moved clip to ${Number(args.start).toFixed(1)}s`,
              Number(args.start),
            );
            break;
          }
          case "trim_clip": {
            payload = await commit(
              [
                {
                  type: "trim_clip",
                  clipId: String(args.clipId),
                  start: typeof args.start === "number" ? args.start : undefined,
                  duration: typeof args.duration === "number" ? args.duration : undefined,
                  inPoint: typeof args.inPoint === "number" ? args.inPoint : undefined,
                },
              ],
              "Trimmed clip",
              typeof args.start === "number" ? args.start : undefined,
              undefined,
              "scissors",
            );
            break;
          }
          case "split_clip": {
            const atTime = Number(args.atTime);
            const target = seq.clips.find((c) => c.id === args.clipId);
            payload = await commit(
              [{ type: "split_clip", clipId: String(args.clipId), atTime }],
              `Split at ${atTime.toFixed(1)}s`,
              atTime,
              target?.trackId,
              "scissors",
            );
            break;
          }
          case "delete_clip": {
            payload = await commit([{ type: "delete_clip", clipId: String(args.clipId) }], "Deleted clip", undefined, undefined, "scissors");
            break;
          }
          case "ripple_delete": {
            payload = await commit([{ type: "ripple_delete", clipId: String(args.clipId) }], "Ripple deleted clip", undefined, undefined, "scissors");
            break;
          }
          case "batch_ops": {
            const ops = Array.isArray(args.ops) ? (args.ops as ProjectOp[]) : [];
            payload = await commit(ops, String(args.label ?? `Applied ${ops.length} ops`));
            break;
          }
          case "sync_multicam": {
            const plan = buildMulticamOps(project, Array.isArray(args.assetIds) ? (args.assetIds as string[]) : undefined);
            payload = await commit(plan.ops, plan.summary, 3.2, "tr_v2", "scissors");
            break;
          }
          case "switch_camera_angle": {
            const asset = project.assets.find((a) => a.id === args.assetId);
            if (!asset) return { jsonrpc: "2.0", id, error: { code: -32602, message: "Asset not found" } };
            payload = await commit(
              [{ type: "update_clip", clipId: String(args.clipId), patch: { assetId: asset.id, src: asset.src, name: asset.name } }],
              `Switched to ${asset.name}`,
            );
            break;
          }
          case "auto_reframe": {
            const ar = args.aspectRatio as AspectRatio;
            const ops: ProjectOp[] = [{ type: "set_aspect_ratio", aspectRatio: ar }];
            for (const c of seq.clips) {
              if (c.kind === "video") {
                ops.push({ type: "update_clip", clipId: c.id, patch: { transform: { ...c.transform, x: 0, y: 0, scale: ar === "9:16" ? 1.15 : 1 } } });
              }
            }
            payload = await commit(ops, `Auto-reframed ${ar}`, 0.5, "tr_v1", "assistant");
            break;
          }
          case "set_transcript": {
            payload = await commit(
              [{ type: "set_transcript", assetId: String(args.assetId), words: (args.words as never[]) ?? [] }],
              "Updated transcript",
              0,
              "tr_t1",
              "logger",
            );
            break;
          }
          case "edit_by_transcript": {
            payload = await commit(
              [{ type: "cut_transcript_words", assetId: String(args.assetId), wordIds: (args.wordIds as string[]) ?? [], cut: Boolean(args.cut) }],
              args.cut ? "Cut transcript words" : "Restored transcript words",
              0,
              "tr_t1",
              "scissors",
            );
            break;
          }
          case "add_captions": {
            const t1 = seq.tracks.find((t) => t.kind === "text") ?? seq.tracks[0];
            const look = (args.look as CaptionLook) ?? "bold-pop";
            const start = typeof args.start === "number" ? args.start : 0;
            const duration = typeof args.duration === "number" ? args.duration : Math.min(8, getSequenceDuration(seq));
            const asset = project.assets.find((a) => a.transcript.length > 0);
            const clip = cloneClipDefaults({
              id: genId("cap"),
              trackId: t1.id,
              kind: "caption",
              name: `Captions (${look})`,
              assetId: asset?.id,
              start,
              duration,
              text: typeof args.text === "string" ? args.text : asset?.transcript.slice(0, 12).map((w) => w.text).join(" ") ?? "Takebay live captions",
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
                ops.push({
                  type: "update_clip",
                  clipId: c.id,
                  patch: {
                    captionStyle: {
                      ...c.captionStyle,
                      look: (args.look as CaptionLook) ?? c.captionStyle.look,
                      y: typeof args.y === "number" ? args.y : c.captionStyle.y,
                      uppercase: typeof args.uppercase === "boolean" ? args.uppercase : c.captionStyle.uppercase,
                      highlightColor: typeof args.highlightColor === "string" ? args.highlightColor : c.captionStyle.highlightColor,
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
            const ops: ProjectOp[] = [
              {
                type: "update_clip",
                clipId: clip.id,
                patch: {
                  transform: {
                    ...clip.transform,
                    x: typeof args.x === "number" ? args.x : clip.transform.x,
                    y: typeof args.y === "number" ? args.y : clip.transform.y,
                    scale: typeof args.scale === "number" ? args.scale : clip.transform.scale,
                    rotation: typeof args.rotation === "number" ? args.rotation : clip.transform.rotation,
                    opacity: typeof args.opacity === "number" ? args.opacity : clip.transform.opacity,
                  },
                },
              },
            ];
            if (typeof args.keyframeAt === "number" && typeof args.keyframeProp === "string" && typeof args.keyframeValue === "number") {
              ops.push({
                type: "set_keyframe",
                clipId: clip.id,
                keyframe: {
                  id: genId("kf"),
                  time: args.keyframeAt,
                  property: args.keyframeProp as "x" | "y" | "scale" | "rotation" | "opacity" | "volume",
                  value: args.keyframeValue,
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
            payload = await commit(
              [
                {
                  type: "update_clip",
                  clipId: clip.id,
                  patch: {
                    speed: {
                      ...clip.speed,
                      rate: typeof args.rate === "number" ? Math.max(0.25, Math.min(8, args.rate)) : clip.speed.rate,
                      curve: (args.curve as typeof clip.speed.curve) ?? clip.speed.curve,
                    },
                    color: {
                      ...clip.color,
                      lut: (args.lut as ColorLut) ?? clip.color.lut,
                      exposure: typeof args.exposure === "number" ? args.exposure : clip.color.exposure,
                      contrast: typeof args.contrast === "number" ? args.contrast : clip.color.contrast,
                      saturation: typeof args.saturation === "number" ? args.saturation : clip.color.saturation,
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
            if (typeof args.effectPreset === "string") {
              const fxTrack = seq.tracks.find((t) => t.kind === "effect") ?? seq.tracks[0];
              ops.push({
                type: "add_clip",
                clip: cloneClipDefaults({
                  id: genId("fx"),
                  trackId: fxTrack.id,
                  kind: "effect",
                  name: args.effectPreset,
                  start: typeof args.start === "number" ? args.start : 0,
                  duration: typeof args.duration === "number" ? args.duration : 4,
                  effectPreset: args.effectPreset as EffectPreset,
                  effectIntensity: 0.7,
                }),
              });
            }
            if (typeof args.clipId === "string" && typeof args.transitionPreset === "string") {
              ops.push({
                type: "update_clip",
                clipId: args.clipId,
                patch: { transitionIn: { preset: args.transitionPreset as TransitionPreset, duration: 0.35 } },
              });
            }
            payload = await commit(ops, "Added effect/transition", Number(args.start ?? 0), "tr_fx1");
            break;
          }
          case "add_music_or_text": {
            if (args.kind === "music") {
              const a2 = seq.tracks.find((t) => t.label === "A2") ?? seq.tracks.find((t) => t.kind === "audio") ?? seq.tracks[0];
              const mId = typeof args.musicId === "string" ? args.musicId : "slate-pulse";
              payload = await commit(
                [
                  {
                    type: "add_clip",
                    clip: cloneClipDefaults({
                      id: genId("aud"),
                      trackId: typeof args.trackId === "string" ? args.trackId : a2.id,
                      kind: "audio",
                      name: `${mId} (CC0)`,
                      src: `synth://${mId}`,
                      start: Number(args.start ?? 0),
                      duration: Number(args.duration ?? 10),
                      audio: { volume: 0.35, muted: false, fadeIn: 0.5, fadeOut: 1.0, duckUnderDialogue: true, voicePreset: "natural" },
                    }),
                  },
                ],
                `Added music ${mId}`,
                Number(args.start ?? 0),
                a2.id,
                "assistant",
              );
            } else {
              const t1 = seq.tracks.find((t) => t.kind === "text") ?? seq.tracks[0];
              const txt = String(args.text ?? "Takebay Overlay").slice(0, 80);
              payload = await commit(
                [
                  {
                    type: "add_clip",
                    clip: cloneClipDefaults({
                      id: genId("txt"),
                      trackId: typeof args.trackId === "string" ? args.trackId : t1.id,
                      kind: "text",
                      name: txt.slice(0, 18),
                      start: Number(args.start ?? 0.5),
                      duration: Number(args.duration ?? 3.5),
                      text: txt,
                      transform: { ...cloneClipDefaults({ id: "t", trackId: t1.id, kind: "text", name: "", start: 0, duration: 1 }).transform, y: typeof args.y === "number" ? args.y : -0.4 },
                    }),
                  },
                ],
                `Placed text "${txt.slice(0, 16)}"`,
                Number(args.start ?? 0.5),
                t1.id,
                "caption",
              );
            }
            break;
          }
          case "match_style": {
            const plan = buildStyleProfileOps(project, {
              name: typeof args.name === "string" ? args.name : undefined,
              sourceUrl: typeof args.sourceUrl === "string" ? args.sourceUrl : undefined,
              lut: args.lut as ColorLut | undefined,
              captionLook: args.captionLook as CaptionLook | undefined,
              transition: args.transition as TransitionPreset | undefined,
            });
            payload = await commit(plan.ops, plan.summary, 2.0, "tr_fx1", "assistant");
            break;
          }
          case "move_agent_cursor": {
            const label = typeof args.label === "string" ? args.label : agentName;
            const role = (args.role as typeof agentRole) ?? agentRole;
            const tSec = Number(args.timeSec ?? 0);
            const trackId = typeof args.trackId === "string" ? args.trackId : seq.tracks[1]?.id ?? seq.tracks[0].id;
            const next = await mutateRoom(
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
                    tool: role === "editor" ? "scissors" : role === "captioner" ? "caption" : role === "logger" ? "logger" : "pointer",
                    statusText: typeof args.statusText === "string" ? args.statusText : "Active",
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
            payload = inspectFrameScene(project, Number(args.timeSec ?? 0), typeof args.sequenceId === "string" ? args.sequenceId : undefined);
            break;
          }
          case "export_timeline": {
            const format = (args.format as ExportFormat) ?? "fcpxml";
            const out = runExport(project, format, typeof args.sequenceId === "string" ? args.sequenceId : undefined);
            payload = { filename: out.filename, mime: out.mime, bytes: out.content.length, preview: out.content.slice(0, 1200) };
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
