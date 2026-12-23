import { useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import type { GiftCardCode } from '../lib/types';

/** The gift card a sender tucked in with the cake: store, value, and the code to copy or link to open. */
export default function GiftCardReveal({ card, from }: { card: GiftCardCode; from: string }) {
  const [copied, setCopied] = useState(false);
  // only plain web links become a button; anything else is shown as a code
  const link = /^https?:\/\/\S+$/i.test(card.code) ? card.code : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(card.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the code is on screen to copy by hand */
    }
  };
  return (
    <section className="gc" aria-label={`Gift card from ${from}`}>
      <div className="gc-face">
        <p className="gc-from">A gift card from {from}</p>
        <p className="gc-store">{card.store}</p>
        {card.amount && <p className="gc-amount">{card.amount}</p>}
      </div>
      <div className="gc-redeem">
        {link ? (
          <a className="btn primary" href={link} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={16} aria-hidden="true" /> Redeem it
          </a>
        ) : (
          <>
            <code className="gc-code">{card.code}</code>
            <button type="button" className="btn ghost" onClick={copy}>
              {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />} {copied ? 'Copied' : 'Copy code'}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
