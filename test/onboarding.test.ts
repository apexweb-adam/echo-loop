import { describe, expect, it } from "vitest";
import { seek } from "../src/core/bot.ts";
import { encodeMove, IDLE } from "../src/core/input.ts";
import { LEVELS } from "../src/core/levels.ts";
import { createWorld, nextLoop, player, step } from "../src/core/sim.ts";
import type { World } from "../src/core/types.ts";
import { GUIDED_HOLD, guideFor, shouldAutoClose } from "../src/game/guide.ts";
import { holdTicks, Recorder } from "../src/game/history.ts";
import { keyboardAim, keyboardTarget } from "../src/game/keyaim.ts";

const P = LEVELS[0]!.plates[0]!, K = LEVELS[0]!.core;
function run(w: World, rec: Recorder, input: (w: World) => ReturnType<typeof seek>, until: (w: World) => boolean): void {
  for (let n = 0; n < 5000 && w.status === "playing" && !until(w); n++) { step(w, input(w)); rec.observe(w); }
}
function firstLoop() {
  const w = createWorld(1), rec = new Recorder();
  rec.startRoom(); rec.observe(w);
  return { w, rec };
}

describe("wordless tutorial", () => {
  it("points at the plate, then holds, then closes the loop by itself", () => {
    const { w, rec } = firstLoop();
    const g = guideFor(w, rec.current);
    expect(g).toMatchObject({ kind: "go", x: P.x, y: P.y, keys: ["A"] });
    run(w, rec, (v) => seek(v, P.x, P.y), () => holdTicks(rec.current) > 0);
    expect(guideFor(w, rec.current).kind).toBe("hold");
    expect(shouldAutoClose(w, rec.current)).toBe(false);
    run(w, rec, (v) => seek(v, P.x, P.y), () => shouldAutoClose(w, rec.current));
    expect(holdTicks(rec.current)).toBe(GUIDED_HOLD);
    expect(w.tick).toBeLessThan(5 * 60); // the first lesson takes under five seconds
  });

  it("then lets you watch your echo and shows the open core", () => {
    const { w, rec } = firstLoop();
    run(w, rec, (v) => seek(v, P.x, P.y), () => shouldAutoClose(w, rec.current));
    w.loopTicks = w.tick + 1;
    step(w, seek(w, P.x, P.y)); rec.observe(w);
    expect(w.status).toBe("loopEnd");
    rec.closeLoop(); nextLoop(w); rec.startLoop(); rec.observe(w);
    step(w, IDLE); rec.observe(w);
    expect(guideFor(w, rec.current).kind).toBe("watch");
    run(w, rec, () => IDLE, () => w.core.vulnerable);
    expect(guideFor(w, rec.current)).toMatchObject({ kind: "shoot", x: K.x, y: K.y });
    run(w, rec, (v) => seek(v, K.x - 6, K.y, K, true), () => false);
    expect(w.status).toBe("roomClear");
    expect(w.loop).toBe(2);
  });

  it("cannot be overshot: just holding A is enough", () => {
    const { w, rec } = firstLoop();
    run(w, rec, () => ({ ...IDLE, move: encodeMove(-1, 0) }), () => shouldAutoClose(w, rec.current));
    expect(w.status).toBe("playing");
    expect(w.tick).toBeLessThan(5 * 60);
  });

  it("walking off the plate resets the hold", () => {
    const { w, rec } = firstLoop();
    run(w, rec, (v) => seek(v, P.x, P.y), () => holdTicks(rec.current) > 20);
    run(w, rec, (v) => seek(v, 0, 0), () => holdTicks(rec.current) === 0);
    expect(guideFor(w, rec.current).kind).toBe("go");
  });

  it("later rooms only ever offer the close-loop key, and only on a plate", () => {
    const w = createWorld(1, [LEVELS[1]!]), rec = new Recorder(), p = w.level.plates[0]!;
    rec.startRoom(); rec.observe(w);
    expect(guideFor(w, rec.current).kind).toBe("none");
    run(w, rec, (v) => seek(v, p.x, p.y), () => holdTicks(rec.current) > 60);
    expect(guideFor(w, rec.current).kind).toBe("close");
    expect(shouldAutoClose(w, rec.current)).toBe(false);
  });
});

describe("loop recorder", () => {
  it("stores one path point per tick and the span on the plate", () => {
    const { w, rec } = firstLoop();
    run(w, rec, (v) => ({ ...seek(v, P.x, P.y), fire: v.tick < 30 }), (v) => v.tick >= 200);
    const r = rec.current;
    expect(r.path.length).toBe(2 * w.tick);
    expect(r.path.slice(-2)).toEqual([player(w).x, player(w).y]);
    expect(r.holds).toHaveLength(1);
    expect(r.holds[0]).toMatchObject({ plate: 0, to: 200 });
    expect(r.fire).toEqual([{ from: 0, to: 30 }]);
  });

  it("rewinds to exact past states without touching the live world", () => {
    const { w, rec } = firstLoop();
    run(w, rec, (v) => seek(v, P.x, P.y), (v) => v.tick >= 100);
    const x = player(w).x;
    expect(player(rec.at(w, 0)).x).toBe(LEVELS[0]!.spawn.x);
    expect(rec.at(w, 0).tick).toBe(0);
    expect(rec.at(w, 1).tick).toBe(100);
    expect(player(w).x).toBe(x);
    expect(player(rec.at(w, 0.5)).x).toBeGreaterThan(x);
  });

  it("an echo walks exactly the path the recorder promised", () => {
    const { w, rec } = firstLoop();
    run(w, rec, (v) => seek(v, P.x, P.y), (v) => v.tick >= 150);
    w.loopTicks = w.tick + 1; step(w, IDLE); rec.observe(w);
    rec.closeLoop(); nextLoop(w); rec.startLoop();
    const promised = rec.loops[0]!.path;
    for (let t = 0; t < 150; t++) { step(w, IDLE); expect([w.bodies[0]!.x, w.bodies[0]!.y]).toEqual([promised[t * 2], promised[t * 2 + 1]]); }
  });
});

describe("keyboard-only aim", () => {
  it("prefers an open core, then the nearest visible enemy, then the walking direction", () => {
    const w = createWorld(1);
    expect(keyboardTarget(w)).toBeNull();
    expect(keyboardAim(w, 0, 1)).toBe(16);
    player(w).x = 6; w.core.vulnerable = true;
    expect(keyboardTarget(w)).toEqual({ x: K.x, y: K.y });
  });
  it("does not aim through walls", () => {
    const w = createWorld(1, [LEVELS[1]!]);
    w.core.vulnerable = true;
    player(w).x = 2; player(w).y = 0; // the closed door is between us and the core
    expect(keyboardTarget(w)).toEqual({ x: 0, y: 8 });
    w.plates[0] = true;
    expect(keyboardTarget(w)).toEqual({ x: w.level.core.x, y: w.level.core.y });
  });
});
