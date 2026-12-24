import type { World } from "../core/types.ts";
import { GLYPHS } from "./glyphs.ts";
import type { LoopRecord, Recorder } from "./history.ts";
import { C, css, echoColor } from "./palette.ts";
import { ui } from "./ui.ts";

const ROW = 9, GAP = 4, LEFT = 22;
export const tapeHeight = (rows: number): number => rows * (ROW + GAP) - GAP + 8;

function numeral(g: CanvasRenderingContext2D, n: number, x: number, y: number, color: string): void {
  const [w, d] = GLYPHS[String(n)]!;
  g.save();
  g.translate(x - w * 0.42, y); g.scale(0.76, 0.76);
  g.strokeStyle = color; g.lineWidth = 1.7; g.lineCap = g.lineJoin = "round";
  g.stroke(new Path2D(d));
  g.restore();
}

/**
 * The loop tape: one track per loop you are allowed. Blue tracks are your past selves (bright where they hold a
 * plate, notched where they fire, cut where they fall), amber is the take being recorded, empty tracks are loops left.
 */
export function drawTape(cv: HTMLCanvasElement, w: World, rec: Recorder, live: boolean): void {
  const width = cv.clientWidth, rows = w.level.maxLoops, height = tapeHeight(rows), dpr = Math.min(3, window.devicePixelRatio * ui.scale);
  if (width === 0) return;
  if (cv.width !== Math.round(width * dpr) || cv.height !== Math.round(height * dpr)) { cv.width = Math.round(width * dpr); cv.height = Math.round(height * dpr); cv.style.height = `${height}px`; }
  const g = cv.getContext("2d")!, span = width - LEFT - 4, X = (t: number) => LEFT + (Math.min(t, w.loopTicks) / w.loopTicks) * span;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, width, height);

  const track = (r: LoopRecord, y: number, color: number, upto: number, dead: boolean) => {
    const end = Math.min(r.ticks, upto);
    g.fillStyle = css(color, dead ? 0.12 : 0.3);
    g.fillRect(LEFT, y, X(end) - LEFT, ROW);
    g.fillStyle = css(color, dead ? 0.35 : 1);
    for (const h of r.holds) if (h.from < end && h.to - h.from > 4) g.fillRect(X(h.from), y, X(Math.min(h.to, end)) - X(h.from), ROW);
    g.fillStyle = "rgba(255,255,255,.75)";
    for (const f of r.fire) if (f.from < end) g.fillRect(X(f.from), y + ROW - 3, Math.max(1, X(Math.min(f.to, end)) - X(f.from)), 2);
    if (r.died >= 0 && r.died <= upto) { g.strokeStyle = css(C.hostile); g.lineWidth = 2; const x = X(r.died); g.beginPath(); g.moveTo(x - 4, y + 1); g.lineTo(x + 4, y + ROW - 1); g.moveTo(x + 4, y + 1); g.lineTo(x - 4, y + ROW - 1); g.stroke(); }
  };
  for (let i = 0; i < rows; i++) {
    const y = 4 + i * (ROW + GAP), past = rec.loops[i], now = i === rec.loops.length;
    g.fillStyle = "rgba(140,170,255,.09)";
    g.fillRect(LEFT, y, span, ROW);
    if (past) { const b = w.bodies.find((o) => o.echo === i); track(past, y, echoColor(i), Infinity, b ? !b.alive : false); }
    else if (now) track(rec.current, y, C.you, live ? Infinity : w.tick, false);
    numeral(g, i + 1, 8, y + 0.7, past ? css(echoColor(i)) : now ? css(C.you) : "rgba(150,170,230,.35)");
  }
  const x = X(w.tick);
  g.fillStyle = "#fff";
  g.fillRect(x - 1, 0, 2, height);
  g.beginPath(); g.moveTo(x - 5, 0); g.lineTo(x + 5, 0); g.lineTo(x, 6); g.fill();
}

export interface Journey { w: number; h: number; core: { x: number; y: number }; plates: Array<{ x: number; y: number }>; loops: LoopRecord[] }

/** The ending: every step of every self in the attempts that cleared the rooms, drawn as one picture nobody else will ever have. */
export function drawJourney(cv: HTMLCanvasElement, rooms: readonly Journey[], progress: number): void {
  const g = cv.getContext("2d")!, W = cv.width, H = cv.height, n = Math.max(1, rooms.length), cell = W / n;
  g.clearRect(0, 0, W, H);
  g.lineCap = g.lineJoin = "round";
  g.globalCompositeOperation = "lighter";
  rooms.forEach((r, i) => {
    const k = Math.min((cell * 0.9) / r.w, (H * 0.92) / r.h), cx = cell * (i + 0.5), cy = H / 2, X = (x: number) => cx + x * k, Y = (y: number) => cy - y * k;
    g.strokeStyle = "rgba(120,150,255,.22)"; g.lineWidth = 1.5;
    g.strokeRect(X(-r.w / 2), Y(r.h / 2), r.w * k, r.h * k);
    g.strokeStyle = "rgba(120,190,255,.35)";
    for (const p of r.plates) { g.beginPath(); g.arc(X(p.x), Y(p.y), 1.6 * k, 0, 7); g.stroke(); }
    const f = Math.max(0, Math.min(1, progress * (n + 1.5) - i));
    r.loops.forEach((l, j) => {
      const color = j === r.loops.length - 1 ? C.you : echoColor(j), upto = Math.floor((l.path.length / 2) * f);
      for (const [lw, a] of [[7, 0.12], [2.2, 0.95]] as const) {
        g.strokeStyle = css(color, a); g.lineWidth = lw; g.beginPath();
        for (let t = 0; t < upto; t += 3) g.lineTo(X(l.path[t * 2]!), Y(l.path[t * 2 + 1]!));
        g.stroke();
      }
    });
    const s = f >= 1 ? 1 : 0.25, glow = g.createRadialGradient(X(r.core.x), Y(r.core.y), 0, X(r.core.x), Y(r.core.y), 26);
    glow.addColorStop(0, `rgba(255,226,170,${0.95 * s})`); glow.addColorStop(1, "rgba(255,170,60,0)");
    g.fillStyle = glow; g.fillRect(X(r.core.x) - 26, Y(r.core.y) - 26, 52, 52);
  });
  g.globalCompositeOperation = "source-over";
}
