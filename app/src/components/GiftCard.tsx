import type { CardDesign } from '../lib/types';

interface Props {
  card: CardDesign;
  to?: string;
  from?: string;
  className?: string;
}

/** The face of a gift card. Pure markup so it can sit in a studio, a list or a gift reveal. */
export default function GiftCard({ card, to, from, className = '' }: Props) {
  return (
    <article className={`gift-card theme-${card.theme} ${className}`} aria-label={`${card.headline || 'Greeting'} card${to ? ` for ${to}` : ''}`}>
      <CardArt theme={card.theme} />
      <span className="gc-to">{to ? `Dear ${to},` : 'Dear you,'}</span>
      <h3 className="gc-headline">{card.headline || 'For you'}</h3>
      {card.wish ? <p className="gc-wish">{card.wish}</p> : null}
      <span className="gc-from">{from ? `With love, ${from}` : 'With love'}</span>
    </article>
  );
}

function CardArt({ theme }: { theme: CardDesign['theme'] }) {
  if (theme === 'ornament')
    return (
      <svg className="gc-art" viewBox="0 0 320 200" aria-hidden="true">
        <line x1="250" y1="0" x2="250" y2="58" stroke="#e2bb6c" strokeWidth="1.5" />
        <rect x="241" y="56" width="18" height="12" rx="2" fill="#e2bb6c" />
        <circle cx="250" cy="110" r="44" fill="#e9ddc6" />
        <circle cx="250" cy="110" r="44" fill="url(#ornShine)" />
        <path d="M208 98 Q250 112 292 98" stroke="#b8262f" strokeWidth="5" fill="none" />
        <path d="M207 120 Q250 134 293 120" stroke="#b8262f" strokeWidth="5" fill="none" />
        <defs>
          <radialGradient id="ornShine" cx="0.35" cy="0.3" r="0.8">
            <stop offset="0" stopColor="#fff" stopOpacity="0.7" />
            <stop offset="1" stopColor="#000" stopOpacity="0.15" />
          </radialGradient>
        </defs>
      </svg>
    );
  if (theme === 'evergreen')
    return (
      <svg className="gc-art" viewBox="0 0 320 200" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <g key={i} transform={`translate(${200 + i * 38} ${60 + (i % 2) * 26}) scale(${1 - i * 0.12})`}>
            <polygon points="30,0 58,44 44,44 66,80 -6,80 16,44 2,44" fill={i === 1 ? '#3f7a50' : '#2f5f3e'} />
            <rect x="26" y="80" width="8" height="12" fill="#5a3322" />
          </g>
        ))}
      </svg>
    );
  if (theme === 'snowfall')
    return (
      <svg className="gc-art" viewBox="0 0 320 200" aria-hidden="true">
        {Array.from({ length: 26 }, (_, i) => (
          <circle key={i} cx={(i * 73) % 320} cy={(i * 41) % 200} r={1 + (i % 3)} fill="#fff" opacity={0.35 + (i % 4) * 0.12} />
        ))}
        <path d="M0 170 Q80 150 160 168 T320 160 V200 H0 Z" fill="#f4eee2" opacity="0.9" />
      </svg>
    );
  if (theme === 'midnight')
    return (
      <svg className="gc-art" viewBox="0 0 320 200" aria-hidden="true">
        <circle cx="262" cy="56" r="26" fill="#e2bb6c" />
        <circle cx="274" cy="48" r="24" fill="#141c33" />
        {Array.from({ length: 18 }, (_, i) => (
          <circle key={i} cx={(i * 97) % 320} cy={(i * 53) % 120} r={i % 5 === 0 ? 1.8 : 1} fill="#e2bb6c" opacity="0.8" />
        ))}
      </svg>
    );
  return (
    <svg className="gc-art" viewBox="0 0 320 200" aria-hidden="true">
      <g transform="translate(250 70)">
        {Array.from({ length: 16 }, (_, i) => {
          const a = (i / 16) * Math.PI * 2;
          const r = i % 2 ? 34 : 50;
          return <line key={i} x1={Math.cos(a) * 8} y1={Math.sin(a) * 8} x2={Math.cos(a) * r} y2={Math.sin(a) * r} stroke="#f2cf7d" strokeWidth={i % 2 ? 1.2 : 2} strokeLinecap="round" />;
        })}
        <circle r="5" fill="#fff4d6" />
      </g>
    </svg>
  );
}
