import { describe, expect, it } from 'vitest';
import { foodMark, foodMonthStats } from './foodCalendar';
import type { DaySummary } from './trends';

const target = { kcal: 2500, protein_min: 140 } as DaySummary['target'];
const day = (d: string, kcal: number, protein = 150, status: DaySummary['status'] = 'tracked'): DaySummary => ({
  day: `2026-12-${d}`,
  total: { kcal, protein, carbs: 0, fat: 0, fibre: 0, sugar: null, sodium_mg: null },
  target,
  status,
  kcalOnTarget: null,
  proteinOk: null,
});

describe('food calendar', () => {
  it('marks each day against its target', () => {
    expect(foodMark(day('01', 2550))).toBe('on_track');
    expect(foodMark(day('01', 2550, 100))).toBe('protein_short');
    expect(foodMark(day('01', 2900))).toBe('slightly_above');
    expect(foodMark(day('01', 3400))).toBe('way_above');
    expect(foodMark(day('01', 900, 50, 'partial'))).toBe('partial');
    expect(foodMark(day('01', 0, 0, 'empty'))).toBeNull();
    expect(foodMark(day('01', 0, 0, 'away'))).toBe('away');
  });

  it('counts the month and the runs of days on target', () => {
    const days = [day('01', 2500), day('02', 2450), day('03', 3400), day('04', 2500), day('05', 0, 0, 'away'), day('06', 2550, 100), day('07', 1500)];
    const st = foodMonthStats(days, '2026-12', '2026-12-07');
    expect(st).toMatchObject({ onTrack: 3, proteinShort: 1, near: 0, wayOff: 2, bestRun: 2 });
    // Today (the 7th) is still being logged, so the run so far is the 4th and 6th (the away day doesn't break it).
    expect(st.currentRun).toBe(2);
    expect(foodMonthStats(days, '2026-12', '2026-12-08').currentRun).toBe(0);
  });
});
