/**
 * Hand-drawn single-stroke alphabet, so headings look identical on every machine without shipping a font.
 * Each glyph is [advance width, SVG path] on a 10-unit cap height, y down.
 */
const O = "M3.5 0A3.5 3.5 0 0 1 7 3.5V6.5A3.5 3.5 0 0 1 0 6.5V3.5A3.5 3.5 0 0 1 3.5 0Z";
export const GLYPHS: Record<string, readonly [number, string]> = {
  A: [7, "M0 10V3.5A3.5 3.5 0 0 1 7 3.5V10M0 6.2H7"],
  B: [6.8, "M0 0H4.2A2.4 2.4 0 0 1 4.2 4.8H0M4.2 4.8A2.6 2.6 0 0 1 4.2 10H0V0"],
  C: [7, "M7 3.1A3.5 3.5 0 0 0 0 3.5V6.5A3.5 3.5 0 0 0 7 6.9"],
  D: [7, "M0 0H3.5A3.5 3.5 0 0 1 7 3.5V6.5A3.5 3.5 0 0 1 3.5 10H0Z"],
  E: [6, "M6 0H0V10H6M0 5H5"],
  F: [6, "M6 0H0V10M0 5H5"],
  G: [7, "M7 3.1A3.5 3.5 0 0 0 0 3.5V6.5A3.5 3.5 0 0 0 7 6.5V5.4H4.2"],
  H: [7, "M0 0V10M7 0V10M0 5H7"],
  I: [0.2, "M.1 0V10"],
  J: [5.6, "M5.6 0V7A2.8 3 0 0 1 0 7"],
  K: [6.8, "M0 0V10M6.4 0L0 5.8M2.3 3.8L6.8 10"],
  L: [5.6, "M0 0V10H5.6"],
  M: [8.4, "M0 10V0L4.2 5.4L8.4 0V10"],
  N: [7, "M0 10V0L7 10V0"],
  O: [7, O],
  P: [7, "M0 10V0H4A3 3 0 0 1 4 6H0"],
  Q: [7.4, `${O}M4.6 7.2L7.4 10.2`],
  R: [7, "M0 10V0H4A3 3 0 0 1 4 6H0M3.6 6L7 10"],
  S: [6.9, "M6.7 2.3C6.3 .8 5.1 0 3.5 0C1.6 0 .3 1 .3 2.5C.3 5.6 6.9 4.3 6.9 7.4C6.9 9 5.5 10 3.5 10C1.7 10 .4 9.1 0 7.6"],
  T: [7, "M0 0H7M3.5 0V10"],
  U: [7, "M0 0V6.5A3.5 3.5 0 0 0 7 6.5V0"],
  V: [7, "M0 0L3.5 10L7 0"],
  W: [10, "M0 0L2.5 10L5 2.5L7.5 10L10 0"],
  X: [7, "M0 0L7 10M7 0L0 10"],
  Y: [7, "M0 0L3.5 5L7 0M3.5 5V10"],
  Z: [6.8, "M0 0H6.8L0 10H6.8"],
  "0": [6.6, "M3.3 0A3.3 3.3 0 0 1 6.6 3.3V6.7A3.3 3.3 0 0 1 0 6.7V3.3A3.3 3.3 0 0 1 3.3 0Z"],
  "1": [2.6, "M0 2.2L2.6 0V10"],
  "2": [6.4, "M0 3A3.2 3 0 0 1 6.4 3C6.4 5.5 0 7.6 0 10H6.4"],
  "3": [6.6, "M.3 1.8C1 .6 2 0 3.3 0C5.2 0 6.3 1 6.3 2.4C6.3 3.9 5.2 4.8 3.4 4.8H2.4M3.4 4.8C5.4 4.8 6.6 5.8 6.6 7.4C6.6 9 5.3 10 3.3 10C1.8 10 .6 9.4 0 8.1"],
  "4": [6.8, "M5 10V0L0 7H6.8"],
  "5": [6.6, "M6 0H.8L.4 4.4C1.2 3.8 2.2 3.5 3.2 3.5C5.2 3.5 6.6 4.8 6.6 6.7C6.6 8.7 5.2 10 3.2 10C1.7 10 .6 9.3 0 8.2"],
  "6": [6.6, "M5.8 1C5.1 .3 4.3 0 3.4 0C1.3 0 0 2 0 5.6V6.7A3.3 3.3 0 0 0 6.6 6.7A3.3 3.1 0 0 0 0 6.7"],
  "7": [6.4, "M0 0H6.4L2 10"],
  "8": [6.6, "M3.3 4.7A2.7 2.35 0 1 1 3.31 4.7M3.3 4.7A3.3 2.65 0 1 0 3.31 4.7"],
  "9": [6.6, "M.8 9C1.5 9.7 2.3 10 3.2 10C5.3 10 6.6 8 6.6 4.4V3.3A3.3 3.3 0 0 0 0 3.3A3.3 3.1 0 0 0 6.6 3.3"],
  "/": [4.4, "M0 10L4.4 0"],
  "-": [3.6, "M0 5H3.6"],
  "+": [5, "M0 5H5M2.5 2.5V7.5"],
  ".": [0.2, "M.1 9.9V10"],
  ",": [1, "M1 9.4L0 11.6"],
  ":": [0.2, "M.1 3V3.1M.1 8V8.1"],
  "'": [0.2, "M.1 0V2.2"],
  "!": [0.2, "M.1 0V6.6M.1 9.9V10"],
  "?": [6, "M0 2.6C.3 .9 1.4 0 3 0C4.8 0 6 1.1 6 2.7C6 4.9 3 4.7 3 7M3 9.9V10"],
};
const SPACE = 4.4;

export interface Run { width: number; parts: Array<{ x: number; d: string }> }

/** Lay a string out on one line. Unknown characters become spaces, so copy can never crash the UI. */
export function layout(text: string, tracking = 3): Run {
  let x = 0;
  const parts: Run["parts"] = [];
  for (const ch of text.toUpperCase()) {
    const g = GLYPHS[ch];
    if (!g) { x += SPACE; continue; }
    parts.push({ x, d: g[1] });
    x += g[0] + tracking;
  }
  return { width: Math.max(0, parts.length && GLYPHS[text.toUpperCase().at(-1)!] ? x - tracking : x), parts };
}

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const n = (v: number): string => String(Math.round(v * 100) / 100);

export function svgText(text: string, opts: { cls?: string; weight?: number; tracking?: number } = {}): string {
  const w = opts.weight ?? 1.1, pad = w;
  const run = layout(text, opts.tracking ?? 3);
  const body = run.parts.map((p) => `<path d="${p.d}" transform="translate(${n(p.x)} 0)"/>`).join("");
  return `<svg class="gl ${opts.cls ?? ""}" role="img" aria-label="${esc(text)}" viewBox="${n(-pad)} ${n(-pad)} ${n(run.width + pad * 2)} ${n(10 + pad * 2)}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

/** The logotype: every O is a loop, and the last two are chained: one is you, one is who you were. */
export function logoSvg(): string {
  const ring = (cx: number, cls: string, r = 5) => `<circle class="${cls}" cx="${n(cx)}" cy="5" r="${r}"/>`;
  const at = (x: number, ch: string) => `<path d="${GLYPHS[ch]![1]}" transform="translate(${n(x)} 0)"/>`;
  const letters = `${at(0, "E")}${at(10, "C")}${at(21, "H")}${ring(37, "")}${at(51, "L")}${at(81.5, "P")}`;
  const ghosts = [3, 2, 1].map((k) => `<g class="ghost g${k}" transform="translate(${-k * 1.5} ${k * 0.55})">${letters}${ring(65, "")}${ring(72.5, "")}</g>`).join("");
  return `<svg class="logo" role="img" aria-label="Echo Loop" viewBox="-7 -3.5 99 18" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
    ${ghosts}<g class="face">${letters}</g>${ring(65, "past")}${ring(72.5, "now")}<path class="past" d="M68.75 1.69A5 5 0 0 1 70 5"/></svg>`;
}

const icon = (body: string, box = 24): string => `<svg class="ic" viewBox="0 0 ${box} ${box}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const ICONS = {
  loop: icon('<path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 3v4.5h-4.5"/>'),
  mouse: icon('<rect x="6" y="2.5" width="12" height="19" rx="6"/><path d="M12 2.5V10H6" fill="currentColor"/>'),
  sound: icon('<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>'),
  mute: icon('<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
  fx: icon('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18"/>'),
  full: icon('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>'),
};
export const key = (label: string, cls = ""): string => `<kbd class="${cls}">${label}</kbd>`;
