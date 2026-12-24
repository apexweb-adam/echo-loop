/** Procedural adaptive score. Pure + deterministic so it can be unit tested; audio.ts plays it. */
import { mulberry32 } from "../core/rng.ts";

export type Voice = "bass" | "arp" | "pad" | "hat" | "kick" | "snare" | "lead" | "pluck";
export interface NoteEvent { step: number; midi: number; dur: number; voice: Voice; vel?: number }

export interface Mood {
  name: string;
  /** The tempo is bent to the nearest value that makes one time loop a whole number of bars. */
  bpm: number;
  /** Four bars: bass root (MIDI) and the chord above it, in semitones. */
  chords: ReadonlyArray<readonly [number, readonly number[]]>;
  /** Lowpass opening of the synths, 0 dark .. 1 bright. */
  bright: number;
}

/** One mood per room, then the title/victory colour. Each one starts where the last one left the listener. */
export const MOODS: readonly Mood[] = [
  { name: "wonder", bpm: 100, bright: 0.45, chords: [[38, [0, 7, 14, 15, 22]], [34, [0, 7, 11, 14, 19]], [41, [0, 7, 11, 16, 19]], [36, [0, 7, 14, 16, 19]]] },
  { name: "patience", bpm: 104, bright: 0.4, chords: [[33, [0, 7, 12, 15, 22]], [41, [0, 7, 11, 16, 19]], [36, [0, 7, 14, 16, 19]], [31, [0, 7, 12, 17, 19]]] },
  { name: "pressure", bpm: 118, bright: 0.6, chords: [[40, [0, 7, 12, 15, 19]], [41, [0, 7, 11, 16, 18]], [40, [0, 7, 10, 15, 19]], [38, [0, 7, 12, 16, 21]]] },
  { name: "momentum", bpm: 120, bright: 0.7, chords: [[37, [0, 7, 12, 15, 22]], [33, [0, 7, 11, 16, 19]], [40, [0, 7, 12, 16, 19]], [35, [0, 7, 12, 17, 19]]] },
  { name: "reckoning", bpm: 128, bright: 0.8, chords: [[36, [0, 7, 12, 15, 19]], [32, [0, 7, 12, 16, 19]], [41, [0, 7, 12, 15, 20]], [31, [0, 7, 12, 16, 22]]] },
];
export const HOME: Mood = { name: "home", bpm: 84, bright: 0.5, chords: [[43, [0, 7, 11, 16, 19]], [45, [0, 7, 10, 15, 19]], [47, [0, 7, 12, 15, 20]], [38, [0, 7, 14, 16, 19]]] };

export const STEPS_PER_BAR = 16;
export const BARS = 4;

export const midiToHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);
export const moodFor = (seed: number): Mood => MOODS[(((Math.floor(seed) - 1) % MOODS.length) + MOODS.length) % MOODS.length]!;
export const chordAt = (mood: Mood, bar: number): readonly [number, readonly number[]] => mood.chords[bar % BARS]!;

/** Seconds per 16th so that the time loop and the music loop end on the same downbeat. */
export function stepSeconds(mood: Mood, loopSeconds: number): number {
  const bars = Math.max(1, Math.round((loopSeconds * mood.bpm) / 240));
  return loopSeconds / bars / STEPS_PER_BAR;
}

/** Past selves are the band: echo 1 holds the bass, echo 2 the arpeggio, echo 3 the drums, echo 4 the melody. Rising intensity can bring one in early. */
export const ECHO_VOICES: ReadonlyArray<readonly Voice[]> = [["bass"], ["arp"], ["kick", "snare", "hat"], ["lead"]];

/** Notes for one bar. intensity 0..1 (more echoes, less time left, open core = higher). */
export function planBar(seed: number, bar: number, intensity: number, echoes = 0): NoteEvent[] {
  const i = Math.max(0, Math.min(1, intensity));
  const mood = moodFor(seed), [root, tones] = chordAt(mood, bar);
  const out: NoteEvent[] = [];
  const tone = (k: number) => root + 24 + tones[((k % 5) + 5) % 5]! + 12 * Math.floor(k / 5);

  for (const t of tones.slice(1)) out.push({ step: 0, midi: root + 12 + t, dur: STEPS_PER_BAR, voice: "pad" });

  // The motif is drawn once per room and returns every bar over a new chord: that is what makes it a theme.
  const theme = mulberry32(seed * 7919);
  const motif = Array.from({ length: 8 }, () => Math.floor(theme() * 6));
  for (const [k, s] of [0, 6, 10].entries()) if (k === 0 || i > 0.12 * k) out.push({ step: s, midi: tone(motif[k]!) + 12, dur: 4, voice: "pluck", vel: 0.9 - k * 0.15 });

  const drive = bar % 4 === 3 ? [0, 6, 8, 14] : [0, 6, 10];
  if (i > 0.25 || echoes > 0) for (const s of drive) out.push({ step: s, midi: root + (s === 14 ? 7 : 0), dur: s === 0 ? 5 : 3, voice: "bass", vel: s === 0 ? 1 : 0.75 });
  else out.push({ step: 0, midi: root, dur: 12, voice: "bass", vel: 0.6 });

  if (i > 0.3 || echoes > 1) {
    const every = i > 0.6 ? 1 : 2, vary = mulberry32((seed * 7919 + bar * 104729) >>> 0);
    for (let s = 0; s < STEPS_PER_BAR; s += every) {
      if (s % 4 !== 0 && vary() < 0.16) continue;
      out.push({ step: s, midi: tone(motif[(s / every) % 8]! + (s >= 8 ? 1 : 0)), dur: 1.5, voice: "arp", vel: s % 4 === 0 ? 1 : 0.65 });
    }
  }
  if (i > 0.45 || echoes > 2) for (let s = 0; s < STEPS_PER_BAR; s += 4) out.push({ step: s, midi: 0, dur: 1, voice: "kick", vel: s === 0 ? 1 : 0.85 });
  if (i > 0.55 || echoes > 2) for (const s of bar % 4 === 3 ? [4, 12, 15] : [4, 12]) out.push({ step: s, midi: 0, dur: 1, voice: "snare", vel: s === 15 ? 0.5 : 1 });
  if (i > 0.7) for (let s = 2; s < STEPS_PER_BAR; s += i > 0.85 ? 2 : 4) out.push({ step: s, midi: 0, dur: 1, voice: "hat", vel: s % 4 === 2 ? 1 : 0.5 });
  if (echoes > 3 || i > 0.8) for (const [k, s] of [0, 3, 6, 12].entries()) if (bar % 2 === 0 || k < 2) out.push({ step: s, midi: tone(motif[(k + bar) % 8]! + 5), dur: k === 3 ? 4 : 3, voice: "lead", vel: 0.9 });
  return out;
}

export function intensityFor(echoes: number, maxLoops: number, tickFrac: number): number {
  const loopPart = maxLoops > 1 ? Math.min(1, echoes / (maxLoops - 1)) : 0;
  return Math.max(0, Math.min(1, 0.15 + 0.55 * loopPart + 0.3 * Math.max(0, Math.min(1, tickFrac))));
}
