import { aimVector, moveVector, packInput, unpackInput, IDLE, type TickInput } from "./input.ts";
import { LEVELS } from "./levels.ts";
import { MUTATIONS, mutationById } from "./mutations.ts";
import { hashNumbers, mulberry32 } from "./rng.ts";
import { BASE_MODS, type Body, type Enemy, type LevelDef, type Rect, type World } from "./types.ts";

export const TPS = 60;
export const MOVE_SPEED = 0.12;
export const DASH_MUL = 3;
export const DASH_TICKS = 10;
export const DASH_CD = 60;
export const FIRE_CD = 10;
export const BULLET_SPEED = 0.35;
export const BULLET_TTL = 40;
export const BODY_R = 0.45;
export const HIT_INVULN = 30;
export const PLAYER_HP = 3;

const DRONE = { r: 0.5, hp: 3, speed: 0.07, touchCd: 30 };
const SENTINEL = { r: 0.7, hp: 6, fireEvery: 55, bulletSpeed: 0.22, bulletTtl: 110 };

export function createWorld(seed = 1, levels: LevelDef[] = LEVELS): World {
  const level = levels[0]!;
  const w: World = {
    levels,
    levelIndex: 0,
    level,
    seed,
    tick: 0,
    loop: 1,
    loopTicks: level.loopSeconds * TPS,
    mods: { ...BASE_MODS },
    mutations: [],
    bodies: [],
    enemies: [],
    bullets: [],
    plates: level.plates.map(() => false),
    core: { hp: level.core.hp, maxHp: level.core.hp, vulnerable: false, burstCd: level.core.burstEvery ?? 0 },
    recordings: [],
    current: [],
    status: "playing",
    events: [],
    stats: { kills: 0, loopsUsed: [], totalTicks: 0, echoesLost: 0 },
    offer: [],
  };
  resetLoop(w);
  return w;
}

/** Put every actor back at its loop-start state. Recordings are kept. */
export function resetLoop(w: World): void {
  const L = w.level;
  w.tick = 0;
  w.loopTicks = L.loopSeconds * TPS + w.mods.loopBonusTicks;
  w.bullets = [];
  w.current = [];
  w.plates = L.plates.map(() => false);
  w.core = { hp: L.core.hp, maxHp: L.core.hp, vulnerable: false, burstCd: L.core.burstEvery ?? 0 };
  w.bodies = [];
  let id = 0;
  w.recordings.forEach((_, i) => w.bodies.push(newBody(id++, i, L, PLAYER_HP + w.mods.echoHp)));
  w.bodies.push(newBody(id++, -1, L, PLAYER_HP));
  w.enemies = L.enemies.map((e, i) => {
    const def = e.kind === "drone" ? DRONE : SENTINEL;
    return { id: i, kind: e.kind, x: e.x, y: e.y, r: def.r, hp: def.hp, maxHp: def.hp, alive: true, spawned: e.at === 0, at: e.at, cd: e.kind === "sentinel" ? SENTINEL.fireEvery : 0 };
  });
  w.status = "playing";
  w.offer = [];
}

function newBody(id: number, echo: number, L: LevelDef, hp: number): Body {
  return { id, echo, x: L.spawn.x, y: L.spawn.y, r: BODY_R, hp, alive: true, fireCd: 0, dashCd: 0, dashTicks: 0, invuln: 0, aim: 0, diedAt: -1 };
}

export function player(w: World): Body {
  return w.bodies[w.bodies.length - 1]!;
}

function doorOpen(w: World, plate: number): boolean {
  return w.plates[plate] === true;
}

/** Solid rectangles this tick: walls plus closed doors. */
export function solids(w: World): Rect[] {
  const out = [...w.level.walls];
  for (const d of w.level.doors) if (!doorOpen(w, d.plate)) out.push(d);
  return out;
}

function circleRectPush(x: number, y: number, r: number, R: Rect): [number, number] | null {
  const hx = R.w / 2, hy = R.h / 2;
  const cx = Math.max(R.x - hx, Math.min(x, R.x + hx));
  const cy = Math.max(R.y - hy, Math.min(y, R.y + hy));
  const dx = x - cx, dy = y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= r * r) return null;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    return [(dx / d) * (r - d), (dy / d) * (r - d)];
  }
  // centre inside the rect: push out along the shallowest axis
  const px = hx + r - Math.abs(x - R.x), py = hy + r - Math.abs(y - R.y);
  return px < py ? [Math.sign(x - R.x || 1) * px, 0] : [0, Math.sign(y - R.y || 1) * py];
}

function moveCircle(w: World, o: { x: number; y: number; r: number }, dx: number, dy: number, rects: Rect[]): void {
  o.x += dx;
  o.y += dy;
  for (let pass = 0; pass < 2; pass++) {
    for (const R of rects) {
      const p = circleRectPush(o.x, o.y, o.r, R);
      if (p) { o.x += p[0]; o.y += p[1]; }
    }
  }
  const hw = w.level.w / 2 - o.r, hh = w.level.h / 2 - o.r;
  o.x = Math.max(-hw, Math.min(hw, o.x));
  o.y = Math.max(-hh, Math.min(hh, o.y));
}

function pointInRect(x: number, y: number, R: Rect): boolean {
  return Math.abs(x - R.x) <= R.w / 2 && Math.abs(y - R.y) <= R.h / 2;
}

function nearestBody(w: World, x: number, y: number): Body | null {
  let best: Body | null = null, bd = Infinity;
  for (const b of w.bodies) {
    if (!b.alive) continue;
    const d = (b.x - x) ** 2 + (b.y - y) ** 2;
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

function damageBody(w: World, b: Body, dmg: number): void {
  if (!b.alive || b.invuln > 0 || b.dashTicks > 0) return;
  b.hp -= dmg;
  b.invuln = HIT_INVULN;
  w.events.push({ t: "hit", target: "body", x: b.x, y: b.y });
  if (b.hp <= 0) {
    b.alive = false;
    b.diedAt = w.tick;
    w.events.push({ t: "bodyDown", echo: b.echo, x: b.x, y: b.y });
    if (b.echo >= 0) {
      w.stats.echoesLost++;
      if (w.mods.volatileEchoes) {
        w.events.push({ t: "echoBurst", x: b.x, y: b.y });
        for (const e of w.enemies) {
          if (e.alive && e.spawned && (e.x - b.x) ** 2 + (e.y - b.y) ** 2 < 3.5 * 3.5) damageEnemy(w, e, 4);
        }
      }
    }
  }
}

function damageEnemy(w: World, e: Enemy, dmg: number): void {
  e.hp -= dmg;
  w.events.push({ t: "hit", target: "enemy", x: e.x, y: e.y });
  if (e.hp <= 0 && e.alive) {
    e.alive = false;
    w.stats.kills++;
    w.events.push({ t: "kill", kind: e.kind, x: e.x, y: e.y });
  }
}

function inputFor(w: World, b: Body, live: TickInput): TickInput {
  if (b.echo < 0) return live;
  const rec = w.recordings[b.echo]!;
  const p = rec[w.tick];
  return p === undefined ? IDLE : unpackInput(p);
}

/** Advance one fixed tick. `live` is the player's input for this tick. */
export function step(w: World, live: TickInput): void {
  if (w.status !== "playing") return;
  w.events = [];
  const rects = solids(w);
  const me = player(w);
  if (me.alive) w.current.push(packInput(live));

  // 1. bodies act (echoes first, in loop order, then the player: fixed order = determinism)
  for (const b of w.bodies) {
    if (!b.alive) continue;
    const inp = inputFor(w, b, live);
    if (b.invuln > 0) b.invuln--;
    if (b.fireCd > 0) b.fireCd--;
    if (b.dashCd > 0) b.dashCd--;
    if (inp.dash && b.dashCd === 0 && inp.move !== 0) {
      b.dashTicks = DASH_TICKS;
      b.dashCd = Math.round(DASH_CD * w.mods.dashCdMul);
    }
    const [mx, my] = moveVector(inp.move);
    const sp = MOVE_SPEED * (b.dashTicks > 0 ? DASH_MUL : 1);
    if (b.dashTicks > 0) b.dashTicks--;
    moveCircle(w, b, mx * sp, my * sp, rects);
    b.aim = inp.aim;
    if (inp.fire && b.fireCd === 0) {
      b.fireCd = Math.max(2, Math.round(FIRE_CD * w.mods.fireRateMul));
      const [ax, ay] = aimVector(inp.aim);
      const dmg = b.echo >= 0 ? w.mods.echoDamageMul : 1;
      w.bullets.push({ x: b.x + ax * 0.6, y: b.y + ay * 0.6, vx: ax * BULLET_SPEED, vy: ay * BULLET_SPEED, ttl: BULLET_TTL, ally: true, dmg, pierce: w.mods.pierce, hit: [], by: b.echo });
      w.events.push({ t: "shot", ally: true, x: b.x, y: b.y, by: b.echo });
    }
  }

  // 2. plates, shield
  const pr = w.mods.plateRadiusMul;
  w.level.plates.forEach((p, i) => {
    const pressed = w.bodies.some((b) => b.alive && (b.x - p.x) ** 2 + (b.y - p.y) ** 2 <= (p.r * pr) ** 2);
    if (pressed !== w.plates[i]) w.events.push({ t: "plate", index: i, pressed });
    w.plates[i] = pressed;
  });
  const vulnerable = w.level.plates.every((p, i) => p.shield === false || w.plates[i]);
  if (vulnerable !== w.core.vulnerable) w.events.push({ t: "shield", up: !vulnerable });
  w.core.vulnerable = vulnerable;

  // 3. enemies
  const rectsAfter = solids(w);
  for (const e of w.enemies) {
    if (!e.alive) continue;
    if (!e.spawned) { if (w.tick >= e.at) e.spawned = true; else continue; }
    const t = nearestBody(w, e.x, e.y);
    if (!t) continue;
    const dx = t.x - e.x, dy = t.y - e.y, d = Math.hypot(dx, dy) || 1;
    if (e.kind === "drone") {
      moveCircle(w, e, (dx / d) * DRONE.speed, (dy / d) * DRONE.speed, rectsAfter);
      if (e.cd > 0) e.cd--;
      if (d < e.r + t.r && e.cd === 0) { damageBody(w, t, 1); e.cd = DRONE.touchCd; }
    } else {
      if (--e.cd <= 0) {
        e.cd = SENTINEL.fireEvery;
        w.bullets.push({ x: e.x, y: e.y, vx: (dx / d) * SENTINEL.bulletSpeed, vy: (dy / d) * SENTINEL.bulletSpeed, ttl: SENTINEL.bulletTtl, ally: false, dmg: 1, pierce: 0, hit: [] });
        w.events.push({ t: "shot", ally: false, x: e.x, y: e.y });
      }
    }
  }

  // 4. core burst
  const C = w.level.core;
  if (C.burstEvery && C.burstCount && w.core.hp > 0) {
    if (--w.core.burstCd <= 0) {
      w.core.burstCd = C.burstEvery;
      const phase = (w.tick / C.burstEvery) * 0.37;
      for (let k = 0; k < C.burstCount; k++) {
        const a = phase + (k / C.burstCount) * Math.PI * 2;
        w.bullets.push({ x: C.x, y: C.y, vx: Math.cos(a) * 0.16, vy: Math.sin(a) * 0.16, ttl: 160, ally: false, dmg: 1, pierce: 0, hit: [] });
      }
      w.events.push({ t: "shot", ally: false, x: C.x, y: C.y });
    }
  }

  // 5. bullets
  const keep = [];
  for (const bl of w.bullets) {
    bl.x += bl.vx;
    bl.y += bl.vy;
    bl.ttl--;
    let dead = bl.ttl <= 0 || Math.abs(bl.x) > w.level.w / 2 || Math.abs(bl.y) > w.level.h / 2;
    if (!dead && rectsAfter.some((R) => pointInRect(bl.x, bl.y, R))) dead = true;
    if (!dead && bl.ally) {
      for (const e of w.enemies) {
        if (!e.alive || !e.spawned || bl.hit.includes(e.id)) continue;
        if ((e.x - bl.x) ** 2 + (e.y - bl.y) ** 2 <= e.r * e.r) {
          damageEnemy(w, e, bl.dmg);
          bl.hit.push(e.id);
          if (bl.pierce-- <= 0) { dead = true; break; }
        }
      }
      if (!dead && (C.x - bl.x) ** 2 + (C.y - bl.y) ** 2 <= C.r * C.r) {
        dead = true;
        if (w.core.vulnerable) { w.core.hp -= bl.dmg; w.events.push({ t: "hit", target: "core", x: C.x, y: C.y }); }
      }
    } else if (!dead) {
      for (const b of w.bodies) {
        if (b.alive && (b.x - bl.x) ** 2 + (b.y - bl.y) ** 2 <= b.r * b.r) { damageBody(w, b, bl.dmg); dead = true; break; }
      }
    }
    if (!dead) keep.push(bl);
  }
  w.bullets = keep;

  w.tick++;
  w.stats.totalTicks++;

  // 6. outcomes
  if (w.core.hp <= 0) {
    w.stats.loopsUsed.push(w.loop);
    if (w.levelIndex === w.levels.length - 1) { w.status = "victory"; w.events.push({ t: "victory" }); }
    else { w.status = "roomClear"; w.events.push({ t: "roomClear", loops: w.loop }); }
    return;
  }
  const died = !me.alive;
  if (died || w.tick >= w.loopTicks) {
    w.events.push({ t: "loopEnd", reason: died ? "death" : "time" });
    if (w.loop >= w.level.maxLoops) { w.status = "runOver"; w.events.push({ t: "runOver" }); return; }
    w.status = "loopEnd";
    w.offer = offerMutations(w);
  }
}

/** Three distinct mutations not yet taken, chosen from the run seed + room + loop. */
export function offerMutations(w: World): string[] {
  const pool = MUTATIONS.filter((m) => !w.mutations.includes(m.id) || m.id === "thick-echoes" || m.id === "overclock").map((m) => m.id);
  const rnd = mulberry32(w.seed * 7919 + w.levelIndex * 131 + w.loop);
  const out: string[] = [];
  while (out.length < 3 && pool.length > 0) out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]!);
  return out;
}

/** Close the loop: store the recording, apply the picked mutation (optional) and start the next loop. */
export function nextLoop(w: World, mutationId?: string): void {
  if (w.status !== "loopEnd") throw new Error(`nextLoop in status ${w.status}`);
  if (mutationId !== undefined) {
    if (!w.offer.includes(mutationId)) throw new Error(`mutation ${mutationId} not offered`);
    const m = mutationById(mutationId)!;
    w.mods = m.apply(w.mods);
    w.mutations.push(m.id);
  }
  w.recordings.push(w.current);
  w.loop++;
  resetLoop(w);
}

/** After a room clear: move to the next room with a clean set of echoes. Mutations persist. */
export function nextRoom(w: World): void {
  if (w.status !== "roomClear") throw new Error(`nextRoom in status ${w.status}`);
  w.levelIndex++;
  w.level = w.levels[w.levelIndex]!;
  w.recordings = [];
  w.loop = 1;
  resetLoop(w);
}

/** Restart the current room from loop 1 (used after a run over, keeps mutations). */
export function retryRoom(w: World): void {
  w.recordings = [];
  w.loop = 1;
  resetLoop(w);
}

export function score(w: World): number {
  const roomScore = w.stats.loopsUsed.reduce((s, used, i) => s + 1000 * Math.max(1, (w.levels[i]?.maxLoops ?? used) - used + 1), 0);
  return roomScore + w.stats.kills * 25 - w.stats.echoesLost * 10;
}

export function fingerprint(w: World): string {
  const nums: number[] = [w.levelIndex, w.loop, w.tick, w.core.hp, w.bullets.length];
  for (const b of w.bodies) nums.push(b.x, b.y, b.hp, b.alive ? 1 : 0);
  for (const e of w.enemies) nums.push(e.x, e.y, e.hp, e.alive ? 1 : 0, e.spawned ? 1 : 0);
  return hashNumbers(nums);
}
