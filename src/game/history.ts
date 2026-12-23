import { unpackInput } from "../core/input.ts";
import type { Body, Bullet, Enemy, World } from "../core/types.ts";

/** Everything the renderer needs to draw one past moment. */
export interface Snap { tick: number; bodies: Body[]; enemies: Enemy[]; bullets: Bullet[]; plates: boolean[]; core: World["core"] }

/** One closed loop, as the HUD tape and the echo path lines see it. */
export interface LoopRecord {
  ticks: number;
  /** x0, y0, x1, y1, ... one pair per tick. */
  path: number[];
  /** [from, to) spans in ticks where that body held a plate. */
  holds: Array<{ from: number; to: number; plate: number }>;
  /** Ticks on which the fire button was down, merged into spans. */
  fire: Array<{ from: number; to: number }>;
  /** Tick of death, or -1. */
  died: number;
}

export const emptyRecord = (): LoopRecord => ({ ticks: 0, path: [], holds: [], fire: [], died: -1 });

const SNAP_EVERY = 2;

/** Watches the live loop so it can be rewound, drawn on the tape and shown as an echo's future. Render side only. */
export class Recorder {
  snaps: Snap[] = [];
  current: LoopRecord = emptyRecord();
  /** Closed loops of the current room, index = echo index. */
  loops: LoopRecord[] = [];

  startRoom(): void { this.loops = []; this.startLoop(); }
  startLoop(): void { this.snaps = []; this.current = emptyRecord(); }
  closeLoop(): void { this.loops.push(this.current); }

  /** Call once right after every sim step (and once before the first). */
  observe(w: World): void {
    const me = w.bodies[w.bodies.length - 1]!;
    if (w.tick % SNAP_EVERY === 0 || w.status !== "playing") {
      this.snaps.push({
        tick: w.tick,
        bodies: w.bodies.map((b) => ({ ...b })),
        enemies: w.enemies.map((e) => ({ ...e })),
        bullets: w.bullets.map((b) => ({ ...b })),
        plates: [...w.plates],
        core: { ...w.core },
      });
    }
    const r = this.current;
    if (w.tick === 0) return;
    if (!me.alive) { if (r.died < 0) r.died = w.tick; return; }
    r.ticks = w.tick;
    r.path.push(me.x, me.y);
    const pr = w.mods.plateRadiusMul;
    const plate = w.level.plates.findIndex((p) => (me.x - p.x) ** 2 + (me.y - p.y) ** 2 <= (p.r * pr) ** 2);
    if (plate >= 0) {
      const last = r.holds[r.holds.length - 1];
      if (last && last.plate === plate && last.to === w.tick - 1) last.to = w.tick;
      else r.holds.push({ from: w.tick - 1, to: w.tick, plate });
    }
    const packed = w.current[w.current.length - 1];
    if (packed !== undefined && unpackInput(packed).fire) {
      const last = r.fire[r.fire.length - 1];
      if (last && last.to === w.tick - 1) last.to = w.tick;
      else r.fire.push({ from: w.tick - 1, to: w.tick });
    }
  }

  /** The world as it was at fraction f (0 = loop start, 1 = loop end). */
  at(w: World, f: number): World {
    const s = this.snaps[Math.round(Math.max(0, Math.min(1, f)) * (this.snaps.length - 1))];
    return s ? { ...w, ...s, events: [] } : w;
  }
}

/** Ticks the live player has been standing on the same plate without a break, or 0. */
export function holdTicks(r: LoopRecord): number {
  const h = r.holds[r.holds.length - 1];
  return h && h.to === r.ticks ? h.to - h.from : 0;
}
