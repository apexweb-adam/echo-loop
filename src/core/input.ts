/**
 * One tick of player intent, quantised so recordings are tiny and replay is exact.
 * move: 0 = idle, 1..8 = eight directions (E, NE, N, NW, W, SW, S, SE).
 * aim: 0..63 = angle bucket (64 directions). fire/dash: booleans packed in flags.
 */
export interface TickInput {
  move: number;
  aim: number;
  fire: boolean;
  dash: boolean;
}

export const IDLE: TickInput = { move: 0, aim: 0, fire: false, dash: false };
export const AIM_BUCKETS = 64;

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0],
  [Math.SQRT1_2, Math.SQRT1_2],
  [0, 1],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [-1, 0],
  [-Math.SQRT1_2, -Math.SQRT1_2],
  [0, -1],
  [Math.SQRT1_2, -Math.SQRT1_2],
];

export function moveVector(move: number): readonly [number, number] {
  return DIRS[move] ?? [0, 0];
}

/** Map raw axes (-1..1 each) to the 9-way move code. */
export function encodeMove(x: number, y: number): number {
  if (Math.abs(x) < 0.2 && Math.abs(y) < 0.2) return 0;
  const a = Math.atan2(y, x);
  const oct = Math.round(a / (Math.PI / 4));
  return ((oct % 8) + 8) % 8 + 1;
}

export function encodeAim(dx: number, dy: number): number {
  const a = Math.atan2(dy, dx);
  const b = Math.round((a / (2 * Math.PI)) * AIM_BUCKETS);
  return ((b % AIM_BUCKETS) + AIM_BUCKETS) % AIM_BUCKETS;
}

export function aimVector(aim: number): readonly [number, number] {
  const a = (aim / AIM_BUCKETS) * 2 * Math.PI;
  return [Math.cos(a), Math.sin(a)];
}

/** Pack to one byte-ish integer: move (4 bits) | aim (6 bits) | fire | dash. */
export function packInput(i: TickInput): number {
  return (i.move & 0xf) | ((i.aim & 0x3f) << 4) | (i.fire ? 1 << 10 : 0) | (i.dash ? 1 << 11 : 0);
}

export function unpackInput(p: number): TickInput {
  return { move: p & 0xf, aim: (p >> 4) & 0x3f, fire: (p & (1 << 10)) !== 0, dash: (p & (1 << 11)) !== 0 };
}

/** Run-length encode a recording (most ticks repeat the previous input). */
export function rle(packed: readonly number[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const v of packed) {
    const last = out[out.length - 1];
    if (last && last[0] === v) last[1]++;
    else out.push([v, 1]);
  }
  return out;
}

export function unrle(runs: ReadonlyArray<readonly [number, number]>): number[] {
  const out: number[] = [];
  for (const [v, n] of runs) for (let k = 0; k < n; k++) out.push(v);
  return out;
}
