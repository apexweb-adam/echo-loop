import { describe, expect, it } from "vitest";
import { TrailBuffer, trailAlpha } from "../src/game/trails.ts";
import { BARS, intensityFor, midiToHz, planBar, STEPS_PER_BAR } from "../src/game/music.ts";
import { coachLine } from "../src/game/hints.ts";
import { createWorld } from "../src/core/sim.ts";

describe("trails", () => {
  it("keeps the newest N points, oldest first", () => {
    const t = new TrailBuffer(4);
    for (let i = 0; i < 7; i++) t.push(i, 0);
    expect(t.points().map((p) => p.x)).toEqual([3, 4, 5, 6]);
    expect(t.length).toBe(4);
  });
  it("skips points when the body has not moved and can be cleared", () => {
    const t = new TrailBuffer(8);
    t.push(1, 1); t.push(1, 1); t.push(1.01, 1);
    expect(t.length).toBe(1);
    t.clear();
    expect(t.points()).toEqual([]);
  });
  it("fades toward the tail", () => {
    expect(trailAlpha(0, 10)).toBe(0);
    expect(trailAlpha(9, 10)).toBe(1);
    expect(trailAlpha(3, 10)).toBeLessThan(trailAlpha(6, 10));
    expect(trailAlpha(0, 1)).toBe(1);
  });
  it("rejects tiny capacities", () => { expect(() => new TrailBuffer(1)).toThrow(); });
});

describe("music plan", () => {
  it("is deterministic for the same seed/bar/intensity", () => {
    expect(planBar(5, 2, 0.6)).toEqual(planBar(5, 2, 0.6));
    expect(planBar(5, 2, 0.6)).not.toEqual(planBar(6, 2, 0.6));
  });
  it("only schedules valid steps and positive durations", () => {
    for (let bar = 0; bar < BARS * 2; bar++) for (const i of [0, 0.3, 0.5, 0.8, 1]) for (const n of planBar(3, bar, i)) {
      expect(n.step).toBeGreaterThanOrEqual(0);
      expect(n.step).toBeLessThan(STEPS_PER_BAR);
      expect(n.dur).toBeGreaterThan(0);
    }
  });
  it("adds drums only at higher intensity", () => {
    const has = (i: number, v: string) => planBar(1, 0, i).some((n) => n.voice === v);
    expect(has(0.1, "kick")).toBe(false);
    expect(has(0.5, "kick")).toBe(true);
    expect(has(0.5, "hat")).toBe(false);
    expect(has(0.9, "hat")).toBe(true);
  });
  it("intensity grows with echoes and time and is clamped", () => {
    expect(intensityFor(0, 4, 0)).toBeLessThan(intensityFor(3, 4, 0));
    expect(intensityFor(1, 4, 0.1)).toBeLessThan(intensityFor(1, 4, 0.9));
    expect(intensityFor(99, 4, 5)).toBeLessThanOrEqual(1);
    expect(intensityFor(0, 1, -1)).toBeGreaterThanOrEqual(0);
  });
  it("converts midi to hz", () => { expect(midiToHz(69)).toBeCloseTo(440); expect(midiToHz(57)).toBeCloseTo(220); });
});

describe("coach line", () => {
  it("guides loop 1 then explains echoes", () => {
    const w = createWorld(1);
    expect(coachLine(w)).toMatch(/WASD/);
    w.tick = 200;
    expect(coachLine(w)).toMatch(/plate|loop/i);
    w.loop = 2; w.recordings = [[0]];
    expect(coachLine(w)).toMatch(/last loop/);
    w.recordings = [[0], [0]];
    expect(coachLine(w)).toMatch(/2 echoes/);
  });
});
