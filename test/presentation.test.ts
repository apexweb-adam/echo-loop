import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { LEVELS } from "../src/core/levels.ts";
import { MUTATIONS } from "../src/core/mutations.ts";
import { fitArena } from "../src/game/camera.ts";
import { GLYPHS, layout, logoSvg, svgText } from "../src/game/glyphs.ts";
import { MUTATION_ICONS } from "../src/game/mutation-icons.ts";
import { ECHO_VOICES, MOODS, moodFor, planBar, stepSeconds, STEPS_PER_BAR } from "../src/game/music.ts";
import { C, ECHO_COLORS } from "../src/game/palette.ts";
import { conduitPath } from "../src/game/stage.ts";
import { uiScale } from "../src/game/ui.ts";

/** Machado 2009, severity 1.0, on linear RGB. */
const CVD = {
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};
const linear = (hex: number) => [16, 8, 0].map((s) => { const v = ((hex >> s) & 255) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
function lab(rgb: number[]): number[] {
  const [r, g, b] = rgb.map((v) => Math.max(0, Math.min(1, v))) as [number, number, number];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const see = (hex: number, m: number[]) => { const c = linear(hex); return lab([0, 3, 6].map((o) => m[o]! * c[0]! + m[o + 1]! * c[1]! + m[o + 2]! * c[2]!)); };
const distance = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]!));

describe("colour-blind safety", () => {
  it("you, your echoes and the enemy stay far apart under every dichromacy", () => {
    for (const [name, m] of Object.entries(CVD)) {
      for (const e of ECHO_COLORS) {
        expect(distance(see(C.you, m), see(e, m)), `${name}: you vs echo ${e.toString(16)}`).toBeGreaterThan(35);
        expect(distance(see(C.hostile, m), see(e, m)), `${name}: hostile vs echo ${e.toString(16)}`).toBeGreaterThan(25);
      }
      expect(distance(see(C.you, m), see(C.hostile, m)), `${name}: you vs hostile`).toBeGreaterThan(25);
    }
  });
});

describe("lettering", () => {
  it("covers every name the game sets in its own alphabet", () => {
    const used = [...LEVELS.map((l) => l.name), "Play", "Loop recorded", "You fell. It still counts", "Perfect loop", "Room clear", "Out of loops", "Loop closed", "Next room", "Try again", "Paused", "Resume", "Again", "Core sealed", "Core open", "0123456789/"].join("");
    for (const ch of used.toUpperCase().replace(/ /g, "")) expect(GLYPHS[ch], ch).toBeDefined();
  });
  it("advances left to right, survives unknown characters and escapes its label", () => {
    const xs = layout("ECHO").parts.map((p) => p.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
    expect(layout("é☃").parts).toEqual([]);
    expect(svgText('<b>"')).not.toContain("<b>");
    expect(logoSvg()).toContain('aria-label="Echo Loop"');
  });
  it("has an icon for every mutation", () => { for (const m of MUTATIONS) expect(MUTATION_ICONS[m.id], m.id).toContain("<svg"); });
});

describe("score", () => {
  it("locks the tempo so every time loop is a whole number of bars, without straying far from the mood", () => {
    LEVELS.forEach((l, i) => {
      const mood = moodFor(i + 1), s = stepSeconds(mood, l.loopSeconds), bars = l.loopSeconds / s / STEPS_PER_BAR;
      expect(Math.abs(bars - Math.round(bars))).toBeLessThan(1e-9);
      expect(Math.abs(60 / s / 4 / mood.bpm - 1)).toBeLessThan(0.12);
    });
  });
  it("gives every room its own harmony", () => { expect(new Set(MOODS.map((m) => JSON.stringify(m.chords))).size).toBe(LEVELS.length); });
  it("each echo adds its instrument even when the loop is calm", () => {
    const voices = (echoes: number) => new Set(planBar(2, 0, 0.1, echoes).map((n) => n.voice));
    ECHO_VOICES.forEach((vs, i) => { for (const v of vs) if (v !== "hat") { expect(voices(i + 1).has(v), `${v} with echo ${i + 1}`).toBe(true); if (v !== "bass") expect(voices(i).has(v), `${v} before echo ${i + 1}`).toBe(false); } });
  });
});

describe("framing", () => {
  it("fits every room at desktop shapes without wasting the screen", () => {
    for (const aspect of [16 / 10, 16 / 9, 21 / 9, 4 / 3]) for (const l of LEVELS) {
      const { dist, z } = fitArena(40, aspect, l.w, l.h);
      expect(dist).toBeGreaterThan(20); expect(dist).toBeLessThan(75); expect(Math.abs(z)).toBeLessThan(6);
    }
  });
  it("conduits run square to the walls", () => {
    for (const l of LEVELS) for (const p of l.plates) { const pts = conduitPath(p, l.core); for (let i = 1; i < pts.length; i++) expect(Math.min(Math.abs(pts[i]![0] - pts[i - 1]![0]), Math.abs(pts[i]![1] - pts[i - 1]![1]))).toBeLessThan(0.6); }
  });
});

describe("offline and self-made", () => {
  it("source never names a remote host, a font file or an audio file", () => {
    const files = ["index.html", ...readdirSync("src/game").map((f) => `src/game/${f}`), ...readdirSync("src/core").map((f) => `src/core/${f}`)];
    for (const f of files) {
      const s = readFileSync(f, "utf8").replaceAll("http://www.w3.org/2000/svg", "");
      expect(s, f).not.toMatch(/https?:\/\/|@font-face|\.(woff2?|ttf|otf|mp3|ogg|wav)\b|fetch\(|XMLHttpRequest|sendBeacon|WebSocket/);
    }
  });
});

describe("interface size", () => {
  it("grows with the window and never shrinks below the 720p layout", () => {
    expect(uiScale(1280, 720)).toBe(1);
    expect(uiScale(375, 667)).toBe(1);
    expect(uiScale(1920, 1080)).toBeCloseTo(1.42, 1);
    expect(uiScale(7680, 4320)).toBe(2.2);
  });
});
