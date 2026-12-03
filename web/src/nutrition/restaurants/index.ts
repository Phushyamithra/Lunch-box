/**
 * Indian restaurant menus with official, published nutrition only. Values
 * are never estimated here: an item is listed only if the chain publishes
 * it. Logged entries keep a snapshot, so menu updates never change past days.
 */
import type { DietType, Nutrients } from '../foodLog';
import { BK_SOURCE, BURGER_KING } from './burgerKing';
import { CB_ITEMS, CB_SIDES, CB_SOURCE } from './californiaBurrito';
import { DOMINOS, DOMINOS_SOURCE } from './dominos';
import { MCDONALDS, MCD_SOURCE } from './mcdonalds';
import { MCDONALDS_WS, MCD_WS_SOURCE } from './mcdonaldsWS';
import { PH_SOURCE, PIZZA_HUT } from './pizzaHut';
import { TACO_BELL, TB_SOURCE } from './tacoBell';
import type { Chain, ChainId, MenuItem, RawMenuItem, RawOption } from './types';

export const CHAINS: Chain[] = [
  {
    id: 'mcdonalds',
    name: "McDonald's India (North & East)",
    emoji: '🍔',
    source: MCD_SOURCE,
    coverage: 'Full booklet for North & East India (Connaught Plaza). In the West or South (Mumbai, Bengaluru, Chennai, Hyderabad…), use the West & South menu.',
  },
  {
    id: 'mcdonalds-ws',
    name: "McDonald's India (West & South)",
    emoji: '🍟',
    source: MCD_WS_SOURCE,
    coverage: 'The West & South booklet (Westlife), with McCafé: latte, cappuccino, flat white, mocha, hot chocolate, frappes and teas by size. Left out: 14 rows printed without a name (mostly breakfast, in the North & East menu) and 2 with impossible values (Veg Nuggets 2 pc, ketchup sachet).',
  },
  {
    id: 'dominos',
    name: "Domino's India",
    emoji: '🍕',
    source: DOMINOS_SOURCE,
    coverage: 'Pizzas by size and crust, sides, pastas and desserts from the official sheet. Each pizza serving is a set number of slices; log by slice if you ate less.',
  },
  {
    id: 'pizza-hut',
    name: 'Pizza Hut India',
    emoji: '🍕',
    source: PH_SOURCE,
    coverage: 'The official booklet (Sep 2026): pan pizzas (Personal, Medium, Large), Thin ’n Crispy, Ultimate Cheese, Spicy Range (veg and non-veg), Half n Half, Golden Hand Stretched, Flatzz, melts, garlic breads, wings, pastas, sides, desserts, drinks and dips. Each pizza is the whole pizza with its slice count; log by slice if you shared. Crust upgrades are add-ons on top of the pizza. Left out: 9 rows whose printed calories don’t match their own macros (e.g. Spicy Baked Chicken Wings, Choco Volcano).',
  },
  {
    id: 'burger-king',
    name: 'Burger King India',
    emoji: '👑',
    source: BK_SOURCE,
    coverage: 'The official sheet (2 Nov 2026): burgers and Whoppers, tacos and wraps, fries and sides by size, nuggets and wings by pieces, dips, desserts, coffee, shakes and drinks. Left out: rows whose printed calories don’t match their own macros (Veg Whopper Double Patty, Paneer Royale Wrap, Saucy Fries, Fiery Hell Dip, Boneless Chicken Wings, Choco Lava Cake, Thums Up Medium) and a Fantastic Fizz 550 ml row printed with the 450 ml values.',
  },
  {
    id: 'california-burrito',
    name: 'California Burrito',
    emoji: '🌯',
    source: CB_SOURCE,
    coverage: 'Build your burrito or bowl from the chain’s own per-ingredient values, plus sides, desserts (Chocodilla, Churros), quesadillas, Overcrowded tacos, nachos and munchies, and dips. Build-your-own tacos (one / three) aren’t covered yet.',
  },
  {
    id: 'taco-bell',
    name: 'Taco Bell India',
    emoji: '🌮',
    source: TB_SOURCE,
    coverage: 'Every item on the official sheet (105): tacos, burritos and crunchwraps, quesadillas, rice bowls and salads, sides, desserts, drinks and extras. Rows marked (e) are listed separately in Taco Bell’s sheet; pick the one that matches. “BLQ” values (below the lab’s limit) are left blank.',
  },
];

/** Chains asked for that don't publish nutrition we could verify (shown, so nothing is guessed). */
export const NOT_AVAILABLE = [
  { name: 'Subway India', why: 'No official Indian nutrition chart found; third-party figures aren’t used.' },
];

export function inferDiet(name: string): DietType {
  if (/chicken|fish|filet|fillet|sausage|nugget|wings|pepperoni|keema|mutton/i.test(name)) return 'nonveg';
  if (/\begg\b|mcegg/i.test(name)) return 'egg';
  return 'veg';
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const withIds = (chain: ChainId, items: RawMenuItem[]): MenuItem[] =>
  items.map((i) => ({ ...i, id: `${chain}:${slug(i.name)}`, chain, diet: i.diet ?? inferDiet(i.name) }));

export const MENU: MenuItem[] = [
  ...withIds('mcdonalds', MCDONALDS),
  ...withIds('mcdonalds-ws', MCDONALDS_WS),
  ...withIds('dominos', DOMINOS),
  ...withIds('california-burrito', [...CB_SIDES, ...CB_ITEMS]),
  ...withIds('taco-bell', TACO_BELL),
  ...withIds('burger-king', BURGER_KING),
  ...withIds('pizza-hut', PIZZA_HUT),
];

export const chainOf = (id: ChainId): Chain => CHAINS.find((c) => c.id === id) as Chain;

/**
 * What you ate: `quantity` servings, or slices for pizzas (a serving is
 * `option.slices` slices).
 */
export function optionNutrients(option: RawOption, quantity: number, unit: 'serving' | 'slice'): Nutrients {
  const factor = unit === 'slice' ? quantity / (option.slices ?? 1) : quantity;
  const r1 = (v: number) => Math.round(v * factor * 10) / 10;
  return {
    kcal: Math.round(option.kcal * factor),
    protein: r1(option.protein),
    carbs: r1(option.carbs),
    fat: r1(option.fat),
    fibre: 0,
    sugar: option.sugar === null || option.sugar === undefined ? null : r1(option.sugar),
    sodium_mg: option.sodium_mg === null || option.sodium_mg === undefined ? null : Math.round(option.sodium_mg * factor),
  };
}

export function searchMenu(query: string, items: MenuItem[] = MENU): MenuItem[] {
  const norm = (s: string) => s.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]+/g, ' ');
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return items.filter((i) => {
    // The name also without spaces, so "crunchwrap" finds "Crunch Wrap".
    const hay = norm(`${i.name} ${chainOf(i.chain).name} ${i.category} ${i.name.replace(/[\s-]+/g, '')}`);
    return words.every((w) => hay.includes(w));
  });
}
