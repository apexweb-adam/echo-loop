import type { GameEvent } from "../core/types.ts";
import { midiToHz, planBar, STEPS_PER_BAR } from "./music.ts";

/** Procedural WebAudio blips: no asset files, starts only after a user gesture. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  muted = false;

  unlock(): void {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.25;
    this.master.connect(this.ctx.destination);
  }

  get context(): AudioContext | null { return this.ctx; }
  get out(): GainNode | null { return this.master; }

  private tone(freq: number, dur: number, type: OscillatorType, vol = 0.5, slideTo?: number): void {
    if (!this.ctx || !this.master || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur);
  }

  rewind(): void { this.tone(900, 0.6, "sawtooth", 0.3, 80); }

  play(events: GameEvent[]): void {
    let shots = 0;
    for (const e of events) {
      switch (e.t) {
        case "shot": if (e.ally && shots++ < 2) this.tone(660, 0.05, "square", 0.08, 440); else if (!e.ally) this.tone(220, 0.08, "triangle", 0.12, 160); break;
        case "kill": this.tone(180, 0.25, "sawtooth", 0.3, 50); break;
        case "hit": if (e.target === "core") this.tone(320, 0.06, "square", 0.15); if (e.target === "body") this.tone(120, 0.2, "sawtooth", 0.35, 60); break;
        case "plate": this.tone(e.pressed ? 880 : 440, 0.12, "sine", 0.3); break;
        case "shield": this.tone(e.up ? 300 : 1200, 0.3, "sine", 0.3, e.up ? 150 : 1800); break;
        case "bodyDown": this.tone(90, 0.5, "sawtooth", 0.4, 40); break;
        case "roomClear": case "victory": [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.25, "triangle", 0.3), i * 110)); break;
        case "runOver": this.tone(200, 0.9, "sawtooth", 0.4, 50); break;
        default: break;
      }
    }
  }
}

/** Look-ahead step sequencer that plays the plan from music.ts through the same master gain as the SFX. */
export class Music {
  private nextTime = 0;
  private step = 0;
  private bar = 0;
  private bus: GainNode | null = null;
  private plan = planBar(1, 0, 0.2);
  intensity = 0.2;
  seed = 1;
  muted = false;

  constructor(private sfx: Sfx) {}

  private ready(): AudioContext | null {
    const ctx = this.sfx.context;
    if (!ctx || !this.sfx.out) return null;
    if (!this.bus) {
      this.bus = ctx.createGain();
      this.bus.gain.value = 0.5;
      this.bus.connect(this.sfx.out);
      this.nextTime = ctx.currentTime + 0.1;
    }
    return ctx;
  }

  /** Call every frame; schedules ~0.25 s ahead. */
  update(): void {
    const ctx = this.ready();
    if (!ctx || !this.bus) return;
    const stepDur = 60 / (92 + 28 * this.intensity) / 4;
    while (this.nextTime < ctx.currentTime + 0.25) {
      if (this.step === 0) this.plan = planBar(this.seed, this.bar, this.intensity);
      if (!this.muted && !this.sfx.muted) for (const n of this.plan) if (n.step === this.step) this.play(ctx, n, this.nextTime, stepDur);
      this.nextTime += stepDur;
      if (++this.step >= STEPS_PER_BAR) { this.step = 0; this.bar++; }
    }
  }

  private play(ctx: AudioContext, n: ReturnType<typeof planBar>[number], t: number, stepDur: number): void {
    const bus = this.bus!;
    const g = ctx.createGain();
    g.connect(bus);
    if (n.voice === "kick" || n.voice === "hat") {
      const o = ctx.createOscillator();
      o.type = n.voice === "kick" ? "sine" : "square";
      const f0 = n.voice === "kick" ? 140 : 7000;
      o.frequency.setValueAtTime(f0, t);
      if (n.voice === "kick") o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
      const len = n.voice === "kick" ? 0.16 : 0.03;
      g.gain.setValueAtTime(n.voice === "kick" ? 0.55 : 0.05, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.connect(g); o.start(t); o.stop(t + len);
      return;
    }
    const dur = n.dur * stepDur;
    const o = ctx.createOscillator();
    o.type = n.voice === "bass" ? "sawtooth" : n.voice === "pad" ? "triangle" : "square";
    o.frequency.value = midiToHz(n.midi);
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = n.voice === "bass" ? 380 : n.voice === "pad" ? 1400 : 900 + 2600 * this.intensity;
    const vol = n.voice === "bass" ? 0.3 : n.voice === "pad" ? 0.05 : 0.07;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.05, dur / 2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
}
