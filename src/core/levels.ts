import type { LevelDef, Rect, DoorDef } from "./types.ts";

/** A vertical wall at x spanning the arena height h, with a door gap of size gap at y = gapY. */
function wallWithDoor(x: number, h: number, gapY: number, gap: number, plate: number): { walls: Rect[]; door: DoorDef } {
  const top = h / 2;
  const upperLen = top - (gapY + gap / 2);
  const lowerLen = gapY - gap / 2 + top;
  return {
    walls: [
      { x, y: gapY + gap / 2 + upperLen / 2, w: 1, h: upperLen },
      { x, y: -top + lowerLen / 2, w: 1, h: lowerLen },
    ],
    door: { x, y: gapY, w: 1, h: gap, plate },
  };
}

const l2 = wallWithDoor(6, 20, 0, 4, 0);
const l4a = wallWithDoor(-6, 22, 0, 4, 0);
const l4b = wallWithDoor(6, 22, 0, 4, 1);

export const LEVELS: LevelDef[] = [
  {
    id: "first-echo",
    name: "First Echo",
    hint: "The core is shielded unless the plate is held. Hold it this loop. Next loop, your echo will hold it for you.",
    w: 32,
    h: 18,
    spawn: { x: 0, y: 0 },
    loopSeconds: 14,
    maxLoops: 3,
    walls: [],
    doors: [],
    // Against the wall on purpose: a first-time player who just holds A still ends up standing on it.
    plates: [{ x: -14.4, y: 0, r: 1.6 }],
    enemies: [],
    core: { x: 13, y: 0, r: 1.2, hp: 12 },
  },
  {
    id: "held-door",
    name: "Held Door",
    hint: "The north plate opens the door. The south plate drops the shield. You only have two hands, but you have more loops.",
    w: 32,
    h: 20,
    spawn: { x: -4, y: 0 },
    loopSeconds: 16,
    maxLoops: 4,
    walls: l2.walls,
    doors: [l2.door],
    plates: [
      { x: -12, y: 7, r: 1.6, shield: false },
      { x: -12, y: -7, r: 1.6 },
    ],
    enemies: [{ kind: "sentinel", x: 0, y: 8, at: 0 }],
    core: { x: 12, y: 0, r: 1.2, hp: 16 },
  },
  {
    id: "crossfire",
    name: "Crossfire",
    hint: "Drones hunt whoever is closest, including your echoes. Protect the past to win the present.",
    w: 34,
    h: 22,
    spawn: { x: -2, y: 0 },
    loopSeconds: 18,
    maxLoops: 5,
    walls: [
      { x: 4, y: 6, w: 1, h: 5 },
      { x: 4, y: -6, w: 1, h: 5 },
    ],
    doors: [],
    plates: [
      { x: -14, y: 8, r: 1.6 },
      { x: -14, y: -8, r: 1.6 },
    ],
    enemies: [
      { kind: "sentinel", x: 8, y: 7, at: 0 },
      { kind: "sentinel", x: 8, y: -7, at: 0 },
      { kind: "drone", x: 15, y: 9, at: 120 },
      { kind: "drone", x: 15, y: -9, at: 240 },
      { kind: "drone", x: 0, y: 10, at: 420 },
      { kind: "drone", x: 0, y: -10, at: 420 },
    ],
    core: { x: 14, y: 0, r: 1.2, hp: 20 },
  },
  {
    id: "relay",
    name: "Relay",
    hint: "Each plate opens the next door. Build the chain one loop at a time.",
    w: 36,
    h: 22,
    spawn: { x: -14, y: -6 },
    loopSeconds: 20,
    maxLoops: 5,
    walls: [...l4a.walls, ...l4b.walls],
    doors: [l4a.door, l4b.door],
    plates: [
      { x: -15, y: 6, r: 1.6, shield: false },
      { x: 0, y: 8, r: 1.6, shield: false },
      { x: 0, y: -8, r: 1.6 },
    ],
    enemies: [
      { kind: "sentinel", x: 13, y: 8, at: 0 },
      { kind: "sentinel", x: 13, y: -8, at: 0 },
      { kind: "drone", x: 2, y: 0, at: 300 },
      { kind: "drone", x: 16, y: 0, at: 600 },
    ],
    core: { x: 15, y: 0, r: 1.2, hp: 20 },
  },
  {
    id: "warden",
    name: "The Warden",
    hint: "The core fights back. Three plates, waves of drones, and every echo you have.",
    w: 36,
    h: 24,
    spawn: { x: -6, y: 0 },
    loopSeconds: 22,
    maxLoops: 6,
    walls: [
      { x: 2, y: 5, w: 1, h: 4 },
      { x: 2, y: -5, w: 1, h: 4 },
    ],
    doors: [],
    plates: [
      { x: -14, y: 9, r: 1.6 },
      { x: -14, y: -9, r: 1.6 },
      { x: 0, y: 10, r: 1.6 },
    ],
    enemies: [
      { kind: "drone", x: 16, y: 10, at: 200 },
      { kind: "drone", x: 16, y: -10, at: 200 },
      { kind: "drone", x: 16, y: 10, at: 500 },
      { kind: "drone", x: 16, y: -10, at: 500 },
      { kind: "drone", x: 16, y: 0, at: 800 },
      { kind: "sentinel", x: 10, y: 9, at: 0 },
      { kind: "sentinel", x: 10, y: -9, at: 0 },
    ],
    core: { x: 12, y: 0, r: 1.8, hp: 40, burstEvery: 75, burstCount: 12 },
  },
];
