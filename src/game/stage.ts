import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, EdgesGeometry, Group, IcosahedronGeometry, LineBasicMaterial, LineSegments,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Points, PointsMaterial, RingGeometry, TorusGeometry, type IUniform, type ShaderMaterial,
} from "three";
import type { LevelDef, Rect, World } from "../core/types.ts";
import { damp } from "./camera.ts";
import { beamMaterial, conduitMaterial, dialMaterial, floorMaterial, gaugeMaterial, shieldMaterial, vec3 } from "./materials.ts";
import { accentFor, C } from "./palette.ts";

const set = (m: Mesh, name: string, v: number): void => { (m.material as ShaderMaterial).uniforms[name]!.value = v; };
const get = (m: Mesh, name: string): number => (m.material as ShaderMaterial).uniforms[name]!.value as number;
export const flat = (size: number, mat: ShaderMaterial | MeshBasicMaterial): Mesh => new Mesh(new PlaneGeometry(size, size).rotateX(-Math.PI / 2), mat);

/** Conduits leave the plate straight, then turn once: readable from above and never diagonal through a wall. */
export function conduitPath(from: { x: number; y: number }, to: { x: number; y: number }): Array<[number, number]> {
  if (Math.abs(from.y - to.y) < 0.6) return [[from.x, from.y], [to.x, to.y]];
  return Math.abs(to.x - from.x) < 0.6 ? [[from.x, from.y], [to.x, to.y]] : [[from.x, from.y], [to.x, from.y], [to.x, to.y]];
}

function ribbon(pts: Array<[number, number]>, half: number): { geo: BufferGeometry; length: number } {
  const pos: number[] = [], at: number[] = [], idx: number[] = [];
  let len = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i]!, [bx, by] = pts[i + 1]!, l = Math.hypot(bx - ax, by - ay), nx = (-(by - ay) / l) * half, ny = ((bx - ax) / l) * half, b = pos.length / 3;
    for (const [x, y, d, s] of [[ax + nx, ay + ny, len, 1], [ax - nx, ay - ny, len, -1], [bx + nx, by + ny, len + l, 1], [bx - nx, by - ny, len + l, -1]] as const) { pos.push(x, 0.035, -y); at.push(d, s); }
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    len += l;
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute("aAt", new BufferAttribute(new Float32Array(at), 2));
  geo.setIndex(idx);
  return { geo, length: len };
}

function geodesic(r: number): BufferGeometry {
  const g = new IcosahedronGeometry(r, 2), p = g.getAttribute("position"), n = p.count;
  const bary = new Float32Array(n * 3), mid = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let f = 0; f < n; f += 3) {
    const m = [0, 1, 2].map((a) => (p.getComponent(f, a) + p.getComponent(f + 1, a) + p.getComponent(f + 2, a)) / 3);
    const s = Math.abs(Math.sin((f + 1) * 91.7)) % 1;
    for (let k = 0; k < 3; k++) { bary[(f + k) * 3 + k] = 1; mid.set(m, (f + k) * 3); seed[f + k] = s; }
  }
  g.setAttribute("aBary", new BufferAttribute(bary, 3));
  g.setAttribute("aMid", new BufferAttribute(mid, 3));
  g.setAttribute("aSeed", new BufferAttribute(seed, 1));
  return g;
}

/** The room itself: floor, walls, doors, plates with their conduits, the core and its shield. */
export class Stage {
  readonly group = new Group();
  readonly floorUniforms: Record<string, IUniform>;
  private floor: Mesh;
  private dial: Mesh;
  private dust: Points;
  private room = new Group();
  private risers: Array<{ o: Object3D; delay: number }> = [];
  private doors: Array<{ panel: Mesh; frame: LineSegments; open: number }> = [];
  private plates: Array<{ base: Mesh; ring: Mesh; beam: Mesh; conduit: Mesh; r: number }> = [];
  private core!: { heart: Mesh; cage: LineSegments; rings: Mesh[]; shield: Mesh; health: Mesh; locks: Mesh };
  private wallMat = new MeshStandardMaterial({ color: 0x10142e, roughness: 0.38, metalness: 0.55, emissive: 0x05071a });
  private edgeMat = new LineBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false });
  private time = 0;
  private reveal = 1;
  private spin = 0;
  private coreHit = 0;
  private broken = 0;
  key = "";

  constructor() {
    const fm = floorMaterial();
    this.floorUniforms = fm.uniforms;
    this.floor = new Mesh(new PlaneGeometry(1, 1), fm);
    this.floor.rotation.x = -Math.PI / 2;
    this.dial = new Mesh(new PlaneGeometry(150, 150), dialMaterial());
    this.dial.rotation.x = -Math.PI / 2;
    this.dial.position.y = -7;
    const pts = new Float32Array(420 * 3);
    for (let i = 0; i < 420; i++) pts.set([(Math.random() - 0.5) * 110, Math.random() * 26 - 9, (Math.random() - 0.5) * 80], i * 3);
    this.dust = new Points(new BufferGeometry().setAttribute("position", new BufferAttribute(pts, 3)), new PointsMaterial({ size: 0.09, color: 0x86a4ff, transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false }));
    this.group.add(this.dial, this.floor, this.dust, this.room);
  }

  build(L: LevelDef, animate: boolean): void {
    this.key = L.id;
    this.room.traverse((o) => { const m = o as Mesh; if (m.geometry) m.geometry.dispose(); if (m.material && m.material !== this.wallMat && (m.material as unknown) !== this.edgeMat) (m.material as MeshBasicMaterial).dispose(); });
    this.room.clear();
    this.risers = [];
    this.broken = 0;
    this.reveal = animate ? 0 : 1;
    const accent = accentFor(L.id), u = this.floorUniforms;
    this.floor.geometry.dispose();
    this.floor.geometry = new PlaneGeometry(L.w, L.h);
    u.uSize!.value.set(L.w, L.h);
    u.uAccent!.value.setHex(accent);
    u.uSpawn!.value.set(L.spawn.x, L.spawn.y);
    (this.dial.material as ShaderMaterial).uniforms.uAccent!.value.setHex(accent);
    this.edgeMat.color.setHex(accent).multiplyScalar(1.5);

    const rise = (o: Object3D, x: number, y: number) => { this.room.add(o); this.risers.push({ o, delay: Math.hypot(x - L.spawn.x, y - L.spawn.y) / 46 }); };
    const block = (R: Rect, h: number) => {
      const g = new BoxGeometry(R.w, h, R.h), m = new Mesh(g, this.wallMat), holder = new Group();
      m.position.y = h / 2;
      const e = new LineSegments(new EdgesGeometry(g), this.edgeMat);
      e.position.y = h / 2;
      holder.add(m, e);
      holder.position.copy(vec3(R.x, R.y));
      rise(holder, R.x, R.y);
    };
    const b = 0.5;
    for (const R of [{ x: 0, y: L.h / 2 + b / 2, w: L.w + b * 2, h: b }, { x: 0, y: -L.h / 2 - b / 2, w: L.w + b * 2, h: b }, { x: L.w / 2 + b / 2, y: 0, w: b, h: L.h }, { x: -L.w / 2 - b / 2, y: 0, w: b, h: L.h }]) block(R, 0.55);
    for (const R of L.walls) block(R, 1.5);

    this.doors = L.doors.map((d) => {
      const g = new BoxGeometry(d.w * 0.35, 1.7, d.h);
      const panel = new Mesh(g, new MeshBasicMaterial({ color: new Color(C.door).multiplyScalar(0.55), transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false }));
      const frame = new LineSegments(new EdgesGeometry(new BoxGeometry(d.w * 0.35, 1.7, d.h, 1, 1, 1)), new LineBasicMaterial({ color: new Color(C.door).multiplyScalar(1.1) }));
      const holder = new Group();
      holder.add(panel, frame);
      holder.position.copy(vec3(d.x, d.y));
      rise(holder, d.x, d.y);
      // The gap stays marked on the floor when the door is open.
      const sill = new Mesh(new PlaneGeometry(d.w, d.h).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: C.door, transparent: true, opacity: 0.12, blending: AdditiveBlending, depthWrite: false }));
      sill.position.copy(vec3(d.x, d.y, 0.02));
      this.room.add(sill);
      return { panel, frame, open: 0 };
    });

    this.plates = L.plates.map((p, i) => {
      const isDoor = p.shield === false, color = isDoor ? C.door : C.shield, sides = isDoor ? 4 : 48, door = L.doors.find((d) => d.plate === i);
      const turn = isDoor ? Math.PI / 4 : 0;
      const base = new Mesh(new CylinderGeometry(p.r * 0.92, p.r, 0.1, sides).rotateY(turn), new MeshStandardMaterial({ color: 0x0c1130, emissive: color, emissiveIntensity: 0.12, roughness: 0.4, metalness: 0.5, flatShading: isDoor }));
      base.position.copy(vec3(p.x, p.y, 0.05));
      const ring = new Mesh(new RingGeometry(p.r * 0.72, p.r * 0.8, sides, 1).rotateX(-Math.PI / 2).rotateY(turn), new MeshBasicMaterial({ color, transparent: true, blending: AdditiveBlending, depthWrite: false }));
      ring.position.copy(vec3(p.x, p.y, 0.12));
      const beam = new Mesh(new CylinderGeometry(p.r * 0.78, p.r * 0.78, 5.5, sides, 1, true).rotateY(turn).translate(0, 2.75, 0), beamMaterial(color));
      beam.position.copy(vec3(p.x, p.y, 0.1));
      const { geo, length } = ribbon(conduitPath(p, door ?? L.core), 0.13), conduit = new Mesh(geo, conduitMaterial(color, length));
      conduit.renderOrder = 1; beam.renderOrder = 4;
      this.room.add(base, ring, beam, conduit);
      return { base, ring, beam, conduit, r: p.r };
    });

    const R = L.core.r, at = vec3(L.core.x, L.core.y, 1 + R * 0.35);
    const heart = new Mesh(new IcosahedronGeometry(R * 0.62, 1), new MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa53a, emissiveIntensity: 0.6, flatShading: true, roughness: 0.3 }));
    const cage = new LineSegments(new EdgesGeometry(new IcosahedronGeometry(R * 0.95, 0)), new LineBasicMaterial({ color: 0xffdca0, transparent: true, opacity: 0.85, blending: AdditiveBlending }));
    const rings = [1.18, 1.36].map((k) => new Mesh(new TorusGeometry(R * k, 0.035, 6, 64), new MeshStandardMaterial({ color: 0x30241a, emissive: 0xffb45a, emissiveIntensity: 0.9, metalness: 0.8, roughness: 0.3 })));
    const shield = new Mesh(geodesic(R * 1.75), shieldMaterial(C.shield));
    shield.renderOrder = 3;
    const need = L.plates.filter((p) => p.shield !== false).length;
    const health = flat(R * 6.4, gaugeMaterial(0xffb14a, 0.8, 0.02)), locks = flat(R * 6.4, gaugeMaterial(C.shield, 0.93, 0.018, need));
    for (const o of [heart, cage, ...rings, shield]) o.position.copy(at);
    health.position.copy(vec3(L.core.x, L.core.y, 0.05));
    locks.position.copy(vec3(L.core.x, L.core.y, 0.05));
    this.room.add(heart, cage, ...rings, shield, health, locks);
    this.core = { heart, cage, rings, shield, health, locks };
  }

  hitCore(): void { this.coreHit = 1; }
  breakCore(): void { this.broken = 0.0001; }
  get coreHeight(): number { return this.core.heart.position.y; }
  get coreGlow(): number { return this.broken > 0 ? 0 : 1; }

  /** clock 0..1 = loop time left, spinRate = how fast the great dial turns (negative = rewinding). */
  update(w: World, dt: number, clock: number, spinRate: number, reduced: boolean): void {
    this.time += dt;
    const t = this.time, u = this.floorUniforms;
    this.reveal = Math.min(1, this.reveal + dt / 1.15);
    u.uTime!.value = t % 1000;
    u.uLoop!.value = clock;
    u.uReveal!.value = this.reveal;
    u.uAlarm!.value = reduced ? 0.5 : 1;
    this.spin += spinRate * dt;
    (this.dial.material as ShaderMaterial).uniforms.uSpin!.value = this.spin;
    if (!reduced) this.dust.rotation.y = this.spin * 0.25 + t * 0.004;
    for (const r of this.risers) {
      const k = Math.max(0.001, Math.min(1, (this.reveal * 1.5 - r.delay) * 3));
      r.o.scale.y = 1 - (1 - k) ** 3;
    }
    w.level.doors.forEach((d, i) => {
      const v = this.doors[i]!;
      v.open = damp(v.open, w.plates[d.plate] ? 1 : 0, 11, dt);
      const h = Math.max(0.02, 1 - v.open);
      for (const o of [v.panel, v.frame]) { o.scale.y = h; o.position.y = 0.85 * h; }
      (v.panel.material as MeshBasicMaterial).opacity = 0.4 + 0.12 * Math.sin(t * 5);
    });
    this.plates.forEach((p, i) => {
      const on = w.plates[i] ? 1 : 0, wide = w.mods.plateRadiusMul;
      const bm = p.base.material as MeshStandardMaterial;
      bm.emissiveIntensity = damp(bm.emissiveIntensity, on ? 0.42 : 0.1, 12, dt);
      (p.ring.material as MeshBasicMaterial).opacity = on ? 0.95 : 0.4 + 0.2 * Math.sin(t * 3 + i);
      p.base.position.y = damp(p.base.position.y, on ? 0.01 : 0.05, 20, dt);
      for (const o of [p.base, p.ring, p.beam]) { o.scale.x = wide; o.scale.z = wide; }
      set(p.beam, "uGain", damp(get(p.beam, "uGain"), on * 0.2, 9, dt));
      set(p.beam, "uTime", t);
      set(p.conduit, "uTime", t);
      const from = get(p.conduit, "uOn");
      set(p.conduit, "uOn", on ? Math.min(1, from + dt * 3.4) : Math.max(0, from - dt * 5));
    });

    const c = this.core, open = w.core.vulnerable ? 1 : 0, hp = Math.max(0, w.core.hp / w.core.maxHp);
    this.coreHit = Math.max(0, this.coreHit - dt * 7);
    if (this.broken > 0) this.broken = Math.min(1, this.broken + dt * 3);
    const gone = this.broken > 0 ? Math.max(0, 1 - this.broken * 2) : 1, beat = 1 + 0.05 * Math.sin(t * (3 + (1 - hp) * 9));
    c.heart.rotation.y += dt * (open ? 2.4 : 0.6);
    c.heart.rotation.x += dt * 0.35;
    c.heart.scale.setScalar(gone * beat * (0.72 + 0.28 * hp) * (1 + this.coreHit * 0.22));
    (c.heart.material as MeshStandardMaterial).emissiveIntensity = 0.5 + open * 0.35 + this.coreHit * 1.6;
    c.cage.rotation.y -= dt * 0.8;
    c.cage.rotation.z += dt * 0.3;
    c.cage.scale.setScalar(Math.max(0.001, gone * (1 + this.coreHit * 0.12 + open * 0.08)));
    c.rings.forEach((r, i) => { r.rotation.x += dt * (i ? -0.7 : 0.9) * (1 + open); r.rotation.y += dt * (i ? 1.1 : 0.5) * (1 + open); r.scale.setScalar(Math.max(0.001, gone * (1 + open * 0.15))); });
    set(c.shield, "uTime", t);
    set(c.shield, "uOpen", this.broken > 0 ? 1 : damp(get(c.shield, "uOpen"), open, open ? 5 : 8, dt));
    c.shield.rotation.y += dt * 0.25;
    set(c.health, "uFrac", hp);
    set(c.health, "uGain", gone * (0.6 + open * 0.25 + this.coreHit * 0.5));
    const shielding = w.level.plates.map((p, i) => [p, i] as const).filter(([p]) => p.shield !== false);
    set(c.locks, "uFrac", shielding.filter(([, i]) => w.plates[i]).length / Math.max(1, shielding.length) + 0.001);
    set(c.locks, "uGain", gone * 0.8);
  }
  /** Ping the shield when a shot bounces off it. */
  blockShot(): void { set(this.core.shield, "uHit", 1); }
  decayShield(dt: number): void { set(this.core.shield, "uHit", Math.max(0, get(this.core.shield, "uHit") - dt * 5)); }
}

