import type { GameEvent, World } from "../core/types.ts";
import { mulberry32 } from "../core/rng.ts";
import { chordAt, ECHO_VOICES, HOME, midiToHz, moodFor, planBar, stepSeconds, STEPS_PER_BAR, type Mood, type NoteEvent, type Voice } from "./music.ts";

export type Scene = "title" | "play" | "rewind" | "pick" | "clear" | "paused" | "over" | "won";

/** How the score sits in each scene: overall level, lowpass in Hz. */
const SCENES: Record<Scene, readonly [number, number]> = {
  title: [0.85, 5200], play: [1, 14000], rewind: [0.5, 420], pick: [0.6, 850], clear: [0.8, 6000], paused: [0.35, 380], over: [0.45, 420], won: [1, 12000],
};
const LEVEL: Record<Voice, number> = { pad: 0.055, pluck: 0.17, bass: 0.3, arp: 0.075, lead: 0.1, kick: 0.62, snare: 0.2, hat: 0.07 };
const VOICES = Object.keys(LEVEL) as Voice[];

interface Rig {
  ctx: BaseAudioContext;
  master: GainNode;
  sfx: GainNode;
  music: GainNode;
  tone: BiquadFilterNode;
  duck: GainNode;
  verb: GainNode;
  delay: GainNode;
  line: DelayNode;
  voices: Record<Voice, GainNode>;
  noise: AudioBuffer;
}

/**
 * The whole soundtrack and every effect, synthesised live with WebAudio: no samples, no files.
 * All scheduling goes through now(), so the same code can also render into an OfflineAudioContext (video capture).
 */
export class AudioEngine {
  private rig: Rig | null = null;
  private live: AudioContext | null = null;
  private clock: () => number = () => this.rig?.ctx.currentTime ?? 0;
  private mutedFlag = false;
  private mood: Mood = HOME;
  private seed = 0;
  private stepDur = 60 / HOME.bpm / 4;
  private nextTime = 0;
  private step = 0;
  private bar = 0;
  private plan: NoteEvent[] = [];
  private scene: Scene = "title";
  private lastShot = new Map<number, number>();
  private shotStep = 0;
  intensity = 0.2;
  echoes = 0;

  get muted(): boolean { return this.mutedFlag; }
  set muted(m: boolean) {
    this.mutedFlag = m;
    if (this.rig) this.rig.master.gain.setTargetAtTime(m ? 0 : 0.8, this.clock(), 0.03);
  }

  /** Must run inside a user gesture. Safe to call on every one: resumes a context the browser suspended. */
  unlock(): void {
    if (!this.live && !this.rig) {
      try { this.live = new AudioContext({ latencyHint: "interactive" }); } catch { return; }
      this.attach(this.live, () => this.live!.currentTime);
    }
    if (this.live?.state === "suspended") void this.live.resume().catch(() => undefined);
  }
  suspend(): void { if (this.live?.state === "running") void this.live.suspend().catch(() => undefined); }
  /** Master level right now, 0 when silent. */
  get volume(): number { return this.rig?.master.gain.value ?? 0; }
  get running(): boolean { return this.live?.state === "running"; }

  attach(ctx: BaseAudioContext, clock: () => number): void {
    this.clock = clock;
    const t = clock(), gain = (v: number, to: AudioNode) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9; limiter.knee.value = 8; limiter.ratio.value = 8; limiter.attack.value = 0.003; limiter.release.value = 0.18;
    limiter.connect(ctx.destination);
    const master = gain(0, limiter);
    master.gain.setValueAtTime(0, t);
    // A target, not a ramp: a mute during the fade-in replaces it, while a ramp would still run to its end.
    master.gain.setTargetAtTime(this.mutedFlag ? 0 : 0.8, t, 0.1);

    // One seeded noise buffer feeds hats, snares, wind and the reverb tail.
    const rnd = mulberry32(1337), noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = rnd() * 2 - 1;
    const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 2.6), ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
    const conv = ctx.createConvolver(); conv.buffer = ir; conv.connect(gain(0.32, master));
    const verb = gain(1, conv);

    const dl = ctx.createDelay(1.5), fb = ctx.createGain(), damp = ctx.createBiquadFilter();
    dl.delayTime.value = this.stepDur * 3; fb.gain.value = 0.42; damp.type = "lowpass"; damp.frequency.value = 2600;
    dl.connect(damp).connect(fb).connect(dl); damp.connect(gain(0.5, master)); damp.connect(gain(0.25, verb));
    const delay = gain(1, dl);

    const music = gain(1, master), duck = gain(1, music), tone = ctx.createBiquadFilter();
    tone.type = "lowpass"; tone.frequency.value = SCENES[this.scene][1]; tone.Q.value = 0.4; tone.connect(duck);
    const voices = {} as Record<Voice, GainNode>;
    for (const v of VOICES) voices[v] = gain(1, tone);
    voices.pad.connect(gain(0.6, verb)); voices.pluck.connect(gain(0.55, delay)); voices.pluck.connect(gain(0.35, verb));
    voices.lead.connect(gain(0.5, delay)); voices.lead.connect(gain(0.4, verb)); voices.arp.connect(gain(0.2, delay)); voices.snare.connect(gain(0.2, verb));
    this.rig = { ctx, master, sfx: gain(0.9, master), music, tone, duck, verb, delay, line: dl, voices, noise };
    this.nextTime = t + 0.12;
    this.setScene(this.scene);
  }

  // ---------- score ----------

  /** Restart the song on a downbeat; loopSeconds locks the tempo to the time loop. room 0 = title / victory theme. */
  begin(room: number, loopSeconds = 16, delay = 0.03): void {
    this.seed = room;
    this.mood = room > 0 ? moodFor(room) : HOME;
    this.stepDur = room > 0 ? stepSeconds(this.mood, loopSeconds) : 60 / HOME.bpm / 4;
    this.step = 0;
    this.bar = 0;
    this.nextTime = this.clock() + delay;
    if (!this.rig) return;
    this.rig.line.delayTime.setValueAtTime(this.stepDur * 3, this.clock());
    for (const v of VOICES) this.rig.voices[v].gain.setTargetAtTime(1, this.clock(), 0.05);
  }

  setScene(s: Scene): void {
    this.scene = s;
    if (!this.rig) return;
    const [level, cut] = SCENES[s], t = this.clock();
    this.rig.music.gain.setTargetAtTime(level, t, s === "rewind" ? 0.06 : 0.15);
    this.rig.tone.frequency.setTargetAtTime(cut, t, s === "rewind" ? 0.12 : 0.25);
  }

  /** An echo that falls takes its instrument with it; it comes back with the next loop. */
  setBand(aliveEcho: readonly boolean[]): void {
    if (!this.rig) return;
    ECHO_VOICES.forEach((vs, i) => {
      const g = aliveEcho[i] === false ? 0 : 1;
      for (const v of vs) this.rig!.voices[v].gain.setTargetAtTime(g, this.clock(), 0.08);
    });
  }

  /** Pull the score down for a moment so a hit has room. */
  duck(depth: number, hold: number, release = 0.25): void {
    if (!this.rig) return;
    const g = this.rig.duck.gain, t = this.clock();
    g.cancelScheduledValues(t);
    g.setTargetAtTime(depth, t, 0.012);
    g.setTargetAtTime(1, t + hold, release);
  }

  /** Call every frame; schedules a short look-ahead. */
  update(): void {
    if (!this.rig) return;
    const now = this.clock();
    if (this.nextTime < now - 0.5) this.nextTime = now + 0.05; // tab slept: rejoin instead of replaying the gap
    while (this.nextTime < now + 0.16) {
      if (this.step === 0) this.plan = this.compose();
      for (const n of this.plan) if (n.step === this.step) this.note(n, this.nextTime + (this.step % 2 ? this.stepDur * 0.06 : 0));
      this.nextTime += this.stepDur;
      if (++this.step >= STEPS_PER_BAR) { this.step = 0; this.bar++; }
    }
  }

  private compose(): NoteEvent[] {
    if (this.seed > 0) {
      const calm = this.scene === "pick" || this.scene === "paused" || this.scene === "clear" || this.scene === "over";
      return planBar(this.seed, this.bar, calm ? 0.1 : this.intensity, calm ? 0 : this.echoes);
    }
    // Title and ending share one lullaby: the four-note loop call, answered by itself.
    const [root, tones] = chordAt(HOME, this.bar), out: NoteEvent[] = [];
    for (const t of tones.slice(1)) out.push({ step: 0, midi: root + 12 + t, dur: 16, voice: "pad" });
    out.push({ step: 0, midi: root, dur: 12, voice: "bass", vel: 0.7 });
    [4, 3, 2, 3].forEach((k, j) => out.push({ step: j * 3, midi: root + 24 + tones[k]!, dur: 4, voice: "pluck", vel: 1 - j * 0.12 }));
    if (this.scene === "won") {
      for (let s = 0; s < 16; s += 2) out.push({ step: s, midi: root + 24 + tones[(s / 2) % 5]!, dur: 1.5, voice: "arp", vel: 0.8 });
      if (this.bar > 1) for (const s of [0, 8]) out.push({ step: s, midi: 0, dur: 1, voice: "kick", vel: 0.7 });
      if (this.bar > 1) for (const [j, s] of [0, 6, 12].entries()) out.push({ step: s, midi: root + 36 + tones[4 - j]!, dur: 5, voice: "lead", vel: 0.8 });
    }
    return out;
  }

  private env(to: AudioNode, t: number, vol: number, attack: number, dur: number): GainNode {
    const g = this.rig!.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.02, dur));
    g.connect(to);
    return g;
  }
  private osc(type: OscillatorType, hz: number, t: number, dur: number, to: AudioNode, slide?: number, detune = 0): void {
    const o = this.rig!.ctx.createOscillator();
    o.type = type;
    o.detune.value = detune;
    o.frequency.setValueAtTime(Math.max(10, hz), t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(10, slide), t + dur);
    o.connect(to);
    o.start(t);
    o.stop(t + dur + 0.03);
  }
  private hiss(t: number, dur: number, vol: number, type: BiquadFilterType, f0: number, f1: number, to: AudioNode, q = 0.8, attack = 0.002): void {
    const { ctx, noise } = this.rig!, s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = noise; s.loop = true;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    s.connect(f).connect(this.env(to, t, vol, attack, dur));
    s.start(t, (t * 7.13) % 1.5);
    s.stop(t + dur + 0.03);
  }
  private filter(hz0: number, hz1: number, t: number, dur: number, to: AudioNode, q = 0.7): BiquadFilterNode {
    const f = this.rig!.ctx.createBiquadFilter();
    f.type = "lowpass"; f.Q.value = q;
    f.frequency.setValueAtTime(hz0, t);
    f.frequency.exponentialRampToValueAtTime(hz1, t + dur);
    f.connect(to);
    return f;
  }

  private note(n: NoteEvent, t: number): void {
    const r = this.rig!, to = r.voices[n.voice], vol = LEVEL[n.voice] * (n.vel ?? 1), dur = n.dur * this.stepDur, hz = midiToHz(n.midi), b = this.mood.bright;
    switch (n.voice) {
      case "pad": {
        const g = r.ctx.createGain(), len = dur * 1.15;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vol, t + dur * 0.35);
        g.gain.setValueAtTime(vol, t + dur * 0.75);
        g.gain.linearRampToValueAtTime(0.0001, t + len);
        g.connect(to);
        const f = this.filter(500 + 700 * b, 900 + 1500 * b, t, dur * 0.6, g);
        // Two detuned voices, one per ear: the room opens up behind the action.
        for (const side of [-1, 1]) { const p = r.ctx.createStereoPanner(); p.pan.value = side * 0.85; p.connect(f); this.osc("sawtooth", hz, t, len, p, undefined, side * 7); }
        break;
      }
      case "bass": {
        const g = this.env(to, t, vol, 0.008, dur);
        this.osc("sine", hz, t, dur, g);
        this.osc("sawtooth", hz, t, dur, this.filter(260 + 900 * b * (0.4 + this.intensity), 120, t, dur * 0.7, g, 3));
        break;
      }
      case "pluck": {
        const len = Math.max(0.5, dur * 1.6), g = this.env(to, t, vol, 0.004, len);
        this.osc("triangle", hz, t, len, g);
        this.osc("sine", hz * 2, t, len * 0.5, this.env(g, t, 0.4, 0.002, len * 0.4));
        this.osc("sine", hz * 5.02, t, 0.09, this.env(g, t, 0.18, 0.001, 0.08));
        break;
      }
      case "arp": {
        const g = this.env(to, t, vol, 0.003, dur);
        this.osc("sawtooth", hz, t, dur, this.filter(700 + 4200 * b * this.intensity, 420, t, dur, g, 2.5));
        this.osc("square", hz, t, dur, this.filter(1200, 400, t, dur, g), undefined, 9);
        break;
      }
      case "lead": {
        const len = dur * 1.3, g = this.env(to, t, vol, 0.03, len);
        this.osc("triangle", hz, t, len, g, undefined, -4);
        this.osc("sine", hz, t, len, g, undefined, 5);
        break;
      }
      case "kick":
        this.osc("sine", 160, t, 0.24, this.env(to, t, vol, 0.001, 0.24), 42);
        this.hiss(t, 0.02, vol * 0.3, "highpass", 3000, 2000, to);
        break;
      case "snare":
        this.hiss(t, 0.17, vol, "bandpass", 2300, 1500, to, 0.6);
        this.osc("triangle", 210, t, 0.09, this.env(to, t, vol * 0.7, 0.001, 0.09), 150);
        break;
      case "hat":
        this.hiss(t, 0.045, vol, "highpass", 8000, 9500, to);
        break;
    }
  }

  // ---------- effects ----------

  /** Everything tonal is tuned to the chord that is playing, so a firefight stays in key. */
  private chord(k: number): number {
    const [root, tones] = chordAt(this.mood, this.bar);
    return midiToHz(root + 24 + tones[((k % 5) + 5) % 5]! + 12 * Math.floor(k / 5));
  }
  private at(x: number, w: World): AudioNode {
    const r = this.rig!, p = r.ctx.createStereoPanner();
    p.pan.value = Math.max(-0.8, Math.min(0.8, (x / w.level.w) * 1.7));
    p.connect(r.sfx);
    return p;
  }

  play(events: GameEvent[], w: World): void {
    if (!this.rig) return;
    const t = this.clock(), r = this.rig;
    for (const e of events) {
      switch (e.t) {
        case "shot": {
          const who = e.ally ? (e.by ?? -1) : -2;
          if (t - (this.lastShot.get(who) ?? -1) < 0.05) break;
          this.lastShot.set(who, t);
          const to = this.at(e.x, w);
          if (who === -1) {
            const hz = this.chord(5 + (this.shotStep++ % 4));
            this.osc("square", hz * 1.5, t, 0.07, this.filter(5200, 900, t, 0.07, this.env(to, t, 0.13, 0.001, 0.075)), hz);
            this.hiss(t, 0.03, 0.07, "highpass", 4200, 2500, to);
          } else if (who >= 0) {
            const g = this.env(to, t, 0.055, 0.002, 0.11);
            g.connect(r.delay);
            this.osc("sine", this.chord(5 + who * 2) * 1.02, t, 0.11, g, this.chord(5 + who * 2));
          } else {
            this.osc("triangle", 196, t, 0.16, this.env(to, t, 0.16, 0.004, 0.16), 98);
            this.osc("sawtooth", 233, t, 0.1, this.filter(1400, 300, t, 0.1, this.env(to, t, 0.05, 0.004, 0.1)), 117);
          }
          break;
        }
        case "hit": {
          const to = this.at(e.x, w);
          if (e.target === "core") {
            // The core sings higher the closer it is to breaking.
            const hurt = 1 - w.core.hp / w.core.maxHp, g = this.env(to, t, 0.17, 0.001, 0.22);
            g.connect(r.verb);
            this.osc("sine", this.chord(5 + Math.floor(hurt * 9)), t, 0.22, g);
            this.osc("sine", this.chord(5 + Math.floor(hurt * 9)) * 2.76, t, 0.09, this.env(to, t, 0.06, 0.001, 0.09));
          } else if (e.target === "enemy") {
            this.hiss(t, 0.05, 0.16, "bandpass", 1900, 900, to, 1.2);
            this.osc("square", 300, t, 0.04, this.env(to, t, 0.05, 0.001, 0.04), 170);
          } else {
            this.osc("sine", 130, t, 0.3, this.env(to, t, 0.5, 0.002, 0.3), 45);
            this.hiss(t, 0.16, 0.3, "lowpass", 2600, 300, to);
            this.duck(0.35, 0.12);
          }
          break;
        }
        case "kill": {
          const to = this.at(e.x, w);
          this.hiss(t, 0.32, 0.34, "bandpass", 2800, 180, to, 0.7);
          this.osc("sawtooth", 260, t, 0.24, this.filter(2200, 200, t, 0.24, this.env(to, t, 0.16, 0.002, 0.24)), 48);
          const g = this.env(to, t + 0.02, 0.09, 0.004, 0.3);
          g.connect(r.delay);
          this.osc("triangle", this.chord(8), t + 0.02, 0.3, g);
          break;
        }
        case "plate": {
          const to = this.at(w.level.plates[e.index]!.x, w), seq = e.pressed ? [5, 7, 9] : [7, 5];
          seq.forEach((k, j) => { const g = this.env(to, t + j * 0.06, e.pressed ? 0.14 : 0.08, 0.003, 0.32); g.connect(r.verb); this.osc("sine", this.chord(k), t + j * 0.06, 0.32, g); });
          this.osc("sine", 90, t, 0.14, this.env(to, t, 0.3, 0.002, 0.14), 55);
          break;
        }
        case "shield": {
          const to = this.at(w.level.core.x, w);
          for (let j = 0; j < 6; j++) { const g = this.env(to, t + j * 0.045, 0.07, 0.003, 0.5); g.connect(r.verb); this.osc("triangle", this.chord(e.up ? 10 - j : 5 + j * 2), t + j * 0.045, 0.5, g); }
          this.hiss(t, 0.5, 0.12, "bandpass", e.up ? 5200 : 700, e.up ? 600 : 6200, to, 1.4, 0.05);
          break;
        }
        case "bodyDown": {
          const to = this.at(e.x, w), you = e.echo < 0;
          this.osc("sawtooth", you ? 220 : 440, t, 0.6, this.filter(2600, 140, t, 0.6, this.env(to, t, you ? 0.34 : 0.18, 0.003, 0.6)), you ? 36 : 82);
          this.hiss(t, 0.45, you ? 0.4 : 0.18, "lowpass", 3400, 160, to);
          if (you) this.duck(0.1, 0.35, 0.4);
          break;
        }
        case "echoBurst": {
          const to = this.at(e.x, w);
          this.osc("sine", 180, t, 0.45, this.env(to, t, 0.5, 0.002, 0.45), 32);
          this.hiss(t, 0.4, 0.35, "bandpass", 5200, 260, to, 0.6);
          break;
        }
        case "roomClear": case "victory": this.coreBreak(t, e.t === "victory"); break;
        case "runOver": [9, 7, 6, 5].forEach((k, j) => this.bell(this.chord(k) / 2, t + 0.25 + j * 0.24, 0.12, 0.9)); break;
        case "loopEnd": break;
      }
    }
  }

  private bell(hz: number, t: number, vol: number, len: number): void {
    const r = this.rig!, g = this.env(r.sfx, t, vol, 0.004, len);
    g.connect(r.delay); g.connect(r.verb);
    this.osc("triangle", hz, t, len, g);
    this.osc("sine", hz * 2.01, t, len * 0.6, this.env(g, t, 0.5, 0.003, len * 0.5));
  }

  private coreBreak(t: number, final: boolean): void {
    const r = this.rig!;
    this.duck(0, final ? 1.6 : 1, 0.5);
    this.osc("sine", 120, t, 1.5, this.env(r.sfx, t, 0.85, 0.002, 1.5), 24);
    this.hiss(t, 1.3, 0.55, "lowpass", 9000, 120, r.sfx);
    this.hiss(t + 0.02, 0.9, 0.2, "bandpass", 6000, 900, r.verb, 0.8);
    // The loop call, resolved.
    [5, 7, 8, 9, 12].forEach((k, j) => this.bell(this.chord(k), t + 0.45 + j * 0.11, 0.15, 1.6));
  }

  /** Tape grabbed, spun backwards for `dur` seconds, and let go exactly on the next downbeat. */
  rewind(dur: number): void {
    if (!this.rig) return;
    const r = this.rig, t = this.clock();
    this.osc("sawtooth", 420, t, 0.22, this.filter(2600, 200, t, 0.22, this.env(r.sfx, t, 0.2, 0.002, 0.22)), 46);
    this.hiss(t + 0.12, dur, 0.24, "bandpass", 420, 5200, r.sfx, 2.2, dur * 0.8);
    // Chatter: the melody running backwards, faster and faster.
    for (let k = 0, at = t + 0.14, gap = 0.12; at < t + dur - 0.04; k++, at += gap, gap = Math.max(0.03, gap * 0.87)) {
      const g = this.env(r.sfx, at, 0.05 + 0.05 * ((at - t) / dur), 0.02, 0.07);
      g.connect(r.delay);
      this.osc("triangle", this.chord(5 + ((k * 3) % 8)), at, 0.07, g);
    }
  }

  /** The new loop starts: a warm thump and one bell per self on the floor. */
  loopStart(selves: number): void {
    if (!this.rig) return;
    const t = this.clock();
    this.osc("sine", 110, t, 0.5, this.env(this.rig.sfx, t, 0.5, 0.002, 0.5), 38);
    for (let k = 0; k < Math.min(6, selves); k++) this.bell(this.chord(5 + k * 2), t + 0.02 + k * 0.09, 0.1, 0.9);
  }

  /** One tick per second for the last three seconds of a loop. */
  tock(last: boolean): void {
    if (!this.rig) return;
    const t = this.clock();
    this.osc("square", last ? 1760 : 1175, t, 0.05, this.filter(3600, 1200, t, 0.05, this.env(this.rig.sfx, t, 0.07, 0.001, 0.05)));
  }
  dash(): void { if (this.rig) { const t = this.clock(); this.hiss(t, 0.2, 0.2, "bandpass", 700, 3800, this.rig.sfx, 1.1, 0.02); } }
  ui(confirm = false): void {
    if (!this.rig) return;
    const t = this.clock();
    if (confirm) { this.bell(this.chord(7), t, 0.12, 0.5); this.bell(this.chord(9), t + 0.07, 0.12, 0.7); }
    else this.osc("sine", this.chord(9), t, 0.05, this.env(this.rig.sfx, t, 0.05, 0.002, 0.05));
  }
}
