import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { ArrowRight, Check, Focus, ZoomIn, ZoomOut, CircleDot, Eraser, Layers, Minus, PaintBucket, PenLine, Plus, RotateCcw, Sparkles, Type, Undo2 } from 'lucide-react';
import CakeCanvas from '../components/CakeCanvas';
import SendPanel from '../components/SendPanel';
import { useDraft } from '../lib/store';
import { BORDERS, defaultCake, FLAVOURS, ICINGS, MAX_LAYERS, PIPES, SHAPES, SIZES, TOPPINGS } from '../lib/catalog';
import type { CakeDesign, Flavour, Topping } from '../lib/types';
import { reducedMotion } from '../lib/router';

/**
 * The whole app: a round table in a dark room with one cake board on it, in three steps.
 *   1 Create     stack the sponge layers
 *   2 Customise  flood, edge, toppings, message and hand piping
 *   3 Send       who it is for, then the link
 * Dragging anywhere on the table turns the cake and the camera circles with it.
 */
type Step = 1 | 2 | 3;
type Tool = 'flood' | 'edge' | 'toppings' | 'pipe';
type Layers = ('sponge' | 'icing' | 'border' | 'toppings' | 'strokes' | 'message')[] | 'all';

const STEPS: { n: Step; label: string }[] = [
  { n: 1, label: 'Create' },
  { n: 2, label: 'Customise' },
  { n: 3, label: 'Send' },
];

const TOOLS: { id: Tool; label: string; icon: typeof Layers }[] = [
  { id: 'flood', label: 'Icing', icon: PaintBucket },
  { id: 'edge', label: 'Edge', icon: CircleDot },
  { id: 'toppings', label: 'Top', icon: Sparkles },
  { id: 'pipe', label: 'Pipe', icon: PenLine },
];

const HOME_VIEW = { spin: 0, tilt: 27, zoom: 1 };
const ZOOM_MIN = 0.7;
const ZOOM_MAX = 1.9;
// dev only: ?view=tilt,zoom,spin and ?demo=n set up a scene for camera checks against the Blender reference
const devParam = (k: string) => (import.meta.env.DEV ? new URLSearchParams(location.search).get(k) : null);
const startView = () => {
  const v = devParam('view')?.split(',').map(Number);
  return v ? { tilt: v[0] ?? 27, zoom: v[1] ?? 1, spin: v[2] ?? 0 } : HOME_VIEW;
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function CakeStudio() {
  const { draft, set } = useDraft();
  // every visit, reload included, is a new cake from scratch
  const [start] = useState(() => {
    const fresh = defaultCake(draft.occasion);
    const demo = Number(devParam('demo'));
    return demo ? { ...fresh, layers: demo, iced: true, icing: '#2f6b46', layerFlavours: Array(demo).fill(fresh.flavour) } : fresh;
  });
  const [ready, setReady] = useState(start === draft.cake);
  useLayoutEffect(() => {
    if (ready) return;
    set((d) => ({ ...d, cake: start }));
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const cake = ready ? draft.cake : start;
  const stacked = cake.layers > 0;

  const [step, setStep] = useState<Step>(start.layers > 0 ? 2 : 1);
  const [tool, setTool] = useState<Tool>('flood');
  const [replay, setReplay] = useState<{ key: number; layers: Layers }>({ key: 0, layers: 'all' });
  const [drawColor, setDrawColor] = useState(start.pipe);
  const [msg, setMsg] = useState(start.message);

  const update = (patch: Partial<CakeDesign>, layers?: Layers) => {
    set((d) => ({ ...d, cake: { ...d.cake, ...patch } }));
    if (layers) setReplay((r) => ({ key: r.key + 1, layers }));
  };
  // the layer stack, bottom first; cakes from before per-layer flavours fill it from `flavour`
  const stack = (c: CakeDesign) => Array.from({ length: c.layers }, (_, i) => c.layerFlavours?.[i] ?? c.flavour);
  const addLayer = () => {
    if (cake.layers >= MAX_LAYERS) return;
    update({ layers: cake.layers + 1, layerFlavours: [...stack(cake), cake.flavour] }, ['sponge']);
  };
  const removeLayer = () => {
    const rest = stack(cake).slice(0, -1);
    update({ layers: rest.length, layerFlavours: rest, flavour: rest[rest.length - 1] ?? cake.flavour });
  };
  // a new flavour changes only the top layer; layers added after it use it too
  const pickFlavour = (id: Flavour) => {
    if (id === cake.flavour) return;
    update({ flavour: id, layerFlavours: stacked ? [...stack(cake).slice(0, -1), id] : [] });
  };

  const pipeMessage = (e: FormEvent) => {
    e.preventDefault();
    const m = msg.trim();
    update({ message: m }, m ? ['message'] : undefined);
  };
  const toggleTopping = (t: Topping) => {
    const has = cake.toppings.includes(t);
    update({ toppings: has ? cake.toppings.filter((x) => x !== t) : [...cake.toppings, t] }, has ? undefined : ['toppings']);
  };
  // new icing floods over whatever was on top, so the edge, toppings and writing go and are done again
  const reIce = (c: string) => {
    update({ icing: c, iced: true, border: 'none', toppings: [], message: '', strokes: [] }, ['icing']);
    setMsg('');
  };
  const goTo = (s: Step) => {
    if (s > 1 && !stacked) return;
    setStep(s);
  };
  const startOver = () => {
    const fresh = defaultCake(draft.occasion);
    set((d) => ({ ...d, cake: fresh, send: { ...d.send, to: '', contact: '', note: '' } }));
    setMsg('');
    setTool('flood');
    setStep(1);
    setView(HOME_VIEW);
  };

  // ---- the camera: drag to circle the cake, up and down to raise or lower it ----
  const [view, setView] = useState(startView);
  const [orbiting, setOrbiting] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number; spin: number; tilt: number; t: number; v: number } | null>(null);
  const coast = useRef(0);
  const drawing = step === 2 && tool === 'pipe';
  const stopCoast = () => cancelAnimationFrame(coast.current);
  useEffect(() => stopCoast, []);

  // two fingers on the table pinch to zoom; one finger or the mouse turns the view
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; zoom: number } | null>(null);
  const spread = () => {
    const [a, b] = [...fingers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const zoomBy = (k: number) => setView((v) => ({ ...v, zoom: clamp(v.zoom * k, ZOOM_MIN, ZOOM_MAX) }));
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // wheel and trackpad pinch (ctrl + wheel) zoom the camera instead of the page
    const el = stageRef.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomBy(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.current.size === 2) {
        // a second finger turns the drag into a pinch
        drag.current = null;
        setOrbiting(true);
        pinch.current = { d: spread(), zoom: view.zoom };
        return;
      }
    }
    if (e.button !== 0) return;
    // piping draws on the cake, so only the table around it turns the view then
    if (drawing && (e.target as Element).closest('.cake-canvas')) return;
    stopCoast();
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, spin: view.spin, tilt: view.tilt, t: performance.now(), v: 0 };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer may already be gone */
    }
    setOrbiting(true);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = pinch.current;
    if (p && fingers.current.size === 2) {
      setView((v) => ({ ...v, zoom: clamp((p.zoom * spread()) / Math.max(1, p.d), ZOOM_MIN, ZOOM_MAX) }));
      return;
    }
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const spin = d.spin - (e.clientX - d.x) * 0.009;
    const tilt = drawing ? d.tilt : clamp(d.tilt - (e.clientY - d.y) * 0.12, 8, 48);
    const now = performance.now();
    setView((v) => {
      d.v = (spin - v.spin) / Math.max(8, now - d.t);
      return { ...v, spin, tilt };
    });
    d.t = now;
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    fingers.current.delete(e.pointerId);
    if (pinch.current) {
      if (fingers.current.size < 2) {
        pinch.current = null;
        setOrbiting(false);
      }
      return;
    }
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setOrbiting(false);
    // let go and the turntable drifts to a stop
    let v = d.v * 16;
    if (reducedMotion() || Math.abs(v) < 0.002) return;
    const tick = () => {
      v *= 0.94;
      setView((w) => ({ ...w, spin: w.spin + v }));
      if (Math.abs(v) > 0.0008) coast.current = requestAnimationFrame(tick);
    };
    coast.current = requestAnimationFrame(tick);
  };
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_') {
      e.preventDefault();
      return zoomBy(e.key === '+' || e.key === '=' ? 1.15 : 1 / 1.15);
    }
    const k = { ArrowLeft: [0.25, 0], ArrowRight: [-0.25, 0], ArrowUp: [0, 4], ArrowDown: [0, -4] }[e.key];
    if (!k) return;
    e.preventDefault();
    setView((v) => ({ ...v, spin: v.spin + k[0], tilt: clamp(v.tilt + k[1], 8, 48) }));
  };

  const flav = FLAVOURS.find((f) => f.id === cake.flavour)!;
  const names = stack(cake).map((id) => FLAVOURS.find((f) => f.id === id)!.name.toLowerCase());
  const sponge = new Set(names).size > 1 ? `${names.join(', ')} from the bottom` : names[0] ?? '';
  const shape = SHAPES.find((s) => s.id === cake.shape)!;
  const size = SIZES.find((s) => s.id === cake.size)!;
  const tilt = drawing ? 0 : view.tilt;

  return (
    <div
      className={`bench room step-${step}` + (orbiting ? ' is-orbiting' : '') + (drawing ? ' is-piping' : '')}
      style={{ ['--tilt' as string]: `${tilt}deg`, ['--spin' as string]: `${view.spin}rad`, ['--zoom' as string]: view.zoom, ['--lights-x' as string]: `${(-view.spin * 320).toFixed(1)}px`, ['--lights-y' as string]: `${((view.tilt - 27) * 2.2).toFixed(1)}px` }}
    >
      <div
        className="stage"
        ref={stageRef}
        tabIndex={0}
        role="application"
        aria-label="Cake on the table. Drag or use the arrow keys to look around it, plus and minus to zoom. Double-click to reset the view."
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={() => (stopCoast(), setView(HOME_VIEW))}
        onKeyDown={onKey}
      >
        <div className="bench-cake">
          <div className="stage-anchor">
            <div className="stage-table" aria-hidden="true">
              <i />
            </div>
            <CakeCanvas
              design={cake}
              spin={view.spin}
              tilt={tilt}
              replayKey={replay.key}
              replay={replay.layers}
              drawing={drawing}
              drawColor={drawColor}
              onStroke={(s) => update({ strokes: [...cake.strokes, s].slice(-60) })}
              label={
                stacked
                  ? `Your cake: ${size.name.toLowerCase()}, ${shape.name.toLowerCase()}, ${cake.layers} ${cake.layers === 1 ? 'layer' : 'layers'} (${sponge})${cake.iced ? '' : ', not iced yet'}${cake.message ? `, with “${cake.message}” piped on top` : ''}`
                  : 'An empty cake board, ready for the first sponge layer'
              }
            />
          </div>
        </div>
      </div>
      <div className="stage-lights" aria-hidden="true" />
      <div className="room-shade" aria-hidden="true" />

      <header className="bench-head">
        <h1 className="bench-title">Loved Ones</h1>
        <p className="bench-sub">
          {stacked
            ? `${cake.layers} ${cake.layers === 1 ? 'layer' : 'layers'}: ${sponge}, ${shape.name.toLowerCase()}${cake.iced ? '' : ', bare'}`
            : 'A cake made by you'}
        </p>
      </header>

      <nav className="steps" aria-label="Steps">
        <ol>
          {STEPS.map((s) => (
            <li key={s.n}>
              <button type="button" aria-current={step === s.n ? 'step' : undefined} className={step > s.n ? 'done' : ''} disabled={s.n > 1 && !stacked} onClick={() => goTo(s.n)}>
                <span className="steps-no">{step > s.n ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : s.n}</span>
                {s.label}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <div className="zoom-ctl" role="group" aria-label="Zoom">
        <button type="button" aria-label="Zoom in" disabled={view.zoom >= ZOOM_MAX} onClick={() => zoomBy(1.2)}>
          <ZoomIn size={18} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button type="button" aria-label="Zoom out" disabled={view.zoom <= ZOOM_MIN} onClick={() => zoomBy(1 / 1.2)}>
          <ZoomOut size={18} strokeWidth={1.8} aria-hidden="true" />
        </button>
        <button type="button" aria-label="Reset the view" onClick={() => (stopCoast(), setView(HOME_VIEW))}>
          <Focus size={18} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>

      {step < 3 && (
        <button type="button" className={'bench-next' + (step === 2 ? ' go-send' : '')} disabled={!stacked} onClick={() => goTo((step + 1) as Step)}>
          {step === 1 ? 'Customise it' : 'Send it'} <ArrowRight size={16} aria-hidden="true" />
        </button>
      )}

      {step === 1 && (
        <div className="dock" role="toolbar" aria-label="Build the sponge">
          <div className="dock-group dock-options">
            <button type="button" className={'dock-add' + (stacked ? '' : ' first')} onClick={addLayer} disabled={cake.layers >= MAX_LAYERS}>
              <Plus size={15} strokeWidth={2.4} aria-hidden="true" />
              {stacked ? (cake.layers >= MAX_LAYERS ? 'Four is the most' : 'Add a layer') : 'Add the first layer'}
            </button>
            {stacked && (
              <button type="button" className="dock-pill" onClick={removeLayer} aria-label={`Take the top layer off, ${cake.layers} now`}>
                <Minus size={14} strokeWidth={2.4} aria-hidden="true" />
                {cake.layers}
              </button>
            )}
            <span className="dock-rule thin" aria-hidden="true" />
            <Dots list={FLAVOURS.map((f) => ({ id: f.sponge, name: f.name, key: f.id }))} value={flav.sponge} label="Sponge" onPick={(_, i) => pickFlavour(FLAVOURS[i].id)} />
            <span className="dock-rule thin" aria-hidden="true" />
            {SHAPES.map((s) => (
              <DockBtn key={s.id} label={s.name} on={cake.shape === s.id} onClick={() => s.id !== cake.shape && update({ shape: s.id, layers: stacked ? 1 : 0, layerFlavours: stacked ? [cake.flavour] : [] }, stacked ? ['sponge'] : undefined)}>
                <ShapeGlyph shape={s.id} />
              </DockBtn>
            ))}
            <span className="dock-rule thin" aria-hidden="true" />
            {SIZES.map((s) => (
              <Pill key={s.id} on={cake.size === s.id} onClick={() => s.id !== cake.size && update({ size: s.id, layers: stacked ? 1 : 0, layerFlavours: stacked ? [cake.flavour] : [] }, stacked ? ['sponge'] : undefined)}>
                {s.name}
              </Pill>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="dock" role="toolbar" aria-label="Customise the cake">
          <div className="dock-group" role="radiogroup" aria-label="Tool">
            {TOOLS.map((t) => (
              <DockBtn key={t.id} label={t.label} on={tool === t.id} role="radio" onClick={() => setTool(t.id)}>
                <t.icon size={19} strokeWidth={1.7} aria-hidden="true" />
              </DockBtn>
            ))}
          </div>
          <span className="dock-rule" aria-hidden="true" />
          <div className="dock-group dock-options">
            {tool === 'flood' && (
              <>
                <Dots list={ICINGS} value={cake.iced ? cake.icing : ''} label="Icing" onPick={(c) => c !== cake.icing || !cake.iced ? reIce(c) : undefined} />
                <span className="dock-rule thin" aria-hidden="true" />
                <Pill on={!cake.iced} onClick={() => update({ iced: false })}>
                  Bare sponge
                </Pill>
              </>
            )}
            {tool === 'edge' && (
              <>
                {BORDERS.map((b) => (
                  <Pill key={b.id} on={cake.border === b.id} onClick={() => update({ border: b.id }, b.id === 'none' ? undefined : ['border'])}>
                    {b.name}
                  </Pill>
                ))}
                <span className="dock-rule thin" aria-hidden="true" />
                <Dots list={PIPES} value={cake.pipe} label="Piping colour" onPick={(c) => update({ pipe: c }, ['border', 'message'])} />
              </>
            )}
            {tool === 'toppings' &&
              TOPPINGS.map((t) => (
                <Pill key={t.id} on={cake.toppings.includes(t.id)} onClick={() => toggleTopping(t.id)} check>
                  {t.name}
                </Pill>
              ))}
            {tool === 'pipe' && <Dots list={PIPES} value={drawColor} label="Icing in the bag" onPick={setDrawColor} />}
          </div>
          <span className="dock-rule" aria-hidden="true" />
          <div className="dock-group">
            <DockBtn label="Undo" on={false} disabled={!cake.strokes.length} onClick={() => update({ strokes: cake.strokes.slice(0, -1) })}>
              <Undo2 size={19} strokeWidth={1.7} aria-hidden="true" />
            </DockBtn>
            <DockBtn label="Wipe" on={false} disabled={!cake.strokes.length} onClick={() => update({ strokes: [] })}>
              <Eraser size={19} strokeWidth={1.7} aria-hidden="true" />
            </DockBtn>
            <DockBtn label="Replay" on={false} onClick={() => setReplay((r) => ({ key: r.key + 1, layers: 'all' }))}>
              <RotateCcw size={19} strokeWidth={1.7} aria-hidden="true" />
            </DockBtn>
          </div>
        </div>
      )}

      {step === 2 && (
        <form className="bench-write" onSubmit={pipeMessage}>
          <Type size={16} aria-hidden="true" />
          <label className="sr-only" htmlFor="bench-msg">
            Message to pipe on the cake
          </label>
          <input id="bench-msg" value={msg} maxLength={40} placeholder="Write a message…" autoComplete="off" onChange={(e) => setMsg(e.target.value)} />
          <button type="submit" className="bench-pipe-it">
            Pipe it
          </button>
          <button
            type="button"
            className={'bench-script' + (cake.script === 'script' ? ' on' : '')}
            aria-pressed={cake.script === 'script'}
            onClick={() => update({ script: cake.script === 'script' ? 'print' : 'script' }, ['message'])}
          >
            Script
          </button>
        </form>
      )}

      {step === 3 && <SendPanel onStartOver={startOver} />}

      {step === 1 && !stacked && <p className="bench-hint bench-empty">The board is empty. Add the first sponge layer.</p>}
      {step < 3 && stacked && !drawing && <p className="bench-hint">Drag the table to look around the cake</p>}
      {drawing && <p className="bench-hint">Draw on the cake. Drag the table to turn it.</p>}
    </div>
  );
}

function DockBtn({ label, on, onClick, children, disabled, role }: { label: string; on: boolean; onClick: () => void; children: ReactNode; disabled?: boolean; role?: 'radio' }) {
  return (
    <button
      type="button"
      className={'dock-btn' + (on ? ' on' : '')}
      onClick={onClick}
      disabled={disabled}
      role={role}
      aria-checked={role ? on : undefined}
      aria-pressed={role ? undefined : on || undefined}
    >
      {children}
      <span>{label}</span>
    </button>
  );
}

function Pill({ on, onClick, children, check }: { on: boolean; onClick: () => void; children: ReactNode; check?: boolean }) {
  return (
    <button type="button" className={'dock-pill' + (on ? ' on' : '')} aria-pressed={on} onClick={onClick}>
      {check && on && <Check size={13} strokeWidth={3} aria-hidden="true" />}
      {children}
    </button>
  );
}

function Dots({ list, value, label, onPick }: { list: { id: string; name: string; key?: string }[]; value: string; label: string; onPick: (id: string, i: number) => void }) {
  return (
    <div className="dock-dots" role="radiogroup" aria-label={label}>
      {list.map((c, i) => (
        <button
          key={c.key ?? c.id}
          type="button"
          role="radio"
          aria-checked={value === c.id}
          aria-label={c.name}
          title={c.name}
          className={'dock-dot' + (value === c.id ? ' on' : '')}
          style={{ background: c.id }}
          onClick={() => onPick(c.id, i)}
        />
      ))}
    </div>
  );
}

function ShapeGlyph({ shape }: { shape: string }) {
  return (
    <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      {shape === 'round' && <circle cx="12" cy="12" r="8.5" />}
      {shape === 'square' && <rect x="4" y="4" width="16" height="16" rx="2.5" />}
      {shape === 'heart' && <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" />}
    </svg>
  );
}
