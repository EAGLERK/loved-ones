export type Occasion = 'christmas' | 'newyear';
export type CakeShape = 'round' | 'square' | 'heart';
export type CakeSize = 'half' | 'one' | 'two';
export type Flavour = 'chocolate' | 'redvelvet' | 'vanilla' | 'plum';
export type Border = 'none' | 'pearls' | 'shells';
export type Topping = 'sprinkles' | 'holly' | 'stars' | 'snowflakes';
export type ScriptStyle = 'script' | 'print';

/** A piped line the sender drew by hand. Points are in the 600×600 cake space. */
export type Stroke = { color: string; pts: number[] };

export interface CakeDesign {
  shape: CakeShape;
  size: CakeSize;
  flavour: Flavour;
  icing: string;
  pipe: string;
  border: Border;
  toppings: Topping[];
  message: string;
  script: ScriptStyle;
  strokes: Stroke[];
  seed: number;
  /** Sponge layers stacked on the board, 0 to 4. 0 means the board is still empty. */
  layers: number;
  /** Flavour of each sponge layer, bottom first. Older cakes without it use `flavour` throughout. */
  layerFlavours?: Flavour[];
  /** Whether the top has been flooded with icing yet. */
  iced: boolean;
}

export type CardTheme = 'ornament' | 'evergreen' | 'snowfall' | 'midnight' | 'sparkler';

export interface CardDesign {
  theme: CardTheme;
  headline: string;
  wish: string;
}

export type WrapId = 'berry' | 'pine' | 'midnight' | 'kraft';

export interface Gift {
  v: 1;
  id: string;
  kind: 'cake' | 'card';
  occasion: Occasion;
  cake?: CakeDesign;
  card?: CardDesign;
  to: string;
  from: string;
  note: string;
  wrap: WrapId;
  deliver: string;
  createdAt: number;
  /** A gift card the sender bought elsewhere; shown to the recipient after unwrapping. */
  giftCard?: GiftCardCode;
}

export interface GiftCardCode {
  store: string;
  amount: string;
  /** The code, or a link to redeem it. */
  code: string;
}
