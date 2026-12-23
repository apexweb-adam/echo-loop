import { encodeAim, type TickInput } from "../core/input.ts";
import { player, step } from "../core/sim.ts";
import { SOLUTIONS } from "../core/solutions.ts";
import type { World } from "../core/types.ts";
import { keyboardTarget } from "./keyaim.ts";

/** A copy that can be stepped without the original noticing. Level data and recordings are read-only and stay shared. */
const fork = (w: World): World => ({
  ...w, bodies: w.bodies.map((b) => ({ ...b })), enemies: w.enemies.map((e) => ({ ...e })), bullets: w.bullets.map((b) => ({ ...b, hit: [...b.hit] })),
  plates: [...w.plates], core: { ...w.core }, current: [], events: [], offer: [], stats: { ...w.stats, loopsUsed: [...w.stats.loopsUsed] },
});

const LOOK = 26, REPLAN = 4;

/**
 * The demo player for the capture script: same route as the reference solution, but it looks half a second ahead
 * and steps out of the way of whatever is coming. Not used in the game itself.
 */
export function carefulPilot(first: World): (w: World) => TickInput {
  const plans = SOLUTIONS[first.level.id]!, route = plans[Math.min(first.loop, plans.length) - 1]!;
  let leg = 0, move = 0, planned = -99;
  const aimed = (w: World, m: number, dash: boolean): TickInput => {
    const me = player(w), t = keyboardTarget(w);
    return { move: m, aim: t ? encodeAim(t.x - me.x, t.y - me.y) : me.aim, fire: t !== null, dash };
  };
  return (w) => {
    const me = player(w);
    while (leg < route.length - 1 && Math.hypot(route[leg]!.x - me.x, route[leg]!.y - me.y) < 1.3) leg++;
    if (w.tick - planned < REPLAN) return aimed(w, move, false);
    planned = w.tick;
    const goal = route[leg]!, echoes = (v: World) => v.bodies.reduce((n, b) => n + (b.echo >= 0 && b.alive ? 1 : 0), 0);
    let best = -Infinity, choice = move;
    for (let m = 0; m <= 8; m++) {
      const v = fork(w);
      for (let i = 0; i < LOOK && v.status === "playing"; i++) step(v, aimed(v, i < 14 ? m : 0, false));
      const end = player(v);
      const value = (v.status === "roomClear" || v.status === "victory" ? 500 : 0) - (me.hp - end.hp) * 120 - (echoes(w) - echoes(v)) * 15
        + (v.stats.kills - w.stats.kills) * 4 + (w.core.hp - v.core.hp) * 0.5 - Math.hypot(goal.x - end.x, goal.y - end.y) * 3 - (m === move ? 0 : 0.4);
      if (value > best) { best = value; choice = m; }
    }
    move = choice;
    return aimed(w, move, false);
  };
}

/** Which card the demo player takes: whatever keeps echoes alive and on their plates. */
export const carefulPick = (w: World): string | undefined => ["thick-echoes", "wide-plates"].find((id) => w.offer.includes(id));
