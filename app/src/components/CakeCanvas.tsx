import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CakeDesign, Stroke } from '../lib/types';
import { FULL, EMPTY, cakeView, layerCount, renderCake, S, simplify, type Progress, type Tip } from '../lib/cakeRender';
import { reducedMotion } from '../lib/router';

type Layer = keyof Progress;
const ORDER: Layer[] = ['sponge', 'icing', 'border', 'toppings', 'strokes', 'message'];
const DURATION: Record<Layer, number> = { sponge: 850, icing: 2700, border: 1300, toppings: 900, strokes: 1800, message: 2000 };

interface Props {
  design: CakeDesign;
  /** Change this to replay the listed layers. */
  replayKey?: string | number;
  replay?: Layer[] | 'all';
  drawing?: boolean;
  drawColor?: string;
  onStroke?: (s: Stroke) => void;
  onDone?: () => void;
  /** Ease the cake back into perspective once the piping finishes. */
  settle?: boolean;
  label: string;
  /** Turntable angle in radians. */
  spin?: number;
  /** Camera tilt in degrees; sides are drawn shorter as it nears overhead. */
  tilt?: number;
}

export default function CakeCanvas({ design, replayKey, replay, drawing, drawColor, onStroke, onDone, settle, label, spin = 0, tilt = 27 }: Props) {
  const depthRef = useRef(1);
  depthRef.current = Math.min(2.4, Math.max(0.12, Math.tan((tilt * Math.PI) / 180) / Math.tan((27 * Math.PI) / 180)));
  const spinRef = useRef(spin);
  spinRef.current = spin;
  const [settled, setSettled] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const progress = useRef<Progress>(replay === 'all' ? { ...EMPTY } : { ...FULL });
  const live = useRef<Stroke | null>(null);
  const designRef = useRef(design);
  designRef.current = design;
  const [tip, setTip] = useState<Tip>(null);
  const [fontsReady, setFontsReady] = useState(false);
  const k = useRef(1);

  const paint = () => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.setTransform(k.current, 0, 0, k.current, 0, 0);
    const d = live.current ? { ...designRef.current, strokes: [...designRef.current.strokes, live.current] } : designRef.current;
    return renderCake(ctx, d, progress.current, k.current, spinRef.current, depthRef.current);
  };

  // size the backing store to the element so it stays sharp on phones
  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const px = Math.max(1, Math.round(w * dpr));
      const c = canvas.current!;
      if (c.width !== px) {
        c.width = px;
        c.height = px;
        k.current = px / S;
        paint();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let alive = true;
    const fonts = document.fonts;
    if (!fonts) return setFontsReady(true);
    Promise.all([fonts.load('700 60px "Dancing Script"'), fonts.load('600 50px "Fraunces"')])
      .catch(() => null)
      .then(() => alive && setFontsReady(true));
    return () => {
      alive = false;
    };
  }, []);

  // redraw on any design change or turn of the turntable
  useEffect(() => {
    paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design, fontsReady, spin, tilt]);

  // replay animation
  useEffect(() => {
    if (replayKey === undefined || !replay || !fontsReady) return;
    const layers = (replay === 'all' ? ORDER : replay).filter((l) => {
      if (l === 'sponge') return layerCount(design) > 0;
      if (l === 'icing') return layerCount(design) > 0 && (design.iced ?? true);
      if (l === 'border') return design.border !== 'none';
      if (l === 'toppings') return design.toppings.length > 0;
      if (l === 'strokes') return design.strokes.length > 0;
      if (l === 'message') return design.message.trim().length > 0;
      return true;
    });
    setSettled(false);
    if (reducedMotion() || !layers.length) {
      progress.current = { ...FULL };
      paint();
      setTip(null);
      setSettled(true);
      onDone?.();
      return;
    }
    const p: Progress = { ...FULL };
    layers.forEach((l) => (p[l] = 0));
    progress.current = p;
    let i = 0, start = performance.now(), raf = 0;
    const tick = (now: number) => {
      const layer = layers[i];
      // a quarter second per letter, so long messages are not rushed
      const letters = design.message.replace(/\s/g, '').length;
      const ms = layer === 'message' ? Math.min(6000, Math.max(1200, letters * 240)) : DURATION[layer];
      const t = Math.min(1, (now - start) / ms);
      progress.current = { ...progress.current, [layer]: t };
      const tp = paint();
      setTip(tp ?? null);
      if (t >= 1) {
        i++;
        start = now + 120;
        if (i >= layers.length) {
          setTip(null);
          setSettled(true);
          onDone?.();
          return;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayKey, fontsReady]);

  // freehand piping
  const toCake = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    // the canvas shows the cake slightly shrunk and raised by its layers; map back to cake space
    const v = cakeView(designRef.current, depthRef.current);
    const x = ((e.clientX - r.left) / r.width) * S, y = ((e.clientY - r.top) / r.height) * S;
    const cx = (x - v.ox) / v.k - S / 2, cy = (y - v.oy) / v.k - S / 2;
    // undo the turntable so strokes land where the finger is on the turned cake
    const c = Math.cos(-spinRef.current), sn = Math.sin(-spinRef.current);
    return [S / 2 + cx * c - cy * sn, S / 2 + cx * sn + cy * c] as const;
  };
  const down = (e: React.PointerEvent) => {
    if (!drawing) return;
    e.preventDefault();
    (e.target as Element).setPointerCapture(e.pointerId);
    const [x, y] = toCake(e);
    progress.current = { ...FULL };
    live.current = { color: drawColor ?? design.pipe, pts: [x, y] };
    setTip({ x, y });
    paint();
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing) return;
    const [x, y] = toCake(e);
    setTip({ x, y });
    if (!live.current) return;
    live.current.pts.push(x, y);
    paint();
  };
  const up = () => {
    if (!live.current) return;
    const s = { ...live.current, pts: simplify(live.current.pts) };
    live.current = null;
    onStroke?.(s);
  };

  return (
    <div className={'cake-canvas' + (drawing ? ' is-drawing' : '') + (settle ? ' can-settle' : '') + (settle && settled ? ' is-settled' : '')} ref={wrap}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => drawing && !live.current && setTip(null)}
      />
      <PipingBag tip={tip} color={drawing ? drawColor ?? design.pipe : design.pipe} />
    </div>
  );
}

function PipingBag({ tip, color }: { tip: Tip; color: string }) {
  return (
    <div
      className="piping-bag"
      aria-hidden="true"
      style={{
        opacity: tip ? 1 : 0,
        left: `${((tip?.x ?? S / 2) / S) * 100}%`,
        top: `${((tip?.y ?? S / 2) / S) * 100}%`,
      }}
    >
      <svg viewBox="0 0 80 200" width="100%" height="100%">
        <defs>
          <linearGradient id="bagG" x1="0" x2="1">
            <stop offset="0" stopColor="#d9d3ca" />
            <stop offset="0.28" stopColor="#fbf9f5" />
            <stop offset="0.55" stopColor="#f1ede6" />
            <stop offset="1" stopColor="#a9a196" />
          </linearGradient>
          <linearGradient id="tipG" x1="0" x2="1">
            <stop offset="0" stopColor="#7a5a24" />
            <stop offset="0.35" stopColor="#f3d68e" />
            <stop offset="0.6" stopColor="#c99a45" />
            <stop offset="1" stopColor="#6c4c1c" />
          </linearGradient>
        </defs>
        {/* soft cloth bag, twisted at the top */}
        <path d="M33 170 C 14 128, 2 70, 8 6 L 72 6 C 78 70, 66 128, 47 170 Z" fill="url(#bagG)" />
        <path d="M35 166 C 24 140, 18 118, 17 98 Q 40 90 63 98 C 62 118, 56 140, 45 166 Z" fill={color} opacity="0.32" />
        <path d="M20 40 C 26 70, 30 110, 37 160" stroke="#b8afa2" strokeWidth="1.6" fill="none" opacity="0.6" />
        <path d="M56 30 C 55 70, 50 110, 44 160" stroke="#c4bbae" strokeWidth="1.2" fill="none" opacity="0.5" />
        <path d="M24 16 C 28 60, 30 100, 36 150" stroke="#fff" strokeWidth="3" fill="none" opacity="0.75" />
        <path d="M8 6 Q 40 18 72 6" stroke="#bfb6a8" strokeWidth="2" fill="none" />
        {/* gold coupler and nozzle */}
        <rect x="31" y="164" width="18" height="9" rx="3" fill="url(#tipG)" />
        <polygon points="33,172 47,172 42.5,197 37.5,197" fill="url(#tipG)" />
        <ellipse cx="40" cy="197" rx="2.6" ry="1.2" fill={color} />
      </svg>
    </div>
  );
}
