import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { CakeDesign, Occasion, WrapId } from './types';
import { defaultCake } from './catalog';


export interface SendForm {
  to: string;
  from: string;
  contact: string;
  note: string;
  wrap: WrapId;
  deliver: string;
  withCard: boolean;
  cardStore: string;
  /** typed store name when the dropdown is on Other */
  cardStoreName: string;
  cardAmount: string;
  cardCode: string;
}

interface Draft {
  occasion: Occasion;
  cake: CakeDesign;
  send: SendForm;
}

function initial(): Draft {
  const occasion: Occasion = new Date().getMonth() === 11 && new Date().getDate() > 26 ? 'newyear' : 'christmas';
  return {
    occasion,
    cake: defaultCake(occasion),
    send: { to: '', from: '', contact: '', note: '', wrap: occasion === 'christmas' ? 'berry' : 'midnight', deliver: '', withCard: false, cardStore: '', cardStoreName: '', cardAmount: '', cardCode: '' },
  };
}

const Ctx = createContext<{ draft: Draft; set: (fn: (d: Draft) => Draft) => void } | null>(null);

export function DraftProvider({ children }: { children: ReactNode }) {
  // nothing is remembered between visits: each load starts a new cake and an empty form
  const [draft, setDraft] = useState<Draft>(initial);
  // clear what older versions saved on this device
  useEffect(() => localStorage.removeItem('lo.draft'), []);
  useEffect(() => {
    document.documentElement.dataset.occasion = draft.occasion;
  }, [draft.occasion]);
  return <Ctx.Provider value={{ draft, set: setDraft }}>{children}</Ctx.Provider>;
}

export function useDraft() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useDraft outside provider');
  return c;
}

export function resetDraft(occasion: Occasion): Draft {
  const d = initial();
  return { ...d, occasion, cake: defaultCake(occasion) };
}
