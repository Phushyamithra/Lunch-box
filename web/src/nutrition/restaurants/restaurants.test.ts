import { describe, expect, it } from 'vitest';
import { cbDefaults, cbGroups, cbTotal, CB_SIDES } from './californiaBurrito';
import { MENU, inferDiet, optionNutrients, searchMenu } from './index';

describe('restaurant menus', () => {
  it('has unique ids and every option has numbers', () => {
    expect(new Set(MENU.map((i) => i.id)).size).toBe(MENU.length);
    for (const i of MENU) for (const o of i.options) for (const k of ['kcal', 'protein', 'carbs', 'fat'] as const) expect(Number.isFinite(o[k]), `${i.id} ${o.label} ${k}`).toBe(true);
    expect(MENU.filter((i) => i.chain === 'mcdonalds').length).toBe(76);
    expect(MENU.filter((i) => i.chain === 'dominos').length).toBeGreaterThan(60);
  });

  it('every Domino’s row adds up (catches transcription slips)', () => {
    // Calories should match 4/4/9 within 6% (the sheet's own rounding).
    const off = MENU.filter((i) => i.chain === 'dominos').flatMap((i) =>
      i.options.filter((o) => Math.abs(4 * o.protein + 4 * o.carbs + 9 * o.fat - o.kcal) > Math.max(10, o.kcal * 0.06)).map((o) => `${i.name} ${o.label}: ${o.kcal}`),
    );
    expect(off).toEqual([]);
  });

  it('McDonald’s rows match the booklet’s own energy, except two items the booklet itself publishes that way', () => {
    const off = MENU.filter((i) => i.chain === 'mcdonalds').flatMap((i) =>
      i.options.filter((o) => o.kcal > 30 && Math.abs(4 * o.protein + 4 * o.carbs + 9 * o.fat - o.kcal) > o.kcal * 0.12).map(() => i.name),
    );
    expect(off.sort()).toEqual(['Chipotle Cheesy Dip', 'McSwirl Mango dip']);
  });

  it('logs by serving or by slice', () => {
    const marg = MENU.find((i) => i.name === 'Margherita')!;
    const medium = marg.options.find((o) => o.label === 'Medium · New Hand Tossed')!;
    expect(medium.slices).toBe(3);
    expect(optionNutrients(medium, 1, 'serving').kcal).toBe(581);
    expect(optionNutrients(medium, 2, 'slice').kcal).toBe(387); // 2 of the 3 slices
    expect(optionNutrients(MENU.find((i) => i.name === 'McVeggie Burger')!.options[0], 1, 'serving')).toMatchObject({ kcal: 388, protein: 10.2, sodium_mg: 706 });
  });

  it('marks veg / egg / non-veg and finds items by name or chain', () => {
    expect(inferDiet('McSpicy Chicken Burger')).toBe('nonveg');
    expect(inferDiet('McEgg Burger')).toBe('egg');
    expect(inferDiet('McAloo Tikki')).toBe('veg');
    expect(searchMenu('mcveggie').map((i) => `${i.chain}: ${i.name}`)).toEqual(['mcdonalds: McVeggie Burger', 'mcdonalds-ws: McVeggie Burger', 'mcdonalds-ws: McVeggie Double Patty Burger']);
    expect(searchMenu('dominos farmhouse').map((i) => i.name)).toEqual(['Farmhouse']);
    expect(searchMenu('')).toEqual([]);
  });
});

describe('Taco Bell and McDonald’s West & South', () => {
  it('carries every row of both sheets that has a name and sane values', () => {
    expect(MENU.filter((i) => i.chain === 'taco-bell').length).toBe(105);
    const ws = MENU.filter((i) => i.chain === 'mcdonalds-ws');
    expect(ws.length).toBe(116);
    expect(ws.reduce((a, i) => a + i.options.length, 0)).toBe(165);
  });

  it('every row adds up to its calories (catches transcription slips)', () => {
    const off = MENU.filter((i) => i.chain === 'taco-bell' || i.chain === 'mcdonalds-ws').flatMap((i) =>
      i.options.filter((o) => o.kcal > 30 && Math.abs(4 * o.protein + 4 * o.carbs + 9 * o.fat - o.kcal) > o.kcal * 0.15).map((o) => `${i.name} ${o.label}`),
    );
    expect(off).toEqual([]);
    // No serving holds more protein, carbs and fat than it weighs.
    const heavy = MENU.filter((i) => i.chain === 'taco-bell' || i.chain === 'mcdonalds-ws').flatMap((i) =>
      i.options.filter((o) => o.grams && o.protein + o.carbs + o.fat > o.grams * 1.02).map((o) => `${i.name} ${o.label}`),
    );
    expect(heavy).toEqual([]);
  });

  it('McCafé lattes and cappuccinos come by size, as printed', () => {
    const latte = searchMenu('mcdonalds west latte').find((i) => i.name === 'Latte')!;
    expect(latte.options.map((o) => o.label)).toEqual(['Small', 'Regular', 'Large']);
    expect(latte.options[0]).toMatchObject({ grams: 236.5, kcal: 147.72, protein: 7.12 });
    expect(searchMenu('cappuccino').some((i) => i.chain === 'mcdonalds-ws' && i.name === 'Cappuccino')).toBe(true);
  });

  it('marks Taco Bell veg and non-veg from the item names', () => {
    const tb = (n: string) => MENU.find((i) => i.chain === 'taco-bell' && i.name === n)!;
    expect(tb('Naked Chicken Taco').diet).toBe('nonveg');
    expect(tb('Crunchy Taco Supreme Veg').diet).toBe('veg');
    expect(tb('Smokin Grilled NCT').diet).toBe('nonveg');
    expect(tb('Banger Protein Salad - Veg').options[0].sugar).toBeNull(); // printed as BLQ
  });
});

describe('California Burrito builder', () => {
  it('offers the chain’s choices for each meal and size', () => {
    const groups = cbGroups('burrito', 'regular').map((g) => g.key);
    expect(groups).toEqual(['tortilla', 'proteins', 'rice', 'beans', 'toppings', 'extraFillings', 'extraToppings', 'makeItRich']);
    expect(cbGroups('salad', 'regular').some((g) => g.key === 'dressing')).toBe(true);
  });

  it('adds up exactly what you pick (tortilla always included)', () => {
    const total = cbTotal({
      meal: 'burrito',
      size: 'regular',
      picks: { proteins: ['GRILLED BARBEQUE CHICKEN'], rice: ['BROWN RICE'], beans: ['BLACK BEANS'], toppings: ['SOUR CREAM', 'CHEESE'] },
    });
    // 142 tortilla + 190 + 135 + 94 + 57 + 23
    expect(total.kcal).toBe(641);
    expect(total.protein).toBeCloseTo(3.7 + 21.4 + 2.8 + 4.9 + 0.5 + 1.2, 1);
    expect(total.parts).toContain('brown rice');
  });

  it('starts from a sensible default and lists sides', () => {
    expect(Object.keys(cbDefaults('ricebowl', 'regular'))).toEqual(['proteins', 'rice', 'beans']);
    expect(CB_SIDES.length).toBe(12);
  });
});
