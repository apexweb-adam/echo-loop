import { TPS } from "../core/sim.ts";

export const TICK = 1 / TPS;

/** Real time in, fixed simulation ticks out. An impact can hold the world still for a moment. */
export class LoopClock {
  /** Time not yet turned into ticks, in seconds. */
  acc = 0;
  /** False with reduced effects: impacts then never hold the world, and a hold already running ends. */
  hitstop = true;
  private hold = 0;

  reset(): void { this.acc = 0; this.hold = 0; }
  freeze(seconds: number): void { if (this.hitstop) this.hold = Math.max(this.hold, seconds); }

  /** True while the world stands still; `dt` counts against the hold. */
  frozen(dt: number): boolean {
    if (!this.hitstop) this.hold = 0;
    if (this.hold <= 0) return false;
    this.hold -= dt;
    return true;
  }

  /** Runs every tick that fits into `dt`, or none while held. `tick` returns false to stop, and a hold it asks for starts at once. */
  run(dt: number, tick: () => boolean): void {
    if (this.frozen(dt)) return;
    this.acc += dt;
    while (this.acc >= TICK) {
      const more = tick();
      this.acc = this.hold > 0 ? 0 : this.acc - TICK;
      if (!more) break;
    }
  }
}
