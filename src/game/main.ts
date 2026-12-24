import { aimVector, encodeAim, encodeMove, moveVector, type TickInput } from "../core/input.ts";
import { LEVELS } from "../core/levels.ts";
import { mutationById } from "../core/mutations.ts";
import { createWorld, DASH_TICKS, nextLoop, nextRoom, player, retryRoom, score, step, TPS } from "../core/sim.ts";
import { SOLUTIONS, scripted } from "../core/solutions.ts";
import type { World } from "../core/types.ts";
import type { Pose } from "./actors.ts";
import { AudioEngine } from "./audio.ts";
import { LoopClock, TICK } from "./clock.ts";
import { Cues } from "./cues.ts";
import { ICONS, key, logoSvg, svgText } from "./glyphs.ts";
import { guideFor, isGuided, shouldAutoClose } from "./guide.ts";
import { coachLine } from "./hints.ts";
import { Recorder } from "./history.ts";
import { FIRE_KEYS, keyboardAim, keyboardTarget } from "./keyaim.ts";
import { intensityFor } from "./music.ts";
import { MUTATION_ICONS } from "./mutation-icons.ts";
import { C } from "./palette.ts";
import { Renderer, type FrameState } from "./render.ts";
import { loadSettings, saveSettings, toggle, type Settings } from "./settings.ts";
import { fitUi } from "./ui.ts";
import { drawJourney, drawTape, type Journey } from "./tape.ts";

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = el<HTMLCanvasElement>("view"), hud = el("hud"), screen = el("screen"), tape = el<HTMLCanvasElement>("tape"), noticeEl = el("notice");

// Test and capture switches, never linked from the UI. ?autopilot: the reference solution plays, fast.
// ?capture: the same pilot at normal speed on a clock the caller advances by hand (see scripts/capture.py).
const params = new URLSearchParams(window.location.search);
const CAPTURE = params.has("capture"), AUTOPILOT = params.has("autopilot") || CAPTURE, SPEED = CAPTURE ? 1 : AUTOPILOT ? 10 : 1;

let renderer: Renderer;
try { renderer = new Renderer(canvas); } catch (e) {
  screen.classList.remove("hidden");
  screen.innerHTML = `${logoSvg()}<p>This browser could not start WebGL. Try a current Chrome, Edge, Firefox or Safari with hardware acceleration on.</p>`;
  throw e;
}
fitUi();
const audio = new AudioEngine(), rec = new Recorder(), clock = new LoopClock(), cues = new Cues(el("cues"), renderer);
renderer.pinned = CAPTURE;

// ---------- settings (persisted; M = sound, V = reduced effects, F = fullscreen) ----------
function safeStorage(): Storage | null { try { return window.localStorage; } catch { return null; } }
let settings: Settings = loadSettings(safeStorage(), matchMedia("(prefers-reduced-motion: reduce)").matches);
function applySettings(): void {
  audio.muted = settings.muted;
  renderer.reducedEffects = settings.reducedEffects;
  clock.hitstop = !settings.reducedEffects && SPEED === 1;
  document.body.classList.toggle("calm", settings.reducedEffects);
  document.querySelectorAll<HTMLElement>("[data-set]").forEach((b) => { b.innerHTML = settingLabel(b.dataset.set as keyof Settings); b.setAttribute("aria-pressed", String(settings[b.dataset.set as keyof Settings])); });
}
const settingLabel = (k: keyof Settings) => k === "muted" ? `${settings.muted ? ICONS.mute : ICONS.sound}<span>Sound ${settings.muted ? "off" : "on"}</span>${key("M")}` : `${ICONS.fx}<span>${settings.reducedEffects ? "Reduced effects" : "Full effects"}</span>${key("V")}`;
function flip(k: keyof Settings): void {
  settings = toggle(settings, k);
  saveSettings(safeStorage(), settings);
  applySettings();
  notice(k === "muted" ? (settings.muted ? "Sound off" : "Sound on") : settings.reducedEffects ? "Reduced effects: no bloom, shake or flashes" : "Full effects");
}
let noticeTimer = 0;
function notice(text: string): void {
  noticeEl.textContent = text;
  noticeEl.classList.add("on");
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => noticeEl.classList.remove("on"), 1800);
}
function fullscreen(): void { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined); }

// ---------- state ----------
type Mode = "title" | "play" | "rewind" | "pick" | "clearing" | "clear" | "over" | "won" | "paused";
let mode: Mode = "title";
const newSeed = () => (CAPTURE ? 7 : Date.now() % 100000);
let world: World = createWorld(newSeed());
let time = 0, timer = 0, meet = 0, closing = false, released = false, coachFor = 0;
let prevBodies: Pose[] = [], prevEnemies: Pose[] = [];
let journey: Journey[] = [];
let band = "";
let policy: ((w: World) => TickInput) | null = null;

/** Who plays when no person does: the reference plan, or the capture script's more careful pilot. */
let pilotFor: ((w: World) => (w: World) => TickInput) | null = null;
const planFor = (w: World) => { const p = SOLUTIONS[w.level.id]!; return scripted(p[Math.min(w.loop - 1, p.length - 1)]!); };

// ---------- attract mode: the finale, mid-battle, three echoes strong ----------
let attract!: World, attractPlay = planFor(world);
function resetAttract(): void {
  attract = createWorld(7, [LEVELS[4]!]);
  for (let k = 0; k < 3; k++) { attractPlay = planFor(attract); while (attract.status === "playing") step(attract, attractPlay(attract)); if (attract.status === "loopEnd") nextLoop(attract); }
  attractPlay = planFor(attract);
}
resetAttract();

// ---------- input ----------
const keys = new Set<string>();
const mouse = { x: window.innerWidth * 0.7, y: window.innerHeight / 2, down: false };
/** Whichever hand moved last decides who aims: the mouse, or the keyboard's auto-aim. */
let aimBy: "mouse" | "keys" = "mouse";
const PLAY_KEYS = ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
window.addEventListener("keydown", (e) => {
  audio.unlock();
  if (e.ctrlKey || e.metaKey || e.altKey) return; // browser shortcuts are not game keys
  if (e.repeat) { if (mode !== "play" || PLAY_KEYS.includes(e.code)) e.preventDefault(); return; }
  keys.add(e.code);
  if (FIRE_KEYS.includes(e.code)) aimBy = "keys";
  if (mode === "play" && PLAY_KEYS.includes(e.code)) e.preventDefault();
  onKey(e);
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => { keys.clear(); mouse.down = false; if (mode === "play" && !AUTOPILOT) pause(); });
window.addEventListener("pointerdown", () => audio.unlock());
window.addEventListener("pointermove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; if (Math.hypot(e.movementX, e.movementY) > 2) aimBy = "mouse"; });
canvas.addEventListener("pointerdown", (e) => { if (e.button === 0) { mouse.down = true; aimBy = "mouse"; } });
window.addEventListener("pointerup", (e) => { if (e.button === 0) mouse.down = false; });
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("resize", () => { fitUi(); renderer.resize(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) audio.suspend(); else if (audio.running === false && time > 0) audio.unlock(); });

const held = (...codes: string[]) => codes.some((c) => keys.has(c));
function readInput(w: World): TickInput {
  const x = (held("KeyD", "ArrowRight") ? 1 : 0) - (held("KeyA", "ArrowLeft") ? 1 : 0), y = (held("KeyW", "ArrowUp") ? 1 : 0) - (held("KeyS", "ArrowDown") ? 1 : 0);
  const move = encodeMove(x, y), me = player(w), target = renderer.screenToSim(mouse.x, mouse.y), [mx, my] = moveVector(move);
  return {
    move,
    aim: aimBy === "mouse" ? encodeAim(target.x - me.x, target.y - me.y) : keyboardAim(w, mx, my),
    fire: mouse.down || held(...FIRE_KEYS),
    dash: held("Space", "ShiftLeft", "ShiftRight"),
  };
}
function aimPoint(w: World): Pose | null {
  if (AUTOPILOT || aimBy === "keys") {
    const me = player(w), t = AUTOPILOT ? null : keyboardTarget(w), [ax, ay] = aimVector(me.aim);
    return t ?? { x: me.x + ax * 3.4, y: me.y + ay * 3.4 };
  }
  return renderer.screenToSim(mouse.x, mouse.y);
}

// ---------- screens ----------
function show(html: string, cls = ""): void {
  screen.className = `screen ${cls}`;
  screen.innerHTML = html;
  screen.querySelectorAll<HTMLElement>("button").forEach((b) => b.addEventListener("pointerenter", () => audio.ui()));
  screen.querySelectorAll<HTMLElement>("[data-set]").forEach((b) => b.addEventListener("click", () => flip(b.dataset.set as keyof Settings)));
  screen.querySelector("[data-full]")?.addEventListener("click", fullscreen);
  applySettings();
  screen.querySelector<HTMLElement>("[data-focus]")?.focus({ preventScroll: true });
}
function hide(): void { screen.className = "screen hidden"; screen.innerHTML = ""; }
const on = (id: string, fn: () => void) => document.getElementById(id)?.addEventListener("click", () => { audio.ui(true); fn(); });
const SETTINGS_ROW = `<div class="settings"><button data-set="muted" type="button"></button><button data-set="reducedEffects" type="button"></button><button data-full type="button">${ICONS.full}<span>Fullscreen</span>${key("F")}</button></div>`;
const CONTROLS = `<dl class="controls"><div><dt>${key("W")}${key("A")}${key("S")}${key("D")}</dt><dd>move</dd></div><div><dt>${ICONS.mouse}</dt><dd>aim, fire</dd></div><div><dt>${key("J")}</dt><dd>fire, auto-aim</dd></div><div><dt>${key("Space", "wide")}</dt><dd>dash</dd></div><div><dt>${key("E")}</dt><dd>close the loop</dd></div><div><dt>${key("Esc", "wide")}</dt><dd>pause</dd></div></dl>`;

function titleScreen(): void {
  mode = "title";
  clock.reset();
  document.body.dataset.mode = "title";
  hud.classList.add("hidden");
  cues.hide();
  resetAttract();
  renderer.rig.shot = "title";
  audio.begin(0);
  audio.setScene("title");
  show(`<div class="hero">${logoSvg()}</div>
    <div class="foot"><p class="tagline">Your only ally is who you were a moment ago.</p><button id="start" class="primary" data-focus type="button">${svgText("Play", { weight: 1.3 })}</button><p class="touch">Echo Loop needs a keyboard. Open it on a computer to play.</p>${CONTROLS}${SETTINGS_ROW}</div>`, "title");
  on("start", startRun);
}

function startRun(): void {
  audio.unlock();
  world = createWorld(newSeed());
  journey = [];
  enterRoom();
}
function enterRoom(): void {
  renderer.enterRoom(world, true);
  rec.startRoom();
  if (!isGuided(world)) banner(world.level.name, world.levelIndex + 1);
  beginLoop();
}
/** Room title card: sits over live play and leaves on its own. */
let bannerTimer = 0;
function banner(name: string, n: number): void {
  show(`<div class="banner"><span>${svgText(`${n}`, { weight: 1.4 })}</span>${svgText(name, { weight: 1.1, tracking: 4 })}</div>`, "bare");
  bannerTimer = 2.6;
}

function beginLoop(): void {
  mode = "play";
  document.body.dataset.mode = "play";
  if (bannerTimer <= 0) hide();
  hud.classList.remove("hidden");
  policy = AUTOPILOT ? (pilotFor ?? planFor)(world) : null;
  rec.startLoop();
  rec.observe(world);
  prevBodies = []; prevEnemies = [];
  clock.reset(); closing = false; released = false; band = ""; coachFor = 7;
  audio.begin(world.levelIndex + 1, world.loopTicks / TPS);
  audio.setScene("play");
  audio.loopStart(world.bodies.length);
  renderer.splitAt(world);
  // The first time you meet yourself, the room holds its breath.
  meet = isGuided(world) && world.loop === 2 ? 3.4 : 0;
  renderer.rig.lookAt(world.level.spawn.x, world.level.spawn.y);
  renderer.rig.shot = meet > 0 ? "intro" : "play";
}

function closeLoop(): void {
  mode = "rewind";
  timer = 0;
  if (bannerTimer > 0) { bannerTimer = 0; hide(); }
  cues.hide();
  audio.setScene("rewind");
  audio.rewind(rewindTime());
}
const rewindTime = () => (settings.reducedEffects ? 0.45 : isGuided(world) ? 1.6 : 1.25);
function afterRewind(): void {
  if (world.status === "runOver") { if (isGuided(world)) restartRoom(); else overScreen(); return; }
  // The tutorial room goes straight into the next take: the point has to land before any menu does.
  if (isGuided(world)) choose(undefined, true); else pickScreen();
}

function pickScreen(): void {
  mode = "pick";
  audio.setScene("pick");
  const cards = world.offer.map((id, i) => { const m = mutationById(id)!; return `<button class="card" type="button" data-id="${id}" ${i === 0 ? "data-focus" : ""}>${key(String(i + 1))}${MUTATION_ICONS[id] ?? ""}<b>${m.name}</b><span>${m.text}</span></button>`; }).join("");
  const left = world.level.maxLoops - world.loop;
  show(`<h2>${svgText(player(world).alive ? "Loop recorded" : "You fell. It still counts", { weight: 1.2 })}</h2><p>Bend one rule for the rest of the run. ${left === 1 ? "One loop left" : `${left} loops left`} in this room.</p><div class="cards">${cards}</div><button id="skip" class="quiet" type="button">Change nothing ${key("N")}</button>`, "pick");
  screen.querySelectorAll<HTMLElement>(".card").forEach((c) => c.addEventListener("click", () => choose(c.dataset.id)));
  on("skip", () => choose());
}
function choose(id?: string, auto = false): void {
  if (mode !== "pick" && !auto) return;
  if (!auto) audio.ui(true);
  rec.closeLoop();
  nextLoop(world, id);
  beginLoop();
}
function restartRoom(): void {
  retryRoom(world);
  rec.startRoom();
  renderer.enterRoom(world, true);
  beginLoop();
}

/** Keep this room's paths for the picture at the end. */
function remember(): void { const L = world.level; journey.push({ w: L.w, h: L.h, core: L.core, plates: L.plates, loops: [...rec.loops, rec.current] }); }

function startClearing(): void {
  mode = "clearing";
  timer = 0;
  if (bannerTimer > 0) { bannerTimer = 0; hide(); }
  cues.hide();
  const L = world.level;
  remember();
  for (const e of world.enemies) if (e.alive && e.spawned) renderer.fx.burst(e.x, e.y, C.hostile, 20, 10, { up: 6 });
  world = { ...world, enemies: world.enemies.map((e) => ({ ...e, alive: false })), bullets: [] };
  renderer.rig.lookAt((L.core.x + player(world).x) / 2, (L.core.y + player(world).y) / 2);
  renderer.rig.shot = "focus";
}

function clearScreen(): void {
  mode = "clear";
  audio.setScene("clear");
  const used = world.stats.loopsUsed.at(-1)!, best = SOLUTIONS[world.level.id]!.length, perfect = used <= best;
  const discs = Array.from({ length: used }, (_, i) => `<i style="--d:${i}" class="${i === used - 1 ? "now" : ""}"></i>`).join("");
  show(`<h2>${svgText(perfect ? "Perfect loop" : "Room clear", { weight: 1.2 })}</h2><div class="discs">${discs}</div>
    <p>${used === 1 ? "You did it alone." : `You and ${used - 1 === 1 ? "one earlier you" : `${used - 1} earlier yous`}.`} ${perfect ? "" : `It can be done in ${best}. `}Score ${score(world)}</p>
    <button id="next" class="primary" data-focus type="button">${svgText("Next room", { weight: 1.3 })}</button>`, "clear");
  on("next", goNext);
}
function goNext(): void { if (mode !== "clear") return; nextRoom(world); enterRoom(); }

function overScreen(): void {
  mode = "over";
  audio.setScene("over");
  show(`<h2>${svgText("Out of loops", { weight: 1.2 })}</h2><p>${world.level.hint}</p><div class="row"><button id="retry" class="primary" data-focus type="button">${svgText("Try again", { weight: 1.3 })}</button><button id="menu" class="quiet" type="button">Title screen</button></div>`, "over");
  on("retry", restartRoom);
  on("menu", titleScreen);
}

function wonScreen(): void {
  mode = "won";
  timer = 0;
  document.body.dataset.mode = "won";
  hud.classList.add("hidden");
  audio.begin(0);
  audio.setScene("won");
  const selves = world.stats.loopsUsed.reduce((a, b) => a + b, 0), minutes = Math.max(1, Math.round(world.stats.totalTicks / TPS / 60));
  show(`<h1>${svgText("Loop closed", { weight: 0.95, tracking: 4 })}</h1><p class="tagline">${selves} of you walked these rooms. This is everywhere you went.</p>
    <canvas id="journey" width="1500" height="250" role="img" aria-label="The paths that cleared each room"></canvas>
    <p class="stats"><span><b>${score(world)}</b> score</span><span><b>${selves}</b> loops</span><span><b>${world.stats.kills}</b> kills</span><span><b>${world.stats.echoesLost}</b> echoes lost</span><span><b>${minutes}</b> min</span></p>
    <div class="row"><button id="again" class="primary" data-focus type="button">${svgText("Again", { weight: 1.3 })}</button><button id="save" class="quiet" type="button">Save the picture</button></div>`, "won");
  on("again", startRun);
  on("save", savePicture);
}
function savePicture(): void {
  const src = el<HTMLCanvasElement>("journey"), out = document.createElement("canvas"), g = out.getContext("2d")!;
  out.width = src.width; out.height = src.height + 60;
  g.fillStyle = "#04050c"; g.fillRect(0, 0, out.width, out.height); g.drawImage(src, 0, 30);
  const a = document.createElement("a");
  a.download = "echo-loop.png"; a.href = out.toDataURL("image/png"); a.click();
}

function pause(): void {
  mode = "paused";
  cues.hide();
  audio.setScene("paused");
  show(`<h2>${svgText("Paused", { weight: 1.2 })}</h2><p>${world.level.hint}</p><div class="row"><button id="resume" class="primary" data-focus type="button">${svgText("Resume", { weight: 1.3 })}</button><button id="retry" class="quiet" type="button">Restart room ${key("R")}</button><button id="menu" class="quiet" type="button">Title screen</button></div>${CONTROLS}${SETTINGS_ROW}`, "paused");
  bannerTimer = 0;
  on("resume", resume); on("retry", restartRoom); on("menu", titleScreen);
}
function resume(): void { mode = "play"; keys.clear(); audio.setScene("play"); hide(); }

function moveFocus(by: number): void {
  const all = [...screen.querySelectorAll<HTMLElement>("button")], i = all.indexOf(document.activeElement as HTMLElement);
  all[(i + by + all.length) % all.length]?.focus();
  audio.ui();
}
function onKey(e: KeyboardEvent): void {
  const code = e.code, onButton = document.activeElement instanceof HTMLButtonElement;
  if (code === "KeyM") return flip("muted");
  if (code === "KeyV") return flip("reducedEffects");
  if (code === "KeyF") return fullscreen();
  if (mode === "play") {
    if (code === "Escape" || code === "KeyP") pause();
    else if (code === "KeyE" && world.tick > 20) closing = true;
    else if (code === "KeyR") restartRoom();
    return;
  }
  if (code === "ArrowRight" || code === "ArrowDown") { e.preventDefault(); return moveFocus(1); }
  if (code === "ArrowLeft" || code === "ArrowUp") { e.preventDefault(); return moveFocus(-1); }
  const go = !onButton && (code === "Enter" || code === "Space");
  if (mode === "title" && go) startRun();
  else if (mode === "rewind") timer = 99;
  else if (mode === "pick") {
    const n = ["Digit1", "Digit2", "Digit3"].indexOf(code);
    if (n >= 0 && world.offer[n]) choose(world.offer[n]);
    else if (code === "KeyN") choose();
  } else if (mode === "paused" && (code === "Escape" || code === "KeyP")) resume();
  else if ((mode === "over" || mode === "paused") && code === "KeyR") restartRoom();
  else if (mode === "clear" && go) goNext();
  else if (mode === "won" && go) startRun();
}

// ---------- HUD ----------
let hudKey = "";
function drawHud(w: World): void {
  const k = `${w.level.id}|${w.core.vulnerable}|${w.core.hp}`;
  if (k !== hudKey) {
    hudKey = k;
    el("room").innerHTML = `${svgText(`${w.levelIndex + 1}/${w.levels.length}`, { weight: 1.3 })}${svgText(w.level.name, { weight: 1.2 })}`;
    el("core").innerHTML = `${svgText(w.core.vulnerable ? "Core open" : "Core sealed", { weight: 1.2 })}<i style="--f:${Math.max(0, w.core.hp / w.core.maxHp)}"></i>`;
    el("core").classList.toggle("open", w.core.vulnerable);
  }
  drawTape(tape, w, rec, mode === "play");
  const text = isGuided(w) ? "" : coachFor > 0 ? (w.loop === 1 ? w.level.hint : coachLine(w)) : "";
  if (el("coach").textContent !== text) el("coach").textContent = text;
}

// ---------- one frame ----------
const poses = (list: ReadonlyArray<Pose>) => list.map((o) => ({ x: o.x, y: o.y }));

function tickOnce(): void {
  if (closing) { closing = false; world.loopTicks = world.tick + 1; }
  prevBodies = poses(world.bodies); prevEnemies = poses(world.enemies);
  step(world, policy ? policy(world) : readInput(world));
  rec.observe(world);
  renderer.onEvents(world.events, world);
  audio.play(world.events, world);
  const me = player(world);
  if (me.dashTicks === DASH_TICKS - 1) audio.dash();
  for (const e of world.events) if (e.t === "hit" && e.target === "body" && Math.hypot(e.x - me.x, e.y - me.y) < 0.01) clock.freeze(0.07); else if (e.t === "kill") clock.freeze(0.025);
  const left = world.loopTicks - world.tick;
  if (left > 0 && left <= 180 && left % 60 === 0) audio.tock(left === 60);
  if (shouldAutoClose(world, rec.current)) closing = true;
}

function play(dt: number): void {
  if (clock.frozen(dt)) return;
  if (meet > 0) { meet -= dt; if (meet <= 1.9) renderer.rig.shot = "play"; }
  coachFor -= dt;
  clock.run(dt * SPEED * (meet > 1.9 && SPEED === 1 ? 0.28 : 1), () => { tickOnce(); return world.status === "playing"; });
  if (world.status === "loopEnd" || world.status === "runOver") closeLoop();
  else if (world.status === "roomClear" || world.status === "victory") startClearing();
}

/** Everything that happens in `dt` seconds. The live game calls it from rAF, the capture script by hand. */
function advance(dt: number): void {
  time += dt;
  let view = world, tear = 0, reel = -1;
  if (bannerTimer > 0 && (bannerTimer -= dt) <= 0 && mode === "play") hide();
  switch (mode) {
    case "title":
      clock.run(dt, () => {
        prevBodies = poses(attract.bodies); prevEnemies = poses(attract.enemies);
        step(attract, attractPlay(attract));
        renderer.onEvents(attract.events, attract);
        if (attract.status !== "playing") { resetAttract(); prevBodies = []; prevEnemies = []; }
        return true;
      });
      view = attract;
      break;
    case "play": play(dt); break;
    case "rewind": {
      timer += dt * (SPEED > 1 ? 4 : 1);
      const f = Math.min(1, timer / rewindTime()), hold = 0.14, k = Math.max(0, (f - hold) / (1 - hold)), e = k < 0.5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2;
      view = rec.at(world, 1 - e);
      reel = 1 - e;
      tear = settings.reducedEffects ? 0 : Math.sin(Math.PI * Math.min(1, f * 1.05)) ** 0.6;
      if (f >= 1) { afterRewind(); if ((mode as Mode) === "play") { view = world; reel = -1; tear = 0; } }
      break;
    }
    case "pick": case "over": view = rec.at(world, 0); break;
    case "clearing": {
      timer += dt * (SPEED > 1 ? 4 : 1);
      const final = world.status === "victory";
      if (final && !released && timer > 1.3) { released = true; renderer.release(world); world = { ...world, bodies: [player(world)] }; prevBodies = []; }
      if (timer > (final ? 3.6 : 1.9)) { if (final) wonScreen(); else clearScreen(); }
      view = world;
      break;
    }
    case "won": timer += dt; drawJourney(el<HTMLCanvasElement>("journey"), journey, Math.min(1, timer / 5)); break;
  }

  const playing = mode === "play";
  if (playing) {
    audio.echoes = world.recordings.length;
    audio.intensity = Math.min(1, intensityFor(world.recordings.length, world.level.maxLoops, world.tick / world.loopTicks) + (world.core.vulnerable ? 0.25 : 0));
    const alive = world.bodies.filter((b) => b.echo >= 0).map((b) => b.alive), sig = alive.join();
    if (sig !== band) { band = sig; audio.setBand(alive); }
  }
  audio.update();
  if (playing) cues.update(world, guideFor(world, rec.current), meet > 0, time);
  const live = playing || mode === "title";
  const state: FrameState = {
    prevBodies: live ? prevBodies : [], prevEnemies: live ? prevEnemies : [], alpha: live ? Math.min(1, clock.acc / TICK) : 1,
    records: mode === "title" ? [] : rec.loops, live: rec.current, reel,
    clock: Math.max(0, 1 - view.tick / view.loopTicks), tear, aim: playing ? aimPoint(world) : null,
  };
  if (mode !== "title" && mode !== "won") drawHud(view);
  renderer.draw(view, state, dt);
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  // One bad frame must not freeze the game: report it and keep the loop alive.
  try { advance(dt); } catch (err) { console.error(err); }
  requestAnimationFrame(frame);
}

titleScreen();
if (!CAPTURE) requestAnimationFrame(frame);
(window as unknown as { __echo: unknown }).__echo = () => ({ mode, level: world.level.id, loop: world.loop, status: world.status, tick: world.tick, audio: audio.running, volume: audio.volume, muted: settings.muted, aimBy });

if (CAPTURE) void import("./capture.ts").then(({ installCapture, carefulPilot, carefulPick }) => { pilotFor = carefulPilot; installCapture({
  audio, renderer, advance, shot: (s) => { renderer.rig.shot = s; renderer.rig.snap(); }, now: () => time, choose: () => choose(carefulPick(world), true),
  /** Jump to loop `loop` of a room. The reference pilot really plays everything before it, so echoes, score and paths are real. */
  warp(room, loop) {
    world = createWorld(7);
    journey = [];
    rec.startRoom();
    while (world.levelIndex < room || world.loop < loop) {
      const pilot = carefulPilot(world);
      rec.startLoop();
      while (world.status === "playing") { step(world, pilot(world)); rec.observe(world); }
      if (world.status === "loopEnd") { rec.closeLoop(); nextLoop(world, carefulPick(world)); }
      else if (world.status === "roomClear" && world.levelIndex < room) { remember(); nextRoom(world); rec.startRoom(); }
      else throw new Error(`the pilot never reaches room ${room}, loop ${loop}`);
    }
    renderer.enterRoom(world, false);
    beginLoop();
  },
}); });
