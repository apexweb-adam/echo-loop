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

/**
 * Build a flat, tapering ribbon (2 vertices per point) on the ground plane from trail points
 * (oldest -> newest). Writes sim-space (x, y) pairs into `out` (length >= points*4) and the per-vertex
 * fade (0..1) into `fade` (length >= points*2). Returns the vertex count written.
 * Width grows from ~0 at the tail to `halfWidth` at the head; the side normal is the
 * perpendicular of the local direction (central difference), so corners stay smooth.
 */
export function buildRibbon(pts: TrailPoint[], halfWidth: number, out: Float32Array, fade: Float32Array): number {
  const n = pts.length;
  if (n < 2) return 0;
  for (let k = 0; k < n; k++) {
    const a = pts[Math.max(0, k - 1)]!, b = pts[Math.min(n - 1, k + 1)]!;
    let dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    const t = k / (n - 1);
    const hw = halfWidth * (0.15 + 0.85 * t);
    const nx = -dy * hw, ny = dx * hw;
    const p = pts[k]!;
    out[k * 4] = p.x + nx; out[k * 4 + 1] = p.y + ny;
    out[k * 4 + 2] = p.x - nx; out[k * 4 + 3] = p.y - ny;
    fade[k * 2] = fade[k * 2 + 1] = trailAlpha(k, n);
  }
  return n * 2;
}

/** Triangle indices for a ribbon of `n` points (2 verts each): 2 triangles per segment. */
export function ribbonIndices(n: number): Uint16Array {
  const idx = new Uint16Array(Math.max(0, n - 1) * 6);
  for (let k = 0; k < n - 1; k++) {
    const a = k * 2;
    idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], k * 6);
  }
  return idx;
}
