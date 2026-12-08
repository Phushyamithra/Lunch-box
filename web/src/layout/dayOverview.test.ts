import { describe, expect, it } from 'vitest';
import type { DaySummary } from '../nutrition/trends';
import { dayWins, monthOverview, PERFECT_BONUS } from './dayOverview';
import { swipeDirection } from './useDaySwipe';

const target = { kcal: 2500, protein_min: 140 } as DaySummary['target'];
const food = (d: string, kcal: number, protein = 150): DaySummary => ({
  day: `2026-12-${d}`,
  total: { kcal, protein, carbs: 0, fat: 0, fibre: 0, sugar: null, sodium_mg: null },
  target,
  status: 'tracked',
  kcalOnTarget: null,
  proteinOk: null,
});
const session = (d: string, strength: boolean, cardio: boolean) => ({ day: `2026-12-${d}`, completed: strength, slots_completed: 0, cardio_done: cardio });

describe('day overview', () => {
  it('scores a day on food, strength and cardio', () => {
    expect(dayWins(food('01', 2500), 'both')).toMatchObject({ foodHit: true, strength: true, cardio: true, wins: 3, perfect: true });
    expect(dayWins(food('01', 3400), 'strength')).toMatchObject({ food: 'way_above', foodHit: false, strength: true, cardio: false, wins: 1, logged: true });
    expect(dayWins(undefined, null)).toMatchObject({ wins: 0, logged: false });
    expect(dayWins(undefined, 'away')).toMatchObject({ away: true, logged: false });
  });

  it('counts the month: gym days, cardio days, food on target, perfect days', () => {
    const foods = new Map([food('01', 2500), food('02', 2450), food('03', 3400)].map((f) => [f.day, f]));
    const sessions = [session('01', true, true), session('02', true, false), session('03', false, true)];
    const o = monthOverview('2026-12', '2026-12-04', foods, sessions, []);
    expect(o).toEqual({ gymDays: 2, cardioDays: 2, foodDays: 2, perfectDays: 1, daysSoFar: 4, points: 3 + PERFECT_BONUS + 2 + 1 });
  });
});

describe('swipe between days', () => {
  it('reads a clear sideways flick, ignores scrolls and taps', () => {
    expect(swipeDirection(-120, 10, 300)).toBe('next');
    expect(swipeDirection(120, -20, 300)).toBe('previous');
    expect(swipeDirection(-30, 0, 200)).toBeNull(); // too short
    expect(swipeDirection(-120, 110, 300)).toBeNull(); // mostly vertical: a scroll
    expect(swipeDirection(-120, 0, 1500)).toBeNull(); // too slow: a drag, not a swipe
  });
});
