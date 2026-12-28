import { TakebayProject, TimelineClip } from "./types";
import { getActiveSequence, getSequenceDuration } from "./ops";

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatTimecode(sec: number, fps = 30, sep = ":"): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  const f = Math.floor((s - Math.floor(s)) * fps);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(ss)}${sep}${pad(f)}`;
}

function formatSrtTime(sec: number, comma = true): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  const ms = Math.floor((s - Math.floor(s)) * 1000);
  const pad = (n: number, d = 2) => String(n).padStart(d, "0");
  return `${pad(h)}:${pad(m)}:${pad(ss)}${comma ? "," : "."}${pad(ms, 3)}`;
}

function secToRational(sec: number, fps = 30): string {
  const frames = Math.round(sec * fps);
  return `${frames}/${fps}s`;
}

export function exportFcpxml(project: TakebayProject, sequenceId?: string): string {
  const seq = getActiveSequence(project, sequenceId);
  const duration = getSequenceDuration(seq);
  const assetEntries = project.assets
    .map(
      (a, idx) =>
        `    <asset id="r${idx + 2}" name="${xmlEscape(a.name)}" src="file:///${xmlEscape(a.name)}" duration="${secToRational(a.duration, seq.fps)}" hasVideo="${a.kind !== "audio" ? 1 : 0}" hasAudio="${a.hasAudio ? 1 : 0}"/>`,
    )
    .join("\n");
  const assetMap = new Map(project.assets.map((a, idx) => [a.id, `r${idx + 2}`]));

  const clipsXml = seq.clips
    .filter((c) => c.kind === "video" || c.kind === "image" || c.kind === "text" || c.kind === "caption")
    .sort((a, b) => a.start - b.start)
    .map((c) => {
      const ref = (c.assetId && assetMap.get(c.assetId)) || "r2";
      if (c.kind === "text" || c.kind === "caption") {
        return `          <title name="${xmlEscape(c.name)}" offset="${secToRational(c.start, seq.fps)}" duration="${secToRational(c.duration, seq.fps)}" start="0s">
            <text><text-style ref="ts1">${xmlEscape(c.text ?? c.name)}</text-style></text>
          </title>`;
      }
      return `          <asset-clip name="${xmlEscape(c.name)}" ref="${ref}" offset="${secToRational(c.start, seq.fps)}" start="${secToRational(c.inPoint, seq.fps)}" duration="${secToRational(c.duration, seq.fps)}"/>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
  <resources>
    <format id="r1" name="FFVideoFormat${seq.height}p${seq.fps}" frameDuration="1/${seq.fps}s" width="${seq.width}" height="${seq.height}"/>
${assetEntries}
  </resources>
  <library>
    <event name="${xmlEscape(project.name)}">
      <project name="${xmlEscape(seq.name)}">
        <sequence format="r1" duration="${secToRational(duration, seq.fps)}" tcStart="0s" tcFormat="NDF">
          <spine>
${clipsXml}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>`;
}

export function exportPremiereXml(project: TakebayProject, sequenceId?: string): string {
  const seq = getActiveSequence(project, sequenceId);
  const fps = seq.fps;
  const totalFrames = Math.round(getSequenceDuration(seq) * fps);

  const videoClips = seq.clips
    .filter((c) => c.kind === "video" || c.kind === "image")
    .sort((a, b) => a.start - b.start);
  const audioClips = seq.clips.filter((c) => c.kind === "audio").sort((a, b) => a.start - b.start);

  const renderClipItems = (items: TimelineClip[]) =>
    items
      .map((c, idx) => {
        const startF = Math.round(c.start * fps);
        const endF = Math.round((c.start + c.duration) * fps);
        const inF = Math.round(c.inPoint * fps);
        const outF = Math.round((c.inPoint + c.duration) * fps);
        return `          <clipitem id="clipitem-${idx + 1}">
            <name>${xmlEscape(c.name)}</name>
            <duration>${endF - startF}</duration>
            <rate><timebase>${fps}</timebase><ntsc>FALSE</ntsc></rate>
            <start>${startF}</start>
            <end>${endF}</end>
            <in>${inF}</in>
            <out>${outF}</out>
            <file id="file-${xmlEscape(c.assetId ?? c.id)}">
              <name>${xmlEscape(c.name)}</name>
              <pathurl>file:///${xmlEscape(c.name)}</pathurl>
            </file>
          </clipitem>`;
      })
      .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="5">
  <sequence id="${xmlEscape(seq.id)}">
    <name>${xmlEscape(seq.name)}</name>
    <duration>${totalFrames}</duration>
    <rate><timebase>${fps}</timebase><ntsc>FALSE</ntsc></rate>
    <media>
      <video>
        <format>
          <samplecharacteristics>
            <width>${seq.width}</width>
            <height>${seq.height}</height>
          </samplecharacteristics>
        </format>
        <track>
${renderClipItems(videoClips)}
        </track>
      </video>
      <audio>
        <track>
${renderClipItems(audioClips)}
        </track>
      </audio>
    </media>
  </sequence>
</xmeml>`;
}

export function exportAvidEdl(project: TakebayProject, sequenceId?: string): string {
  const seq = getActiveSequence(project, sequenceId);
  const fps = seq.fps;
  const lines = [`TITLE: ${seq.name.toUpperCase()}`, "FCM: NON-DROP FRAME", ""];
  const cuts = seq.clips
    .filter((c) => c.kind === "video" || c.kind === "audio")
    .sort((a, b) => a.start - b.start);

  cuts.forEach((c, idx) => {
    const num = String(idx + 1).padStart(3, "0");
    const reel = (c.assetId ?? "AX").replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase().padEnd(8, " ");
    const ch = c.kind === "audio" ? "A " : "V ";
    const srcIn = formatTimecode(c.inPoint, fps);
    const srcOut = formatTimecode(c.inPoint + c.duration, fps);
    const recIn = formatTimecode(c.start, fps);
    const recOut = formatTimecode(c.start + c.duration, fps);
    lines.push(`${num}  ${reel} ${ch}    C        ${srcIn} ${srcOut} ${recIn} ${recOut}`);
    lines.push(`* FROM CLIP NAME: ${c.name}`);
    lines.push("");
  });
  return lines.join("\n");
}

export function exportCapcutDraft(project: TakebayProject, sequenceId?: string): string {
  const seq = getActiveSequence(project, sequenceId);
  const US = 1_000_000;
  const materials = {
    videos: [] as Record<string, unknown>[],
    audios: [] as Record<string, unknown>[],
    texts: [] as Record<string, unknown>[],
  };

  for (const a of project.assets) {
    if (a.kind === "audio") {
      materials.audios.push({
        id: a.id,
        name: a.name,
        path: a.src,
        duration: Math.round(a.duration * US),
        type: "music",
      });
    } else {
      materials.videos.push({
        id: a.id,
        material_name: a.name,
        path: a.src,
        width: a.width,
        height: a.height,
        duration: Math.round(a.duration * US),
        type: a.kind === "image" ? "photo" : "video",
      });
    }
  }

  const tracks = seq.tracks.map((tr) => {
    const segments = seq.clips
      .filter((c) => c.trackId === tr.id)
      .sort((a, b) => a.start - b.start)
      .map((c) => {
        let materialId = c.assetId ?? c.id;
        if (c.kind === "text" || c.kind === "caption") {
          materialId = `txt_${c.id}`;
          materials.texts.push({
            id: materialId,
            type: "text",
            content: JSON.stringify({ text: c.text ?? c.name }),
            text_color: c.captionStyle?.color ?? "#FFFFFF",
            font_size: c.captionStyle ? Math.round(c.captionStyle.fontSize / 6) : 8,
          });
        }
        return {
          id: c.id,
          material_id: materialId,
          target_timerange: {
            start: Math.round(c.start * US),
            duration: Math.round(c.duration * US),
          },
          source_timerange: {
            start: Math.round(c.inPoint * US),
            duration: Math.round(c.duration * US),
          },
          speed: c.speed.rate,
          volume: c.audio.muted ? 0 : c.audio.volume,
          clip: {
            alpha: c.transform.opacity,
            rotation: c.transform.rotation,
            scale: { x: c.transform.scale, y: c.transform.scale },
            transform: { x: c.transform.x, y: c.transform.y },
          },
        };
      });
    return {
      id: tr.id,
      type: tr.kind === "overlay" ? "video" : tr.kind === "text" ? "text" : tr.kind,
      segments,
    };
  });

  return JSON.stringify(
    {
      id: project.id,
      name: `${project.name} - ${seq.name}`,
      duration: Math.round(getSequenceDuration(seq) * US),
      fps: seq.fps,
      canvas_config: {
        width: seq.width,
        height: seq.height,
        ratio: seq.aspectRatio,
      },
      materials,
      tracks,
      takebay_meta: { revision: project.revision, exportedAt: new Date().toISOString() },
    },
    null,
    2,
  );
}

export function exportOtio(project: TakebayProject, sequenceId?: string): string {
  const seq = getActiveSequence(project, sequenceId);
  const fps = seq.fps;
  const otio = {
    OTIO_SCHEMA: "Timeline.1",
    name: `${project.name} - ${seq.name}`,
    tracks: {
      OTIO_SCHEMA: "Stack.1",
      name: "tracks",
      children: seq.tracks.map((tr) => {
        const sorted = seq.clips
          .filter((c) => c.trackId === tr.id)
          .sort((a, b) => a.start - b.start);
        return {
          OTIO_SCHEMA: "Track.1",
          name: tr.label,
          kind: tr.kind === "audio" ? "Audio" : "Video",
          children: sorted.map((c) => ({
            OTIO_SCHEMA: "Clip.1",
            name: c.name,
            source_range: {
              OTIO_SCHEMA: "TimeRange.1",
              start_time: { OTIO_SCHEMA: "RationalTime.1", rate: fps, value: Math.round(c.inPoint * fps) },
              duration: { OTIO_SCHEMA: "RationalTime.1", rate: fps, value: Math.round(c.duration * fps) },
            },
            metadata: { takebay: { kind: c.kind, text: c.text, assetId: c.assetId, lut: c.color.lut } },
          })),
        };
      }),
    },
  };
  return JSON.stringify(otio, null, 2);
}

export function exportSrt(project: TakebayProject, sequenceId?: string): string {
  const seq = getActiveSequence(project, sequenceId);
  const items = seq.clips
    .filter((c) => c.kind === "caption" || c.kind === "text")
    .sort((a, b) => a.start - b.start);
  if (!items.length) return "1\n00:00:00,000 --> 00:00:03,000\nNo captions on timeline\n";
  return items
    .map((c, idx) => {
      const start = formatSrtTime(c.start, true);
      const end = formatSrtTime(c.start + c.duration, true);
      return `${idx + 1}\n${start} --> ${end}\n${(c.text ?? c.name).trim()}\n`;
    })
    .join("\n");
}

export function exportVtt(project: TakebayProject, sequenceId?: string): string {
  const seq = getActiveSequence(project, sequenceId);
  const items = seq.clips
    .filter((c) => c.kind === "caption" || c.kind === "text")
    .sort((a, b) => a.start - b.start);
  const body = items
    .map((c) => `${formatSrtTime(c.start, false)} --> ${formatSrtTime(c.start + c.duration, false)}\n${(c.text ?? c.name).trim()}\n`)
    .join("\n");
  return `WEBVTT\n\n${body}`;
}

export function exportProjectJson(project: TakebayProject): string {
  return JSON.stringify(project, null, 2);
}

export type ExportFormat = "fcpxml" | "premiere" | "edl" | "capcut" | "otio" | "srt" | "vtt" | "json";

export function runExport(
  project: TakebayProject,
  format: ExportFormat,
  sequenceId?: string,
): { content: string; filename: string; mime: string } {
  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "takebay";
  switch (format) {
    case "fcpxml":
      return { content: exportFcpxml(project, sequenceId), filename: `${slug}.fcpxml`, mime: "application/xml" };
    case "premiere":
      return { content: exportPremiereXml(project, sequenceId), filename: `${slug}-premiere.xml`, mime: "application/xml" };
    case "edl":
      return { content: exportAvidEdl(project, sequenceId), filename: `${slug}.edl`, mime: "text/plain" };
    case "capcut":
      return { content: exportCapcutDraft(project, sequenceId), filename: `${slug}-draft_content.json`, mime: "application/json" };
    case "otio":
      return { content: exportOtio(project, sequenceId), filename: `${slug}.otio`, mime: "application/json" };
    case "srt":
      return { content: exportSrt(project, sequenceId), filename: `${slug}.srt`, mime: "application/x-subrip" };
    case "vtt":
      return { content: exportVtt(project, sequenceId), filename: `${slug}.vtt`, mime: "text/vtt" };
    default:
      return { content: exportProjectJson(project), filename: `${slug}.takebay.json`, mime: "application/json" };
  }
}
