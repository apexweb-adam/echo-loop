import { AdditiveBlending, BoxGeometry, Color, IcosahedronGeometry, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, PlaneGeometry, Quaternion, Vector3, type IUniform, type Scene, type Vector4 } from "three";
import { holoMaterial, RIPPLES, vec3 } from "./materials.ts";

const MAX = 900;
const MAX_GLOW = 640;
const X = new Vector3(1, 0, 0);

interface Spark { x: number; y: number; h: number; vx: number; vy: number; vh: number; life: number; fade: number; size: number; drag: number; fall: number; color: Color; to?: { x: number; y: number; h: number } }

/** Particles, light pools, floor ripples and shock spheres. Cosmetic only, so Math.random is fine here. */
export class Fx {
  reduced = false;
  private sparks: Spark[] = [];
  private mesh: InstancedMesh;
  private glowMesh: InstancedMesh;
  private glows = 0;
  private shocks: Array<{ mesh: Mesh; age: number; size: number }> = [];
  private rip = 0;
  private o = new Object3D();
  private q = new Quaternion();
  private v = new Vector3();
  private c = new Color();
  private ripples: { pos: IUniform<Vector4[]>; col: IUniform<Color[]> } | null = null;

  constructor(private scene: Scene, glowMap: MeshBasicMaterial["map"]) {
    this.mesh = new InstancedMesh(new BoxGeometry(1, 0.09, 0.09), new MeshBasicMaterial({ blending: AdditiveBlending, transparent: true, depthWrite: false }), MAX);
    this.glowMesh = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: glowMap, blending: AdditiveBlending, transparent: true, depthWrite: false }), MAX_GLOW);
    for (const m of [this.mesh, this.glowMesh]) { m.frustumCulled = false; m.count = 0; m.setColorAt(0, this.c); scene.add(m); }
    this.glowMesh.renderOrder = 1;
    this.mesh.renderOrder = 5;
  }

  bindFloor(u: Record<string, IUniform>): void { this.ripples = { pos: u.uRip as IUniform<Vector4[]>, col: u.uRipCol as IUniform<Color[]> }; }

  ripple(x: number, y: number, color: number, power = 1): void {
    if (!this.ripples) return;
    const i = this.rip++ % RIPPLES;
    this.ripples.pos.value[i]!.set(x, y, 0, this.reduced ? power * 0.4 : power);
    this.ripples.col.value[i]!.setHex(color);
  }

  shock(x: number, y: number, color: number, size: number): void {
    if (this.reduced) return;
    const mesh = new Mesh(new IcosahedronGeometry(1, 4), holoMaterial(color));
    mesh.position.copy(vec3(x, y, 0.8));
    this.scene.add(mesh);
    this.shocks.push({ mesh, age: 0, size });
  }

  burst(x: number, y: number, color: number, n: number, speed = 6, opt: { dir?: [number, number]; spread?: number; size?: number; life?: number; up?: number; h?: number } = {}): void {
    const count = this.reduced ? Math.ceil(n / 4) : n, base = opt.dir ? Math.atan2(opt.dir[1], opt.dir[0]) : 0, spread = opt.dir ? (opt.spread ?? 0.6) : Math.PI;
    for (let i = 0; i < count && this.sparks.length < MAX; i++) {
      const a = base + (Math.random() * 2 - 1) * spread, s = speed * (0.25 + Math.random() * 0.95);
      this.sparks.push({ x, y, h: opt.h ?? 0.8, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vh: (opt.up ?? 3) * (Math.random() * 1.4 - 0.2), life: 1, fade: 1 / ((opt.life ?? 0.55) * (0.6 + Math.random() * 0.8)), size: (opt.size ?? 0.34) * (0.6 + Math.random() * 0.8), drag: 3.2, fall: 7, color: new Color(color) });
    }
  }

  /** Motes that drift up from one place and home in on another: an echo coming back to you. */
  stream(x: number, y: number, to: { x: number; y: number; h: number }, color: number, n: number): void {
    for (let i = 0; i < (this.reduced ? n / 4 : n) && this.sparks.length < MAX; i++) {
      const a = Math.random() * Math.PI * 2, s = Math.random() * 3;
      this.sparks.push({ x: x + Math.cos(a) * 0.3, y: y + Math.sin(a) * 0.3, h: Math.random() * 1.6, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vh: 2 + Math.random() * 4, life: 1, fade: 1 / (1.3 + Math.random() * 0.9), size: 0.3, drag: 1.1, fall: 0, color: new Color(color), to });
    }
  }

  /** Light on the floor for this frame only. */
  glow(x: number, y: number, size: number, color: number, power: number, h = 0.03): void {
    if (this.glows >= MAX_GLOW) return;
    this.o.position.copy(vec3(x, y, h));
    this.o.quaternion.identity();
    this.o.scale.set(size, 1, size);
    this.o.updateMatrix();
    this.glowMesh.setMatrixAt(this.glows, this.o.matrix);
    this.glowMesh.setColorAt(this.glows++, this.c.setHex(color).multiplyScalar(power));
  }

  clear(): void { this.sparks = []; }

  update(dt: number): void {
    let k = 0;
    this.sparks = this.sparks.filter((s) => (s.life -= s.fade * dt) > 0);
    for (const s of this.sparks) {
      if (s.to) { const pull = 26 * (1 - s.life) * dt; s.vx += (s.to.x - s.x) * pull; s.vy += (s.to.y - s.y) * pull; s.vh += (s.to.h - s.h) * pull; }
      const d = Math.exp(-s.drag * dt);
      s.vx *= d; s.vy *= d; s.vh = s.vh * d - s.fall * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.h += s.vh * dt;
      if (s.h < 0.06) { s.h = 0.06; s.vh = Math.abs(s.vh) * 0.4; }
      this.v.set(s.vx, s.vh, -s.vy);
      const speed = this.v.length();
      this.o.position.copy(vec3(s.x, s.y, s.h));
      this.o.quaternion.copy(speed > 0.01 ? this.q.setFromUnitVectors(X, this.v.divideScalar(speed)) : this.q.identity());
      const w = s.size * Math.min(1, s.life * 1.6);
      this.o.scale.set(w * (0.5 + Math.min(3, speed * 0.16)), w * 3, w * 3);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(k, this.o.matrix);
      this.mesh.setColorAt(k++, this.c.copy(s.color).multiplyScalar(1.4 * Math.min(1, s.life * 2)));
    }
    this.mesh.count = k;
    this.glowMesh.count = this.glows;
    this.glows = 0;
    for (const m of [this.mesh, this.glowMesh]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    if (this.ripples) for (const r of this.ripples.pos.value) if (r.z >= 0 && (r.z += dt) > 3) r.z = -1;
    this.shocks = this.shocks.filter((s) => {
      s.age += dt;
      const f = Math.min(1, s.age / 0.75), e = 1 - (1 - f) ** 3;
      s.mesh.scale.setScalar(0.2 + e * s.size);
      (s.mesh.material as ReturnType<typeof holoMaterial>).uniforms.uAlpha!.value = (1 - f) ** 2 * 0.8;
      if (f < 1) return true;
      this.scene.remove(s.mesh); s.mesh.geometry.dispose(); (s.mesh.material as MeshBasicMaterial).dispose();
      return false;
    });
  }
}
