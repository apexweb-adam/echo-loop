import { player } from "../core/sim.ts";
import type { World } from "../core/types.ts";
import { holdTicks, type LoopRecord } from "./history.ts";
import { SHOT_RANGE } from "./keyaim.ts";

/** Ticks of standing on the first plate before the tutorial closes the loop by itself. */
export const GUIDED_HOLD = 80;
const PROMPT_CLOSE_AFTER = 45;

export type Guide =
  /** Walk there. `keys` are the arrows of the WASD cluster to light up. */
  | { kind: "go"; x: number; y: number; keys: Array<"W" | "A" | "S" | "D"> }
  /** Stay: the first loop is being recorded and closes when progress reaches 1. */
  | { kind: "hold"; progress: number }
  /** The echo is doing its job; watch it. */
  | { kind: "watch"; echo: number }
  /** The core is open. */
  | { kind: "shoot"; x: number; y: number; near: boolean }
  /** Standing on a plate in a later room: remind them that E closes the loop. */
  | { kind: "close" }
  | { kind: "none" };

export const isGuided = (w: World): boolean => w.level.id === "first-echo";

function keysToward(dx: number, dy: number): Array<"W" | "A" | "S" | "D"> {
  const out: Array<"W" | "A" | "S" | "D"> = [];
  if (Math.abs(dx) > 1) out.push(dx < 0 ? "A" : "D");
  if (Math.abs(dy) > 1) out.push(dy < 0 ? "S" : "W");
  return out;
}

/** The one thing to do right now, in pictures. Pure, so the whole first minute is testable. */
export function guideFor(w: World, rec: LoopRecord): Guide {
  if (w.status !== "playing") return { kind: "none" };
  const me = player(w), held = holdTicks(rec);
  if (!isGuided(w)) return held > PROMPT_CLOSE_AFTER && w.loop < w.level.maxLoops ? { kind: "close" } : { kind: "none" };
  const P = w.level.plates[0]!, C = w.level.core;
  if (w.recordings.length === 0) {
    if (held > 0) return { kind: "hold", progress: Math.min(1, held / GUIDED_HOLD) };
    return { kind: "go", x: P.x, y: P.y, keys: keysToward(P.x - me.x, P.y - me.y) };
  }
  if (w.core.vulnerable && held === 0) return { kind: "shoot", x: C.x, y: C.y, near: Math.hypot(C.x - me.x, C.y - me.y) - C.r < SHOT_RANGE - 0.5 };
  const helper = w.bodies.findIndex((b) => b.echo >= 0 && b.alive);
  if (helper >= 0 && w.tick < 260) return { kind: "watch", echo: helper };
  if (held > 0) return { kind: "close" };
  return { kind: "go", x: P.x, y: P.y, keys: keysToward(P.x - me.x, P.y - me.y) };
}

/** The tutorial loop closes on its own, so nobody has to read about the E key first. */
export const shouldAutoClose = (w: World, rec: LoopRecord): boolean => isGuided(w) && w.recordings.length === 0 && holdTicks(rec) >= GUIDED_HOLD;
