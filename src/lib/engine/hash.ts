import { TakebayProject } from "./types";

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonicalize((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

function bufferToHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export async function sha256Hex(input: string | ArrayBuffer | Uint8Array): Promise<string> {
  const data =
    typeof input === "string"
      ? new TextEncoder().encode(input)
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input);
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", copy);
  return bufferToHex(digest);
}

export async function hashTimeline(project: TakebayProject): Promise<string> {
  const snapshot = {
    id: project.id,
    name: project.name,
    activeSequenceId: project.activeSequenceId,
    sequences: project.sequences.map((s) => ({
      id: s.id,
      name: s.name,
      aspectRatio: s.aspectRatio,
      tracks: s.tracks,
      clips: s.clips.map((c) => ({
        id: c.id,
        trackId: c.trackId,
        kind: c.kind,
        start: c.start,
        duration: c.duration,
        inPoint: c.inPoint,
        text: c.text,
        color: c.color,
        speed: c.speed,
      })),
    })),
  };
  return sha256Hex(canonicalJson(snapshot));
}
