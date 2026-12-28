import { synthesizeSfxPcm, synthesizeTrackPcm } from "../engine/music";

class TakebayAudioEngine {
  private ctx: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  playSynthTrack(trackId: string, volume = 0.45, onEnded?: () => void): void {
    this.stop();
    const ctx = this.ensureContext();
    const pcm = synthesizeTrackPcm(trackId, ctx.sampleRate);
    const buffer = ctx.createBuffer(2, pcm.left.length, ctx.sampleRate);
    buffer.copyToChannel(pcm.left as Float32Array<ArrayBuffer>, 0);
    buffer.copyToChannel(pcm.right as Float32Array<ArrayBuffer>, 1);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.onended = () => {
      if (this.activeSource === src) {
        this.activeSource = null;
        onEnded?.();
      }
    };
    src.start();
    this.activeSource = src;
    this.gainNode = gain;
  }

  playSfx(sfxId: string, volume = 0.55): void {
    const ctx = this.ensureContext();
    const pcm = synthesizeSfxPcm(sfxId, ctx.sampleRate);
    const buffer = ctx.createBuffer(2, pcm.left.length, ctx.sampleRate);
    buffer.copyToChannel(pcm.left as Float32Array<ArrayBuffer>, 0);
    buffer.copyToChannel(pcm.right as Float32Array<ArrayBuffer>, 1);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  setVolume(vol: number) {
    if (this.gainNode) {
      this.gainNode.gain.value = Math.max(0, Math.min(1, vol));
    }
  }

  stop(): void {
    if (this.activeSource) {
      try {
        this.activeSource.stop();
      } catch {
        // already stopped
      }
      this.activeSource = null;
    }
  }
}

export const audioEngine = new TakebayAudioEngine();
