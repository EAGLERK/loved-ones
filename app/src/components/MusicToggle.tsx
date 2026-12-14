import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { followVisibility, startMusic, stopMusic } from '../lib/music';

/** Starts the music on the first tap or key press anywhere, and turns it on and off after that. */
export default function MusicToggle() {
  const [on, setOn] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const touched = useRef(false);

  useEffect(() => {
    const first = (e: Event) => {
      // the button decides for itself
      if (touched.current || btn.current?.contains(e.target as Node)) return;
      if (e instanceof KeyboardEvent && ['Tab', 'Escape', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      touched.current = true;
      startMusic();
      setOn(true);
    };
    const kinds = ['pointerup', 'click', 'keydown'];
    kinds.forEach((k) => window.addEventListener(k, first, true));
    const unfollow = followVisibility();
    return () => {
      kinds.forEach((k) => window.removeEventListener(k, first, true));
      unfollow();
      stopMusic();
    };
  }, []);

  const toggle = () => {
    touched.current = true;
    if (on) stopMusic();
    else startMusic();
    setOn(!on);
  };

  const label = on ? 'Turn music off' : 'Turn music on';
  return (
    <button ref={btn} type="button" className="music-btn" aria-label={label} title={label} onClick={toggle}>
      {on ? <Volume2 size={18} strokeWidth={1.8} aria-hidden="true" /> : <VolumeX size={18} strokeWidth={1.8} aria-hidden="true" />}
    </button>
  );
}
