import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, CircleGeometry, Color, ConeGeometry, DoubleSide, DynamicDrawUsage, EdgesGeometry, Group,
  InstancedMesh, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, OctahedronGeometry, SphereGeometry, Sprite, SpriteMaterial, TorusGeometry, type Material, type ShaderMaterial, type Texture,
} from "three";
import { aimVector } from "../core/input.ts";
import type { Body, Enemy, World } from "../core/types.ts";
import type { Fx } from "./fx.ts";
import { GLYPHS } from "./glyphs.ts";
import type { LoopRecord } from "./history.ts";
import { gaugeMaterial, holoMaterial, vec3 } from "./materials.ts";
import { C, css, echoColor } from "./palette.ts";
import { flat } from "./stage.ts";
import { buildRibbon, ribbonIndices, TrailBuffer } from "./trails.ts";

const TRAIL_LEN = 56;
const REEL_LEN = 480;
const MAX_BULLETS = 512;
const MAX_DOTS = 420;
/** How far ahead (ticks) an echo's recorded path is drawn. */
const FUTURE = 170;
const DOT_EVERY = 8;
/** Figures are drawn larger than their hit circle: easier to read, and near misses feel fair. */
const FIGURE = 1.42;

export interface Pose { x: number; y: number }
export interface Moment {
  /** Position of every body / enemy one tick ago, for interpolation; empty = draw as is. */
  prevBodies: readonly Pose[];
  prevEnemies: readonly Pose[];
  alpha: number;
  /** Closed loops of this room, index = echo. */
  records: readonly LoopRecord[];
  /** 0..1 while the just-finished loop is being reeled back in; -1 otherwise. */
  reel: number;
  live: LoopRecord;
}

function additive(color: number, gain = 1): MeshBasicMaterial {
  return new MeshBasicMaterial({ color: new Color(color).multiplyScalar(gain), transparent: true, blending: AdditiveBlending, depthWrite: false });
}

/** The echo's name tag: which loop it came from. Drawn with the game's own numerals. */
function numberTag(n: number, color: number): Sprite {
  const c = document.createElement("canvas"), g = c.getContext("2d")!;
  c.width = c.height = 128;
  g.strokeStyle = css(color); g.lineWidth = 7; g.fillStyle = "rgba(4,8,24,.72)";
  g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.fill(); g.stroke();
  const text = String(n), glyph = GLYPHS[text[0]!]!;
  g.translate(64 - glyph[0] * 2.6, 64 - 26); g.scale(5.2, 5.2); g.lineWidth = 1.9; g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "#fff";
  g.stroke(new Path2D(glyph[1]));
  const s = new Sprite(new SpriteMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false, depthTest: false }));
  s.scale.setScalar(0.95);
  s.renderOrder = 6;
  return s;
}

interface Figure { root: Group; tilt: Group; aim: Group; halo: Mesh; hp: Mesh; skin: Material; visor: MeshBasicMaterial; trail: TrailBuffer; ribbon: Mesh; tag: Sprite | null; echo: number; lastHp: number; flash: number; lx: number; ly: number }
interface Foe { root: Group; core: Mesh; spin: Object3D; kind: Enemy["kind"]; lastHp: number; flash: number; warn: Mesh }

function ribbonMesh(points: number): Mesh {
  const geo = new BufferGeometry();
  for (const name of ["position", "color"]) geo.setAttribute(name, new BufferAttribute(new Float32Array(points * 6), 3).setUsage(DynamicDrawUsage));
  geo.setIndex(new BufferAttribute(ribbonIndices(points), 1));
  geo.setDrawRange(0, 0);
  const m = new Mesh(geo, new MeshBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide }));
  m.frustumCulled = false;
  m.renderOrder = 2;
  return m;
}

/** You, your echoes, everything hostile, and the marks they leave on the floor. */
export class Actors {
  readonly group = new Group();
  private figures: Figure[] = [];
  private foes: Foe[] = [];
  private ally: InstancedMesh;
  private enemy: InstancedMesh;
  private dots: InstancedMesh;
  private reel = ribbonMesh(REEL_LEN);
  private o = new Object3D();
  private c = new Color();
  private xy = new Float32Array(REEL_LEN * 4);
  private fade = new Float32Array(REEL_LEN * 2);
  private lastTick = -1;
  private time = 0;
  reduced = false;

  constructor(private fx: Fx) {
    this.ally = new InstancedMesh(new CapsuleGeometry(0.075, 0.62, 3, 8).rotateZ(Math.PI / 2), new MeshBasicMaterial(), MAX_BULLETS);
    this.enemy = new InstancedMesh(new SphereGeometry(0.17, 10, 8), new MeshBasicMaterial(), MAX_BULLETS);
    this.dots = new InstancedMesh(new CircleGeometry(0.1, 12).rotateX(-Math.PI / 2), new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false }), MAX_DOTS);
    for (const m of [this.ally, this.enemy, this.dots]) { m.frustumCulled = false; m.count = 0; m.setColorAt(0, this.c); this.group.add(m); }
    this.dots.renderOrder = 2;
    this.group.add(this.reel);
  }

  private figure(echo: number): Figure {
    const you = echo < 0, color = you ? C.you : echoColor(echo);
    const skin = you ? new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.3, roughness: 0.42, metalness: 0.15 }) : holoMaterial(color);
    const visor = new MeshBasicMaterial({ color: new Color(0xffffff).multiplyScalar(1) });
    const root = new Group(), tilt = new Group(), aim = new Group();
    const torso = new Mesh(new CapsuleGeometry(0.33, 0.46, 6, 20), skin);
    const eye = new Mesh(new BoxGeometry(0.1, 0.13, 0.4), visor);
    eye.position.set(0.29, 0.24, 0);
    const barrel = new Mesh(new CapsuleGeometry(0.075, 0.42, 4, 10).rotateZ(Math.PI / 2), skin);
    barrel.position.set(0.5, -0.06, 0);
    const halo = new Mesh(new TorusGeometry(0.62, 0.024, 8, 48).rotateX(Math.PI / 2), you ? new MeshBasicMaterial({ color: new Color(C.youHot) }) : additive(color, 1.1));
    aim.add(torso, eye, barrel);
    tilt.add(aim, halo);
    tilt.position.y = 0.78;
    root.scale.setScalar(FIGURE);
    const hp = flat(2.5, gaugeMaterial(color, 0.74, 0.045, 3));
    hp.position.y = 0.045;
    hp.renderOrder = 2;
    root.add(tilt, hp);
    const tag = you ? null : numberTag(echo + 1, color);
    if (tag) { tag.position.y = 2.15; root.add(tag); }
    const ribbon = ribbonMesh(TRAIL_LEN);
    this.group.add(root, ribbon);
    return { root, tilt, aim, halo, hp, skin, visor, trail: new TrailBuffer(TRAIL_LEN), ribbon, tag, echo, lastHp: 0, flash: 0, lx: 0, ly: 0 };
  }

  private foe(e: Enemy): Foe {
    const root = new Group(), spin = new Group();
    const dark = new MeshStandardMaterial({ color: 0x1b0716, emissive: C.hostile, emissiveIntensity: 0.12, flatShading: true, roughness: 0.4, metalness: 0.6 });
    const edge = new LineBasicMaterial({ color: new Color(C.hostile).multiplyScalar(1.5) });
    let core: Mesh;
    if (e.kind === "drone") {
      core = new Mesh(new OctahedronGeometry(0.24), new MeshBasicMaterial({ color: C.hostile }));
      const shell = new OctahedronGeometry(0.52);
      spin.add(new Mesh(shell, new MeshBasicMaterial({ color: 0x3a0820, transparent: true, opacity: 0.6 })), new LineSegments(new EdgesGeometry(shell), edge));
      for (let k = 0; k < 4; k++) {
        const g = new ConeGeometry(0.1, 0.55, 4).rotateZ(-Math.PI / 2).translate(0.62, 0, 0).rotateY((k * Math.PI) / 2);
        spin.add(new Mesh(g, dark), new LineSegments(new EdgesGeometry(g), edge));
      }
      root.add(spin, core);
      root.position.y = 0.85;
    } else {
      const base = new ConeGeometry(0.78, 1.25, 4, 1, true).rotateY(Math.PI / 4).translate(0, 0.62, 0);
      core = new Mesh(new OctahedronGeometry(0.3), new MeshBasicMaterial({ color: C.hostile }));
      core.position.y = 1.55;
      const ring = new TorusGeometry(0.62, 0.04, 6, 4);
      spin.add(new Mesh(ring.rotateX(Math.PI / 2), new MeshBasicMaterial({ color: C.hostile })));
      spin.position.y = 1.55;
      root.add(new Mesh(base, dark), new LineSegments(new EdgesGeometry(base), edge), core, spin);
    }
    const warn = flat(4, gaugeMaterial(C.hostile, 0.6, 0.03, 8));
    this.group.add(root, warn);
    return { root, core, spin, kind: e.kind, lastHp: e.hp, flash: 0, warn };
  }

  private drop(...parts: Object3D[]): void {
    for (const o of parts) {
      this.group.remove(o);
      o.traverse((x) => {
        const m = x as Mesh, mat = m.material as (Material & { map?: Texture | null }) | undefined;
        // Every sprite shares one geometry inside three.js; the rest belong to this part alone.
        if (!(x instanceof Sprite)) m.geometry?.dispose();
        mat?.map?.dispose(); mat?.dispose();
      });
    }
  }

  build(w: World): void {
    for (const f of this.foes) this.drop(f.root, f.warn);
    for (const f of this.figures) this.drop(f.root, f.ribbon);
    this.figures = [];
    this.foes = w.enemies.map((e) => this.foe(e));
    this.lastTick = -1;
  }

  /** Body drawn at list position i must keep its identity: the live player moves up one slot every loop. */
  private figureFor(b: Body, i: number): Figure {
    const f = this.figures[i];
    if (f && f.echo === b.echo) return f;
    if (f) this.drop(f.root, f.ribbon);
    return (this.figures[i] = this.figure(b.echo));
  }

  update(w: World, m: Moment, dt: number): void {
    this.time += dt;
    if (w.tick < this.lastTick) for (const f of this.figures) f.trail.clear();
    this.lastTick = w.tick;
    const lerp = (b: Pose, p: Pose | undefined): Pose => (p ? { x: p.x + (b.x - p.x) * m.alpha, y: p.y + (b.y - p.y) * m.alpha } : b);

    for (let i = 0; i < Math.max(this.figures.length, w.bodies.length); i++) {
      const b = w.bodies[i];
      if (!b) { const f = this.figures[i]; if (f) f.root.visible = f.ribbon.visible = false; continue; }
      this.body(this.figureFor(b, i), b, lerp(b, m.prevBodies[i]), w, dt);
    }
    w.enemies.forEach((e, i) => { const f = this.foes[i]; if (f) this.hostile(f, e, lerp(e, m.prevEnemies[i]), w, dt); });
    this.bullets(w, m.alpha);
    this.future(w, m);
    this.reelIn(m, w);
  }

  private body(f: Figure, b: Body, p: Pose, w: World, dt: number): void {
    const you = b.echo < 0, color = you ? C.you : echoColor(b.echo), t = this.time;
    f.root.visible = true;
    f.root.position.copy(vec3(p.x, p.y));
    if (b.hp < f.lastHp) f.flash = 1;
    f.lastHp = b.hp;
    f.flash = Math.max(0, f.flash - dt * 6);
    // Lean into the run, stretch in a dash.
    const vx = dt > 0 ? (p.x - f.lx) / Math.max(dt, 1 / 240) : 0, vy = dt > 0 ? (p.y - f.ly) / Math.max(dt, 1 / 240) : 0;
    f.lx = p.x; f.ly = p.y;
    const jump = Math.abs(vx) + Math.abs(vy) > 60, k = 1 - Math.exp(-14 * dt), lean = 0.032;
    f.tilt.rotation.z += ((jump || !b.alive ? 0 : -vx * lean) - f.tilt.rotation.z) * k;
    f.tilt.rotation.x += ((jump || !b.alive ? 0 : -vy * lean) - f.tilt.rotation.x) * k;
    const dash = b.dashTicks > 0 ? 1 : 0;
    f.tilt.scale.y += ((dash ? 0.72 : 1) - f.tilt.scale.y) * k;
    f.tilt.position.y = b.alive ? 0.78 + 0.05 * Math.sin(t * 4 + b.id * 1.7) : 0.3;
    const [ax, ay] = aimVector(b.aim);
    f.aim.rotation.y = Math.atan2(ay, ax);
    f.halo.rotation.set(0.28 * Math.sin(t * 1.9 + b.id), t * 1.2, 0.28 * Math.cos(t * 1.6 + b.id));
    f.halo.visible = f.hp.visible = b.alive;
    const gauge = f.hp.material as ShaderMaterial, max = you ? 3 : 3 + w.mods.echoHp;
    gauge.uniforms.uSeg!.value = max;
    gauge.uniforms.uFrac!.value = b.hp / max - 0.001;
    gauge.uniforms.uGain!.value = you ? 0.7 + f.flash : 0.45 + f.flash;
    if (f.skin instanceof MeshStandardMaterial) {
      f.skin.emissive.setHex(f.flash > 0.5 ? 0xffffff : color);
      f.skin.emissiveIntensity = b.alive ? 0.36 + f.flash * 1.2 : 0.05;
    } else {
      const u = (f.skin as ShaderMaterial).uniforms;
      u.uTime!.value = t; u.uFlash!.value = f.flash; u.uAlpha!.value = b.alive ? 0.95 : 0.16;
    }
    f.aim.visible = b.alive || !you;
    f.visor.color.setHex(b.alive ? 0xffffff : 0x223044);
    if (f.tag) f.tag.visible = b.alive;
    if (b.invuln > 0 && !this.reduced) f.flash = Math.max(f.flash, 0.45 + 0.45 * Math.sin(b.invuln * 0.9));
    if (b.alive) this.fx.glow(p.x, p.y, you ? 5 : 4.2, you ? C.youLight : color, you ? 0.2 : 0.17);

    f.trail.push(p.x, p.y);
    const show = b.alive && !jump;
    f.ribbon.visible = show;
    if (show) this.paint(f.ribbon, f.trail.points(), dash ? 0.36 : you ? 0.13 : 0.24, color, (you ? (dash ? 1.4 : 0.35) : 0.95) * (this.reduced ? 0.6 : 1), 0.06);
  }

  private paint(mesh: Mesh, pts: Pose[], half: number, color: number, gain: number, h: number): void {
    const verts = buildRibbon(pts, half, this.xy, this.fade), pos = mesh.geometry.getAttribute("position") as BufferAttribute, col = mesh.geometry.getAttribute("color") as BufferAttribute;
    this.c.setHex(color);
    for (let v = 0; v < verts; v++) {
      pos.setXYZ(v, this.xy[v * 2]!, h, -this.xy[v * 2 + 1]!);
      const a = this.fade[v]! * gain;
      col.setXYZ(v, this.c.r * a, this.c.g * a, this.c.b * a);
    }
    pos.needsUpdate = col.needsUpdate = true;
    mesh.geometry.setDrawRange(0, Math.max(0, verts / 2 - 1) * 6);
  }

  private hostile(f: Foe, e: Enemy, p: Pose, w: World, dt: number): void {
    const on = e.alive && e.spawned, wait = e.at - w.tick;
    f.root.visible = on;
    // Arrivals announce themselves for a second: a ring closing on the spot.
    f.warn.visible = e.alive && !e.spawned && wait <= 75;
    if (f.warn.visible) {
      f.warn.position.copy(vec3(e.x, e.y, 0.05));
      f.warn.rotation.y = this.time * 2;
      f.warn.scale.setScalar(0.45 + (wait / 75) * 1.5);
      (f.warn.material as ShaderMaterial).uniforms.uGain!.value = 1.2 - wait / 90;
      this.fx.glow(e.x, e.y, 4, C.hostile, 0.5 * (1 - wait / 75));
    }
    if (!on) { f.lastHp = e.hp; return; }
    if (e.hp < f.lastHp) f.flash = 1;
    f.lastHp = e.hp;
    f.flash = Math.max(0, f.flash - dt * 8);
    f.root.position.x = p.x; f.root.position.z = -p.y;
    const drone = f.kind === "drone", charge = drone ? 0 : Math.max(0, 1 - e.cd / 18);
    if (drone) f.root.position.y = 0.85 + 0.1 * Math.sin(this.time * 5 + e.id);
    f.spin.rotation.y += dt * (drone ? 5.5 : 1.2 + charge * 9);
    f.core.rotation.y -= dt * 2;
    f.core.scale.setScalar(1 + charge * 0.7 + f.flash * 0.6);
    (f.core.material as MeshBasicMaterial).color.setHex(C.hostile).lerp(this.c.setHex(0xffffff), Math.max(charge * 0.7, f.flash)).multiplyScalar(1.3);
    f.root.scale.setScalar(1 + f.flash * 0.14);
    this.fx.glow(p.x, p.y, 3.6 + charge * 2, C.hostile, 0.16 + charge * 0.3);
  }

  private bullets(w: World, alpha: number): void {
    let a = 0, e = 0;
    for (const b of w.bullets) {
      const x = b.x - b.vx * (1 - alpha), y = b.y - b.vy * (1 - alpha);
      this.o.position.copy(vec3(x, y, 0.75));
      this.o.rotation.set(0, Math.atan2(b.vy, b.vx), 0);
      this.o.updateMatrix();
      if (b.ally && a < MAX_BULLETS) {
        const color = (b.by ?? -1) < 0 ? C.you : echoColor(b.by!);
        this.ally.setMatrixAt(a, this.o.matrix);
        this.ally.setColorAt(a++, this.c.setHex(color).lerp(WHITE, 0.3).multiplyScalar(1.15));
        this.fx.glow(x, y, 1.6, color === C.you ? C.youLight : color, 0.26);
      } else if (!b.ally && e < MAX_BULLETS) {
        this.enemy.setMatrixAt(e, this.o.matrix);
        this.enemy.setColorAt(e++, this.c.setHex(C.hostile).lerp(WHITE, 0.25).multiplyScalar(1.15));
        this.fx.glow(x, y, 1.8, C.hostile, 0.3);
      }
    }
    this.ally.count = a; this.enemy.count = e;
    for (const m of [this.ally, this.enemy]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  /** The past is known, so show it: each echo's next seconds as dots, and a mark where it will end up. */
  private future(w: World, m: Moment): void {
    let k = 0;
    const put = (x: number, y: number, s: number, color: number, power: number) => {
      if (k >= MAX_DOTS) return;
      this.o.position.copy(vec3(x, y, 0.05)); this.o.rotation.set(0, 0, 0); this.o.scale.setScalar(s); this.o.updateMatrix();
      this.dots.setMatrixAt(k, this.o.matrix);
      this.dots.setColorAt(k++, this.c.setHex(color).multiplyScalar(power));
    };
    if (m.reel < 0) for (const b of w.bodies) {
      const r = b.echo >= 0 && b.alive ? m.records[b.echo] : undefined;
      if (!r) continue;
      const color = echoColor(b.echo), n = r.path.length / 2;
      let lx = b.x, ly = b.y;
      for (let t = w.tick + DOT_EVERY - (w.tick % DOT_EVERY); t < Math.min(n, w.tick + FUTURE); t += DOT_EVERY) {
        const x = r.path[t * 2]!, y = r.path[t * 2 + 1]!;
        if (Math.hypot(x - lx, y - ly) < 0.45) continue;
        lx = x; ly = y;
        put(x, y, 1, color, 0.95 * (1 - (t - w.tick) / FUTURE) + 0.12);
      }
    }
    this.o.scale.setScalar(1);
    this.dots.count = k;
    this.dots.instanceMatrix.needsUpdate = true;
    if (this.dots.instanceColor) this.dots.instanceColor.needsUpdate = true;
  }

  /** On a rewind the path you just walked turns from amber to blue while it is wound back to the start. */
  private reelIn(m: Moment, w: World): void {
    this.reel.visible = m.reel >= 0;
    if (m.reel < 0) return;
    const n = m.live.path.length / 2, upto = Math.floor(n * m.reel), every = Math.max(1, Math.ceil(n / (REEL_LEN - 2))), pts: Pose[] = [];
    for (let i = 0; i < upto; i += every) pts.push({ x: m.live.path[i * 2]!, y: m.live.path[i * 2 + 1]! });
    this.c.setHex(C.you).lerp(new Color(echoColor(w.recordings.length)), Math.min(1, (1 - m.reel) * 1.6));
    this.paint(this.reel, pts, 0.17, this.c.getHex(), 1.5, 0.07);
  }
}
const WHITE = new Color(0xffffff);
