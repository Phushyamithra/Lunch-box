import { describe, expect, it } from 'vitest';
import type { Entry, Food } from './foodLog';
import { fromEntry, loggedBefore, pickForFood, pickForMenuItem, picksKcal, pickKey, togglePick, upsertPick } from './picks';
import { MENU } from './restaurants/index';

const food = (over: Partial<Food>): Food => ({
  id: 'f',
  user_id: 'u',
  name: 'Food',
  brand: null,
  diet: 'veg',
  basis: '100g',
  serving_g: null,
  portions: [],
  source: 'user',
  verification: 'user',
  parent_food_id: null,
  source_url: null,
  archived_at: null,
  kcal: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
  fibre: 0,
  sugar: null,
  sodium_mg: null,
  ...over,
});

const e = (over: Partial<Entry>): Entry => ({
  id: Math.random().toString(36),
  day: '2026-12-17',
  meal: 'lunch',
  food_id: null,
  meal_log_id: null,
  name: 'x',
  quantity: 1,
  unit: 'g',
  grams: null,
  verification: 'user',
  source: 'food',
  logged_at: '2026-12-17T12:00:00Z',
  deleted_at: null,
  kcal: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
  fibre: 0,
  sugar: null,
  sodium_mg: null,
  ...over,
});

describe('food picks', () => {
  const dal = food({ id: 'dal', name: 'Dal', kcal: 120, protein: 7, portions: [{ label: 'katori', grams: 150 }] });

  it('ticks a food at the amount you last had it, else its usual portion', () => {
    const fresh = pickForFood(dal, []);
    expect(fresh.key).toBe('dal');
    expect(fresh.input).toMatchObject({ food_id: 'dal', source: 'food', quantity: 1, unit: 'katori', grams: 150, kcal: 180 });

    const had = pickForFood(dal, [
      e({ food_id: 'dal', unit: 'katori', quantity: 2, logged_at: '2026-12-01T12:00:00Z' }),
      e({ food_id: 'dal', unit: 'g', quantity: 50, logged_at: '2026-12-10T12:00:00Z' }),
    ]);
    expect(had.input).toMatchObject({ quantity: 50, unit: 'g', kcal: 60 });
  });

  it('finds things logged weeks ago, quick adds included, without repeating foods search already shows', () => {
    const rows = [
      e({ name: 'Wedding biryani', source: 'quick', kcal: 700, day: '2026-11-20', logged_at: '2026-11-20T14:00:00Z' }),
      e({ food_id: 'dal', name: 'Dal', day: '2026-10-01', logged_at: '2026-10-01T12:00:00Z' }),
      e({ name: 'Biryani old', source: 'quick', deleted_at: 'x' }),
    ];
    const hits = loggedBefore(rows, '2026-12-17', 'biryani', new Set());
    expect(hits.map((h) => h.name)).toEqual(['Wedding biryani']);
    expect(loggedBefore(rows, '2026-12-17', 'dal', new Set()).map((h) => h.key)).toEqual(['dal']);
    expect(loggedBefore(rows, '2026-12-17', 'dal', new Set(['dal']))).toEqual([]);
    expect(loggedBefore(rows, '2026-12-17', '  ', new Set())).toEqual([]);
  });

  it('copies a past entry without its id, day or meal', () => {
    const input = fromEntry(e({ name: 'Chai', source: 'quick', kcal: 90, meal_log_id: 'm' }));
    expect(input).toMatchObject({ name: 'Chai', kcal: 90, meal_log_id: null });
    expect(input).not.toHaveProperty('id');
    expect(input).not.toHaveProperty('day');
    expect(input).not.toHaveProperty('meal');
  });

  it('keeps earlier ticks when a new one is added, and sums them', () => {
    const chai = { key: pickKey({ food_id: null, name: 'Chai' }), input: fromEntry(e({ name: 'Chai', kcal: 90 })) };
    let picks = togglePick([], chai);
    picks = upsertPick(picks, pickForFood(dal, []));
    expect(picks.map((p) => p.key)).toEqual(['name:chai', 'dal']);
    expect(picksKcal(picks)).toBe(270);
    picks = upsertPick(picks, { key: 'dal', input: { ...picks[1].input, kcal: 60 } });
    expect(picks).toHaveLength(2);
    expect(picksKcal(picks)).toBe(150);
    expect(togglePick(picks, chai).map((p) => p.key)).toEqual(['dal']);
  });

  it('ticks a restaurant item under the same name its menu step logs', () => {
    const item = MENU[0];
    const pick = pickForMenuItem(item);
    expect(pick.input).toMatchObject({ source: 'restaurant', quantity: 1, unit: 'serving', verification: 'official', kcal: Math.round(item.options[0].kcal) });
    expect(pick.key).toBe(pickKey({ food_id: null, name: pick.input.name }));
  });
});
