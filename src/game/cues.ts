import { player } from "../core/sim.ts";
import type { World } from "../core/types.ts";
import { ICONS, key } from "./glyphs.ts";
import type { Guide } from "./guide.ts";
import type { Renderer } from "./render.ts";
import { ui } from "./ui.ts";

const RING = 2 * Math.PI * 20;

/** Prompts that float in the scene next to whatever they are about: keycaps by your hand, a ring on the plate. */
export class Cues {
  private wasd: HTMLElement;
  private ring: HTMLElement;
  private aim: HTMLElement;
  private close: HTMLElement;
  private tags: HTMLElement[];
  private arc: SVGCircleElement;

  constructor(root: HTMLElement, private r: Renderer) {
    root.innerHTML = `<div class="cue wasd">${["W", "A", "S", "D"].map((k) => key(k, `k${k}`)).join("")}</div>
      <div class="cue ring"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20"/><circle class="arc" cx="24" cy="24" r="20"/></svg>${ICONS.loop}</div>
      <div class="cue aim">${ICONS.mouse}<span>or</span>${key("J")}</div>
      <div class="cue close">${key("E")}${ICONS.loop}</div>
      <div class="cue tag past">You, a moment ago</div><div class="cue tag now">You, now</div>`;
    const q = (s: string) => root.querySelector<HTMLElement>(s)!;
    this.wasd = q(".wasd"); this.ring = q(".ring"); this.aim = q(".aim"); this.close = q(".close"); this.tags = [q(".tag.past"), q(".tag.now")];
    this.arc = root.querySelector<SVGCircleElement>(".arc")!;
    this.arc.style.strokeDasharray = String(RING);
  }

  private at(el: HTMLElement, on: boolean, x = 0, y = 0, h = 0, dy = 0): void {
    el.classList.toggle("on", on);
    if (!on) return;
    const p = this.r.project(x, y, h);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${(p.y + dy * ui.scale).toFixed(1)}px) translate(-50%, -50%) scale(${ui.scale})`;
  }

  hide(): void { for (const el of [this.wasd, this.ring, this.aim, this.close, ...this.tags]) el.classList.remove("on"); }

  update(w: World, g: Guide, meet: boolean, time: number): void {
    const me = player(w);
    this.at(this.wasd, g.kind === "go", me.x, me.y, 0, 78);
    if (g.kind === "go") {
      for (const k of ["W", "A", "S", "D"] as const) this.wasd.querySelector(`.k${k}`)!.classList.toggle("lit", g.keys.includes(k));
      const n = Math.max(1, Math.floor(Math.hypot(g.x - me.x, g.y - me.y) / 1.1));
      for (let i = 1; i <= n; i++) { const f = i / n, wave = 0.5 + 0.5 * Math.sin(time * 7 - f * n * 0.9); this.r.fx.glow(me.x + (g.x - me.x) * f, me.y + (g.y - me.y) * f, 1.15, 0xffc56b, 0.25 + 0.75 * wave ** 3, 0.06); }
    }
    this.at(this.ring, g.kind === "hold", me.x, me.y, 3.6);
    if (g.kind === "hold") this.arc.style.strokeDashoffset = String(RING * (1 - g.progress));
    this.at(this.aim, g.kind === "shoot", g.kind === "shoot" ? g.x : 0, g.kind === "shoot" ? g.y : 0, 0, 118);
    this.at(this.close, g.kind === "close", me.x, me.y, 3.6);
    const echo = meet ? w.bodies.find((b) => b.echo === w.recordings.length - 1 && b.alive) : undefined;
    this.at(this.tags[0]!, !!echo, echo?.x, echo?.y, 3.9, -30);
    this.at(this.tags[1]!, !!echo, me.x, me.y, 0, 84);
  }
}
