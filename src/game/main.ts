import { encodeAim, encodeMove, IDLE, type TickInput } from "../core/input.ts";
import { mutationById } from "../core/mutations.ts";
import { createWorld, nextLoop, nextRoom, player, retryRoom, score, step, TPS } from "../core/sim.ts";
import { SOLUTIONS, scripted } from "../core/solutions.ts";
import type { World } from "../core/types.ts";
import { Music, Sfx } from "./audio.ts";
import { coachLine } from "./hints.ts";
import { intensityFor } from "./music.ts";
import { Renderer } from "./render.ts";
import { loadSettings, saveSettings, toggle, type Settings } from "./settings.ts";

const canvas = document.getElementById("view") as HTMLCanvasElement;
const hud = document.getElementById("hud")!;
const screen = document.getElementById("screen")!;
const el = (id: string) => document.getElementById(id)!;

const renderer = new Renderer(canvas);
const sfx = new Sfx();
const music = new Music(sfx);

// ---------- settings (persisted; M = mute, V = reduced effects) ----------
function safeStorage(): Storage | null { try { return window.localStorage; } catch { return null; } }
const prefersReduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
let settings: Settings = loadSettings(safeStorage(), prefersReduced);
function applySettings(): void {
  sfx.muted = settings.muted;
  renderer.reducedEffects = settings.reducedEffects;
}
applySettings();
function flip(key: keyof Settings): void {
  settings = toggle(settings, key);
  saveSettings(safeStorage(), settings);
  applySettings();
  notice(key === "muted"
    ? (settings.muted ? "Sound off · M to toggle" : "Sound on · M to toggle")
    : (settings.reducedEffects ? "Reduced effects: no bloom/shake, fewer sparks · V" : "Full effects on · V"));
}
const noticeEl = document.createElement("div");
noticeEl.setAttribute("role", "status");
noticeEl.style.cssText = "position:fixed;right:16px;bottom:16px;padding:8px 12px;border-radius:6px;background:rgba(10,14,40,.85);color:#cfe9ff;font:14px system-ui,sans-serif;pointer-events:none;opacity:0;transition:opacity .25s;z-index:20";
document.body.appendChild(noticeEl);
let noticeTimer = 0;
function notice(text: string): void {
  noticeEl.textContent = text;
  noticeEl.style.opacity = "1";
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => { noticeEl.style.opacity = "0"; }, 1800);
}
let world: World = createWorld(Date.now() % 100000);
let mode: "title" | "play" | "pick" | "clear" | "over" | "won" | "paused" = "title";

// ---------- attract mode: the title screen plays the reference solution of room 1 ----------
let attract = createWorld(1);
let attractPolicy = scripted(SOLUTIONS[attract.level.id]![0]!);
function stepAttract(): void {
  if (attract.status === "playing") { step(attract, attractPolicy(attract)); return; }
  if (attract.status === "loopEnd") { nextLoop(attract); attractPolicy = scripted(SOLUTIONS[attract.level.id]![attract.loop - 1] ?? SOLUTIONS[attract.level.id]![0]!); return; }
  attract = createWorld(1);
  attractPolicy = scripted(SOLUTIONS[attract.level.id]![0]!);
}

// ---------- input ----------
const keys = new Set<string>();
let mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2, down: false };
window.addEventListener("keydown", (e) => {
  keys.add(e.code);
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  onKey(e.code);
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => { keys.clear(); mouse.down = false; if (mode === "play") pause(); });
canvas.addEventListener("mousemove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener("mousedown", (e) => { if (e.button === 0) mouse.down = true; sfx.unlock(); });
window.addEventListener("mouseup", (e) => { if (e.button === 0) mouse.down = false; });
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("resize", () => renderer.resize());

function readInput(w: World): TickInput {
  const x = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
  const y = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
  const me = player(w);
  const target = renderer.screenToSim(mouse.x, mouse.y);
  return {
    move: encodeMove(x, y),
    aim: encodeAim(target.x - me.x, target.y - me.y),
    fire: mouse.down || keys.has("KeyJ"),
    dash: keys.has("Space") || keys.has("ShiftLeft"),
  };
}

// ---------- screens ----------
function show(html: string): void { screen.innerHTML = html; screen.classList.remove("hidden"); }
function hide(): void { screen.classList.add("hidden"); screen.innerHTML = ""; }
function onClick(id: string, fn: () => void): void { document.getElementById(id)?.addEventListener("click", fn); }

function titleScreen(): void {
  mode = "title";
  hud.classList.add("hidden");
  show(`<h1>ECHO LOOP</h1>
    <p>Every loop, your past selves come back. They repeat exactly what you did, and they are the only help you get.</p>
    <p class="keys">WASD move · mouse aim · click fire · Space dash · E end loop early · Esc pause · M mute · V reduced effects</p>
    <button id="start" autofocus>Start run</button>`);
  onClick("start", startRun);
}

function startRun(): void {
  sfx.unlock();
  world = createWorld(Date.now() % 100000);
  beginLoop();
}

// Test-only autopilot (?autopilot in the URL): the reference solution drives the player at 4x speed so the
// headless browser smoke test can play every room to the victory screen. Not linked anywhere in the game UI.
const AUTOPILOT = new URLSearchParams(window.location.search).has("autopilot");
let autoPolicy: ((w: World) => TickInput) | null = null;

function beginLoop(): void {
  if (AUTOPILOT) {
    const plan = SOLUTIONS[world.level.id]!;
    autoPolicy = scripted(plan[Math.min(world.loop - 1, plan.length - 1)]!);
  }
  mode = "play";
  hide();
  hud.classList.remove("hidden");
  if (world.loop === 1) toast(`${world.level.name}`, world.level.hint);
}

let toastTimer = 0;
let toastOn = false;
function toast(title: string, text: string): void {
  show(`<h2>${title}</h2><p>${text}</p>`);
  screen.style.background = "transparent";
  screen.style.pointerEvents = "none";
  toastTimer = 3.2;
  toastOn = true;
}
function clearToast(): void {
  if (toastOn) hide();
  toastOn = false;
  toastTimer = 0;
  screen.style.background = "";
  screen.style.pointerEvents = "";
}

function pickScreen(): void {
  mode = "pick";
  clearToast();
  sfx.rewind();
  const reason = world.events.find((e) => e.t === "loopEnd");
  const why = reason && reason.t === "loopEnd" && reason.reason === "death" ? "You fell." : "Time ran out.";
  const cards = world.offer.map((id, i) => { const m = mutationById(id)!; return `<div class="card" tabindex="0" data-id="${id}"><small>${i + 1}</small><b>${m.name}</b>${m.text}</div>`; }).join("");
  show(`<h2>Loop ${world.loop} of ${world.level.maxLoops} closed</h2><p>${why} Your echo is recorded and will replay next loop. Pick one mutation:</p><div class="cards">${cards}</div><p class="keys">1 / 2 / 3 or click · N to skip</p>`);
  screen.querySelectorAll<HTMLElement>(".card").forEach((c) => c.addEventListener("click", () => choose(c.dataset.id)));
}

function choose(id?: string): void {
  if (mode !== "pick") return;
  nextLoop(world, id);
  beginLoop();
}

function clearScreen(): void {
  mode = "clear";
  clearToast();
  const used = world.stats.loopsUsed[world.stats.loopsUsed.length - 1];
  show(`<h2>${world.level.name} cleared</h2><p>Solved with ${used} loop${used === 1 ? "" : "s"} (${used! - 1} echo${used === 2 ? "" : "es"}). Score so far ${score(world)}.</p><button id="next" autofocus>Next room</button>`);
  onClick("next", () => { nextRoom(world); beginLoop(); });
}

function overScreen(): void {
  mode = "over";
  clearToast();
  show(`<h2>Out of loops</h2><p>${world.level.name} needs a better plan. Your mutations stay; the room resets.</p><button id="retry" autofocus>Retry room (R)</button><button id="menu">Main menu</button>`);
  onClick("retry", () => { retryRoom(world); beginLoop(); });
  onClick("menu", titleScreen);
}

function wonScreen(): void {
  mode = "won";
  clearToast();
  const minutes = (world.stats.totalTicks / TPS / 60).toFixed(1);
  show(`<h1>LOOP CLOSED</h1><p>All ${world.levels.length} rooms cleared in ${minutes} min. Score <b>${score(world)}</b>, ${world.stats.kills} kills, ${world.stats.echoesLost} echoes lost.</p><button id="again" autofocus>Play again</button>`);
  onClick("again", startRun);
}

function pause(): void {
  mode = "paused";
  show(`<h2>Paused</h2><button id="resume" autofocus>Resume (Esc)</button><button id="menu">Main menu</button>`);
  onClick("resume", resume);
  onClick("menu", titleScreen);
}
function resume(): void { mode = "play"; hide(); }

function onKey(code: string): void {
  if (code === "KeyM") { flip("muted"); return; }
  if (code === "KeyV") { flip("reducedEffects"); return; }
  if (mode === "title" && (code === "Enter" || code === "Space")) startRun();
  else if (mode === "pick") {
    const n = ["Digit1", "Digit2", "Digit3"].indexOf(code);
    if (n >= 0 && world.offer[n]) choose(world.offer[n]);
    if (code === "KeyN") choose(undefined);
  } else if (mode === "play" && code === "Escape") pause();
  else if (mode === "paused" && code === "Escape") resume();
  else if (mode === "over" && code === "KeyR") { retryRoom(world); beginLoop(); }
  else if (mode === "clear" && code === "Enter") { nextRoom(world); beginLoop(); }
  else if (mode === "play" && code === "KeyE") endLoopEarly = true;
}
let endLoopEarly = false;

// ---------- HUD ----------
function drawHud(w: World): void {
  el("room").textContent = `${w.levelIndex + 1}/${w.levels.length} · ${w.level.name}`;
  el("loop").textContent = `Loop ${w.loop}/${w.level.maxLoops} · echoes ${w.recordings.length}`;
  el("core").textContent = w.core.vulnerable ? `CORE EXPOSED ${Math.max(0, w.core.hp)}/${w.core.maxHp}` : `core shielded ${Math.max(0, w.core.hp)}/${w.core.maxHp}`;
  (el("time") as HTMLElement).style.transform = `scaleX(${Math.max(0, 1 - w.tick / w.loopTicks)})`;
  el("plates").innerHTML = w.level.plates.map((p, i) => `<span class="${p.shield === false ? "door" : ""} ${w.plates[i] ? "on" : ""}"></span>`).join("");
  el("coach").textContent = coachLine(w);
  music.seed = w.levelIndex + 1;
  music.intensity = intensityFor(w.recordings.length, w.level.maxLoops, w.tick / w.loopTicks);
  el("hp").textContent = "♥".repeat(Math.max(0, player(w).hp));
}

// ---------- main loop: fixed 60 Hz simulation, render every frame ----------
let acc = 0;
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (toastOn && (toastTimer -= dt) <= 0) clearToast();
  acc += AUTOPILOT && mode === "play" ? dt * 4 : dt;
  music.update();
  const tickDt = 1 / TPS;
  if (mode === "title") {
    while (acc >= tickDt) { stepAttract(); acc -= tickDt; }
    renderer.onEvents(attract.events);
    renderer.draw(attract, dt);
  } else {
    if (mode === "play") {
      while (acc >= tickDt && world.status === "playing") {
        if (endLoopEarly) { endLoopEarly = false; world.loopTicks = world.tick + 1; }
        step(world, autoPolicy ? autoPolicy(world) : readInput(world));
        renderer.onEvents(world.events);
        sfx.play(world.events);
        acc -= tickDt;
      }
      if (world.status === "loopEnd") pickScreen();
      else if (world.status === "roomClear") clearScreen();
      else if (world.status === "runOver") overScreen();
      else if (world.status === "victory") wonScreen();
    }
    acc = Math.min(acc, tickDt);
    drawHud(world);
    renderer.draw(world, dt);
  }
  requestAnimationFrame(frame);
}

titleScreen();
requestAnimationFrame(frame);
// Debug hook for automated smoke tests (no gameplay effect).
(window as unknown as { __echo: () => unknown }).__echo = () => ({ mode, level: world.level.id, loop: world.loop, status: world.status });
void IDLE;
