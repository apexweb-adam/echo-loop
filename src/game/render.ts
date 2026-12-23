import { NeutralToneMapping, Color, DirectionalLight, Fog, HemisphereLight, Mesh, MeshBasicMaterial, Plane, PointLight, Raycaster, RingGeometry, Scene, Vector2, Vector3, WebGLRenderer, AdditiveBlending } from "three";
import { aimVector } from "../core/input.ts";
import { player } from "../core/sim.ts";
import type { GameEvent, World } from "../core/types.ts";
import { Actors, type Moment } from "./actors.ts";
import { CameraRig } from "./camera.ts";
import { Fx } from "./fx.ts";
import { glowTexture, vec3 } from "./materials.ts";
import { C, echoColor } from "./palette.ts";
import type { Post } from "./post.ts";
import { Stage } from "./stage.ts";

export interface FrameState extends Moment {
  /** Loop time left, 0..1, shown on the arena edge. */
  clock: number;
  /** 0..1 strength of the tape-rewind look. */
  tear: number;
  /** Where the player points, in sim units; null hides the reticle. */
  aim: { x: number; y: number } | null;
}

/** Quality steps, dropped one at a time when frames stay slow: full, native pixels, no post-processing. */
const QUALITY = [{ ratio: 2, post: true }, { ratio: 1, post: true }, { ratio: 1, post: false }] as const;

export class Renderer {
  readonly gl: WebGLRenderer;
  readonly scene = new Scene();
  readonly rig = new CameraRig();
  readonly fx: Fx;
  private stage = new Stage();
  private actors: Actors;
  private post: Post | null = null;
  private lamp = new PointLight(0xffc27a, 9, 12, 1.6);
  private coreLamp = new PointLight(0xffc67a, 10, 16, 1.7);
  private reticle: Mesh;
  private ground = new Plane(new Vector3(0, 1, 0), 0);
  private ray = new Raycaster();
  private time = 0;
  private flash = 0;
  private slow = 0;
  private quality = 0;
  /** Capture mode: never trade quality for speed. */
  pinned = false;
  /** Capture mode: advance everything but skip the GPU work for frames nobody will look at. */
  blind = false;
  private reducedFlag = false;

  constructor(canvas: HTMLCanvasElement) {
    this.gl = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.gl.toneMapping = NeutralToneMapping;
    this.gl.toneMappingExposure = 1.05;
    this.scene.background = new Color(C.bg);
    this.scene.fog = new Fog(C.bg, 45, 120);
    this.scene.add(new HemisphereLight(0x8fb0ff, 0x140a2a, 1.1));
    const key = new DirectionalLight(0xdfe8ff, 1.5);
    key.position.set(-9, 18, 8);
    this.scene.add(key, this.lamp, this.coreLamp, this.stage.group);
    const glow = glowTexture();
    this.fx = new Fx(this.scene, glow);
    this.fx.bindFloor(this.stage.floorUniforms);
    this.actors = new Actors(this.fx);
    this.scene.add(this.actors.group);
    this.reticle = new Mesh(new RingGeometry(0.34, 0.42, 4, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: new Color(C.youHot), transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false }));
    this.reticle.renderOrder = 6;
    this.scene.add(this.reticle);
    this.resize();
    import("./post.ts").then(({ createPost }) => { this.post = createPost(this.gl, this.scene, this.rig.camera); this.resize(); }).catch(() => { this.post = null; });
  }

  get ready(): boolean { return this.post !== null; }
  /** Accessibility: no bloom, tearing, shake or camera sway, far fewer particles. */
  get reducedEffects(): boolean { return this.reducedFlag; }
  set reducedEffects(on: boolean) { this.reducedFlag = on; this.fx.reduced = on; this.actors.reduced = on; this.rig.still = on; }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight, ratio = Math.min(window.devicePixelRatio, QUALITY[this.quality]!.ratio);
    this.gl.setPixelRatio(ratio);
    this.gl.setSize(w, h, false);
    this.post?.resize(w, h, ratio);
    this.rig.resize(w / Math.max(1, h));
  }

  screenToSim(px: number, py: number): { x: number; y: number } {
    this.ray.setFromCamera(new Vector2((px / window.innerWidth) * 2 - 1, -(py / window.innerHeight) * 2 + 1), this.rig.camera);
    const hit = new Vector3();
    return this.ray.ray.intersectPlane(this.ground, hit) ? { x: hit.x, y: -hit.z } : { x: 0, y: 0 };
  }
  /** Sim position (at height h) -> CSS pixels, for prompts that live in the scene. */
  project(x: number, y: number, h = 0): { x: number; y: number } {
    const v = vec3(x, y, h).project(this.rig.camera);
    return { x: ((v.x + 1) / 2) * window.innerWidth, y: ((1 - v.y) / 2) * window.innerHeight };
  }

  enterRoom(w: World, animate: boolean): void {
    this.stage.build(w.level, animate && !this.reducedFlag);
    this.actors.build(w);
    this.rig.arena(w.level.w, w.level.h);
    this.fx.clear();
  }

  /** You split from your past: one burst per self, all from the same spot. */
  splitAt(w: World): void {
    const { x, y } = w.level.spawn;
    this.fx.ripple(x, y, C.you, 1.1);
    this.fx.burst(x, y, C.you, 18, 7);
    w.recordings.forEach((_, i) => { this.fx.burst(x, y, echoColor(i), 16, 9); });
    if (w.recordings.length) { this.fx.ripple(x, y, echoColor(w.recordings.length - 1), 1.6); this.fx.shock(x, y, echoColor(w.recordings.length - 1), 3.2); }
  }

  /** The run is over and won: every echo lets go and comes home. */
  release(w: World): void {
    const me = player(w);
    for (const b of w.bodies) if (b.echo >= 0) this.fx.stream(b.x, b.y, { x: me.x, y: me.y, h: 1 }, echoColor(b.echo), 60);
  }

  onEvents(events: GameEvent[], w: World): void {
    const fx = this.fx, rig = this.rig;
    for (const ev of events) {
      switch (ev.t) {
        case "shot": {
          if (!ev.ally) { fx.burst(ev.x, ev.y, C.hostile, 4, 4, { life: 0.25 }); break; }
          const b = w.bodies.find((o) => o.echo === ev.by), [ax, ay] = aimVector(b?.aim ?? 0), you = ev.by === -1;
          fx.burst(ev.x + ax * 0.9, ev.y + ay * 0.9, you ? C.youHot : echoColor(ev.by ?? 0), you ? 4 : 2, 9, { dir: [ax, ay], spread: 0.5, life: 0.16, up: 1 });
          if (you) rig.kick(-ax, -ay, 0.05);
          break;
        }
        case "hit":
          if (ev.target === "core") { this.stage.hitCore(); fx.burst(ev.x, ev.y, 0xffd48a, 7, 10, { h: this.stage.coreHeight, life: 0.4 }); rig.shake(0.07); }
          else if (ev.target === "enemy") fx.burst(ev.x, ev.y, 0xff8fb8, 6, 8, { life: 0.3 });
          else {
            const you = Math.hypot(player(w).x - ev.x, player(w).y - ev.y) < 0.01;
            fx.burst(ev.x, ev.y, you ? C.you : C.shield, 14, 9);
            if (you) { rig.shake(0.5); fx.ripple(ev.x, ev.y, C.hostile, 0.9); this.flash = Math.max(this.flash, 0.1); }
          }
          break;
        case "kill": fx.burst(ev.x, ev.y, C.hostile, 34, 13, { up: 6, life: 0.7 }); fx.burst(ev.x, ev.y, 0xffffff, 8, 16, { life: 0.25 }); fx.ripple(ev.x, ev.y, C.hostile, 0.8); fx.shock(ev.x, ev.y, C.hostile, 1.6); rig.shake(0.22); break;
        case "bodyDown": {
          const color = ev.echo < 0 ? C.you : echoColor(ev.echo);
          fx.burst(ev.x, ev.y, color, 46, 12, { up: 7, life: 0.9 }); fx.ripple(ev.x, ev.y, color, 1.2); rig.shake(ev.echo < 0 ? 0.7 : 0.25);
          break;
        }
        case "echoBurst": fx.shock(ev.x, ev.y, C.shield, 4); fx.burst(ev.x, ev.y, 0xb5f1ff, 60, 18, { up: 6 }); rig.shake(0.35); break;
        case "plate": {
          const p = w.level.plates[ev.index]!, color = p.shield === false ? C.door : C.shield;
          if (ev.pressed) { fx.ripple(p.x, p.y, color, 1.3); fx.burst(p.x, p.y, color, 16, 6, { up: 9, h: 0.2 }); }
          break;
        }
        case "shield": if (!ev.up) { fx.ripple(w.level.core.x, w.level.core.y, C.core, 1.2); rig.shake(0.12); } break;
        case "roomClear": case "victory": {
          const k = w.level.core, h = this.stage.coreHeight;
          this.stage.breakCore();
          fx.burst(k.x, k.y, 0xffd48a, 130, 22, { up: 12, life: 1.3, size: 0.5, h }); fx.burst(k.x, k.y, 0xffffff, 60, 30, { up: 10, life: 0.6, h }); fx.burst(k.x, k.y, C.shield, 60, 15, { up: 12, life: 1.5, h });
          fx.shock(k.x, k.y, 0xffc56b, 7); fx.shock(k.x, k.y, 0xffffff, 3.5); fx.ripple(k.x, k.y, 0xffc56b, 2.6);
          rig.shake(0.95); this.flash = 0.75;
          break;
        }
        default: break;
      }
    }
    // Shots die on a sealed core without an event: read it off the bullets so the shield can answer.
    if (!w.core.vulnerable) {
      const k = w.level.core;
      for (const b of w.bullets) if (b.ally && Math.hypot(b.x - k.x, b.y - k.y) < k.r + 0.55) { this.stage.blockShot(); fx.burst(b.x, b.y, C.shield, 3, 6, { life: 0.22 }); }
    }
  }

  draw(w: World, f: FrameState, dt: number): void {
    this.time += dt;
    if (this.stage.key !== w.level.id) this.enterRoom(w, false);
    const me = player(w), prev = f.prevBodies[w.bodies.length - 1], px = prev ? prev.x + (me.x - prev.x) * f.alpha : me.x, py = prev ? prev.y + (me.y - prev.y) * f.alpha : me.y;
    const K = w.level.core;
    this.stage.update(w, dt, f.clock, f.tear > 0 ? -2.6 * f.tear : 0.035, this.reducedFlag);
    this.stage.decayShield(dt);
    this.actors.update(w, f, dt);
    this.fx.glow(K.x, K.y, K.r * 9, w.core.vulnerable ? 0xffa640 : C.shield, 0.26 * this.stage.coreGlow);
    this.lamp.position.copy(vec3(px, py, 3.6));
    this.coreLamp.position.copy(vec3(K.x, K.y, 3));
    this.coreLamp.intensity = (w.core.vulnerable ? 26 : 8) * this.stage.coreGlow;
    this.reticle.visible = f.aim !== null;
    if (f.aim) { this.reticle.position.copy(vec3(f.aim.x, f.aim.y, 0.09)); this.reticle.rotation.y = this.time * 0.8; }
    this.fx.update(dt);
    this.flash = this.reducedFlag ? 0 : Math.max(0, this.flash - dt * 2.8);
    this.rig.update(dt, px, py);

    if (!this.pinned && this.post && !this.reducedFlag && QUALITY[this.quality]!.post) {
      this.slow = dt > 0.036 ? this.slow + dt : Math.max(0, this.slow - dt * 2);
      if (this.slow > 1.4) { this.slow = 0; this.quality++; if (window.devicePixelRatio <= 1 && this.quality === 1) this.quality++; this.resize(); }
    }
    if (this.blind) return;
    this.rig.shaken(() => {
      if (this.post && !this.reducedFlag && QUALITY[this.quality]!.post) this.post.render(dt, this.time, f.tear, this.flash);
      else this.gl.render(this.scene, this.rig.camera);
    });
  }
}
