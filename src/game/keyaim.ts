import { encodeAim } from "../core/input.ts";
import { player, solids } from "../core/sim.ts";
import type { Rect, World } from "../core/types.ts";

/** Never Ctrl, Alt or Meta: held together with W, S or D they are browser shortcuts, and Ctrl+W closes the tab. */
export const FIRE_KEYS: readonly string[] = ["KeyJ", "KeyK"];

/** Ally bullets live 40 ticks at 0.35 u/tick. */
export const SHOT_RANGE = 14;

function blocked(x0: number, y0: number, x1: number, y1: number, rects: Rect[]): boolean {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.4);
  for (let i = 1; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
    if (rects.some((R) => Math.abs(x - R.x) <= R.w / 2 && Math.abs(y - R.y) <= R.h / 2)) return true;
  }
  return false;
}

/**
 * Keyboard-only play: pick what a mouse player would point at. An open core in range wins, then the nearest
 * visible enemy, then the core, then wherever we are walking.
 */
export function keyboardTarget(w: World): { x: number; y: number } | null {
  const me = player(w), C = w.level.core, rects = solids(w);
  const coreD = Math.hypot(C.x - me.x, C.y - me.y) - C.r;
  if (w.core.vulnerable && coreD < SHOT_RANGE && !blocked(me.x, me.y, C.x, C.y, rects)) return { x: C.x, y: C.y };
  let best: { x: number; y: number } | null = null, bd = SHOT_RANGE;
  for (const e of w.enemies) {
    if (!e.alive || !e.spawned) continue;
    const d = Math.hypot(e.x - me.x, e.y - me.y);
    if (d < bd && !blocked(me.x, me.y, e.x, e.y, rects)) { bd = d; best = { x: e.x, y: e.y }; }
  }
  return best;
}

export function keyboardAim(w: World, moveX: number, moveY: number): number {
  const me = player(w), t = keyboardTarget(w);
  if (t) return encodeAim(t.x - me.x, t.y - me.y);
  return moveX || moveY ? encodeAim(moveX, moveY) : me.aim;
}
