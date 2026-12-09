import type { GameEvent } from "../core/types.ts";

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
