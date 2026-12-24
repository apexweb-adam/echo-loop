import { describe, expect, it } from "vitest";
import { LoopClock } from "../src/game/clock.ts";
import { FIRE_KEYS } from "../src/game/keyaim.ts";

/** Ticks run in `seconds` on a display with `hz`, with an impact on the first tick and then one every `every` ticks. */
function ticks(clock: LoopClock, hz: number, seconds: number, every = Infinity): number {
  let n = 0;
  for (let f = 0; f < hz * seconds; f++) if (!clock.frozen(1 / hz)) clock.run(1 / hz, () => { if (n % every === 0) clock.freeze(0.07); n++; return true; });
  return n;
}

describe("loop clock", () => {
  it.each([30, 50, 60, 75, 90, 120, 144, 240])("keeps full speed after impacts with reduced effects on a %i Hz display", (hz) => {
    const clock = new LoopClock();
    clock.hitstop = false;
    expect(Math.abs(ticks(clock, hz, 10, 40) - 600)).toBeLessThanOrEqual(1);
  });
  it.each([30, 60, 75, 144])("holds the world once per impact, then returns to full speed on a %i Hz display", (hz) => {
    const n = ticks(new LoopClock(), hz, 10);
    expect(n).toBeLessThan(600);
    expect(n).toBeGreaterThan(600 - 0.15 * 60);
  });
  it("drops a running hold when effects are turned down, and on reset", () => {
    const a = new LoopClock(), b = new LoopClock();
    a.freeze(1); b.freeze(1);
    expect([a.frozen(0.01), b.frozen(0.01)]).toEqual([true, true]);
    a.hitstop = false; b.reset();
    expect([a.frozen(0.01), b.frozen(0.01)]).toEqual([false, false]);
  });
  it.each([60, 75, 144])("uses up a leftover hold even if the caller never asks, on a %i Hz display", (hz) => {
    // Falling on the last loop leaves a hold behind, and the title screen then runs on the same clock.
    const clock = new LoopClock();
    let n = 0;
    clock.run(0.02, () => { clock.freeze(0.07); return false; });
    for (let f = 0; f < hz * 10; f++) clock.run((1 + (f % 2 ? 0.02 : -0.02)) / hz, () => { n++; return true; });
    expect(n).toBeGreaterThan(590);
  });
  it("stops at the tick that ends the loop", () => {
    let n = 0;
    new LoopClock().run(1, () => ++n < 5);
    expect(n).toBe(5);
  });
});

describe("keys", () => {
  it("never fires with a modifier: Ctrl plus W closes the tab", () => {
    expect(FIRE_KEYS.length).toBeGreaterThan(0);
    for (const k of FIRE_KEYS) expect(k).not.toMatch(/Control|Alt|Meta/);
  });
});
