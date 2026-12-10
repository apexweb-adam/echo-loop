/** Procedural adaptive music plan. Pure + deterministic so it can be unit tested; audio.ts plays it. */
import { mulberry32 } from "../core/rng.ts";

export interface NoteEvent { step: number; midi: number; dur: number; voice: "bass" | "arp" | "pad" | "hat" | "kick" }

const MINOR = [0, 2, 3, 5, 7, 8, 10];
/** i - VI - III - VII in A minor, one chord per bar of 16 steps. Root MIDI notes. */
const PROG = [45, 41, 48, 43];
export const STEPS_PER_BAR = 16;
export const BARS = PROG.length;

export const midiToHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

/** intensity 0..1 (more echoes + less time left = higher). Returns notes for one bar. */
export function planBar(seed: number, bar: number, intensity: number): NoteEvent[] {
  const i = Math.max(0, Math.min(1, intensity));
  const rand = mulberry32((seed * 7919 + bar * 104729) >>> 0);
  const root = PROG[bar % BARS]!;
  const out: NoteEvent[] = [];
  out.push({ step: 0, midi: root, dur: 8, voice: "bass" });
  if (i > 0.25) out.push({ step: 8, midi: root + (bar % 2 ? 7 : 0), dur: 4, voice: "bass" });
  out.push({ step: 0, midi: root + 24, dur: 16, voice: "pad" });
  out.push({ step: 0, midi: root + 31, dur: 16, voice: "pad" });
  const arpEvery = i > 0.6 ? 1 : i > 0.3 ? 2 : 4;
  for (let s = 0; s < STEPS_PER_BAR; s += arpEvery) {
    if (rand() < 0.18 && s % 4 !== 0) continue;
    const deg = Math.floor(rand() * 5);
    out.push({ step: s, midi: root + 24 + MINOR[deg]! + (rand() < 0.25 ? 12 : 0), dur: 1, voice: "arp" });
  }
  if (i > 0.45) for (let s = 0; s < STEPS_PER_BAR; s += 4) out.push({ step: s, midi: 0, dur: 1, voice: "kick" });
  if (i > 0.7) for (let s = 2; s < STEPS_PER_BAR; s += 4) out.push({ step: s, midi: 0, dur: 1, voice: "hat" });
  return out;
}

export function intensityFor(echoes: number, maxLoops: number, tickFrac: number): number {
  const loopPart = maxLoops > 1 ? Math.min(1, echoes / (maxLoops - 1)) : 0;
  return Math.max(0, Math.min(1, 0.15 + 0.55 * loopPart + 0.3 * Math.max(0, Math.min(1, tickFrac))));
}
