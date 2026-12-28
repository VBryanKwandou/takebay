import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createStarterProject } from "../src/lib/engine/sample-project";
import {
  applyProjectOps,
  evaluateClipAtTime,
  getActiveSequence,
  inspectFrameScene,
} from "../src/lib/engine/ops";
import {
  buildMulticamOps,
  buildRoughCutPlan,
  buildStyleProfileOps,
  generateShortCandidates,
  interpretEditCommand,
  materializeShortSequence,
} from "../src/lib/engine/automation";
import { runExport } from "../src/lib/engine/exporters";
import { hashTimeline } from "../src/lib/engine/hash";
import { pcmToWavBuffer, synthesizeSfxPcm, synthesizeTrackPcm } from "../src/lib/engine/music";
import { cloneClipDefaults, genId } from "../src/lib/engine/types";

describe("Takebay pure NLE engine", () => {
  it("applies clip CRUD, split, ripple delete, and keyframes immutably", () => {
    const p0 = createStarterProject("test_room");
    const seq0 = getActiveSequence(p0);
    const initialCount = seq0.clips.length;

    const newClip = cloneClipDefaults({
      id: "clip_custom_1",
      trackId: "tr_v1",
      kind: "video",
      name: "Test Clip",
      start: 20,
      duration: 6,
    });

    const p1 = applyProjectOps(p0, [{ type: "add_clip", clip: newClip }], "editor", "Editor");
    assert.equal(getActiveSequence(p0).clips.length, initialCount);
    assert.equal(getActiveSequence(p1).clips.length, initialCount + 1);
    assert.equal(p1.revision, p0.revision + 1);

    const p2 = applyProjectOps(
      p1,
      [
        { type: "move_clip", clipId: "clip_custom_1", start: 22 },
        { type: "split_clip", clipId: "clip_custom_1", atTime: 25 },
        {
          type: "set_keyframe",
          clipId: "clip_custom_1",
          keyframe: { id: genId("kf"), time: 1.5, property: "scale", value: 1.4, easing: "linear" },
        },
      ],
      "editor",
      "Editor",
    );
    assert.equal(getActiveSequence(p2).clips.length, initialCount + 2);
    const leftClip = getActiveSequence(p2).clips.find((c) => c.id === "clip_custom_1")!;
    assert.equal(leftClip.start, 22);
    assert.equal(leftClip.duration, 3);
    assert.equal(leftClip.keyframes.length, 1);

    const evalMid = evaluateClipAtTime(leftClip, 23.5);
    assert.ok(Math.abs(evalMid.scale - 1.4) < 0.01);

    const p3 = applyProjectOps(p2, [{ type: "ripple_delete", clipId: "clip_custom_1" }], "editor", "Editor");
    assert.equal(getActiveSequence(p3).clips.length, initialCount + 1);
  });

  it("detects text overlap warnings in inspectFrameScene", () => {
    const p0 = createStarterProject("test_inspect");
    const p1 = applyProjectOps(
      p0,
      [
        {
          type: "add_clip",
          clip: cloneClipDefaults({
            id: "txt_overlap",
            trackId: "tr_t1",
            kind: "text",
            name: "Overlap Title",
            start: 0.5,
            duration: 3,
            text: "COLLIDING",
            transform: { ...cloneClipDefaults({ id: "t", trackId: "tr_t1", kind: "text", name: "", start: 0, duration: 1 }).transform, y: 0.56 },
          }),
        },
      ],
      "external",
      "InspectorTest",
    );
    const report = inspectFrameScene(p1, 1.5);
    assert.ok(report.layers.length >= 2);
    assert.ok(report.diagnostics.some((d) => d.code === "TEXT_OVERLAP"));
  });

  it("runs rough cut, 30-short AI clipper, multicam, style match, and natural language command", () => {
    const p0 = createStarterProject("test_auto");
    const rc = buildRoughCutPlan(p0);
    assert.ok(rc.ops.length > 5);
    assert.ok(rc.crewSteps.length >= 4);

    const p1 = applyProjectOps(p0, rc.ops, "director", "Director");
    const shorts = generateShortCandidates(p1, { count: 30, aspectRatio: "9:16" });
    assert.equal(shorts.length, 30);

    const p2 = applyProjectOps(p1, [{ type: "set_shorts", shorts }], "director", "Director");
    const mat = materializeShortSequence(p2, shorts[0].id);
    assert.ok(mat);
    assert.equal(mat!.sequence.aspectRatio, "9:16");

    const mc = buildMulticamOps(p2);
    assert.ok(mc.ops.length > 0);

    const style = buildStyleProfileOps(p2, { name: "Test Look", lut: "warm-kodak" });
    assert.ok(style.ops.length > 0);

    const cmd = interpretEditCommand(p2, "Generate 12 vertical shorts");
    assert.ok(cmd.reply.includes("12"));
  });

  it("exports valid FCPXML, Premiere XMEML, Avid EDL, CapCut draft, OTIO, SRT, VTT, and hashes deterministically", async () => {
    const p = createStarterProject("test_export");
    const fcpxml = runExport(p, "fcpxml");
    assert.ok(fcpxml.content.includes("<fcpxml version=\"1.10\">"));

    const premiere = runExport(p, "premiere");
    assert.ok(premiere.content.includes("<xmeml version=\"5\">"));

    const edl = runExport(p, "edl");
    assert.ok(edl.content.includes("FCM: NON-DROP FRAME"));

    const capcut = runExport(p, "capcut");
    const ccJson = JSON.parse(capcut.content);
    assert.ok(Array.isArray(ccJson.tracks));

    const otio = runExport(p, "otio");
    const otioJson = JSON.parse(otio.content);
    assert.equal(otioJson.OTIO_SCHEMA, "Timeline.1");

    const srt = runExport(p, "srt");
    assert.ok(srt.content.includes("-->"));

    const vtt = runExport(p, "vtt");
    assert.ok(vtt.content.startsWith("WEBVTT"));

    const h1 = await hashTimeline(p);
    const h2 = await hashTimeline(p);
    assert.equal(h1, h2);
    assert.equal(h1.length, 64);
  });

  it("synthesizes CC0 PCM audio tracks and SFX into valid WAV buffers", () => {
    const pcm = synthesizeTrackPcm("slate-pulse", 22050);
    assert.ok(pcm.left.length > 10000);
    const wav = pcmToWavBuffer(pcm.left.slice(0, 2000), pcm.right.slice(0, 2000), 22050);
    assert.equal(wav.byteLength, 44 + 2000 * 4);

    const sfx = synthesizeSfxPcm("sfx-whoosh", 22050);
    assert.ok(sfx.left.length > 1000);
  });
});
