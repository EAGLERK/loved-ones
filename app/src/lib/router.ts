import { useEffect, useState } from 'react';

export function useRoute() {
  const [hash, setHash] = useState(() => location.hash.slice(1) || '/');
  useEffect(() => {
    const on = () => {
      setHash(location.hash.slice(1) || '/');
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const parts = hash.split('/').filter(Boolean);
  return { path: '/' + (parts[0] ?? ''), param: parts.slice(1).join('/') };
}

export const go = (to: string) => {
  location.hash = to;
};

export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
