import { describe, expect, it } from "vitest";
import { createWorld, fingerprint, nextLoop, nextRoom, player, step, score, offerMutations, retryRoom, TPS } from "../src/core/sim.ts";
import { seek } from "../src/core/bot.ts";
import { packInput, unpackInput, rle, unrle, encodeMove, encodeAim, aimVector, IDLE } from "../src/core/input.ts";
import { LEVELS } from "../src/core/levels.ts";
import { MUTATIONS } from "../src/core/mutations.ts";
import type { World } from "../src/core/types.ts";

function runLoop(w: World, policy: (w: World) => ReturnType<typeof seek>, maxTicks = 100000) {
  let n = 0;
  while (w.status === "playing" && n++ < maxTicks) step(w, policy(w));
}

const L1 = LEVELS[0]!;
const plate = L1.plates[0]!;
const core = L1.core;
// stand on the plate
const holdPlate = (w: World) => seek(w, plate.x, plate.y);
// walk to firing range of the core and shoot it
const attackCore = (w: World) => seek(w, core.x - 6, core.y, core, true);

describe("input encoding", () => {
  it("pack/unpack round-trips every field", () => {
    for (const inp of [IDLE, { move: 8, aim: 63, fire: true, dash: true }, { move: 3, aim: 17, fire: false, dash: true }]) {
      expect(unpackInput(packInput(inp))).toEqual(inp);
    }
  });
  it("RLE round-trips and compresses held inputs", () => {
    const seq = [1, 1, 1, 5, 5, 0, 0, 0, 0, 7];
    expect(unrle(rle(seq))).toEqual(seq);
    expect(rle(seq).length).toBe(4);
  });
  it("move and aim codes point the right way", () => {
    expect(encodeMove(0, 0)).toBe(0);
    expect(encodeMove(1, 0)).toBe(1);
    expect(encodeMove(0, 1)).toBe(3);
    expect(encodeMove(-1, 0)).toBe(5);
    expect(encodeMove(0, -1)).toBe(7);
    const [x, y] = aimVector(encodeAim(0, 1));
    expect(x).toBeCloseTo(0, 5);
    expect(y).toBeCloseTo(1, 5);
  });
});

describe("loop mechanics", () => {
  it("is deterministic: same seed and inputs give the same fingerprint", () => {
    const a = createWorld(42), b = createWorld(42);
    for (let i = 0; i < 300; i++) { step(a, attackCore(a)); step(b, attackCore(b)); }
    expect(fingerprint(a)).toBe(fingerprint(b));
  });

  it("the core is shielded while the plate is free", () => {
    const w = createWorld(1);
    runLoop(w, attackCore);
    expect(w.status).toBe("loopEnd");
    expect(w.core.hp).toBe(core.hp); // every shot bounced off the shield
    expect(w.core.vulnerable).toBe(false);
  });

  it("a loop ends on time and records one input per tick", () => {
    const w = createWorld(1);
    runLoop(w, holdPlate);
    expect(w.status).toBe("loopEnd");
    expect(w.current.length).toBe(L1.loopSeconds * TPS);
    expect(w.offer.length).toBe(3);
  });

  it("an echo replays the previous loop exactly when nothing interferes", () => {
    const w = createWorld(3);
    const trail: Array<[number, number]> = [];
    while (w.status === "playing") { step(w, holdPlate(w)); const p = player(w); trail.push([p.x, p.y]); }
    nextLoop(w);
    expect(w.bodies.length).toBe(2);
    for (let i = 0; i < trail.length; i++) {
      step(w, IDLE);
      const echo = w.bodies[0]!;
      expect(echo.x).toBeCloseTo(trail[i]![0], 9);
      expect(echo.y).toBeCloseTo(trail[i]![1], 9);
      if ((w.status as string) !== "playing") break;
    }
  });

  it("room 1 is clearable in two loops: echo holds the plate, you shoot the core", () => {
    const w = createWorld(7);
    runLoop(w, holdPlate);
    nextLoop(w, w.offer[0]);
    runLoop(w, attackCore);
    expect(w.status).toBe("roomClear");
    expect(w.stats.loopsUsed).toEqual([2]);
    expect(w.core.hp).toBeLessThanOrEqual(0);
  });

  it("running out of loops ends the run", () => {
    const w = createWorld(1);
    for (let i = 0; i < L1.maxLoops; i++) {
      runLoop(w, (x) => seek(x, 0, 5));
      if (w.status === "loopEnd") nextLoop(w);
    }
    expect(w.status).toBe("runOver");
    retryRoom(w);
    expect(w.status).toBe("playing");
    expect(w.loop).toBe(1);
    expect(w.recordings.length).toBe(0);
  });

  it("nextRoom clears echoes and keeps mutations", () => {
    const w = createWorld(7);
    runLoop(w, holdPlate);
    const pick = w.offer[0]!;
    nextLoop(w, pick);
    runLoop(w, attackCore);
    nextRoom(w);
    expect(w.levelIndex).toBe(1);
    expect(w.recordings.length).toBe(0);
    expect(w.bodies.length).toBe(1);
    expect(w.mutations).toEqual([pick]);
    expect(score(w)).toBeGreaterThan(0);
  });

  it("rejects a mutation that was not offered", () => {
    const w = createWorld(1);
    runLoop(w, holdPlate);
    const notOffered = MUTATIONS.map((m) => m.id).find((id) => !w.offer.includes(id))!;
    expect(() => nextLoop(w, notOffered)).toThrow();
  });

  it("mutation offers are seeded and distinct", () => {
    const a = createWorld(5), b = createWorld(5);
    expect(offerMutations(a)).toEqual(offerMutations(b));
    expect(new Set(offerMutations(a)).size).toBe(3);
  });

  it("Long Loop extends the next loop", () => {
    const w = createWorld(1);
    runLoop(w, holdPlate);
    w.offer = ["long-loop", "overclock", "chorus"];
    nextLoop(w, "long-loop");
    expect(w.loopTicks).toBe(L1.loopSeconds * TPS + 300);
  });
});

describe("room 2 doors", () => {
  it("the door blocks the player until its plate is held", () => {
    const w = createWorld(1);
    runLoop(w, holdPlate);
    nextLoop(w);
    runLoop(w, attackCore);
    nextRoom(w);
    const L2 = LEVELS[1]!;
    // walk straight at the door gap with nobody on the door plate
    for (let i = 0; i < 400 && w.status === "playing"; i++) step(w, seek(w, 12, 0));
    expect(player(w).x).toBeLessThan(L2.doors[0]!.x);
  });
});

describe("enemies", () => {
  it("drones chase and hurt the nearest body", () => {
    const w = createWorld(1, [{ ...LEVELS[0]!, enemies: [{ kind: "drone", x: 4, y: 0, at: 0 }] }]);
    const hp0 = player(w).hp;
    for (let i = 0; i < 200 && w.status === "playing"; i++) step(w, IDLE);
    expect(player(w).hp).toBeLessThan(hp0);
  });
  it("ally fire kills a drone and counts it", () => {
    const w = createWorld(1, [{ ...LEVELS[0]!, enemies: [{ kind: "drone", x: 6, y: 0, at: 0 }] }]);
    for (let i = 0; i < 200 && w.status === "playing"; i++) step(w, { move: 0, aim: encodeAim(1, 0), fire: true, dash: false });
    expect(w.stats.kills).toBe(1);
  });
});
