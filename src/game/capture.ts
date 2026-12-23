import { mulberry32 } from "../core/rng.ts";
import type { AudioEngine } from "./audio.ts";
import type { Shot } from "./camera.ts";
import type { Renderer } from "./render.ts";

export { carefulPick, carefulPilot } from "./pilot.ts";

/** Only loaded with ?capture: renders the game frame by frame, and its soundtrack offline, for the trailer. */
export interface CaptureHooks { audio: AudioEngine; renderer: Renderer; advance(dt: number): void; now(): number; choose(): void; warp(room: number, loop: number): void; shot(s: Shot): void }

function wav(buf: AudioBuffer): Uint8Array {
  const n = buf.length, ch = [buf.getChannelData(0), buf.getChannelData(1)], out = new DataView(new ArrayBuffer(44 + n * 4));
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  text(0, "RIFF"); out.setUint32(4, 36 + n * 4, true); text(8, "WAVEfmt "); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true);
  out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true); text(36, "data"); out.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) out.setInt16(44 + i * 4 + c * 2, Math.max(-1, Math.min(1, ch[c]![i]!)) * 32767, true);
  return new Uint8Array(out.buffer);
}

export function installCapture(h: CaptureHooks): void {
  // Cosmetic randomness is seeded so a clip can be rendered in shards that match at the seams.
  Math.random = mulberry32(20261223);
  let offline: OfflineAudioContext | null = null;
  const seen = new WeakMap<Animation, number>();
  (window as unknown as { __cap: unknown }).__cap = {
    ready: () => h.renderer.ready,
    now: h.now,
    warp: h.warp,
    choose: h.choose,
    shot: h.shot,
    /** Route the soundtrack into an offline render of `seconds`, starting now. */
    listen(seconds: number) { const t0 = h.now(); offline = new OfflineAudioContext(2, Math.ceil(seconds * 48000), 48000); h.audio.attach(offline, () => h.now() - t0); },
    advance(dt: number, times = 1) {
      for (let i = 0; i < times; i++) {
        h.renderer.blind = i < times - 1;
        h.advance(dt);
        // CSS animations and transitions follow the same clock as the game.
        for (const a of document.getAnimations()) { const t = (seen.get(a) ?? 0) + dt * 1000, end = Number(a.effect?.getComputedTiming().endTime ?? 0); seen.set(a, t); a.pause(); if (t >= end) a.finish(); else a.currentTime = t; }
      }
    },
    async sound(): Promise<string> {
      if (!offline) return "";
      const bytes = wav(await offline.startRendering());
      let s = "";
      for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(s);
    },
  };
}
