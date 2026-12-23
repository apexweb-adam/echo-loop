import { MathUtils, PerspectiveCamera, Vector3 } from "three";

export type Shot = "title" | "play" | "intro" | "focus";

interface Pose { x: number; z: number; dist: number; tilt: number; yaw: number }

/** Exponential smoothing that behaves the same at 30, 60 and 144 fps. */
export const damp = (from: number, to: number, rate: number, dt: number): number => to + (from - to) * Math.exp(-rate * dt);

const TILT = MathUtils.degToRad(33);

/** Pull back until the whole arena fits between the HUD rows, whatever the window shape. */
export function fitArena(fov: number, aspect: number, w: number, h: number, tilt = TILT): { dist: number; z: number } {
  const cam = new PerspectiveCamera(fov, aspect, 0.1, 500), v = new Vector3();
  const extent = (dist: number, z: number) => {
    cam.position.set(0, Math.cos(tilt) * dist, z + Math.sin(tilt) * dist);
    cam.lookAt(0, 0, z);
    cam.updateMatrixWorld();
    const far = v.set(w / 2 + 1, 1.2, -h / 2 - 1).project(cam), fx = far.x, fy = far.y;
    const near = v.set(w / 2 + 1, 0, h / 2 + 1).project(cam);
    return { x: Math.max(fx, near.x), top: fy, bottom: near.y };
  };
  let dist = 40, z = 0;
  for (let pass = 0; pass < 4; pass++) {
    let lo = 5, hi = 200;
    for (let k = 0; k < 22; k++) {
      dist = (lo + hi) / 2;
      const e = extent(dist, z);
      if (e.x < 0.95 && e.top - e.bottom < 1.66) hi = dist; else lo = dist;
    }
    // Centre the arena a little below the middle: the HUD tape lives at the top.
    let a = -h, b = h;
    for (let k = 0; k < 20; k++) { z = (a + b) / 2; const e = extent(dist, z); if (e.top + e.bottom > -0.1) b = z; else a = z; }
  }
  return { dist, z };
}

/** Follows, leans, kicks and shakes. Shake is applied for one render only and never affects aiming. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(40, 1, 0.1, 400);
  shot: Shot = "title";
  still = false;
  private pose: Pose = { x: 0, z: 2, dist: 30, tilt: 1, yaw: 0 };
  private fit = { dist: 40, z: 0 };
  private size = { w: 32, h: 18 };
  private trauma = 0;
  private kickX = 0;
  private kickZ = 0;
  private time = 0;
  private focus = { x: 0, y: 0 };

  arena(w: number, h: number): void { this.size = { w, h }; this.refit(); }
  resize(aspect: number): void { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); this.refit(); }
  private refit(): void { this.fit = fitArena(this.camera.fov, this.camera.aspect, this.size.w, this.size.h); }

  shake(amount: number): void { if (!this.still) this.trauma = Math.min(1, this.trauma + amount); }
  kick(x: number, y: number, amount: number): void { if (!this.still) { this.kickX += x * amount; this.kickZ -= y * amount; } }
  lookAt(x: number, y: number): void { this.focus = { x, y }; }
  /** Jump straight to the goal pose (first frame, reduced motion). */
  snap(): void { this.update(100, 0, 0); }

  private goal(px: number, py: number): Pose {
    const { dist, z } = this.fit, sway = this.still ? 0 : 1;
    switch (this.shot) {
      case "title": return { x: Math.sin(this.time * 0.11) * 1.5 * sway, z: -4.6, dist: dist * 0.88, tilt: 1.0, yaw: Math.sin(this.time * 0.09) * 0.34 * sway + 0.12 };
      case "intro": return { x: this.focus.x * 0.75, z: -this.focus.y * 0.75 + z * 0.4, dist: dist * 0.5, tilt: 0.8, yaw: 0 };
      case "focus": return { x: this.focus.x * 0.6, z: -this.focus.y * 0.6 + z * 0.5 - 3.2, dist: dist * 0.7, tilt: 0.75, yaw: 0.12 * sway };
      case "play": return { x: px * 0.055 * sway, z: z - py * 0.05 * sway, dist, tilt: TILT, yaw: 0 };
    }
  }

  update(dt: number, px: number, py: number): void {
    this.time += Math.min(dt, 0.1);
    const g = this.goal(px, py), p = this.pose, rate = this.still ? 60 : this.shot === "title" ? 1.6 : this.shot === "play" ? 3.4 : 4.2;
    p.x = damp(p.x, g.x, rate, dt); p.z = damp(p.z, g.z, rate, dt); p.dist = damp(p.dist, g.dist, rate, dt);
    p.tilt = damp(p.tilt, g.tilt, rate, dt); p.yaw = damp(p.yaw, g.yaw, rate, dt);
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    this.kickX = damp(this.kickX, 0, 14, dt); this.kickZ = damp(this.kickZ, 0, 14, dt);
    this.place(0, 0, 0);
  }

  private place(ox: number, oz: number, roll: number): void {
    const p = this.pose, flat = Math.sin(p.tilt) * p.dist;
    this.camera.position.set(p.x + ox + Math.sin(p.yaw) * flat, Math.cos(p.tilt) * p.dist, p.z + oz + Math.cos(p.yaw) * flat);
    this.camera.lookAt(p.x + ox, 0, p.z + oz);
    if (roll) this.camera.rotateZ(roll);
    this.camera.updateMatrixWorld();
  }

  /** Run `render` with shake applied, then put the camera back so aim picking stays rock solid. */
  shaken(render: () => void): void {
    const s = this.trauma * this.trauma, t = this.time * 34;
    this.place(this.kickX + s * 0.9 * (Math.sin(t) + 0.5 * Math.sin(t * 2.3 + 1)), this.kickZ + s * 0.8 * (Math.sin(t * 1.3 + 2) + 0.5 * Math.sin(t * 2.9)), s * 0.02 * Math.sin(t * 1.7));
    render();
    this.place(0, 0, 0);
  }
}
