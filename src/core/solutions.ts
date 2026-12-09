import { seek } from "./bot.ts";
import { player } from "./sim.ts";
import { LEVELS } from "./levels.ts";
import type { TickInput } from "./input.ts";
import type { World } from "./types.ts";

/**
 * Reference solutions: one scripted policy per loop for each room. They prove every room is clearable
 * within its loop budget (tests) and drive the title-screen attract mode.
 * A policy is a list of waypoints; at each waypoint the pilot can shoot the nearest live enemy or the core.
 */
type Step = { x: number; y: number; shoot?: "enemy" | "core" | "none"; wait?: number };

function nearestEnemy(w: World) {
  const me = player(w);
  let best: { x: number; y: number } | undefined, bd = Infinity;
  for (const e of w.enemies) {
    if (!e.alive || !e.spawned) continue;
    const d = (e.x - me.x) ** 2 + (e.y - me.y) ** 2;
    if (d < bd && d < 14 * 14) { bd = d; best = e; }
  }
  return best;
}

export function scripted(steps: Step[]): (w: World) => TickInput {
  let i = 0, waited = 0;
  return (w) => {
    const me = player(w);
    let s = steps[Math.min(i, steps.length - 1)]!;
    if (i < steps.length - 1 && Math.hypot(s.x - me.x, s.y - me.y) < 0.2) {
      if (waited++ >= (s.wait ?? 0)) { i++; waited = 0; s = steps[i]!; }
    }
    const enemy = nearestEnemy(w);
    const mode = s.shoot ?? "enemy";
    if (mode === "core") return seek(w, s.x, s.y, w.level.core, true);
    if (mode === "enemy" && enemy) return seek(w, s.x, s.y, enemy, true);
    return seek(w, s.x, s.y);
  };
}

const P = (li: number, pi: number) => LEVELS[li]!.plates[pi]!;

export const SOLUTIONS: Record<string, Step[][]> = {
  "first-echo": [
    [{ x: P(0, 0).x, y: P(0, 0).y }],
    [{ x: 7, y: 0, shoot: "core" }],
  ],
  "held-door": [
    [{ x: -4, y: 4 }, { x: P(1, 0).x, y: P(1, 0).y }],
    [{ x: -4, y: -4 }, { x: P(1, 1).x, y: P(1, 1).y }],
    [{ x: 2, y: 0 }, { x: 8, y: 0, shoot: "core" }],
  ],
  crossfire: [
    [{ x: -6, y: 4 }, { x: P(2, 0).x, y: P(2, 0).y }],
    [{ x: -6, y: -4 }, { x: P(2, 1).x, y: P(2, 1).y }],
    [{ x: 2, y: 0 }, { x: 8, y: 0, shoot: "core" }],
  ],
  relay: [
    [{ x: P(3, 0).x, y: P(3, 0).y }],
    [{ x: -10, y: 0, wait: 0 }, { x: -3, y: 0 }, { x: P(3, 1).x, y: P(3, 1).y }],
    [{ x: -10, y: 0 }, { x: -3, y: 0 }, { x: P(3, 2).x, y: P(3, 2).y }],
    [{ x: -10, y: 0 }, { x: 0, y: 0 }, { x: 9, y: 0, shoot: "core" }],
  ],
  warden: [
    [{ x: P(4, 0).x, y: P(4, 0).y }],
    [{ x: P(4, 1).x, y: P(4, 1).y }],
    [{ x: P(4, 2).x, y: P(4, 2).y }],
    [{ x: 0, y: 0 }, { x: 5, y: 0, shoot: "core" }],
  ],
};
