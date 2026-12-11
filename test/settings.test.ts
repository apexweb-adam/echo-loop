import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, loadSettings, parseSettings, saveSettings, SETTINGS_KEY, toggle } from "../src/game/settings.ts";
import { buildRibbon, ribbonIndices } from "../src/game/trails.ts";

function mem() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

describe("settings", () => {
  it("defaults on missing or garbage data", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("{not json")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"muted":"yes","reducedEffects":1}')).toEqual(DEFAULT_SETTINGS);
  });
  it("round-trips through storage and toggles immutably", () => {
    const s = mem();
    const a = toggle(DEFAULT_SETTINGS, "muted");
    expect(DEFAULT_SETTINGS.muted).toBe(false);
    saveSettings(s, a);
    expect(JSON.parse(s.m.get(SETTINGS_KEY)!)).toEqual({ muted: true, reducedEffects: false });
    expect(loadSettings(s)).toEqual(a);
  });
  it("honours prefers-reduced-motion only when nothing is stored", () => {
    const s = mem();
    expect(loadSettings(s, true).reducedEffects).toBe(true);
    saveSettings(s, DEFAULT_SETTINGS);
    expect(loadSettings(s, true).reducedEffects).toBe(false);
  });
  it("survives a throwing storage", () => {
    const bad = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } };
    expect(loadSettings(bad)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(bad, DEFAULT_SETTINGS)).not.toThrow();
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});

describe("ribbon trail", () => {
  it("needs at least 2 points", () => {
    expect(buildRibbon([{ x: 0, y: 0 }], 0.2, new Float32Array(4), new Float32Array(2))).toBe(0);
  });
  it("offsets perpendicular to travel, tapers toward the tail, fades in", () => {
    const pts = [0, 1, 2, 3].map((x) => ({ x, y: 0 }));
    const out = new Float32Array(16), fade = new Float32Array(8);
    expect(buildRibbon(pts, 0.2, out, fade)).toBe(8);
    // straight line along +x -> offsets are purely in y, symmetric
    for (let k = 0; k < 4; k++) {
      expect(out[k * 4]).toBeCloseTo(k); expect(out[k * 4 + 2]).toBeCloseTo(k);
      expect(out[k * 4 + 1]).toBeCloseTo(-out[k * 4 + 3]!);
    }
    expect(Math.abs(out[13]!)).toBeCloseTo(0.2); // head is full width
    expect(Math.abs(out[1]!)).toBeLessThan(Math.abs(out[13]!)); // tail is narrower
    expect(fade[0]).toBe(0); expect(fade[7]).toBe(1);
  });
  it("indexes two triangles per segment within range", () => {
    const idx = ribbonIndices(48);
    expect(idx.length).toBe(47 * 6);
    expect(Math.max(...idx)).toBe(95);
    expect(Array.from(ribbonIndices(2))).toEqual([0, 1, 2, 1, 3, 2]);
    expect(ribbonIndices(1).length).toBe(0);
  });
});
