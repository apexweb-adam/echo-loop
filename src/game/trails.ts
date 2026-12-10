/** Fixed-size position history per body, used for echo ghost trails (render only, never feeds the sim). */
export interface TrailPoint { x: number; y: number }

export class TrailBuffer {
  private xs: Float32Array;
  private ys: Float32Array;
  private head = 0;
  private len = 0;

  constructor(readonly capacity: number) {
    if (capacity < 2) throw new Error("trail capacity must be >= 2");
    this.xs = new Float32Array(capacity);
    this.ys = new Float32Array(capacity);
  }

  get length(): number { return this.len; }

  clear(): void { this.head = 0; this.len = 0; }

  /** Push a point; skips it when the body has not moved (keeps the trail from collapsing to a dot). */
  push(x: number, y: number, minDist = 0.05): void {
    if (this.len > 0) {
      const i = (this.head - 1 + this.capacity) % this.capacity;
      if (Math.hypot(x - this.xs[i]!, y - this.ys[i]!) < minDist) return;
    }
    this.xs[this.head] = x;
    this.ys[this.head] = y;
    this.head = (this.head + 1) % this.capacity;
    this.len = Math.min(this.len + 1, this.capacity);
  }

  /** Points oldest -> newest. */
  points(): TrailPoint[] {
    const out: TrailPoint[] = [];
    for (let k = 0; k < this.len; k++) {
      const i = (this.head - this.len + k + this.capacity * 2) % this.capacity;
      out.push({ x: this.xs[i]!, y: this.ys[i]! });
    }
    return out;
  }
}

/** Alpha for the k-th of n points (oldest = 0): quadratic fade toward the tail. */
export function trailAlpha(k: number, n: number): number {
  if (n <= 1) return 1;
  const t = k / (n - 1);
  return t * t;
}
