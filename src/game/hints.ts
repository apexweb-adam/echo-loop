import type { World } from "../core/types.ts";

/** One-line contextual coaching shown at the bottom of the HUD. Pure so it can be tested. */
export function coachLine(w: Pick<World, "loop" | "tick" | "recordings" | "level" | "plates">): string {
  const echoes = w.recordings.length;
  if (w.loop === 1) {
    if (w.tick < 90) return "Move with WASD, aim with the mouse, click to fire.";
    if (!w.plates.some(Boolean) && w.level.plates.length > 0) return "Stand on a glowing plate and hold it. Press E when you are done: that run becomes your echo.";
    return "Good. Press E to close the loop: this take becomes your ally.";
  }
  if (echoes === 1) return "The blue one is you, last loop, replaying exactly. Do something different to help.";
  return `${echoes} echoes replay what you did. The dots show where they will go.`;
}
