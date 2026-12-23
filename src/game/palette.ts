/**
 * One rule for the whole game: amber = you, now. Blue family = you, before. Magenta = hostile. Violet = doors.
 * Amber against blue is the pair that stays apart for every common colour-vision deficiency, and nothing relies
 * on hue alone: echoes also carry a number and a hologram look, hostiles are spiky, door plates are square.
 */
export const C = {
  bg: 0x04050c,
  you: 0xffa62e,
  youHot: 0xffe2b0,
  /** Light cast by you: yellower than the body, because dim amber light reads as red. */
  youLight: 0xffc163,
  hostile: 0xff2f7d,
  door: 0xb18bff,
  shield: 0x54c8ff,
  core: 0xfff1cf,
} as const;

export const ECHO_COLORS = [0x4fc3ff, 0x7ff0d8, 0x7f9bff, 0xc9b8ff, 0xb5f1ff, 0x5fe0e6] as const;
export const echoColor = (echo: number): number => ECHO_COLORS[echo % ECHO_COLORS.length]!;
export const css = (hex: number, a = 1): string => `rgba(${hex >> 16},${(hex >> 8) & 255},${hex & 255},${a})`;

/** Accent of the floor grid and walls, one per room. */
const ACCENTS: Record<string, number> = {
  "first-echo": 0x3f6fff,
  "held-door": 0x6a5cff,
  crossfire: 0x2f8fd0,
  relay: 0x3f59e0,
  warden: 0x8a3fd8,
};
export const accentFor = (levelId: string): number => ACCENTS[levelId] ?? 0x3f6fff;
