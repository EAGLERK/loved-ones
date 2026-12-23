import type { CakeDesign, CakeShape, CakeSize, CardTheme, Flavour, Occasion, WrapId, Border, Topping } from './types';

export const ICINGS = [
  { id: '#c22d35', name: 'Berry red' },
  { id: '#f4eee2', name: 'Snow white' },
  { id: '#2f5a3c', name: 'Pine green' },
  { id: '#1d2b4c', name: 'Midnight' },
  { id: '#d6ad62', name: 'Gold' },
  { id: '#e8a4a7', name: 'Blush' },
  { id: '#5a3322', name: 'Cocoa' },
];

export const PIPES = [
  { id: '#fbf7ef', name: 'White' },
  { id: '#c22d35', name: 'Red' },
  { id: '#3f7a50', name: 'Green' },
  { id: '#e2bb6c', name: 'Gold' },
  { id: '#4a2a1c', name: 'Chocolate' },
];

export const SHAPES: { id: CakeShape; name: string }[] = [
  { id: 'round', name: 'Round' },
  { id: 'square', name: 'Square' },
  { id: 'heart', name: 'Heart' },
];

/** Stores in the gift card dropdown; anything else goes through Other. */
export const GIFT_CARD_STORES = ['Amazon', 'Flipkart', 'Myntra', 'Nykaa', 'Swiggy', 'Zomato', 'Starbucks', 'BookMyShow', 'Apple', 'Google Play', 'Croma', 'Tanishq'];

export const SIZES: { id: CakeSize; name: string; scale: number }[] = [
  { id: 'half', name: 'Small', scale: 0.84 },
  { id: 'one', name: 'Medium', scale: 0.93 },
  { id: 'two', name: 'Large', scale: 1 },
];

export const FLAVOURS: { id: Flavour; name: string; sponge: string; crumb: string }[] = [
  { id: 'chocolate', name: 'Dark chocolate', sponge: '#4a2a1c', crumb: '#2f1a11' },
  { id: 'redvelvet', name: 'Red velvet', sponge: '#7d1f24', crumb: '#5a1519' },
  { id: 'vanilla', name: 'Vanilla bean', sponge: '#e3c793', crumb: '#c9a76c' },
  { id: 'plum', name: 'Rum & plum', sponge: '#4b2228', crumb: '#2f1418' },
];

export const BORDERS: { id: Border; name: string }[] = [
  { id: 'none', name: 'None' },
  { id: 'pearls', name: 'Pearls' },
  { id: 'shells', name: 'Shells' },
];

export const TOPPINGS: { id: Topping; name: string }[] = [
  { id: 'sprinkles', name: 'Sprinkles' },
  { id: 'holly', name: 'Holly' },
  { id: 'stars', name: 'Gold stars' },
  { id: 'snowflakes', name: 'Snowflakes' },
];

export const CARD_THEMES: { id: CardTheme; name: string; occasion: Occasion | 'any' }[] = [
  { id: 'ornament', name: 'Ornament', occasion: 'christmas' },
  { id: 'evergreen', name: 'Evergreen', occasion: 'christmas' },
  { id: 'snowfall', name: 'Snowfall', occasion: 'any' },
  { id: 'midnight', name: 'Midnight', occasion: 'newyear' },
  { id: 'sparkler', name: 'Sparkler', occasion: 'newyear' },
];

export const WRAPS: { id: WrapId; name: string; ribbon: string }[] = [
  { id: 'berry', name: 'Berry dots', ribbon: 'Gold ribbon' },
  { id: 'pine', name: 'Pine trees', ribbon: 'Red ribbon' },
  { id: 'midnight', name: 'Midnight stars', ribbon: 'Gold ribbon' },
  { id: 'kraft', name: 'Brown paper', ribbon: 'Red twine' },
];

export const NEW_YEAR = new Date().getMonth() === 11 ? new Date().getFullYear() + 1 : new Date().getFullYear();

export const MAX_LAYERS = 4;

/** A new cake starts as an empty board: every part is added by the person decorating it. */
export function defaultCake(occasion: Occasion): CakeDesign {
  return {
    shape: 'round',
    size: 'one',
    flavour: occasion === 'christmas' ? 'redvelvet' : 'chocolate',
    icing: occasion === 'christmas' ? '#c22d35' : '#1d2b4c',
    pipe: occasion === 'christmas' ? '#fbf7ef' : '#e2bb6c',
    border: 'none',
    toppings: [],
    message: '',
    script: 'script',
    strokes: [],
    seed: Math.floor(Math.random() * 1e6),
    layers: 0,
    iced: false,
  };
}

/** A finished example cake, for the home page. */
export function sampleCake(occasion: Occasion): CakeDesign {
  return {
    ...defaultCake(occasion),
    layers: 3,
    iced: true,
    border: 'pearls',
    toppings: occasion === 'christmas' ? ['holly'] : ['stars', 'sprinkles'],
    message: occasion === 'christmas' ? 'Merry Christmas' : `Happy ${NEW_YEAR}`,
  };
}

export const defaultWish = (o: Occasion, to = '') =>
  o === 'christmas'
    ? `Wishing you${to ? `, ${to},` : ''} a warm and cosy Christmas, and plenty of cake.`
    : `Here's to a brilliant ${NEW_YEAR}${to ? `, ${to}` : ''}. So glad you're in my life.`;
