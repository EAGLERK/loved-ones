import { useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Check, Copy, Eye, Gift, Mail, MessageCircle, Plus, Share2 } from 'lucide-react';
import { useDraft } from '../lib/store';
import { GIFT_CARD_STORES, NEW_YEAR, WRAPS } from '../lib/catalog';
import { deliveryOptions, encodeGift, formatDay, giftUrl, newId } from '../lib/gift';
import type { Gift as GiftData, Occasion } from '../lib/types';

type Errors = Partial<Record<'to' | 'from' | 'contact' | 'cardStore' | 'cardStoreName' | 'cardCode', string>>;

/** Step 3: who the cake is for, when they can open it, the paper, then the link. */
export default function SendPanel({ onStartOver }: { onStartOver: () => void }) {
  const { draft, set } = useDraft();
  const { send, cake } = draft;
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ to: string; from: string; token: string; contact: string; deliver: string; card: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const days = useMemo(deliveryOptions, []);
  const upd = (patch: Partial<typeof send>) => {
    set((d) => ({ ...d, send: { ...d.send, ...patch } }));
    // a field's error goes away as soon as it is edited
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in patch))));
  };
  const setOccasion = (o: Occasion) =>
    set((d) => ({
      ...d,
      occasion: o,
      send: { ...d.send, wrap: o === 'newyear' && d.send.wrap === 'berry' ? 'midnight' : o === 'christmas' && d.send.wrap === 'midnight' ? 'berry' : d.send.wrap },
    }));

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    const e: Errors = {};
    if (!send.to.trim()) e.to = 'Add their name so the cake says who it is for.';
    if (!send.from.trim()) e.from = 'Add your name so they know who made it.';
    const c = send.contact.trim();
    if (c && !/^\+?[\d\s-]{10,15}$/.test(c) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) e.contact = 'Enter a phone number (10+ digits) or an email address, or leave it empty.';
    if (send.withCard) {
      if (!send.cardStore) e.cardStore = 'Pick the store, so they know where to use it.';
      else if (send.cardStore === 'Other' && !send.cardStoreName.trim()) e.cardStoreName = 'Type the store name.';
      if (!send.cardCode.trim()) e.cardCode = 'Paste the code or redeem link from the gift card you bought.';
    }
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) return document.getElementById(`f-${first}`)?.focus();
    setBusy(true);
    const gift: GiftData = {
      v: 1,
      id: newId(),
      kind: 'cake',
      occasion: draft.occasion,
      cake,
      to: send.to.trim(),
      from: send.from.trim(),
      note: send.note.trim(),
      wrap: send.wrap,
      deliver: send.deliver,
      createdAt: Date.now(),
      ...(send.withCard && { giftCard: { store: send.cardStore === 'Other' ? send.cardStoreName.trim() : send.cardStore, amount: send.cardAmount.trim(), code: send.cardCode.trim() } }),
    };
    const token = await encodeGift(gift);
    setBusy(false);
    setSent({ to: gift.to, from: gift.from, token, contact: c, deliver: gift.deliver, card: !!gift.giftCard });
  };

  if (sent) {
    const url = giftUrl(sent.token);
    const text = `${sent.from} made you a cake${sent.card ? ', with a gift card inside' : ''}. Open it here: ${url}`;
    const isEmail = sent.contact.includes('@');
    const phone = sent.contact.replace(/[^\d]/g, '');
    const wa = `https://wa.me/${!isEmail && phone ? (phone.length === 10 ? '91' + phone : phone) : ''}?text=${encodeURIComponent(text)}`;
    const mail = `mailto:${isEmail ? sent.contact : ''}?subject=${encodeURIComponent('A cake for you')}&body=${encodeURIComponent(text)}`;
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch {
        prompt('Copy this link', url);
      }
    };
    return (
      <section className="send-panel" aria-labelledby="send-title">
        <h2 id="send-title">Wrapped for {sent.to}</h2>
        <p className="send-lede">
          {sent.deliver ? `It stays wrapped until ${formatDay(sent.deliver)}. ` : ''}
          Send them this link. They unwrap the cake in their browser, no app needed.
        </p>
        <div className="send-share">
          <a className="send-btn primary" href={wa} target="_blank" rel="noopener">
            <MessageCircle size={17} aria-hidden="true" /> WhatsApp
          </a>
          <a className="send-btn" href={mail}>
            <Mail size={17} aria-hidden="true" /> Email
          </a>
          {typeof navigator.share === 'function' && (
            <button type="button" className="send-btn" onClick={() => navigator.share({ title: 'A cake for you', text, url }).catch(() => null)}>
              <Share2 size={17} aria-hidden="true" /> More apps
            </button>
          )}
          <button type="button" className="send-btn" onClick={copy}>
            {copied ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />} {copied ? 'Link copied' : 'Copy link'}
          </button>
        </div>
        <span className="sr-only" aria-live="polite">
          {copied ? 'Link copied' : ''}
        </span>
        <a className="send-link" href={`#/open/${sent.token}`} target="_blank" rel="noopener">
          <Eye size={15} aria-hidden="true" /> See what {sent.to} will see
        </a>
        <button type="button" className="send-btn again" onClick={onStartOver}>
          <Plus size={16} aria-hidden="true" /> Make another cake
        </button>
      </section>
    );
  }

  return (
    <section className="send-panel" aria-labelledby="send-title">
      <h2 id="send-title">Send it</h2>
      <form onSubmit={submit} noValidate>
        <Field id="to" label="Their name" error={errors.to}>
          <input id="f-to" value={send.to} maxLength={40} autoComplete="off" onChange={(e) => upd({ to: e.target.value })} />
        </Field>
        <Field id="from" label="Your name" error={errors.from}>
          <input id="f-from" value={send.from} maxLength={40} autoComplete="name" onChange={(e) => upd({ from: e.target.value })} />
        </Field>
        <Field id="note" label="A note with the cake" hint="Optional">
          <textarea id="f-note" rows={2} maxLength={200} value={send.note} onChange={(e) => upd({ note: e.target.value })} />
        </Field>
        <Field id="contact" label="Their phone or email" hint="Optional. Opens WhatsApp or email with the link ready." error={errors.contact}>
          <input id="f-contact" inputMode="email" value={send.contact} maxLength={60} autoComplete="off" onChange={(e) => upd({ contact: e.target.value })} />
        </Field>

        <Choices label="For">
          <Chip on={draft.occasion === 'christmas'} onClick={() => setOccasion('christmas')}>
            Christmas
          </Chip>
          <Chip on={draft.occasion === 'newyear'} onClick={() => setOccasion('newyear')}>
            New Year {NEW_YEAR}
          </Chip>
        </Choices>

        <Choices label="They can open it">
          <Chip on={!send.deliver} onClick={() => upd({ deliver: '' })}>
            Right away
          </Chip>
          {days.map((o) => (
            <Chip key={o.id} on={send.deliver === o.id} onClick={() => upd({ deliver: o.id })}>
              {o.label}
            </Chip>
          ))}
        </Choices>

        <Choices label="Wrapping paper">
          {WRAPS.map((w) => (
            <button key={w.id} type="button" className={'send-wrap' + (send.wrap === w.id ? ' on' : '')} aria-pressed={send.wrap === w.id} onClick={() => upd({ wrap: w.id })}>
              <span className={`wrap-swatch wrap-${w.id}`} aria-hidden="true">
                <i />
              </span>
              {w.name}
            </button>
          ))}
        </Choices>

        <Choices label="Gift card">
          <Chip on={!send.withCard} onClick={() => upd({ withCard: false })}>
            No gift card
          </Chip>
          <Chip on={send.withCard} onClick={() => upd({ withCard: true })}>
            <Gift size={15} strokeWidth={1.8} aria-hidden="true" /> Add one I bought
          </Chip>
        </Choices>
        {send.withCard && (
          <div className="send-card">
            <div className="send-card-row">
              <Field id="cardStore" label="Store" error={errors.cardStore}>
                <select id="f-cardStore" value={send.cardStore} onChange={(e) => upd({ cardStore: e.target.value })}>
                  <option value="" disabled>
                    Choose a store
                  </option>
                  {GIFT_CARD_STORES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                  <option value="Other">Other…</option>
                </select>
              </Field>
              <Field id="cardAmount" label="Value" optional>
                <input id="f-cardAmount" value={send.cardAmount} maxLength={16} placeholder="₹1,000" autoComplete="off" onChange={(e) => upd({ cardAmount: e.target.value })} />
              </Field>
            </div>
            {send.cardStore === 'Other' && (
              <Field id="cardStoreName" label="Store name" error={errors.cardStoreName}>
                <input id="f-cardStoreName" value={send.cardStoreName} maxLength={40} autoComplete="off" onChange={(e) => upd({ cardStoreName: e.target.value })} />
              </Field>
            )}
            <Field id="cardCode" label="Code or redeem link" error={errors.cardCode} hint="Buy the card from the store first. Anyone with the gift link can see this code, so send the link only to them.">
              <input id="f-cardCode" value={send.cardCode} maxLength={300} spellCheck={false} autoComplete="off" onChange={(e) => upd({ cardCode: e.target.value })} />
            </Field>
          </div>
        )}

        <button type="submit" className="send-btn primary block" disabled={busy}>
          {busy ? 'Wrapping…' : 'Wrap it and get the link'}
        </button>
      </form>
    </section>
  );
}

function Field({ id, label, hint, error, optional, children }: { id: string; label: string; hint?: string; error?: string; optional?: boolean; children: ReactNode }) {
  return (
    <div className={'send-field' + (error ? ' has-error' : '')}>
      <label htmlFor={`f-${id}`}>
        {label}
        {optional && <span className="send-opt"> optional</span>}
      </label>
      {children}
      {error ? (
        <p className="send-error" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="send-hint">{hint}</p>
      ) : null}
    </div>
  );
}

function Choices({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="send-choices">
      <legend>{label}</legend>
      <div>{children}</div>
    </fieldset>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={'dock-pill' + (on ? ' on' : '')} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  );
}
