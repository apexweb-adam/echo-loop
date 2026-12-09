import { describe, expect, it } from "vitest";
import { createWorld, nextLoop, nextRoom, step } from "../src/core/sim.ts";
import { SOLUTIONS, scripted } from "../src/core/solutions.ts";
import { LEVELS } from "../src/core/levels.ts";

function playThrough(seed: number, pick: (offer: string[]) => string | undefined) {
  const w = createWorld(seed);
  const log: string[] = [];
  for (let guard = 0; guard < 50; guard++) {
    const plan = SOLUTIONS[w.level.id]!;
    const policy = scripted(plan[Math.min(w.loop - 1, plan.length - 1)]!);
    while (w.status === "playing") step(w, policy(w));
    log.push(`${w.level.id}:${w.loop}:${w.status}`);
    if (w.status === "loopEnd") nextLoop(w, pick(w.offer));
    else if (w.status === "roomClear") nextRoom(w);
    else break;
  }
  return { w, log };
}

describe("reference solutions", () => {
  it("every room has a solution within its loop budget", () => {
    for (const L of LEVELS) {
      expect(SOLUTIONS[L.id], L.id).toBeDefined();
      expect(SOLUTIONS[L.id]!.length).toBeLessThanOrEqual(L.maxLoops);
    }
  });

  it("the whole run is winnable without any mutation", () => {
    const { w, log } = playThrough(1, () => undefined);
    expect(w.status, log.join(" ")).toBe("victory");
    w.stats.loopsUsed.forEach((used, i) => expect(used).toBeLessThanOrEqual(LEVELS[i]!.maxLoops));
    // without mutations the later rooms need one extra attacking echo
    expect(w.stats.loopsUsed).toEqual([2, 3, 4, 5, 5]);
  });

  it("the whole run is winnable with seeded mutation picks on several seeds", () => {
    for (const seed of [1, 2, 3, 99]) {
      const { w, log } = playThrough(seed, (o) => o[0]);
      expect(w.status, `seed ${seed}: ${log.join(" ")}`).toBe("victory");
    }
  });
});
