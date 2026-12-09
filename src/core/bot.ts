import { encodeAim, encodeMove, type TickInput } from "./input.ts";
import { player } from "./sim.ts";
import type { World } from "./types.ts";

/** A tiny scripted pilot: walk to a point, optionally aim and fire at another. Used by tests and the attract mode. */
export function seek(w: World, tx: number, ty: number, aimAt?: { x: number; y: number }, fire = false): TickInput {
  const me = player(w);
  const dx = tx - me.x, dy = ty - me.y;
  const d = Math.hypot(dx, dy);
  const move = d < 0.15 ? 0 : encodeMove(dx / d, dy / d);
  const aim = aimAt ? encodeAim(aimAt.x - me.x, aimAt.y - me.y) : 0;
  return { move, aim, fire, dash: false };
}
