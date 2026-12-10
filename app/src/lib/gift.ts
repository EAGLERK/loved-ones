import type { Gift } from './types';

/* Gifts travel inside the link itself (after the #), so no server is needed to open one.
   The part after # is never sent to a web server. In production you would store the gift
   on a backend and send only its id. */

function toB64Url(bytes: Uint8Array) {
  let s = '';
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64Url(s: string) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export async function encodeGift(g: Gift): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(g));
  if (typeof CompressionStream !== 'undefined') {
    try {
      return 'z' + toB64Url(await pipe(raw, new CompressionStream('deflate-raw')));
    } catch {
      /* fall through to plain */
    }
  }
  return 'p' + toB64Url(raw);
}

export async function decodeGift(token: string): Promise<Gift | null> {
  try {
    const bytes = fromB64Url(token.slice(1));
    const raw = token[0] === 'z' ? await pipe(bytes, new DecompressionStream('deflate-raw')) : bytes;
    const g = JSON.parse(new TextDecoder().decode(raw)) as Gift;
    return g && g.v === 1 && (g.kind === 'cake' || g.kind === 'card') ? g : null;
  } catch {
    return null;
  }
}

export function giftUrl(token: string) {
  const base = location.href.split('#')[0];
  return `${base}#/open/${token}`;
}

export function newId() {
  return Math.random().toString(36).slice(2, 10);
}

/* ---------- local storage, safe in private windows ---------- */

export function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked */
  }
}

export interface SentGift { id: string; token: string; to: string; from: string; contact: string; wrap: Gift['wrap']; kind: Gift['kind']; occasion: Gift['occasion']; deliver: string; createdAt: number }

export function listSent(): SentGift[] {
  return load<SentGift[]>('lo.sent', []);
}
export function addSent(s: SentGift) {
  save('lo.sent', [s, ...listSent().filter((x) => x.id !== s.id)].slice(0, 50));
}
export function removeSent(id: string) {
  save('lo.sent', listSent().filter((x) => x.id !== id));
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The holiday dates still ahead this season, for "when can they open it". */
export function deliveryOptions() {
  const now = new Date();
  const y = now.getMonth() === 0 && now.getDate() <= 1 ? now.getFullYear() - 1 : now.getFullYear();
  const today = iso(now);
  return [
    { id: `${y}-12-24`, label: 'Christmas Eve' },
    { id: `${y}-12-25`, label: 'Christmas Day' },
    { id: `${y}-12-31`, label: "New Year's Eve" },
    { id: `${y + 1}-01-01`, label: "New Year's Day" },
  ].filter((o) => o.id > today);
}

export const formatDay = (d: string) =>
  d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Right away';
