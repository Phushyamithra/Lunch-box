/**
 * Ticked foods in the add sheet: a basket you can fill from Frequent, from
 * search, from foods you logged weeks ago, or from a food you just created,
 * then add in one tap. Pure.
 */
import { frequentFoods, nutrientsFor, unitsFor, type Entry, type Food, type UnitOption } from './foodLog';
import type { EntryInput } from './nutritionApi';
import { chainOf, optionNutrients } from './restaurants/index';
import type { MenuItem as RestaurantItem } from './restaurants/types';

/** An entry to add, without the day and meal (those come from the sheet). */
export type PickInput = Omit<EntryInput, 'day' | 'meal'>;
export interface FoodPick {
  key: string;
  input: PickInput;
}

/** Same grouping as Frequent: a food by id, anything else by name. */
export const pickKey = (e: { food_id: string | null; name: string }) => e.food_id ?? `name:${e.name.toLowerCase()}`;

/** A past entry as something to add again, at the amount you had it then. */
export function fromEntry(e: Entry): PickInput {
  return {
    food_id: e.food_id,
    meal_log_id: null,
    source: e.source,
    name: e.name,
    quantity: e.quantity,
    unit: e.unit,
    grams: e.grams,
    verification: e.verification,
    kcal: e.kcal,
    protein: e.protein,
    carbs: e.carbs,
    fat: e.fat,
    fibre: e.fibre,
    sugar: e.sugar,
    sodium_mg: e.sodium_mg,
  };
}

/** The unit a food opens in: the one you used last, else a household portion, else a serving, else grams. */
export function preferredUnit(food: Food, unit?: string): UnitOption {
  const units = unitsFor(food);
  return (
    units.find((u) => unit !== undefined && (u.key === unit || u.key === `p:${unit}`)) ??
    units.find((u) => u.key.startsWith('p:')) ??
    units.find((u) => u.key === 'serving') ??
    units[0]
  );
}
export const defaultQuantity = (unitKey: string) => (unitKey === 'g' || unitKey === 'ml' ? 100 : 1);

/** `quantity` × `unitKey` of a food, as an entry. */
export function fromFood(food: Food, quantity: number, unitKey: string): PickInput {
  const { nutrients, grams } = nutrientsFor(food, quantity, unitKey);
  return {
    ...nutrients,
    food_id: food.id,
    meal_log_id: null,
    source: 'food',
    name: food.brand ? `${food.name} (${food.brand})` : food.name,
    quantity,
    unit: unitKey.replace(/^p:/, ''),
    grams,
    verification: food.verification,
  };
}

/** Ticking a food: the amount you last had it (any date), else its usual portion. */
export function pickForFood(food: Food, entries: Entry[]): FoodPick {
  let last: Entry | undefined;
  for (const e of entries) if (e.food_id === food.id && !e.deleted_at && (!last || e.logged_at > last.logged_at)) last = e;
  const unit = preferredUnit(food, last?.unit);
  const fromLast = last && (unit.key === last.unit || unit.key === `p:${last.unit}`);
  const quantity = fromLast ? last!.quantity : defaultQuantity(unit.key);
  return { key: food.id, input: fromFood(food, quantity, unit.key) };
}

/** Ticking a restaurant item: one serving of its first size, named as the menu step names it. */
export function pickForMenuItem(item: RestaurantItem): FoodPick {
  const option = item.options[0];
  const name = `${chainOf(item.chain).name}: ${item.name}${item.options.length > 1 ? ` (${option.label})` : ''}`;
  return {
    key: pickKey({ food_id: null, name }),
    input: {
      ...optionNutrients(option, 1, 'serving'),
      food_id: null,
      meal_log_id: null,
      source: 'restaurant',
      name,
      quantity: 1,
      unit: 'serving',
      grams: option.grams ? Math.round(option.grams) : null,
      verification: 'official',
    },
  };
}

const matches = (name: string, q: string) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const n = name.toLowerCase();
  return words.length > 0 && words.every((w) => n.includes(w));
};

/**
 * What you've logged before (any date) whose name matches, most-logged first:
 * quick adds and restaurant items too, which aren't foods search can find.
 * Foods already shown in the search results are left out.
 */
export function loggedBefore(entries: Entry[], today: string, q: string, skipFoodIds: Set<string>, limit = 8) {
  if (!q.trim()) return [];
  return frequentFoods(entries, today, undefined, 365 * 20, Number.MAX_SAFE_INTEGER)
    .filter((f) => matches(f.name, q) && !(f.food_id && skipFoodIds.has(f.food_id)))
    .slice(0, limit);
}

/** Tick or untick; ticking again replaces the amount. */
export function togglePick(picks: FoodPick[], pick: FoodPick): FoodPick[] {
  return picks.some((p) => p.key === pick.key) ? picks.filter((p) => p.key !== pick.key) : [...picks, pick];
}
export function upsertPick(picks: FoodPick[], pick: FoodPick): FoodPick[] {
  return picks.some((p) => p.key === pick.key) ? picks.map((p) => (p.key === pick.key ? pick : p)) : [...picks, pick];
}
export const picksKcal = (picks: FoodPick[]) => Math.round(picks.reduce((a, p) => a + p.input.kcal, 0));
