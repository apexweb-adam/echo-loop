import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { aimVector } from "../core/input.ts";
import { buildRibbon, ribbonIndices, TrailBuffer } from "./trails.ts";
import type { GameEvent, World } from "../core/types.ts";

/** Sim (x, y) -> world (x, 0, -y): sim "up" is screen up with the camera behind and above. */
const V = (x: number, y: number, h = 0) => new THREE.Vector3(x, h, -y);

const ECHO_COLORS = [0x39d2ff, 0x5cf2c4, 0x8b9cff, 0xc38bff, 0x6bffea, 0x9fd4ff];
const MAX_BULLETS = 512;
const MAX_SPARKS = 256;
const TRAIL_LEN = 48;
const TRAIL_HALF_WIDTH = 0.22;
const RIBBON_INDEX = ribbonIndices(TRAIL_LEN);

interface Spark { x: number; y: number; vx: number; vy: number; life: number; color: THREE.Color }

export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  private room = new THREE.Group();
  private actors = new THREE.Group();
  private bodyMeshes: THREE.Mesh[] = [];
  private enemyMeshes: THREE.Mesh[] = [];
  private plateMeshes: THREE.Mesh[] = [];
  private doorMeshes: THREE.Mesh[] = [];
  private core!: THREE.Mesh;
  private shield!: THREE.Mesh;
  private allyBullets: THREE.InstancedMesh;
  private enemyBullets: THREE.InstancedMesh;
  private sparkMesh: THREE.InstancedMesh;
  private sparks: Spark[] = [];
  private builtFor = "";
  private shake = 0;
  private tmp = new THREE.Object3D();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private ray = new THREE.Raycaster();
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private trails: TrailBuffer[] = [];
  private trailLines: THREE.Mesh[] = [];
  private ribbonXY = new Float32Array(TRAIL_LEN * 4);
  private ribbonFade = new Float32Array(TRAIL_LEN * 2);
  /** Accessibility: no bloom, no screen shake, fewer sparks. Toggled from settings. */
  reducedEffects = false;
  private lastTick = -1;
  private slowMs = 0;
  /** true once bloom was auto-disabled because frames were too slow (CPU / weak GPU). */
  bloomOff = false;

  constructor(canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.25;
    this.scene.background = new THREE.Color(0x07080d);
    this.scene.fog = new THREE.Fog(0x07080d, 30, 70);
    this.scene.add(new THREE.HemisphereLight(0xa8c4ff, 0x1a1030, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(-8, 20, 10);
    this.scene.add(key);
    this.scene.add(this.room, this.actors);
    const bulletGeo = new THREE.SphereGeometry(0.16, 8, 6);
    this.allyBullets = new THREE.InstancedMesh(bulletGeo, new THREE.MeshBasicMaterial({ color: 0x9ff3ff }), MAX_BULLETS);
    this.enemyBullets = new THREE.InstancedMesh(bulletGeo, new THREE.MeshBasicMaterial({ color: 0xff6b5c }), MAX_BULLETS);
    this.sparkMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX_SPARKS);
    for (const m of [this.allyBullets, this.enemyBullets, this.sparkMesh]) { m.frustumCulled = false; m.count = 0; this.scene.add(m); }
    try {
      const size = new THREE.Vector2();
      this.gl.getSize(size);
      this.composer = new EffectComposer(this.gl);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x || 2, size.y || 2), 0.55, 0.7, 0.82);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    } catch {
      this.composer = null; // plain render fallback
    }
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.gl.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.composer?.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.bloom?.resolution.set(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.frame(this.builtW, this.builtH);
  }

  private builtW = 32;
  private builtH = 18;

  /** Fit the whole arena on screen whatever the aspect ratio. */
  private frame(w: number, h: number): void {
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    const needH = (h + 4) / 2 / Math.tan(fov / 2);
    const needW = (w + 4) / 2 / Math.tan(fov / 2) / this.camera.aspect;
    const dist = Math.max(needH, needW) * 1.02;
    const tilt = THREE.MathUtils.degToRad(28);
    this.camera.position.set(0, Math.cos(tilt) * dist, Math.sin(tilt) * dist);
    this.camera.lookAt(0, 0, 0.6);
  }

  /** Screen pixel -> sim coordinates on the floor plane. */
  screenToSim(px: number, py: number): { x: number; y: number } {
    const ndc = new THREE.Vector2((px / window.innerWidth) * 2 - 1, -(py / window.innerHeight) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    this.ray.ray.intersectPlane(this.ground, hit);
    return { x: hit.x, y: -hit.z };
  }

  private build(w: World): void {
    const L = w.level;
    this.room.clear();
    this.builtW = L.w;
    this.builtH = L.h;
    this.frame(L.w, L.h);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(L.w, L.h), new THREE.MeshStandardMaterial({ color: 0x1a2044, roughness: 0.85, metalness: 0.1 }));
    floor.rotation.x = -Math.PI / 2;
    this.room.add(floor);
    const grid = new THREE.GridHelper(Math.max(L.w, L.h), Math.max(L.w, L.h), 0x2a3370, 0x171d44);
    grid.position.y = 0.01;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.5;
    this.room.add(grid);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x2b3266, roughness: 0.5, metalness: 0.3, emissive: 0x0a0d26 });
    const border = [
      { x: 0, y: L.h / 2 + 0.5, w: L.w + 2, h: 1 }, { x: 0, y: -L.h / 2 - 0.5, w: L.w + 2, h: 1 },
      { x: L.w / 2 + 0.5, y: 0, w: 1, h: L.h }, { x: -L.w / 2 - 0.5, y: 0, w: 1, h: L.h },
    ];
    for (const R of [...border, ...L.walls]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(R.w, 1.2, R.h), wallMat);
      m.position.copy(V(R.x, R.y, 0.6));
      this.room.add(m);
    }
    this.doorMeshes = L.doors.map((d) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(d.w, 1.2, d.h), new THREE.MeshStandardMaterial({ color: 0xc38bff, emissive: 0x6a2bbf, emissiveIntensity: 0.8, transparent: true, opacity: 0.85 }));
      m.position.copy(V(d.x, d.y, 0.6));
      this.room.add(m);
      return m;
    });
    this.plateMeshes = L.plates.map((p) => {
      const color = p.shield === false ? 0xc38bff : 0x39d2ff;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, 0.08, 40), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.05, transparent: true, opacity: 0.45 }));
      m.position.copy(V(p.x, p.y, 0.04));
      this.room.add(m);
      return m;
    });
    this.core = new THREE.Mesh(new THREE.IcosahedronGeometry(L.core.r, 1), new THREE.MeshStandardMaterial({ color: 0xffa15c, emissive: 0xff6a1f, emissiveIntensity: 0.7, flatShading: true }));
    this.core.position.copy(V(L.core.x, L.core.y, 1));
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(L.core.r * 1.7, 32, 16), new THREE.MeshBasicMaterial({ color: 0x39d2ff, transparent: true, opacity: 0.18, depthWrite: false }));
    this.shield.position.copy(this.core.position);
    this.room.add(this.core, this.shield);
    this.builtFor = `${w.levelIndex}`;
  }

  private syncActors(w: World): void {
    while (this.bodyMeshes.length < w.bodies.length) {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.6, 4, 12), new THREE.MeshStandardMaterial({ transparent: true }));
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.5, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      nose.rotation.z = -Math.PI / 2;
      nose.position.set(0.55, 0, 0);
      const pivot = new THREE.Group();
      pivot.add(nose);
      pivot.name = "aim";
      m.add(pivot);
      this.actors.add(m);
      this.bodyMeshes.push(m);
    }
    this.bodyMeshes.forEach((m, i) => {
      const b = w.bodies[i];
      m.visible = !!b;
      if (!b) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      const isPlayer = b.echo < 0;
      const c = isPlayer ? 0xff8a3d : ECHO_COLORS[b.echo % ECHO_COLORS.length]!;
      mat.color.setHex(c);
      mat.emissive.setHex(c);
      mat.emissiveIntensity = isPlayer ? 0.45 : 0.6;
      mat.opacity = b.alive ? (isPlayer ? 1 : 0.55) : 0.12;
      const blink = b.invuln > 0 && Math.floor(b.invuln / 4) % 2 === 0;
      m.visible = !blink;
      m.position.copy(V(b.x, b.y, 0.75));
      m.rotation.z = b.alive ? 0 : Math.PI / 2;
      const [ax, ay] = aimVector(b.aim);
      m.getObjectByName("aim")!.rotation.y = Math.atan2(ay, ax);
    });
    while (this.enemyMeshes.length < w.enemies.length) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshStandardMaterial({ color: 0xff4d5e, emissive: 0xb0102a, emissiveIntensity: 0.8, flatShading: true }));
      this.actors.add(m);
      this.enemyMeshes.push(m);
    }
    this.enemyMeshes.forEach((m, i) => {
      const e = w.enemies[i];
      m.visible = !!e && e.alive && e.spawned;
      if (!e || !m.visible) return;
      m.position.copy(V(e.x, e.y, e.kind === "drone" ? 0.9 : 0.8));
      m.scale.setScalar(e.kind === "sentinel" ? 1.35 : 1);
      m.rotation.y += e.kind === "drone" ? 0.12 : 0.02;
    });
  }

  /** Fading, tapering ghost ribbons behind every echo (bodies with echo >= 0). Render only. */
  private syncTrails(w: World): void {
    if (w.tick < this.lastTick) for (const t of this.trails) t.clear();
    this.lastTick = w.tick;
    while (this.trails.length < w.bodies.length) {
      this.trails.push(new TrailBuffer(TRAIL_LEN));
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL_LEN * 2 * 3), 3));
      geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(TRAIL_LEN * 2 * 3), 3));
      geo.setIndex(new THREE.BufferAttribute(RIBBON_INDEX, 1));
      geo.setDrawRange(0, 0);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      this.actors.add(mesh);
      this.trailLines.push(mesh);
    }
    const c = new THREE.Color();
    w.bodies.forEach((b, i) => {
      const mesh = this.trailLines[i]!;
      if (!b || b.echo < 0 || !b.alive) { mesh.visible = false; this.trails[i]!.clear(); return; }
      this.trails[i]!.push(b.x, b.y);
      const pts = this.trails[i]!.points();
      const verts = buildRibbon(pts, TRAIL_HALF_WIDTH, this.ribbonXY, this.ribbonFade);
      const pos = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
      const col = mesh.geometry.getAttribute("color") as THREE.BufferAttribute;
      c.set(ECHO_COLORS[b.echo % ECHO_COLORS.length]!);
      const gain = this.reducedEffects ? 0.7 : 1.3;
      for (let v = 0; v < verts; v++) {
        pos.setXYZ(v, this.ribbonXY[v * 2]!, 0.06, -this.ribbonXY[v * 2 + 1]!);
        const a = this.ribbonFade[v]! * gain;
        col.setXYZ(v, c.r * a, c.g * a, c.b * a);
      }
      pos.needsUpdate = true;
      col.needsUpdate = true;
      mesh.geometry.setDrawRange(0, Math.max(0, pts.length - 1) * 6);
      mesh.visible = verts > 0;
    });
  }

  private syncBullets(w: World): void {
    let a = 0, e = 0;
    for (const b of w.bullets) {
      this.tmp.position.copy(V(b.x, b.y, 0.8));
      this.tmp.updateMatrix();
      if (b.ally && a < MAX_BULLETS) this.allyBullets.setMatrixAt(a++, this.tmp.matrix);
      else if (!b.ally && e < MAX_BULLETS) this.enemyBullets.setMatrixAt(e++, this.tmp.matrix);
    }
    this.allyBullets.count = a;
    this.enemyBullets.count = e;
    this.allyBullets.instanceMatrix.needsUpdate = true;
    this.enemyBullets.instanceMatrix.needsUpdate = true;
  }

  burst(x: number, y: number, color: number, n: number, speed = 0.18): void {
    if (this.reducedEffects) n = Math.ceil(n / 3);
    for (let i = 0; i < n && this.sparks.length < MAX_SPARKS; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random());
      this.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, color: new THREE.Color(color) });
    }
  }

  onEvents(events: GameEvent[]): void {
    for (const ev of events) {
      if (ev.t === "hit") this.burst(ev.x, ev.y, ev.target === "core" ? 0xffa15c : ev.target === "body" ? 0xff8a3d : 0xff4d5e, 5);
      if (ev.t === "kill") { this.burst(ev.x, ev.y, 0xff4d5e, 24, 0.25); this.shake = Math.max(this.shake, 0.25); }
      if (ev.t === "bodyDown") { this.burst(ev.x, ev.y, ev.echo < 0 ? 0xff8a3d : 0x39d2ff, 30, 0.3); this.shake = 0.4; }
      if (ev.t === "echoBurst") this.burst(ev.x, ev.y, 0x9ff3ff, 50, 0.45);
      if (ev.t === "roomClear" || ev.t === "victory") this.shake = 0.6;
    }
  }

  draw(w: World, dt: number): void {
    if (this.builtFor !== `${w.levelIndex}`) this.build(w);
    this.syncActors(w);
    this.syncBullets(w);
    this.syncTrails(w);
    w.level.doors.forEach((d, i) => {
      const open = w.plates[d.plate] === true;
      const m = this.doorMeshes[i]!;
      m.scale.y = THREE.MathUtils.lerp(m.scale.y, open ? 0.05 : 1, 0.25);
      m.position.y = 0.6 * m.scale.y;
    });
    this.plateMeshes.forEach((m, i) => {
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = THREE.MathUtils.lerp(mat.emissiveIntensity, w.plates[i] ? 1.4 : 0.05, 0.2);
      mat.opacity = w.plates[i] ? 1 : 0.45;
      m.scale.setScalar(w.mods.plateRadiusMul);
    });
    const t = performance.now() / 1000;
    this.core.rotation.y = t * (w.core.vulnerable ? 2.2 : 0.6);
    this.core.scale.setScalar(0.6 + 0.4 * Math.max(0, w.core.hp / w.core.maxHp));
    (this.shield.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.lerp((this.shield.material as THREE.MeshBasicMaterial).opacity, w.core.vulnerable ? 0 : 0.2 + 0.05 * Math.sin(t * 4), 0.2);
    let k = 0;
    this.sparks = this.sparks.filter((s) => (s.life -= dt * 1.8) > 0);
    for (const s of this.sparks) {
      s.x += s.vx; s.y += s.vy; s.vx *= 0.92; s.vy *= 0.92;
      this.tmp.position.copy(V(s.x, s.y, 0.8));
      this.tmp.scale.setScalar(s.life);
      this.tmp.updateMatrix();
      this.sparkMesh.setMatrixAt(k, this.tmp.matrix);
      this.sparkMesh.setColorAt(k, s.color);
      k++;
    }
    this.sparkMesh.count = k;
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    this.tmp.scale.setScalar(1);
    const base = this.camera.position.clone();
    if (this.reducedEffects) this.shake = 0;
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.z += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 1.5);
    }
    if (this.composer && !this.bloomOff) {
      // adaptive quality: after ~1.5 s of >45 ms frames, drop post-processing for good
      this.slowMs = dt > 0.045 ? this.slowMs + dt * 1000 : Math.max(0, this.slowMs - dt * 1000);
      if (this.slowMs > 1500) this.bloomOff = true;
    }
    if (this.composer && !this.bloomOff && !this.reducedEffects) this.composer.render(dt); else this.gl.render(this.scene, this.camera);
    this.camera.position.copy(base);
  }
}
