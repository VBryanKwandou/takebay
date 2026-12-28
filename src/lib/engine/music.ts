export interface SynthTrackMeta {
  id: string;
  name: string;
  mood: string;
  bpm: number;
  seconds: number;
  scaleHz: number[];
  bassHz: number[];
  license: "CC0";
}

export interface SynthSfxMeta {
  id: string;
  name: string;
  seconds: number;
  kind: "whoosh" | "riser" | "pop" | "shutter" | "sub-drop" | "tape-stop" | "click" | "chime";
}

export const SYNTH_TRACKS: SynthTrackMeta[] = [
  {
    id: "slate-pulse",
    name: "Slate Pulse",
    mood: "Focused",
    bpm: 112,
    seconds: 16,
    scaleHz: [220, 261.63, 329.63, 392, 440],
    bassHz: [110, 110, 87.31, 98],
    license: "CC0",
  },
  {
    id: "warm-drift",
    name: "Warm Drift",
    mood: "Calm",
    bpm: 88,
    seconds: 16,
    scaleHz: [196, 246.94, 293.66, 369.99, 392],
    bassHz: [98, 123.47, 110, 82.41],
    license: "CC0",
  },
  {
    id: "bay-lofi",
    name: "Bay Lofi",
    mood: "Relaxed",
    bpm: 78,
    seconds: 16,
    scaleHz: [261.63, 293.66, 349.23, 392, 466.16],
    bassHz: [130.81, 116.54, 98, 110],
    license: "CC0",
  },
  {
    id: "drive-cut",
    name: "Drive Cut",
    mood: "Energetic",
    bpm: 128,
    seconds: 16,
    scaleHz: [293.66, 349.23, 440, 523.25, 587.33],
    bassHz: [73.42, 73.42, 87.31, 98],
    license: "CC0",
  },
  {
    id: "doc-felt",
    name: "Doc Felt",
    mood: "Story",
    bpm: 84,
    seconds: 16,
    scaleHz: [246.94, 293.66, 329.63, 392, 493.88],
    bassHz: [123.47, 98, 110, 82.41],
    license: "CC0",
  },
  {
    id: "tech-minimal",
    name: "Tech Minimal",
    mood: "Crisp",
    bpm: 118,
    seconds: 16,
    scaleHz: [329.63, 392, 493.88, 587.33, 659.25],
    bassHz: [82.41, 82.41, 98, 73.42],
    license: "CC0",
  },
];

export const SYNTH_SFX: SynthSfxMeta[] = [
  { id: "sfx-whoosh", name: "Whoosh Cut", seconds: 0.45, kind: "whoosh" },
  { id: "sfx-riser", name: "Tension Riser", seconds: 1.2, kind: "riser" },
  { id: "sfx-pop", name: "Caption Pop", seconds: 0.14, kind: "pop" },
  { id: "sfx-shutter", name: "Slate Shutter", seconds: 0.18, kind: "shutter" },
  { id: "sfx-sub", name: "Sub Drop", seconds: 0.85, kind: "sub-drop" },
  { id: "sfx-tape", name: "Tape Stop", seconds: 0.55, kind: "tape-stop" },
  { id: "sfx-click", name: "Timeline Click", seconds: 0.08, kind: "click" },
  { id: "sfx-chime", name: "Take Chime", seconds: 0.7, kind: "chime" },
];

export function synthesizeTrackPcm(trackId: string, sampleRate = 44100): { left: Float32Array; right: Float32Array; sampleRate: number } {
  const meta = SYNTH_TRACKS.find((t) => t.id === trackId) ?? SYNTH_TRACKS[0];
  const totalSamples = Math.floor(meta.seconds * sampleRate);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const beatSec = 60 / meta.bpm;
  const barSec = beatSec * 4;
  let noiseSeed = 1337;
  const rand = () => {
    noiseSeed = (noiseSeed * 16807) % 2147483647;
    return (noiseSeed - 1) / 1073741823.5 - 1;
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const barIdx = Math.floor(t / barSec) % meta.bassHz.length;
    const beatPos = (t % beatSec) / beatSec;
    const eighthPos = (t % (beatSec / 2)) / (beatSec / 2);
    const stepIdx = Math.floor(t / (beatSec / 2)) % meta.scaleHz.length;

    // Warm bass
    const bassFreq = meta.bassHz[barIdx];
    const bassEnv = Math.exp(-beatPos * 2.8) * 0.34;
    const bass = Math.sin(2 * Math.PI * bassFreq * t) * bassEnv;

    // Soft kick on beats 0 & 2
    const kickBeat = Math.floor(t / beatSec) % 2 === 0;
    const kickFreq = 52 + 88 * Math.exp(-beatPos * 18);
    const kick = kickBeat ? Math.sin(2 * Math.PI * kickFreq * (t % beatSec)) * Math.exp(-beatPos * 12) * 0.32 : 0;

    // Gentle filtered hi-hat pulse
    const hat = rand() * Math.exp(-eighthPos * 26) * 0.045;

    // Stereo chord/arp shimmer
    const noteL = meta.scaleHz[stepIdx];
    const noteR = meta.scaleHz[(stepIdx + 2) % meta.scaleHz.length];
    const arpEnv = Math.exp(-eighthPos * 5.2) * 0.14;
    const padEnv = 0.075 * (0.65 + 0.35 * Math.sin(2 * Math.PI * t * 0.25));
    const pad = Math.sin(2 * Math.PI * bassFreq * 2 * t) * padEnv;

    const fadeEdge = Math.min(1, t / 0.15, (meta.seconds - t) / 0.45);
    left[i] = Math.max(-0.92, Math.min(0.92, (bass + kick + pad + Math.sin(2 * Math.PI * noteL * t) * arpEnv + hat) * fadeEdge));
    right[i] = Math.max(-0.92, Math.min(0.92, (bass + kick + pad + Math.sin(2 * Math.PI * noteR * t) * arpEnv - hat * 0.8) * fadeEdge));
  }

  return { left, right, sampleRate };
}

export function synthesizeSfxPcm(sfxId: string, sampleRate = 44100): { left: Float32Array; right: Float32Array; sampleRate: number } {
  const meta = SYNTH_SFX.find((s) => s.id === sfxId) ?? SYNTH_SFX[0];
  const totalSamples = Math.floor(meta.seconds * sampleRate);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  let seed = 4242;
  const noise = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 1073741823.5 - 1;
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const p = t / meta.seconds;
    let v = 0;
    switch (meta.kind) {
      case "whoosh":
        v = noise() * Math.sin(Math.PI * p) * 0.55;
        break;
      case "riser":
        v = (Math.sin(2 * Math.PI * (140 + 620 * p * p) * t) * 0.35 + noise() * 0.18) * p;
        break;
      case "pop":
        v = Math.sin(2 * Math.PI * (620 - 380 * p) * t) * Math.exp(-p * 12) * 0.6;
        break;
      case "shutter":
        v = (noise() * 0.6 + Math.sin(2 * Math.PI * 1100 * t) * 0.3) * Math.exp(-p * 24);
        break;
      case "sub-drop":
        v = Math.sin(2 * Math.PI * (130 * Math.pow(0.28, p)) * t) * Math.exp(-p * 2.4) * 0.72;
        break;
      case "tape-stop":
        v = Math.sin(2 * Math.PI * (420 * (1 - p * 0.85)) * t) * (1 - p) * 0.5;
        break;
      case "click":
        v = Math.sin(2 * Math.PI * 1850 * t) * Math.exp(-p * 30) * 0.45;
        break;
      case "chime":
        v = (Math.sin(2 * Math.PI * 523.25 * t) + 0.5 * Math.sin(2 * Math.PI * 783.99 * t)) * Math.exp(-p * 4.5) * 0.38;
        break;
    }
    left[i] = Math.max(-0.95, Math.min(0.95, v));
    right[i] = Math.max(-0.95, Math.min(0.95, v));
  }
  return { left, right, sampleRate };
}

export function pcmToWavBuffer(left: Float32Array, right: Float32Array, sampleRate = 44100): ArrayBuffer {
  const numChannels = 2;
  const numFrames = left.length;
  const bytesPerSample = 2;
  const dataSize = numFrames * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }
  return buffer;
}
