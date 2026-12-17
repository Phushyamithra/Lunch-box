import { describe, expect, it } from 'vitest';
import { bestMonth, cheerLine, nextMilestone, savedInYear, savingStreak } from './cheer';

const months = [
  { month: '2025-11', savings: 5000 },
  { month: '2025-12', savings: -2000 },
  { month: '2026-01', savings: 8000 },
  { month: '2026-02', savings: 3000 },
  { month: '2026-03', savings: 1000 },
];

describe('savings cheer', () => {
  it('counts the saving streak back from the latest month', () => {
    expect(savingStreak(months)).toBe(3);
    expect(savingStreak([...months, { month: '2026-04', savings: 0 }])).toBe(0);
    expect(savingStreak([])).toBe(0);
  });

  it('finds the best month and the year’s total', () => {
    expect(bestMonth(months)?.month).toBe('2026-01');
    expect(bestMonth([{ month: '2026-01', savings: -5 }])).toBeNull();
    expect(savedInYear(months, '2026')).toBe(12000);
    expect(savedInYear(months, '2025')).toBe(3000);
  });

  it('points at the next milestone and how much it takes', () => {
    expect(nextMilestone(0, 100000)).toMatchObject({ at: 10, more: 10000 });
    expect(nextMilestone(30000, 100000)).toMatchObject({ at: 50, more: 20000 });
    expect(nextMilestone(100000, 100000)).toBeNull();
    expect(nextMilestone(5, 0)).toBeNull();
  });

  it('cheers to match progress', () => {
    expect(cheerLine(0, 0)).toMatch(/first/);
    expect(cheerLine(55, 4)).toMatch(/halfway.*4 months/);
    expect(cheerLine(55, 1)).not.toMatch(/months/);
    expect(cheerLine(100, 9)).toMatch(/did it/);
  });
});
