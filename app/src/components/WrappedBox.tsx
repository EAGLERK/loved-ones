import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from 'react';
import type { WrapId } from '../lib/types';
import { reducedMotion } from '../lib/router';

/**
 * A wrapped box on the table, seen from above at an angle. You pull the bow to drop the
 * ribbon, rip the paper off in strips, then lift the lid of the plain box underneath to
 * find the gift inside. Everything is CSS 3D: .ub-box is the lid plane and the walls hang
 * below it; the table is the plane one box-height down.
 */
const STRIPS = 7;
type Stage = 'ribbon' | 'tear' | 'bare' | 'open';

interface Props {
  wrap: WrapId;
  toName: string;
  fromName?: string;
  /** a still box for previews: no captions, no controls */
  preview?: boolean;
  /** large italic line shown over the box until it is touched */
  title?: string;
  subtitle?: string;
  /** caption once the lid is off */
  openCaption?: string;
  /** what sits inside the box */
  gift?: ReactNode;
  /** bottom bar once the gift is showing */
  openBar?: ReactNode;
  onOpened?: () => void;
}

const capture = (e: PointerEvent<Element>) => {
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {
    /* the pointer is already gone */
  }
};

const buzz = (ms = 12) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported */
  }
};

/** small repeatable random numbers so every strip tears the same way each time */
const rand = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * A clip-path for paper torn back from its top edge. At p = 0 the whole strip is there;
 * at p = 1 it is gone. The top edge is ragged and so are the sides, inside the overlap
 * between neighbouring strips, so the seams only show once a neighbour is torn.
 */
function torn(p: number, seed: number, amp: number, lift = 0, inset = 0) {
  const cut = p * (100 + 2 * amp) - amp - lift;
  const K = 6;
  const top = Array.from({ length: K + 1 }, (_, k) => [(k / K) * 100, cut + (rand(seed + k) * 2 - 1) * amp] as const);
  const side = (n: number) => rand(seed + 40 + n) * 2.5 + inset;
  const pts: string[] = [];
  top.forEach(([x, y], k) => pts.push(`${k === 0 ? side(0) : k === K ? 100 - side(1) : x}% ${y.toFixed(2)}%`));
  const yR = top[K][1];
  const yL = top[0][1];
  pts.push(`${100 - side(2)}% ${Math.max(40, yR).toFixed(2)}%`, `${100 - side(3)}% ${Math.max(100, yR)}%`);
  pts.push(`${side(4)}% ${Math.max(100, yL)}%`, `${side(5)}% ${Math.max(40, yL).toFixed(2)}%`);
  return `polygon(${pts.join(', ')})`;
}

/** a torn-off strip: ragged at both ends, slightly uneven sides */
function scrap(seed: number) {
  const K = 5;
  const end = (y: number, sgn: number, off: number) =>
    Array.from({ length: K + 1 }, (_, k) => [(k / K) * 100, y + sgn * rand(seed + off + k) * 9] as const);
  const top = end(0, 1, 0);
  const bottom = end(100, -1, 20).reverse();
  return `polygon(${[...top, [100 - rand(seed + 50) * 5, 50] as const, ...bottom, [rand(seed + 51) * 5, 50] as const]
    .map(([x, y]) => `${x.toFixed(1)}% ${y.toFixed(1)}%`)
    .join(', ')})`;
}

/** where torn strips land on the table, in box-plane percentages */
const LANDING = [
  { x: -46, y: 8, r: -28 },
  { x: 108, y: 62, r: 34 },
  { x: -38, y: 70, r: 12 },
  { x: -30, y: 96, r: -62 },
  { x: 118, y: -6, r: 78 },
  { x: 112, y: 100, r: 20 },
  { x: -18, y: -30, r: 52 },
];

export default function WrappedBox({ wrap, toName, fromName, preview, title, subtitle, openCaption, gift, openBar, onOpened }: Props) {
  // dev-only ?ub=tear-3 / bare / open jumps to a step so each one can be screenshotted
  const jump = !preview && import.meta.env.DEV ? new URLSearchParams(location.search).get('ub') : null;
  const [stage, setStage] = useState<Stage>(() => (jump ? (jump.split('-')[0] as Stage) : 'ribbon'));
  const [touched, setTouched] = useState(!!jump);
  const [prog, setProg] = useState<number[]>(() =>
    Array.from({ length: STRIPS }, (_, i) => (!jump || jump === 'ribbon' ? 0 : jump.startsWith('tear') ? (i < Number(jump.split('-')[1] ?? 0) ? 1 : 0) : 1)),
  );
  const [dragging, setDragging] = useState<number | null>(null);
  const [pull, setPull] = useState<{ x: number; y: number } | null>(null);
  const [shown, setShown] = useState(false);
  const drag = useRef<{ i: number; y: number; x: number; base: number; w: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const done = prog.map((p) => p >= 1);
  const left = done.filter((d) => !d).length;

  useEffect(() => {
    if (stage !== 'tear' || left > 0) return;
    const t = window.setTimeout(() => setStage('bare'), reducedMotion() ? 0 : 650);
    return () => window.clearTimeout(t);
  }, [stage, left]);

  useEffect(() => {
    if (stage !== 'open') return;
    onOpened?.();
    const t = window.setTimeout(() => setShown(true), reducedMotion() ? 0 : 1300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const touch = () => !preview && setTouched(true);

  /* ---------- the bow: drag it away (or press it) to pull the ribbon off ---------- */
  const bowDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (preview || stage !== 'ribbon') return;
    touch();
    capture(e);
    drag.current = { i: -1, x: e.clientX, y: e.clientY, base: 0, w: 0 };
    setPull({ x: 0, y: 0 });
  };
  const bowMove = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.i !== -1) return;
    const x = e.clientX - d.x;
    const y = e.clientY - d.y;
    const len = Math.hypot(x, y);
    if (len > 70) {
      drag.current = null;
      setPull(null);
      pullBow();
      return;
    }
    // the ribbon resists: the bow moves a little less than the finger
    setPull({ x: x * 0.7, y: y * 0.7 });
  };
  const bowUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d && d.i === -1 && pull && Math.hypot(pull.x, pull.y) < 4) pullBow(); // a tap or click
    setPull(null);
  };
  const pullBow = () => {
    if (stage !== 'ribbon') return;
    touch();
    buzz(20);
    setStage('tear');
  };

  /* ---------- the paper: drag a strip down to rip it ---------- */
  const setStrip = (i: number, p: number) => setProg((a) => a.map((v, j) => (j === i ? p : v)));
  const rip = (i: number) => {
    if (done[i]) return;
    buzz();
    setStrip(i, 1);
  };
  const stripDown = (i: number) => (e: PointerEvent<HTMLDivElement>) => {
    if (stage !== 'tear' || done[i]) return;
    e.preventDefault();
    capture(e);
    const w = root.current?.querySelector('.ub-box')?.getBoundingClientRect().height ?? 300;
    drag.current = { i, x: e.clientX, y: e.clientY, base: prog[i], w };
    setDragging(i);
  };
  const stripMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.i < 0) return;
    const p = Math.min(1, Math.max(d.base, d.base + (e.clientY - d.y) / (d.w * 0.8)));
    if (p >= 1) {
      drag.current = null;
      setDragging(null);
      rip(d.i);
      return;
    }
    setStrip(d.i, p);
  };
  const stripUp = () => {
    const d = drag.current;
    drag.current = null;
    setDragging(null);
    if (!d || d.i < 0) return;
    const p = prog[d.i];
    if (p - d.base < 0.02 || p > 0.18) rip(d.i); // a tap, or far enough that it carries on
    else setStrip(d.i, d.base);
  };
  const stripKey = (i: number) => (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      rip(i);
    }
  };

  const ripAll = () => {
    buzz(30);
    setProg(Array(STRIPS).fill(1));
  };

  const caption =
    stage === 'ribbon'
      ? 'Start with the bow. Give it a pull.'
      : stage === 'tear'
        ? left === STRIPS
          ? 'Now rip the paper. One strip at a time.'
          : left === 1
            ? 'Last strip.'
            : 'Keep going. Rip the rest.'
        : stage === 'bare'
          ? 'Wrapping off. Now lift the lid.'
          : openCaption ?? 'Here it is.';

  const intro = !preview && !touched && stage === 'ribbon';
  const bare = stage === 'bare' || stage === 'open';
  const ribbonOff = stage !== 'ribbon';
  const live = !preview;

  return (
    <div
      ref={root}
      className={`ub stage-${stage}${preview ? ' is-preview' : ' is-live'}${intro ? ' is-intro' : ''}`}
      onPointerDownCapture={touch}
    >
      {live && (
        <>
          <div className="ub-title" aria-hidden={!intro}>
            {title && <h1 className="ub-title-main">{title}</h1>}
            {subtitle && <p className="ub-title-sub">{subtitle}</p>}
          </div>
          <p className="ub-caption" aria-live="polite">
            {intro ? '' : caption}
          </p>
        </>
      )}

      <div className="ub-scene">
        <div className="ub-box">
          {/* the table, one box-height down: shadow, dropped ribbon, torn strips */}
          <div className="ub-ground" aria-hidden="true">
            <div className="ub-shadow" />
            {live && ribbonOff && (
              <svg className={`ub-loose wrap-${wrap}`} viewBox="0 0 200 260" preserveAspectRatio="none">
                <path d="M20 6 C 120 10, 40 70, 120 92 S 190 150, 90 168 S 30 230, 150 252" />
                <path className="ub-loose-2" d="M60 20 C 0 60, 110 90, 60 140 S 120 200, 70 250" />
              </svg>
            )}
            {live && ribbonOff && (
              <div className="ub-tag ub-tag-down">
                <span>For {toName || 'you'}</span>
              </div>
            )}
            {live &&
              prog.map((p, i) =>
                p >= 1 ? (
                  <div
                    key={i}
                    className={`ub-scrap wrap-${wrap}`}
                    style={{ left: `${LANDING[i].x}%`, top: `${LANDING[i].y}%`, '--r': `${LANDING[i].r}deg`, clipPath: scrap(i * 9 + 3) } as CSSProperties}
                  />
                ) : null,
              )}
          </div>

          {/* the plain box under the paper */}
          <div className="ub-floor">
            <div className="ub-gift">{stage === 'open' ? gift : null}</div>
          </div>
          <div className="ub-wall ub-in-back" />
          <div className="ub-wall ub-in-left" />
          <div className="ub-wall ub-in-right" />
          <div className="ub-wall ub-out-front" />
          <div className="ub-wall ub-out-right" />
          <div className="ub-wall ub-out-left" />
          <div className="ub-wall ub-out-back" />

          <div className="ub-lid">
            <div className="ub-lid-top">
              <Holly />
              <span className="ub-lid-for">For {toName || 'you'}</span>
              <span className="ub-lid-rule" />
              <span className="ub-lid-from">{fromName ? `with love from ${fromName}` : 'with love'}</span>
            </div>
            <div className="ub-lid-rim ub-rim-front" />
            <div className="ub-lid-rim ub-rim-right" />
          </div>

          {/* paper on the sides that never get strips: falls away once the top is off */}
          <div className={`ub-paper ub-p-right wrap-${wrap}${bare ? ' gone' : ''}`}>
            <i className={`ub-band${ribbonOff ? ' off' : ''}`} />
          </div>
          <div className={`ub-paper ub-p-left wrap-${wrap}${bare ? ' gone' : ''}`} />
          <div className={`ub-paper ub-p-back wrap-${wrap}${bare ? ' gone' : ''}`} />

          {/* the strips: each runs from the back edge over the top and down the front */}
          {prog.map((p, i) => {
            const pt = Math.min(1, p / 0.72);
            const pf = Math.min(1, Math.max(0, (p - 0.72) / 0.28));
            const pos = { '--i': i, '--n': STRIPS } as CSSProperties;
            return (
              <div
                key={i}
                className={`ub-strip${p >= 1 ? ' torn' : ''}${dragging === i ? ' dragging' : ''}`}
                style={pos}
                role={live ? 'button' : undefined}
                tabIndex={live && stage === 'tear' && p < 1 ? 0 : -1}
                aria-label={live ? `Rip strip ${i + 1} of ${STRIPS}` : undefined}
                aria-disabled={live ? stage !== 'tear' || p >= 1 : undefined}
                onPointerDown={stripDown(i)}
                onPointerMove={stripMove}
                onPointerUp={stripUp}
                onPointerCancel={stripUp}
                onKeyDown={stripKey(i)}
              >
                <span className="ub-strip-rim" style={{ clipPath: torn(pt, i * 17 + 1, 7, 2.2, 1.5) }} />
                <span className={`ub-strip-top wrap-${wrap}`} style={{ clipPath: torn(pt, i * 17 + 1, 7) }} />
                <span className="ub-strip-front">
                  <span className="ub-strip-rim" style={{ clipPath: torn(pf, i * 23 + 5, 14, 5, 1.5) }} />
                  <span className={`ub-strip-face wrap-${wrap}`} style={{ clipPath: torn(pf, i * 23 + 5, 14) }} />
                </span>
              </div>
            );
          })}

          {/* ribbon: the cross on top, down the front and the right side, then the bow */}
          <div className={`ub-ribbon wrap-${wrap}${ribbonOff ? ' off' : ''}`} aria-hidden="true">
            <i className="ub-r-x" />
            <i className="ub-r-y" />
            <i className="ub-r-front" />
          </div>
          <div className={`ub-tag ub-tag-on${ribbonOff ? ' off' : ''}`} aria-hidden="true">
            <span>For {toName || 'you'}</span>
          </div>
          <button
            type="button"
            className={`ub-bow wrap-${wrap}${ribbonOff ? ' off' : ''}${pull ? ' pulling' : ''}`}
            style={pull ? ({ '--px': `${pull.x}px`, '--py': `${pull.y}px` } as CSSProperties) : undefined}
            aria-label="Pull the bow"
            disabled={preview || stage !== 'ribbon'}
            tabIndex={preview ? -1 : undefined}
            onPointerDown={bowDown}
            onPointerMove={bowMove}
            onPointerUp={bowUp}
            onPointerCancel={() => ((drag.current = null), setPull(null))}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pullBow())}
          >
            <Bow />
          </button>
        </div>

        {live && stage === 'ribbon' && (
          <span className="ub-scribble ub-scribble-bow" aria-hidden="true">
            <Arrow />
            pull me
          </span>
        )}
        {live && stage === 'tear' && left === STRIPS && (
          <span className="ub-scribble ub-scribble-tear" aria-hidden="true">
            now rip it
            <Arrow />
          </span>
        )}
      </div>

      {live && (
        <div className={'ub-bar' + ((stage === 'tear' || stage === 'bare' || (stage === 'open' && shown && openBar)) ? ' on' : '')}>
          {stage === 'tear' && (
            <button type="button" className="btn ghost" onClick={ripAll}>
              Rip it all off
            </button>
          )}
          {stage === 'bare' && (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                buzz(20);
                setStage('open');
              }}
            >
              Lift the lid
            </button>
          )}
          {stage === 'open' && shown && openBar}
        </div>
      )}
    </div>
  );
}

function Arrow() {
  return (
    <svg width="44" height="30" viewBox="0 0 44 30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <path d="M41 4 C 30 2, 16 6, 6 22" />
      <path d="M4 12 L 6 23 L 16 20" />
    </svg>
  );
}

function Holly() {
  return (
    <svg className="ub-holly" viewBox="0 0 60 34" aria-hidden="true">
      <path d="M30 17 C 22 4, 8 6, 3 12 C 9 12, 10 17, 6 21 C 13 19, 16 24, 14 29 C 21 23, 27 22, 30 17 Z" fill="#2f5a3a" />
      <path d="M30 17 C 38 4, 52 6, 57 12 C 51 12, 50 17, 54 21 C 47 19, 44 24, 46 29 C 39 23, 33 22, 30 17 Z" fill="#3c6b46" />
      <circle cx="27" cy="18" r="4" fill="#b8262f" />
      <circle cx="33.5" cy="17" r="4" fill="#c22d35" />
      <circle cx="30" cy="22.5" r="4" fill="#a41f28" />
    </svg>
  );
}

function Bow() {
  return (
    <svg viewBox="0 0 120 90" width="100%" height="100%" aria-hidden="true">
      <path className="bow-tail" d="M56 48 L36 86 L46 82 L50 90 L60 52 Z" />
      <path className="bow-tail" d="M64 48 L86 84 L76 81 L73 90 L60 52 Z" />
      <path className="bow-loop" d="M60 44 C 40 20, 6 14, 8 34 C 10 52, 40 54, 60 46 Z" />
      <path className="bow-loop" d="M60 44 C 80 20, 114 14, 112 34 C 110 52, 80 54, 60 46 Z" />
      <path className="bow-fold" d="M60 44 C 46 32, 24 28, 20 36 C 32 34, 46 40, 58 46 Z" />
      <path className="bow-fold" d="M60 44 C 74 32, 96 28, 100 36 C 88 34, 74 40, 62 46 Z" />
      <ellipse className="bow-knot" cx="60" cy="45" rx="9" ry="8" />
    </svg>
  );
}
