/**
 * Background music: "Jingle Bells" (J. Pierpont, 1857, public domain) as a soft music box.
 * Every note is synthesised here, so there is no recording to license or download.
 */
const BEAT = 60 / 168;
const BAR = BEAT * 4;
const LEVEL = 0.32;

// one string per bar: note and length in beats
const VERSE = [
  'G4 1 E5 1 D5 1 C5 1', 'G4 3 G4 .5 G4 .5', 'G4 1 E5 1 D5 1 C5 1', 'A4 4',
  'A4 1 F5 1 E5 1 D5 1', 'B4 4', 'G5 1 G5 1 F5 1 D5 1', 'E5 4',
  'G4 1 E5 1 D5 1 C5 1', 'G4 4', 'G4 1 E5 1 D5 1 C5 1', 'A4 3 A4 1',
  'A4 1 F5 1 E5 1 D5 1', 'G5 1 G5 1 G5 1 G5 1', 'A5 1 G5 1 F5 1 D5 1', 'C5 2 G5 2',
];
const CHORUS_A = ['E5 1 E5 1 E5 2', 'E5 1 E5 1 E5 2', 'E5 1 G5 1 C5 1.5 D5 .5', 'E5 4', 'F5 1 F5 1 F5 1.5 F5 .5', 'F5 1 E5 1 E5 1 E5 .5 E5 .5'];
const CHORUS = [...CHORUS_A, 'E5 1 D5 1 D5 1 E5 1', 'D5 2 G5 2', ...CHORUS_A, 'G5 1 G5 1 F5 1 D5 1', 'C5 4'];
const TUNE = [...VERSE, ...CHORUS];
const CHORDS = [...'CCCFFGGCCCCFFGGC', ...'CCCCFCGGCCCCFCGC'];
const TRIADS: Record<string, string[]> = { C: ['C3', 'E4', 'G4'], F: ['F3', 'F4', 'A4'], G: ['G3', 'D4', 'G4'] };
export const SONG_SECONDS = TUNE.length * BAR;

const SEMITONE: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
const hz = (n: string) => 440 * 2 ** ((SEMITONE[n[0]] + (Number(n[1]) - 4) * 12) / 12);

function tone(ctx: BaseAudioContext, out: AudioNode, freq: number, t: number, level: number, ring: number) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + ring);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + ring);
}

let noise: AudioBuffer | null = null;
function sleigh(ctx: BaseAudioContext, out: AudioNode, t: number, level: number) {
  if (!noise) {
    noise = new AudioBuffer({ length: 4410, sampleRate: 44100 });
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  s.buffer = noise;
  f.type = 'bandpass';
  f.frequency.value = 8200;
  f.Q.value = 2.5;
  g.gain.setValueAtTime(level, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  s.connect(f).connect(g).connect(out);
  s.start(t);
}

/** Schedule one bar of the song, starting at time t. */
export function playBar(ctx: BaseAudioContext, out: AudioNode, bar: number, t: number) {
  const part = TUNE[bar].split(' ');
  for (let i = 0, at = t; i < part.length; i += 2) {
    const f = hz(part[i]) * 2;
    tone(ctx, out, f, at, 0.3, 1.5);
    tone(ctx, out, f * 3.01, at, 0.05, 0.35); // the bright tick of a music-box tine
    at += Number(part[i + 1]) * BEAT;
  }
  const [root, ...rest] = TRIADS[CHORDS[bar]];
  for (const b of [0, 2]) tone(ctx, out, hz(root), t + b * BEAT, 0.2, 0.9);
  for (const b of [1, 3]) for (const n of rest) tone(ctx, out, hz(n), t + b * BEAT, 0.06, 0.6);
  for (let b = 0; b < 4; b++) sleigh(ctx, out, t + b * BEAT, b % 2 ? 0.16 : 0.09);
}

let ctx: AudioContext | null = null;
let master: GainNode;
let timer = 0;
let bar = 0;
let next = 0;
let wanted = false;

const fill = () => {
  while (next < ctx!.currentTime + 1) {
    playBar(ctx!, master, bar, next);
    bar = (bar + 1) % TUNE.length;
    next += BAR;
  }
};

const run = async () => {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    next = ctx.currentTime + 0.1;
  }
  await ctx.resume();
  if (!wanted || document.hidden) return;
  master.gain.setTargetAtTime(LEVEL, ctx.currentTime, 0.25);
  clearInterval(timer);
  fill();
  timer = window.setInterval(fill, 250);
};

const halt = () => {
  clearInterval(timer);
  // freezing the clock keeps our place in the song
  void ctx?.suspend();
};

/** Call from a tap, click or key press: browsers keep sound off until then. */
export function startMusic() {
  wanted = true;
  void run();
}
export function stopMusic() {
  wanted = false;
  halt();
}
/** Quiet while the tab or app is in the background. */
export function followVisibility() {
  const f = () => wanted && (document.hidden ? halt() : void run());
  document.addEventListener('visibilitychange', f);
  return () => document.removeEventListener('visibilitychange', f);
}
