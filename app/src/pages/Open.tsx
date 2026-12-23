import { useCallback, useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import WrappedBox from '../components/WrappedBox';
import CakeCanvas from '../components/CakeCanvas';
import GiftCard from '../components/GiftCard';
import Snow from '../components/Snow';
import GiftCardReveal from '../components/GiftCardReveal';
import { decodeGift } from '../lib/gift';
import type { Gift } from '../lib/types';
import { LogoMark } from '../components/LogoMark';
import { formatDay } from '../lib/gift';

type State = { status: 'loading' } | { status: 'bad' } | { status: 'ok'; gift: Gift };

function daysUntil(day: string) {
  if (!day) return 0;
  const target = new Date(day + 'T00:00:00').getTime();
  return Math.ceil((target - Date.now()) / 86400000);
}

export default function Open({ token }: { token: string }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [early, setEarly] = useState(false);
  const [opened, setOpened] = useState(false);
  const [replay, setReplay] = useState(0);

  useEffect(() => {
    decodeGift(token).then((g) => setState(g ? { status: 'ok', gift: g } : { status: 'bad' }));
  }, [token]);

  useEffect(() => {
    if (state.status === 'ok') document.documentElement.dataset.occasion = state.gift.occasion;
  }, [state]);

  const onOpened = useCallback(() => setOpened(true), []);

  if (state.status === 'loading') return <div className="open-page" aria-busy="true" />;

  if (state.status === 'bad')
    return (
      <div className="open-page">
        <div className="empty">
          <h1>This gift link looks incomplete</h1>
          <p>Part of the link may have been cut off when it was copied. Ask the sender to send it again.</p>
          <a className="btn primary" href="#/">
            Go to Loved Ones
          </a>
        </div>
      </div>
    );

  const g = state.gift;
  const wait = daysUntil(g.deliver);
  const locked = wait > 0 && !early;

  return (
    <div className="open-page">
      <Snow gold={g.occasion === 'newyear'} count={90} />
      <header className="open-head">
        <a className="logo" href="#/">
          <LogoMark />
          <span>Loved Ones</span>
        </a>
      </header>

      {!opened ? (
        locked ? (
          <section className="open-locked">
            <div className="ub-title">
              <h1 className="ub-title-main">A gift from {g.from}.</h1>
              <p className="ub-title-sub">
                It's wrapped and waiting. You can open it on {formatDay(g.deliver)}, {wait === 1 ? 'tomorrow' : `in ${wait} days`}.
              </p>
            </div>
            <WrappedBox wrap={g.wrap} toName={g.to} fromName={g.from} preview />
            <div className="ub-bar on">
              <button type="button" className="btn ghost" onClick={() => setEarly(true)}>
                I can't wait, open it now
              </button>
            </div>
          </section>
        ) : (
          <WrappedBox
            wrap={g.wrap}
            toName={g.to}
            fromName={g.from}
            title={`A gift from ${g.from}.`}
            subtitle="Wrapped by hand. Open it the same way."
            openCaption={g.kind === 'cake' ? `${g.from} decorated this cake for you${g.giftCard ? ', and tucked a gift card in with it' : ''}.` : `${g.from} made you a card.`}
            gift={
              g.kind === 'cake' && g.cake ? (
                <CakeCanvas design={g.cake} replay="all" replayKey={1} label={`A cake from ${g.from}${g.cake.message ? ` that says ${g.cake.message}` : ''}`} />
              ) : g.card ? (
                <GiftCard card={g.card} to={g.to} from={g.from} />
              ) : null
            }
            openBar={
              <>
                {g.note && (
                  <p className="ub-note">
                    “{g.note}”<cite>{g.from}</cite>
                  </p>
                )}
                <button type="button" className="btn primary" onClick={onOpened}>
                  Take it out
                </button>
                <a className="btn ghost" href="#/">
                  Send one back
                </a>
              </>
            }
          />
        )
      ) : (
        <section className={'reveal' + (g.giftCard ? ' has-side' : '')}>
          <div className="reveal-pair">
            <div className="reveal-col">
              {g.kind === 'cake' && g.cake ? (
                <>
                  <div className="reveal-cake wood">
                    <CakeCanvas settle design={g.cake} replay="all" replayKey={replay} label={`A cake from ${g.from}${g.cake.message ? ` that says ${g.cake.message}` : ''}`} />
                  </div>
                  <button type="button" className="chip-btn" onClick={() => setReplay((r) => r + 1)}>
                    <Play size={16} aria-hidden="true" /> Watch it piped again
                  </button>
                </>
              ) : g.card ? (
                <div className="reveal-card">
                  <GiftCard card={g.card} to={g.to} from={g.from} />
                </div>
              ) : null}
            </div>

            {/* with a gift card, the card and the note sit beside the cake on wide screens */}
            {(g.giftCard || g.note) && (
              <div className="reveal-col">
                {g.giftCard && <GiftCardReveal card={g.giftCard} from={g.from} />}
                {g.note && (
                  <figure className="note">
                    <blockquote>{g.note}</blockquote>
                    <figcaption>{g.from}</figcaption>
                  </figure>
                )}
              </div>
            )}
          </div>
          <a className="btn secondary" href="#/">
            Send one back
          </a>
        </section>
      )}
    </div>
  );
}
