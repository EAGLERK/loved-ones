import type { CakeDesign, CakeShape, Topping } from './types';
import { FLAVOURS, SIZES } from './catalog';

/** All drawing happens in a 600×600 space; the canvas scales it to the screen. */
export const S = 600;
const C = 300;

export interface Progress {
  /** the newest sponge layer being set down on the stack */
  sponge: number;
  icing: number;
  border: number;
  toppings: number;
  strokes: number;
  message: number;
}
export const FULL: Progress = { sponge: 1, icing: 1, border: 1, toppings: 1, strokes: 1, message: 1 };
export const EMPTY: Progress = { sponge: 0, icing: 0, border: 0, toppings: 0, strokes: 0, message: 0 };

export type Tip = { x: number; y: number } | null;
type Pt = [number, number];

/* ---------- small helpers ---------- */

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexRgb(h: string): [number, number, number] {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
/** amt < 0 darkens towards black, amt > 0 lightens towards white. */
export function shade(h: string, amt: number) {
  const [r, g, b] = hexRgb(h);
  const t = amt < 0 ? 0 : 255;
  const k = Math.abs(amt);
  const m = (v: number) => Math.round(v + (t - v) * k);
  return `rgb(${m(r)},${m(g)},${m(b)})`;
}
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.pow(1 - t, 3));

/* ---------- shape geometry ---------- */

function resample(poly: Pt[], n: number): Pt[] {
  const segs: number[] = [];
  let total = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segs.push(l);
    total += l;
  }
  const out: Pt[] = [];
  let i = 0, acc = 0;
  for (let k = 0; k < n; k++) {
    const target = (k / n) * total;
    while (acc + segs[i] < target) { acc += segs[i]; i++; }
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const t = segs[i] ? (target - acc) / segs[i] : 0;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

const outlineCache = new Map<string, Pt[]>();
export function outline(shape: CakeShape, scale: number): Pt[] {
  const key = shape + scale;
  const hit = outlineCache.get(key);
  if (hit) return hit;
  let raw: Pt[] = [];
  if (shape === 'round') {
    const R = 228 * scale;
    for (let i = 0; i < 240; i++) {
      const a = (i / 240) * Math.PI * 2;
      raw.push([C + R * Math.cos(a), C + R * Math.sin(a)]);
    }
  } else if (shape === 'square') {
    const R = 206 * scale, n = 7;
    for (let i = 0; i < 400; i++) {
      const a = (i / 400) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      raw.push([C + R * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), C + R * Math.sign(s) * Math.pow(Math.abs(s), 2 / n)]);
    }
  } else {
    const pts: Pt[] = [];
    for (let i = 0; i < 400; i++) {
      const t = (i / 400) * Math.PI * 2;
      pts.push([16 * Math.pow(Math.sin(t), 3), -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]);
    }
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const k = (440 * scale) / Math.max(maxX - minX, maxY - minY);
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    raw = pts.map(([x, y]) => [C + (x - cx) * k, C + (y - cy) * k + 4]);
  }
  const res = resample(raw, 360);
  outlineCache.set(key, res);
  return res;
}

function inset(poly: Pt[], f: number): Pt[] {
  return poly.map(([x, y]) => [C + (x - C) * f, C + (y - C) * f]);
}
function pathOf(poly: Pt[]) {
  const p = new Path2D();
  poly.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.closePath();
  return p;
}
function inside(poly: Pt[], x: number, y: number) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
function maxRadius(poly: Pt[]) {
  return Math.max(...poly.map(([x, y]) => Math.hypot(x - C, y - C)));
}

/* ---------- message (rendered once, then piped on one letter at a time) ---------- */

/** one letter of the message: its slice of the line, from a to b (offsets from x0) */
interface MsgGlyph { a: number; b: number }
interface MsgLine { x0: number; w: number; y0: number; y1: number; tipY: Float32Array; glyphs: MsgGlyph[]; canvas: HTMLCanvasElement }
interface MsgLayer { canvas: HTMLCanvasElement; lines: MsgLine[]; box: { x0: number; x1: number; y0: number; y1: number } | null }
const msgCache = new Map<string, MsgLayer>();

function splitMessage(msg: string): string[] {
  const clean = msg.trim();
  if (!clean) return [];
  if (clean.includes('\n')) return clean.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 3);
  if (clean.length <= 14) return [clean];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > Math.max(12, Math.ceil(clean.length / 2) + 2) && cur) {
      lines.push(cur);
      cur = w;
    } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

function messageLayer(d: CakeDesign, dpr: number, maxW: number): MsgLayer {
  const key = [d.message, d.pipe, d.script, maxW, dpr, document.fonts?.status].join('|');
  const hit = msgCache.get(key);
  if (hit) return hit;
  if (msgCache.size > 30) msgCache.clear();

  const canvas = document.createElement('canvas');
  canvas.width = S * dpr;
  canvas.height = S * dpr;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.scale(dpr, dpr);
  const lines = splitMessage(d.message);
  const family = d.script === 'script' ? '"Dancing Script", cursive' : '"Fraunces", serif';
  const weight = d.script === 'script' ? 700 : 600;
  let size = d.script === 'script' ? 78 : 58;
  const fontOf = (s: number) => `${weight} ${s}px ${family}`;
  ctx.font = fontOf(size);
  while (size > 22 && lines.some((l) => ctx.measureText(l).width > maxW)) {
    size -= 2;
    ctx.font = fontOf(size);
  }
  const lh = size * (d.script === 'script' ? 1.05 : 1.15);
  const top = C - (lh * lines.length) / 2 + lh * 0.5;
  const out: MsgLine[] = [];
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const lw = Math.max(2, size * 0.07);

  // Light pass, then the base colour shifted down-right so a highlight stays on the upper-left rim.
  const paintLines = (g: CanvasRenderingContext2D, which: number[]) => {
    g.font = fontOf(size);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = lw;
    const pass = (fill: string, dx: number, dy: number) =>
      which.forEach((i) => {
        g.fillStyle = fill;
        g.strokeStyle = fill;
        g.fillText(lines[i], C + dx, top + i * lh + dy);
        g.strokeText(lines[i], C + dx, top + i * lh + dy);
      });
    pass(shade(d.pipe, 0.55), 0, 0);
    g.globalCompositeOperation = 'source-atop';
    pass(d.pipe, 1.6, 1.6);
    g.globalCompositeOperation = 'destination-over';
    pass('rgba(20,8,4,0.38)', 2.5, 4);
    g.globalCompositeOperation = 'source-over';
  };
  paintLines(ctx, lines.map((_, i) => i));
  // each line also gets a layer of its own, so piping one line never shows bits of the next
  const lineCanvas = (i: number) => {
    const c = document.createElement('canvas');
    c.width = S * dpr;
    c.height = S * dpr;
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    paintLines(g, [i]);
    return c;
  };

  // Work out where the nozzle sits for every column so it follows the letters.
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const W = canvas.width;
  let box: MsgLayer['box'] = null;
  lines.forEach((l, i) => {
    const y = top + i * lh;
    ctx.font = fontOf(size);
    const w = ctx.measureText(l).width + lw * 2;
    const x0 = C - w / 2;
    const y0 = y - lh / 2, y1 = y + lh / 2;
    const tipY = new Float32Array(Math.ceil(w) + 1);
    let last = y;
    for (let k = 0; k <= Math.ceil(w); k++) {
      const px = Math.round((x0 + k) * dpr);
      let found = -1;
      for (let py = Math.round(y0 * dpr); py < Math.round(y1 * dpr); py += 2) {
        if (px >= 0 && px < W && img[(py * W + px) * 4 + 3] > 140) { found = py / dpr; break; }
      }
      if (found >= 0) last = found + size * 0.08;
      tipY[k] = last;
    }
    // letter edges: the end of each prefix of the line; a space joins the letter after it
    const glyphs: MsgGlyph[] = [];
    const start = (w - ctx.measureText(l).width) / 2;
    let prev = 0;
    for (let c = 1; c <= l.length; c++) {
      if (l[c - 1] === ' ') continue;
      const end = c === l.length ? w : start + ctx.measureText(l.slice(0, c)).width;
      glyphs.push({ a: prev, b: end });
      prev = end;
    }
    out.push({ x0, w, y0, y1, tipY, glyphs, canvas: lineCanvas(i) });
    box = box
      ? { x0: Math.min(box.x0, x0), x1: Math.max(box.x1, x0 + w), y0: Math.min(box.y0, y0), y1: Math.max(box.y1, y1) }
      : { x0, x1: x0 + w, y0, y1 };
  });
  const layer = { canvas, lines: out, box };
  msgCache.set(key, layer);
  return layer;
}

/* ---------- decorations ---------- */

type Placed = { kind: Topping; x: number; y: number; r: number; rot: number; color: string };

function placeToppings(d: CakeDesign, poly: Pt[], box: MsgLayer['box']): Placed[] {
  if (!d.toppings.length) return [];
  const rand = rng(d.seed);
  const area = inset(poly, d.border === 'none' ? 0.9 : 0.82);
  const blocked = (x: number, y: number, pad: number) =>
    !!box && x > box.x0 - pad && x < box.x1 + pad && y > box.y0 - pad * 0.6 && y < box.y1 + pad * 0.6;
  const items: Placed[] = [];
  const counts: Record<Topping, number> = { sprinkles: 80, holly: 4, stars: 11, snowflakes: 8 };
  const minGap: Record<Topping, number> = { sprinkles: 9, holly: 78, stars: 34, snowflakes: 44 };
  const sprinkleColors = ['#fbf7ef', '#e2bb6c', '#3f7a50', '#c22d35', '#f2b8c0'];
  for (const kind of d.toppings) {
    let placed = 0, tries = 0;
    while (placed < counts[kind] && tries < 3000) {
      tries++;
      const x = 40 + rand() * 520, y = 40 + rand() * 520;
      if (!inside(area, x, y)) continue;
      if (blocked(x, y, kind === 'sprinkles' ? 8 : 26)) continue;
      const gap = minGap[kind];
      if (items.some((o) => Math.hypot(o.x - x, o.y - y) < (o.kind === kind ? gap : Math.max(gap, minGap[o.kind]) * 0.6))) continue;
      items.push({
        kind, x, y,
        r: kind === 'sprinkles' ? 4 : kind === 'holly' ? 26 : kind === 'stars' ? 8 + rand() * 6 : 11 + rand() * 6,
        rot: rand() * Math.PI * 2,
        color: sprinkleColors[Math.floor(rand() * sprinkleColors.length)],
      });
      placed++;
    }
  }
  // Interleave so a mix of toppings lands together during the animation.
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function drawStar(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}

function drawTopping(ctx: CanvasRenderingContext2D, t: Placed, k: number) {
  if (k <= 0) return;
  const s = k < 1 ? 0.6 + 0.4 * ease(k) + Math.sin(k * Math.PI) * 0.15 : 1;
  ctx.save();
  ctx.translate(t.x, t.y);
  ctx.rotate(t.rot);
  ctx.scale(s, s);
  ctx.globalAlpha = Math.min(1, k * 2);
  ctx.shadowColor = 'rgba(25,10,5,0.35)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 2;
  if (t.kind === 'sprinkles') {
    ctx.fillStyle = t.color;
    ctx.beginPath();
    ctx.roundRect(-5, -1.7, 10, 3.4, 1.7);
    ctx.fill();
  } else if (t.kind === 'stars') {
    const g = ctx.createLinearGradient(-t.r, -t.r, t.r, t.r);
    g.addColorStop(0, '#f6dc97');
    g.addColorStop(1, '#b8873a');
    ctx.fillStyle = g;
    drawStar(ctx, t.r);
    ctx.fill();
  } else if (t.kind === 'snowflakes') {
    ctx.strokeStyle = '#fbf7ef';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -t.r);
      ctx.moveTo(0, -t.r * 0.55);
      ctx.lineTo(-t.r * 0.25, -t.r * 0.78);
      ctx.moveTo(0, -t.r * 0.55);
      ctx.lineTo(t.r * 0.25, -t.r * 0.78);
      ctx.stroke();
    }
  } else {
    // holly: two leaves and three berries
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.rotate(dir * 0.55);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const L = t.r;
      for (let i = 0; i <= 4; i++) {
        const y = -(i / 4) * L;
        const w = Math.sin((i / 4) * Math.PI) * L * 0.34 + (i % 2 ? 3 : 0);
        ctx.lineTo(w, y);
      }
      for (let i = 4; i >= 0; i--) {
        const y = -(i / 4) * L;
        const w = Math.sin((i / 4) * Math.PI) * L * 0.34 + (i % 2 ? 3 : 0);
        ctx.lineTo(-w, y);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(0, -L, 0, 0);
      g.addColorStop(0, '#3f7a50');
      g.addColorStop(1, '#22452f');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(200,230,200,0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.lineTo(0, -L * 0.9);
      ctx.stroke();
      ctx.restore();
    }
    for (const [bx, by] of [[0, 4], [-7, 9], [7, 9]]) {
      ctx.beginPath();
      ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#c22d35';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx - 1.6, by - 1.8, 1.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fill();
    }
  }
  ctx.restore();
}

function pipedDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.beginPath();
  ctx.arc(x + 1.2, y + 2, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20,8,4,0.3)';
  ctx.fill();
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, shade(color, 0.6));
  g.addColorStop(0.55, color);
  g.addColorStop(1, shade(color, -0.12));
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
}

function pipedShell(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(-11, 0);
    ctx.bezierCurveTo(-8, -9, 6, -9, 9, 0);
    ctx.bezierCurveTo(6, 6, -6, 6, -11, 0);
    ctx.closePath();
  };
  ctx.translate(1, 2);
  shape();
  ctx.fillStyle = 'rgba(20,8,4,0.3)';
  ctx.fill();
  ctx.translate(-1, -2);
  const g = ctx.createLinearGradient(0, -8, 0, 6);
  g.addColorStop(0, shade(color, 0.5));
  g.addColorStop(1, shade(color, -0.1));
  shape();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = shade(color, -0.18);
  ctx.lineWidth = 0.8;
  for (const k of [-4, 0, 4]) {
    ctx.beginPath();
    ctx.moveTo(k, -4);
    ctx.lineTo(k * 0.4 + 7, 0);
    ctx.stroke();
  }
  ctx.restore();
}

function strokeLength(pts: number[]) {
  let L = 0;
  for (let i = 2; i < pts.length; i += 2) L += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  return L;
}

function drawStroke(ctx: CanvasRenderingContext2D, pts: number[], color: string, upto: number): Tip {
  if (pts.length < 2) return null;
  const path = new Path2D();
  path.moveTo(pts[0], pts[1]);
  let L = 0, tip: Tip = { x: pts[0], y: pts[1] };
  for (let i = 2; i < pts.length; i += 2) {
    const seg = Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    if (L + seg > upto) {
      const t = seg ? (upto - L) / seg : 0;
      const x = pts[i - 2] + (pts[i] - pts[i - 2]) * t, y = pts[i - 1] + (pts[i + 1] - pts[i - 1]) * t;
      path.lineTo(x, y);
      tip = { x, y };
      L = upto;
      break;
    }
    L += seg;
    path.lineTo(pts[i], pts[i + 1]);
    tip = { x: pts[i], y: pts[i + 1] };
  }
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (pts.length === 2) {
    pipedDot(ctx, pts[0], pts[1], 5, color);
    ctx.restore();
    return tip;
  }
  ctx.translate(1.5, 2.5);
  ctx.strokeStyle = 'rgba(20,8,4,0.32)';
  ctx.lineWidth = 9;
  ctx.stroke(path);
  ctx.translate(-1.5, -2.5);
  ctx.strokeStyle = shade(color, -0.08);
  ctx.lineWidth = 9;
  ctx.stroke(path);
  ctx.strokeStyle = color;
  ctx.lineWidth = 6.5;
  ctx.stroke(path);
  ctx.translate(-1.2, -1.4);
  ctx.strokeStyle = shade(color, 0.6);
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 2;
  ctx.stroke(path);
  ctx.restore();
  return tip;
}

/* ---------- main render ---------- */

/**
 * Draws the cake. `spin` turns it on the board like a turntable (radians): the top and its
 * decorations rotate, while the sides still hang straight down and the lamp stays put.
 */
export function renderCake(ctx: CanvasRenderingContext2D, d: CakeDesign, p: Progress, dpr: number, spin = 0, depth = 1): Tip {
  // depth squashes the drawn sides as the camera rises: 1 at the usual angle, near 0 straight overhead
  const f = depth;
  const scale = SIZES.find((s) => s.id === d.size)!.scale;
  const flav = FLAVOURS.find((f) => f.id === d.flavour)!;
  const poly = outline(d.shape, scale);
  const path = pathOf(poly);
  const R = maxRadius(poly);
  let tip: Tip = null;
  const n = layerCount(d);
  const iced = d.iced ?? true;
  const h = stackHeight(n);
  const v = cakeView(d, depth);

  const turn = (cy = C) => {
    if (!spin) return;
    ctx.translate(C, cy);
    ctx.rotate(spin);
    ctx.translate(-C, -cy);
  };

  ctx.clearRect(0, 0, S, S);
  // Drawing below is in cake space (top of the cake centred at C). The view shrinks it a
  // little and keeps the board fixed on the table, so the cake grows upward as layers go on.
  ctx.save();
  ctx.translate(v.ox, v.oy);
  ctx.scale(v.k, v.k);
  ctx.save();
  turn(C + h * f + 4);
  drawBoard(ctx, R, C + h * f + 4);
  ctx.restore();
  if (n === 0) {
    // an empty board: just a faint mark where the first layer will sit
    turn();
    ctx.setLineDash([10, 9]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,246,230,0.55)';
    ctx.stroke(path);
    ctx.restore();
    return null;
  }

  // contact shadow on the board, soft and offset away from the lamp
  ctx.save();
  ctx.translate(14 * f, h * f + 12 * f);
  turn();
  ctx.shadowColor = 'rgba(8,3,1,0.75)';
  ctx.shadowBlur = 40;
  ctx.fillStyle = 'rgba(8,3,1,0.5)';
  ctx.fill(path);
  ctx.restore();

  // side of the cake, drawn as a stack of offset tops so it reads as height.
  // Before icing you see each sponge layer with a line of filling between them.
  // icing floods the top only: the sides stay bare sponge with the filling showing,
  // apart from a thin lip where the flood runs over the top edge
  // each layer has its own sponge: k counts down from the top of the cake
  const layerFlav = (k: number) => {
    const fromTop = Math.min(n - 1, Math.floor(Math.max(0, k - 1) / LAYER_H));
    const id = d.layerFlavours?.[n - 1 - fromTop] ?? d.flavour;
    return FLAVOURS.find((x) => x.id === id) ?? flav;
  };
  const topFlav = layerFlav(0);
  const lip = iced && p.icing > 0.6;
  const sideRange = (from: number, to: number) => {
    for (let k = from; k >= to; k -= 2) {
      ctx.save();
      ctx.translate(0, k * f);
      turn();
      const seam = k % LAYER_H < 4 && k > 2 && k < n * LAYER_H;
      const side = layerFlav(k).crumb;
      ctx.fillStyle = lip && k <= 4 ? shade(d.icing, -0.08) : seam ? '#f1e3c8' : k > h * 0.55 ? shade(side, -0.12) : side;
      if (k === from) {
        ctx.shadowColor = 'rgba(30,14,6,0.45)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
      }
      ctx.fill(path);
      ctx.restore();
    }
  };
  const spongeTop = (dy: number) => {
    ctx.save();
    ctx.translate(0, dy * f);
    turn();
    ctx.fillStyle = topFlav.sponge;
    ctx.fill(path);
    const crumb = rng(d.seed + 7);
    ctx.clip(path);
    ctx.fillStyle = topFlav.crumb;
    for (let i = 0; i < 260; i++) {
      ctx.globalAlpha = 0.35 + crumb() * 0.4;
      ctx.fillRect(40 + crumb() * 520, 40 + crumb() * 520, 2 + crumb() * 3, 2 + crumb() * 3);
    }
    ctx.restore();
  };

  // the newest layer drops onto the stack; everything on top of the cake rides with it
  let drop = 0;
  if (p.sponge < 1) {
    const e = ease(p.sponge);
    drop = -(1 - e) * 150;
    if (n > 1) {
      sideRange(h, LAYER_H + 2);
      spongeTop(LAYER_H);
    }
    ctx.translate(0, drop);
    ctx.globalAlpha = Math.min(1, p.sponge * 2.2);
    sideRange(n > 1 ? LAYER_H : h, 0);
    tip = null;
  } else {
    sideRange(h, 0);
  }
  ctx.save();
  ctx.translate(0, Math.min(h, 14) * f);
  turn();
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fill(path);
  ctx.restore();
  spongeTop(0);
  p = iced ? p : { ...p, icing: 0 };
  // everything from here sits on the top and turns with it
  turn();

  // 1) pipe the cream rim, 2) flood inside it
  const rimP = Math.min(1, p.icing / 0.3);
  const fp = Math.max(0, Math.min(1, (p.icing - 0.3) / 0.7));
  if (fp > 0) {
    const e = ease(fp);
    ctx.save();
    ctx.clip(path);
    const r = e * R * 1.12;
    const wob = rng(d.seed + 3)() * 10;
    ctx.beginPath();
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const rr = r * (1 + (fp < 1 ? 0.035 * Math.sin(a * 7 + wob) + 0.02 * Math.sin(a * 13 + wob * 2) : 0));
      ctx.lineTo(C + rr * Math.cos(a), C + rr * Math.sin(a));
    }
    ctx.closePath();
    ctx.fillStyle = d.icing;
    ctx.fill();
    ctx.clip();
    // gloss from the lamp, upper left
    const gloss = ctx.createRadialGradient(C - R * 0.35, C - R * 0.45, 10, C - R * 0.2, C - R * 0.25, R * 1.1);
    gloss.addColorStop(0, 'rgba(255,255,255,0.24)');
    gloss.addColorStop(0.45, 'rgba(255,255,255,0.04)');
    gloss.addColorStop(1, 'rgba(0,0,0,0.2)');
    ctx.fillStyle = gloss;
    ctx.fillRect(0, 0, S, S);
    // wet-flood texture: soft dimples catching the light
    const tex = rng(d.seed + 11);
    for (let i = 0; i < 110; i++) {
      const x = C + (tex() - 0.5) * R * 2, y = C + (tex() - 0.5) * R * 2;
      const rr = 10 + tex() * 22;
      const g = ctx.createRadialGradient(x - rr * 0.3, y - rr * 0.3, 1, x, y, rr);
      g.addColorStop(0, tex() > 0.45 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    for (let i = 0; i < 9; i++) {
      const a = -2.4 + tex() * 1.2, rr = R * (0.35 + tex() * 0.5);
      ctx.beginPath();
      ctx.ellipse(C + rr * Math.cos(a), C + rr * Math.sin(a), 3 + tex() * 6, 1.2 + tex() * 1.5, a + 1.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fill();
    }
    ctx.restore();
    if (fp < 1) {
      const a = fp * Math.PI * 7;
      tip = { x: C + r * 0.9 * Math.cos(a), y: C + r * 0.9 * Math.sin(a) };
    }
  }
  if (p.icing > 0) {
    const rim = inset(poly, 0.985);
    const n = Math.max(2, Math.round(rim.length * rimP));
    const trace = (dx: number, dy: number) => {
      ctx.beginPath();
      for (let i = 0; i < n; i++) ctx.lineTo(rim[i][0] + dx, rim[i][1] + dy);
      if (rimP >= 1) ctx.closePath();
    };
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    trace(1.5, 3.5);
    ctx.strokeStyle = 'rgba(25,8,4,0.4)';
    ctx.lineWidth = 12;
    ctx.stroke();
    trace(0, 0);
    ctx.strokeStyle = '#e4d8c6';
    ctx.lineWidth = 10.5;
    ctx.stroke();
    trace(-1.3, -1.7);
    ctx.strokeStyle = '#fdf9f2';
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.restore();
    if (rimP < 1) tip = { x: rim[n - 1][0], y: rim[n - 1][1] };
  }

  // border
  if (d.border !== 'none' && p.border > 0) {
    const ring = inset(poly, (R - 15) / R);
    const per = ring.reduce((L, pt, i) => L + Math.hypot(pt[0] - ring[(i + 1) % ring.length][0], pt[1] - ring[(i + 1) % ring.length][1]), 0);
    const n = Math.round(per / (d.border === 'pearls' ? 20 : 17));
    const pts = resample(ring, n);
    const shown = Math.ceil(n * Math.min(1, p.border));
    for (let i = 0; i < shown; i++) {
      const [x, y] = pts[i];
      if (d.border === 'pearls') pipedDot(ctx, x, y, 6.5, d.pipe);
      else {
        const nx = pts[(i + 1) % n];
        pipedShell(ctx, x, y, Math.atan2(nx[1] - y, nx[0] - x), d.pipe);
      }
    }
    if (p.border < 1 && shown > 0) tip = { x: pts[shown - 1][0], y: pts[shown - 1][1] };
  }

  // message layer is needed for placing toppings around it
  const maxW = (d.shape === 'heart' ? 0.62 : 0.74) * R * 2 * (d.shape === 'square' ? 0.92 : 0.86);
  const msg = d.message.trim() ? messageLayer(d, dpr, maxW) : null;

  // toppings
  if (d.toppings.length && p.toppings > 0) {
    const items = placeToppings(d, poly, msg?.box ?? null);
    const span = items.length;
    items.forEach((t, i) => {
      const k = Math.min(1, Math.max(0, p.toppings * (span + 6) - i) / 6);
      drawTopping(ctx, t, p.toppings >= 1 ? 1 : k);
    });
  }

  // hand-piped strokes
  if (d.strokes.length && p.strokes > 0) {
    const lens = d.strokes.map((s) => strokeLength(s.pts));
    const total = lens.reduce((a, b) => a + b + 20, 0);
    let budget = p.strokes >= 1 ? Infinity : p.strokes * total;
    for (let i = 0; i < d.strokes.length && budget > 0; i++) {
      const t = drawStroke(ctx, d.strokes[i].pts, d.strokes[i].color, budget);
      budget -= lens[i] + 20;
      if (p.strokes < 1 && t) tip = t;
    }
  }

  // message
  if (msg && p.message > 0) {
    // each letter is piped on by itself: it swells into place, then the nozzle moves to the next
    const count = msg.lines.reduce((n, l) => n + l.glyphs.length, 0);
    const at = Math.min(1, p.message) * count;
    let n = 0;
    for (const l of msg.lines) {
      const slice = (a: number, b: number, k: number) => {
        const pad = (i: number) => (i === 0 ? 6 : 0);
        ctx.save();
        ctx.beginPath();
        ctx.rect(l.x0 + a - pad(a), 0, b - a + pad(a) + (b >= l.w ? 6 : 0), S);
        ctx.clip();
        if (k < 1) {
          // a fresh blob of icing: grows from the nozzle and settles
          const e = 1 - (1 - k) ** 3;
          const cx = l.x0 + (a + b) / 2, cy = (l.y0 + l.y1) / 2;
          ctx.globalAlpha = Math.min(1, k * 2.5);
          ctx.translate(cx, cy);
          ctx.scale(0.55 + 0.45 * e, 0.55 + 0.45 * e);
          ctx.translate(-cx, -cy);
        }
        ctx.drawImage(l.canvas, 0, 0, S, S);
        ctx.restore();
      };
      const done = Math.max(0, Math.min(l.glyphs.length, Math.floor(at - n)));
      if (done > 0) slice(0, l.glyphs[done - 1].b, 1);
      const g = l.glyphs[done];
      if (g && at - n > done) {
        const k = at - n - done;
        slice(g.a, g.b, k);
        if (p.message < 1) {
          const x = g.a + (g.b - g.a) * Math.min(1, k * 1.2);
          tip = { x: l.x0 + x, y: l.tipY[Math.min(l.tipY.length - 1, Math.floor(x))] };
        }
      }
      n += l.glyphs.length;
    }
    if (p.message < 1 && !tip && msg.lines.length) {
      const l = msg.lines[msg.lines.length - 1];
      tip = { x: l.x0 + l.w, y: l.tipY[l.tipY.length - 1] };
    }
  }

  ctx.restore();
  if (!tip) return null;
  const c = Math.cos(spin), sn = Math.sin(spin);
  const tx = C + (tip.x - C) * c - (tip.y - C) * sn, ty = C + (tip.x - C) * sn + (tip.y - C) * c;
  return { x: v.ox + v.k * tx, y: v.oy + v.k * (ty + drop) };
}

/* ---------- layers and the board ---------- */

const LAYER_H = 24;
/** Where the board sits on the canvas, and how much the whole scene is shrunk to fit tall stacks. */
const BOARD_SCREEN_Y = 362;
const VIEW_K = 0.8;

export function layerCount(d: CakeDesign) {
  return Math.max(0, Math.min(4, d.layers ?? 2));
}

function stackHeight(n: number) {
  return n ? n * LAYER_H + 8 : 0;
}

/** Maps cake space to the canvas: canvas = (ox + k·x, oy + k·y). */
/** Where the cake sits in the canvas: the board centre always lands on the same spot (the camera's pivot). */
export function cakeView(d: CakeDesign, depth = 1) {
  const h = stackHeight(layerCount(d)) * depth;
  const k = VIEW_K;
  return { k, ox: C * (1 - k), oy: BOARD_SCREEN_Y - k * (C + h + 4) };
}

function drawBoard(ctx: CanvasRenderingContext2D, R: number, cy: number) {
  const r = R + 24;
  ctx.save();
  ctx.shadowColor = 'rgba(8,3,1,0.6)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetX = 10;
  ctx.shadowOffsetY = 18;
  ctx.beginPath();
  ctx.arc(C, cy + 5, r, 0, Math.PI * 2);
  ctx.fillStyle = '#7d6431';
  ctx.fill();
  ctx.restore();
  // foil top, brighter toward the lamp
  const g = ctx.createLinearGradient(C - r, cy - r, C + r, cy + r);
  g.addColorStop(0, '#f2dc9e');
  g.addColorStop(0.45, '#cfae63');
  g.addColorStop(1, '#8f7136');
  ctx.beginPath();
  ctx.arc(C, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  // scalloped foil edge
  ctx.save();
  ctx.strokeStyle = 'rgba(255,248,225,0.35)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(C + (r - 10) * Math.cos(a), cy + (r - 10) * Math.sin(a));
    ctx.lineTo(C + r * Math.cos(a), cy + r * Math.sin(a));
    ctx.stroke();
  }
  ctx.restore();
}

/** Simplify a freehand stroke so gift links stay short. */
export function simplify(pts: number[], minDist = 4): number[] {
  if (pts.length <= 4) return pts.map(Math.round);
  const out = [Math.round(pts[0]), Math.round(pts[1])];
  for (let i = 2; i < pts.length; i += 2) {
    const lx = out[out.length - 2], ly = out[out.length - 1];
    if (Math.hypot(pts[i] - lx, pts[i + 1] - ly) >= minDist || i === pts.length - 2) out.push(Math.round(pts[i]), Math.round(pts[i + 1]));
  }
  return out;
}

export function isOnCake(d: CakeDesign, x: number, y: number) {
  const scale = SIZES.find((s) => s.id === d.size)!.scale;
  return inside(outline(d.shape, scale), x, y);
}
