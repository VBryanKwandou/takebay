import {
  DEFAULT_CAPTION_STYLE,
  MediaAsset,
  TakebayProject,
  TranscriptWord,
  cloneClipDefaults,
  createDefaultTracks,
} from "./types";
import { generateShortCandidates } from "./automation";

function makeWave(seed: number, length = 72): number[] {
  const out: number[] = [];
  let s = seed;
  for (let i = 0; i < length; i++) {
    s = (s * 16807) % 2147483647;
    const base = 0.25 + ((s % 100) / 100) * 0.65;
    const phrase = 0.6 + 0.4 * Math.abs(Math.sin(i * 0.28 + seed));
    out.push(Number(Math.min(1, base * phrase).toFixed(2)));
  }
  return out;
}

function buildWords(script: string, startSec: number, stepSec: number, speaker: string, take: number, prefix: string): TranscriptWord[] {
  const fillers = new Set(["um", "uh", "like"]);
  return script.split(/\s+/).map((tok, i) => {
    const clean = tok.toLowerCase().replace(/[^\w]/g, "");
    const start = Number((startSec + i * stepSec).toFixed(2));
    return {
      id: `${prefix}_w${i}`,
      text: tok,
      start,
      end: Number((start + stepSec * 0.88).toFixed(2)),
      speaker,
      take,
      filler: fillers.has(clean),
      cut: false,
    };
  });
}

export function createSampleAssets(): MediaAsset[] {
  const now = 1760000000000;
  return [
    {
      id: "asset_s351",
      name: "S351.MOV",
      kind: "video",
      src: "procedural://cam-a",
      duration: 26,
      width: 1920,
      height: 1080,
      fps: 30,
      hasAudio: true,
      speaker: "Host A",
      cameraLabel: "Cam A",
      takes: 5,
      waveform: makeWave(101, 80),
      palette: ["#1F2B38", "#D8893A", "#E9D9C3"],
      tags: ["studio", "talking-head", "main"],
      addedAt: now - 180000,
      transcript: buildWords(
        "Okay, um this is take five. Wait until you see how fast the timeline splits when every agent works on the same frame. Uh first we log five takes, drop dead air, and lock the hook inside three seconds. Like no manual slicing at midnight anymore. Captions snap right onto every word and you can hand off straight to Premiere or Resolve.",
        0.2,
        0.44,
        "Host A",
        5,
        "s351",
      ),
    },
    {
      id: "asset_s352",
      name: "CAM_B_WIDE.MOV",
      kind: "video",
      src: "procedural://cam-b",
      duration: 22,
      width: 1920,
      height: 1080,
      fps: 30,
      hasAudio: true,
      speaker: "Host B",
      cameraLabel: "Cam B",
      takes: 3,
      waveform: makeWave(217, 72),
      palette: ["#152429", "#26A9E0", "#DCE7EE"],
      tags: ["multicam", "wide", "desk"],
      addedAt: now - 150000,
      transcript: buildWords(
        "Look at the wide angle when Host B answers. Any external MCP client connects over HTTP and pushes edits live into this browser window. You watch the cursor move, inspect the frame overlap, and confirm the cut before exporting MP4 or CapCut drafts.",
        0.2,
        0.46,
        "Host B",
        3,
        "s352",
      ),
    },
    {
      id: "asset_broll",
      name: "BROLL_RIG.MOV",
      kind: "video",
      src: "procedural://broll-desk",
      duration: 18,
      width: 1920,
      height: 1080,
      fps: 60,
      hasAudio: false,
      speaker: "B-Roll",
      cameraLabel: "Detail",
      takes: 2,
      waveform: makeWave(307, 48),
      palette: ["#1B1D22", "#E5A428", "#C8CCD4"],
      tags: ["b-roll", "insert", "macro"],
      addedAt: now - 120000,
      transcript: [],
    },
  ];
}

export function createStarterProject(roomId: string, name = "Launch Cut · Episode 12"): TakebayProject {
  const now = 1760000000000;
  const assets = createSampleAssets();
  const tracks = createDefaultTracks();
  const s351 = assets[0];
  const s352 = assets[1];
  const broll = assets[2];

  const clips = [
    // V2 B-Roll overlays (Selects-style vertical purple-free amber/cyan pills)
    cloneClipDefaults({
      id: "clip_ov_1",
      trackId: "tr_v2",
      kind: "video",
      name: "BROLL_RIG #1",
      assetId: broll.id,
      src: broll.src,
      start: 0.4,
      duration: 1.6,
      inPoint: 1.2,
      colorTag: "#5E8BE0",
      transform: { ...cloneClipDefaults({ id: "t", trackId: "tr_v2", kind: "video", name: "", start: 0, duration: 1 }).transform, scale: 1.0 },
    }),
    cloneClipDefaults({
      id: "clip_ov_2",
      trackId: "tr_v2",
      kind: "video",
      name: "BROLL_RIG #2",
      assetId: broll.id,
      src: broll.src,
      start: 2.3,
      duration: 1.5,
      inPoint: 4.5,
      colorTag: "#5E8BE0",
    }),
    cloneClipDefaults({
      id: "clip_ov_3",
      trackId: "tr_v2",
      kind: "video",
      name: "BROLL_RIG #3",
      assetId: broll.id,
      src: broll.src,
      start: 10.6,
      duration: 2.2,
      inPoint: 8.2,
      colorTag: "#26A9E0",
    }),

    // V1 Main rough cut pieces
    cloneClipDefaults({
      id: "clip_v1_1",
      trackId: "tr_v1",
      kind: "video",
      name: "S351.MOV #1",
      assetId: s351.id,
      src: s351.src,
      start: 0,
      duration: 2.6,
      inPoint: 0.2,
      colorTag: "#E5A428",
      lastEditedBy: "logger",
      lastEditedAgent: "Logger",
      lastEditedAt: now - 30000,
      keyframes: [
        { id: "kf_1", time: 0, property: "scale", value: 1.0, easing: "ease-out" },
        { id: "kf_2", time: 2.6, property: "scale", value: 1.07, easing: "ease-in-out" },
      ],
    }),
    cloneClipDefaults({
      id: "clip_v1_2",
      trackId: "tr_v1",
      kind: "video",
      name: "S351.MOV #2",
      assetId: s351.id,
      src: s351.src,
      start: 2.6,
      duration: 2.4,
      inPoint: 4.2,
      colorTag: "#26B87A",
      transitionIn: { preset: "zoom-in", duration: 0.25 },
      lastEditedBy: "editor",
      lastEditedAgent: "Editor",
      lastEditedAt: now - 25000,
    }),
    cloneClipDefaults({
      id: "clip_v1_3",
      trackId: "tr_v1",
      kind: "video",
      name: "CAM_B_WIDE #1",
      assetId: s352.id,
      src: s352.src,
      start: 5.0,
      duration: 3.1,
      inPoint: 1.0,
      colorTag: "#26A9E0",
      transitionIn: { preset: "crossfade", duration: 0.3 },
      lastEditedBy: "director",
      lastEditedAgent: "Director",
      lastEditedAt: now - 20000,
    }),
    cloneClipDefaults({
      id: "clip_v1_4",
      trackId: "tr_v1",
      kind: "video",
      name: "S351.MOV #3",
      assetId: s351.id,
      src: s351.src,
      start: 8.1,
      duration: 2.9,
      inPoint: 9.8,
      colorTag: "#E5A428",
      transitionIn: { preset: "whip-left", duration: 0.25 },
      color: { lut: "cinema-teal", exposure: 4, contrast: 10, saturation: 6, temperature: 4, highlights: 0, vignette: 18 },
    }),
    cloneClipDefaults({
      id: "clip_v1_5",
      trackId: "tr_v1",
      kind: "video",
      name: "S351.MOV #4",
      assetId: s351.id,
      src: s351.src,
      start: 11.0,
      duration: 3.2,
      inPoint: 14.0,
      colorTag: "#26B87A",
      transitionIn: { preset: "flash", duration: 0.2 },
    }),
    cloneClipDefaults({
      id: "clip_v1_6",
      trackId: "tr_v1",
      kind: "video",
      name: "CAM_B_WIDE #2",
      assetId: s352.id,
      src: s352.src,
      start: 14.2,
      duration: 3.4,
      inPoint: 8.4,
      colorTag: "#26A9E0",
      transitionOut: { preset: "dip-black", duration: 0.45 },
    }),

    // T1 Captions & opening title
    cloneClipDefaults({
      id: "clip_t1_hook",
      trackId: "tr_t1",
      kind: "text",
      name: "Opening Slate",
      start: 0.1,
      duration: 2.4,
      text: "5. LIVE MULTI-AGENT CUT",
      subtext: "MCP + REAL-TIME STUDIO",
      transform: { ...cloneClipDefaults({ id: "t", trackId: "tr_t1", kind: "text", name: "", start: 0, duration: 1 }).transform, y: -0.68 },
      lastEditedBy: "assistant",
      lastEditedAgent: "Assistant",
      lastEditedAt: now - 16000,
    }),
    cloneClipDefaults({
      id: "clip_cap_1",
      trackId: "tr_t1",
      kind: "caption",
      name: "Captions Pt 1",
      assetId: s351.id,
      start: 0,
      duration: 5.0,
      inPoint: 0.2,
      text: "Okay this is take five. Wait until you see how fast the timeline splits.",
      words: s351.transcript.filter((w) => !w.filler && w.start < 5.5),
      captionStyle: { ...DEFAULT_CAPTION_STYLE, look: "bold-pop" },
      lastEditedBy: "captioner",
      lastEditedAgent: "Captioner",
      lastEditedAt: now - 12000,
    }),
    cloneClipDefaults({
      id: "clip_cap_2",
      trackId: "tr_t1",
      kind: "caption",
      name: "Captions Pt 2",
      assetId: s352.id,
      start: 5.0,
      duration: 6.0,
      inPoint: 1.0,
      text: "Any external MCP client connects over HTTP and pushes edits live.",
      words: s352.transcript.filter((w) => w.start >= 1.0 && w.start < 7.0),
      captionStyle: { ...DEFAULT_CAPTION_STYLE, look: "karaoke" },
      lastEditedBy: "captioner",
      lastEditedAgent: "Captioner",
      lastEditedAt: now - 10000,
    }),
    cloneClipDefaults({
      id: "clip_cap_3",
      trackId: "tr_t1",
      kind: "caption",
      name: "Captions Pt 3",
      assetId: s351.id,
      start: 11.0,
      duration: 6.6,
      inPoint: 14.0,
      text: "Captions snap right onto every word and export to Premiere or Resolve.",
      words: s351.transcript.filter((w) => !w.filler && w.start >= 14.0),
      captionStyle: { ...DEFAULT_CAPTION_STYLE, look: "bold-pop" },
      lastEditedBy: "captioner",
      lastEditedAgent: "Captioner",
      lastEditedAt: now - 8000,
    }),

    // FX1 subtle film grain & vignette
    cloneClipDefaults({
      id: "clip_fx_1",
      trackId: "tr_fx1",
      kind: "effect",
      name: "Cinema Vignette",
      start: 0,
      duration: 17.6,
      effectPreset: "vignette",
      effectIntensity: 0.45,
    }),

    // A1 dialogue synced under video
    cloneClipDefaults({
      id: "clip_a1_1",
      trackId: "tr_a1",
      kind: "audio",
      name: "S351 Dialogue",
      assetId: s351.id,
      src: s351.src,
      start: 0,
      duration: 5.0,
      inPoint: 0.2,
      audio: { volume: 1.0, muted: false, fadeIn: 0.1, fadeOut: 0.1, duckUnderDialogue: false, voicePreset: "broadcast" },
    }),
    cloneClipDefaults({
      id: "clip_a1_2",
      trackId: "tr_a1",
      kind: "audio",
      name: "CAM_B Dialogue",
      assetId: s352.id,
      src: s352.src,
      start: 5.0,
      duration: 6.0,
      inPoint: 1.0,
      audio: { volume: 1.0, muted: false, fadeIn: 0.1, fadeOut: 0.1, duckUnderDialogue: false, voicePreset: "podcast" },
    }),
    cloneClipDefaults({
      id: "clip_a1_3",
      trackId: "tr_a1",
      kind: "audio",
      name: "S351 Closing",
      assetId: s351.id,
      src: s351.src,
      start: 11.0,
      duration: 6.6,
      inPoint: 14.0,
      audio: { volume: 1.0, muted: false, fadeIn: 0.1, fadeOut: 0.25, duckUnderDialogue: false, voicePreset: "broadcast" },
    }),

    // A2 CC0 music bed with auto-ducking
    cloneClipDefaults({
      id: "clip_a2_bed",
      trackId: "tr_a2",
      kind: "audio",
      name: "Slate Pulse (CC0)",
      src: "synth://slate-pulse",
      start: 0,
      duration: 17.6,
      audio: { volume: 0.34, muted: false, fadeIn: 0.6, fadeOut: 1.2, duckUnderDialogue: true, voicePreset: "natural" },
    }),
  ];

  const baseProject: TakebayProject = {
    id: roomId,
    name,
    revision: 1,
    activeSequenceId: "seq_rough",
    sequences: [
      {
        id: "seq_rough",
        name: "Rough cut",
        aspectRatio: "16:9",
        width: 1920,
        height: 1080,
        fps: 30,
        tracks,
        clips,
        markers: [
          { id: "mk_hook", time: 0.2, label: "Hook", color: "#E5A428" },
          { id: "mk_cam", time: 5.0, label: "Cam B", color: "#26A9E0" },
          { id: "mk_cta", time: 14.2, label: "Outro", color: "#26B87A" },
        ],
      },
    ],
    assets,
    shorts: [],
    styleProfile: null,
    crewSteps: [
      { id: "st_1", role: "logger", agentName: "Logger", label: "S351.MOV", detail: "26s · 1080p · 5 takes", durationSec: 26, status: "done", timestamp: now - 42000 },
      { id: "st_2", role: "logger", agentName: "Logger", label: "S351.MOV: 5 takes", detail: "Indexed 60 spoken words", durationSec: 25, status: "done", timestamp: now - 36000 },
      { id: "st_3", role: "director", agentName: "Director", label: "Analyzing 5 takes", detail: "Ranked clarity & pacing", durationSec: 24, status: "done", timestamp: now - 30000 },
      { id: "st_4", role: "director", agentName: "Director", label: "Picking take 5", detail: "Best hook delivery", durationSec: 24, status: "done", timestamp: now - 24000 },
      { id: "st_5", role: "editor", agentName: "Editor", label: "10 pieces", detail: "Cut fillers & aligned Cam B", durationSec: 24, status: "done", timestamp: now - 18000 },
      { id: "st_6", role: "captioner", agentName: "Captioner", label: "captions", detail: "bold-pop & karaoke synced", durationSec: 23, status: "done", timestamp: now - 12000 },
    ],
    cursors: [
      { id: "cur_captioner", role: "captioner", label: "Captioner", timeSec: 12.6, trackId: "tr_t1", tool: "caption", statusText: "Okay, this...", stageX: 0.72, stageY: 0.78, active: true, updatedAt: now - 4000 },
      { id: "cur_logger", role: "logger", label: "Logger", timeSec: 9.8, trackId: "tr_v2", tool: "logger", statusText: "Indexed B-roll", active: true, updatedAt: now - 6000 },
      { id: "cur_editor", role: "editor", label: "Editor", timeSec: 5.0, trackId: "tr_v1", tool: "scissors", statusText: "Trimmed join", active: true, updatedAt: now - 5000 },
      { id: "cur_director", role: "director", label: "Director", timeSec: 11.4, trackId: "tr_a1", tool: "pointer", statusText: "Reviewing cut", active: true, updatedAt: now - 3000 },
      { id: "cur_assistant", role: "assistant", label: "Assistant", timeSec: 14.5, trackId: "tr_a2", tool: "assistant", statusText: "Audio ducked", active: true, updatedAt: now - 2000 },
    ],
    seals: [],
    analyzing: { active: false, label: "", etaSec: 0 },
    createdAt: now,
    updatedAt: now,
  };

  baseProject.shorts = generateShortCandidates(baseProject, { count: 8, aspectRatio: "9:16", captionLook: "bold-pop" });
  return baseProject;
}

export function createBlankProject(roomId: string, name = "Untitled Cut"): TakebayProject {
  const now = Date.now();
  return {
    id: roomId,
    name,
    revision: 1,
    activeSequenceId: "seq_main",
    sequences: [
      {
        id: "seq_main",
        name: "Rough cut",
        aspectRatio: "9:16",
        width: 1080,
        height: 1920,
        fps: 30,
        tracks: createDefaultTracks(),
        clips: [],
        markers: [],
      },
    ],
    assets: [],
    shorts: [],
    styleProfile: null,
    crewSteps: [
      { id: "st_init", role: "assistant", agentName: "Assistant", label: "Room ready", detail: "Drop footage or call MCP", status: "done", timestamp: now },
    ],
    cursors: [],
    seals: [],
    analyzing: { active: false, label: "", etaSec: 0 },
    createdAt: now,
    updatedAt: now,
  };
}
