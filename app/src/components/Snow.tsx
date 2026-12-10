import { useEffect, useRef } from 'react';
import { reducedMotion } from '../lib/router';

/** Quiet falling snow (Christmas) or drifting gold flecks (New Year) behind a hero. */
export default function Snow({ gold = false, count = 70 }: { gold?: boolean; count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (reducedMotion()) return;
    const c = ref.current!;
    const ctx = c.getContext('2d')!;
    let w = 0, h = 0, raf = 0;
    const resize = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const flakes = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.8 + Math.random() * 2.2,
      v: 0.25 + Math.random() * 0.6,
      s: Math.random() * Math.PI * 2,
    }));
    const tick = () => {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += gold ? -f.v * 0.5 : f.v;
        f.s += 0.01;
        f.x += Math.sin(f.s) * 0.3;
        if (f.y > h + 5) f.y = -5;
        if (f.y < -5) f.y = h + 5;
        ctx.beginPath();
        ctx.arc(f.x, f.y, gold ? f.r * 0.7 : f.r, 0, Math.PI * 2);
        ctx.fillStyle = gold ? `rgba(226,187,108,${0.25 + f.r / 6})` : `rgba(255,255,255,${0.25 + f.r / 7})`;
        ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [gold, count]);
  return <canvas ref={ref} className="snow" aria-hidden="true" />;
}
