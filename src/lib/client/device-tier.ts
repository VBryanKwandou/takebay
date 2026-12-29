export interface DevicePerfProfile {
  eco: boolean;
  maxWidthLandscape: number;
  maxWidthPortrait: number;
  previewFps: number;
  miniDemoFps: number;
  maxUndo: number;
  grainCount: number;
}

export function detectEcoDevice(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const lowMem = typeof nav.deviceMemory === "number" && nav.deviceMemory <= 3;
  const lowCores = typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency <= 4;
  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const compactWidth = window.innerWidth <= 500;
  return lowMem || lowCores || reducedMotion || compactWidth;
}

export function getPerfProfile(eco: boolean): DevicePerfProfile {
  if (eco) {
    return {
      eco: true,
      maxWidthLandscape: 480,
      maxWidthPortrait: 306,
      previewFps: 20,
      miniDemoFps: 15,
      maxUndo: 15,
      grainCount: 16,
    };
  }
  return {
    eco: false,
    maxWidthLandscape: 960,
    maxWidthPortrait: 540,
    previewFps: 30,
    miniDemoFps: 24,
    maxUndo: 35,
    grainCount: 48,
  };
}
