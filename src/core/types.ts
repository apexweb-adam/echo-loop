export interface Rect {
  x: number; // centre
  y: number;
  w: number; // full width
  h: number;
}

export interface PlateDef {
  x: number;
  y: number;
  r: number;
  /** Part of the core shield (default true). Door-only plates set this to false. */
  shield?: boolean;
}

export interface DoorDef extends Rect {
  /** Index of the plate that holds this door open while pressed. */
  plate: number;
}

export type EnemyKind = "drone" | "sentinel";

export interface EnemySpawn {
  kind: EnemyKind;
  x: number;
  y: number;
  /** Tick within the loop at which the enemy appears (0 = at loop start). */
  at: number;
}

export interface CoreDef {
  x: number;
  y: number;
  r: number;
  hp: number;
  /** If set, the core fires a radial burst of `burstCount` bullets every `burstEvery` ticks. */
  burstEvery?: number;
  burstCount?: number;
}

export interface LevelDef {
  id: string;
  name: string;
  hint: string;
  w: number;
  h: number;
  spawn: { x: number; y: number };
  loopSeconds: number;
  maxLoops: number;
  walls: Rect[];
  doors: DoorDef[];
  plates: PlateDef[];
  enemies: EnemySpawn[];
  core: CoreDef;
}

export interface Mods {
  echoHp: number; // extra hit points for echoes
  fireRateMul: number; // < 1 = faster
  pierce: number; // extra enemies an ally bullet passes through
  loopBonusTicks: number;
  volatileEchoes: boolean; // echoes burst on death, damaging nearby enemies
  dashCdMul: number;
  echoDamageMul: number;
  plateRadiusMul: number;
}

export const BASE_MODS: Mods = {
  echoHp: 0,
  fireRateMul: 1,
  pierce: 0,
  loopBonusTicks: 0,
  volatileEchoes: false,
  dashCdMul: 1,
  echoDamageMul: 1,
  plateRadiusMul: 1,
};

export interface Body {
  id: number;
  /** -1 = the live player, 0.. = echo of loop N (0-based). */
  echo: number;
  x: number;
  y: number;
  r: number;
  hp: number;
  alive: boolean;
  fireCd: number;
  dashCd: number;
  dashTicks: number;
  invuln: number;
  aim: number;
  diedAt: number;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  spawned: boolean;
  at: number;
  cd: number;
}

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ttl: number;
  ally: boolean;
  dmg: number;
  pierce: number;
  hit: number[]; // enemy ids already hit (for pierce)
  /** Who fired: -1 = the live player, 0.. = that echo, undefined = hostile. Presentation only. */
  by?: number;
}

export type Status = "playing" | "loopEnd" | "roomClear" | "runOver" | "victory";

export type GameEvent =
  | { t: "shot"; ally: boolean; x: number; y: number; by?: number }
  | { t: "hit"; target: "enemy" | "body" | "core"; x: number; y: number }
  | { t: "kill"; kind: EnemyKind; x: number; y: number }
  | { t: "bodyDown"; echo: number; x: number; y: number }
  | { t: "echoBurst"; x: number; y: number }
  | { t: "plate"; index: number; pressed: boolean }
  | { t: "shield"; up: boolean }
  | { t: "loopEnd"; reason: "time" | "death" }
  | { t: "roomClear"; loops: number }
  | { t: "runOver" }
  | { t: "victory" };

export interface World {
  levels: LevelDef[];
  levelIndex: number;
  level: LevelDef;
  seed: number;
  tick: number; // tick within the current loop
  loop: number; // 1-based loop number within the room
  loopTicks: number;
  mods: Mods;
  mutations: string[]; // ids chosen this run
  bodies: Body[];
  enemies: Enemy[];
  bullets: Bullet[];
  plates: boolean[];
  core: { hp: number; maxHp: number; vulnerable: boolean; burstCd: number };
  recordings: number[][]; // packed inputs of previous loops in this room
  current: number[]; // packed inputs of the live loop so far
  status: Status;
  events: GameEvent[];
  stats: { kills: number; loopsUsed: number[]; totalTicks: number; echoesLost: number };
  offer: string[]; // mutation ids offered at loopEnd
}
