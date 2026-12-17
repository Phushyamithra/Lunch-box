/**
 * The encouraging bits on the Savings and Plan pages: streaks, best month,
 * milestones and a line that matches how far along you are. Pure; paise.
 */
import type { Paise } from './model';

export interface MonthSaved {
  month: string;
  savings: Paise;
}

/** Finished months in a row (ending with the latest) that added to savings. */
export function savingStreak(months: MonthSaved[]): number {
  let n = 0;
  for (let i = months.length - 1; i >= 0 && months[i].savings > 0; i--) n += 1;
  return n;
}

/** The month you saved the most, the latest on a tie (null before any month has saved anything). */
export function bestMonth(months: MonthSaved[]): MonthSaved | null {
  let best: MonthSaved | null = null;
  for (const m of months) if (m.savings > 0 && (!best || m.savings >= best.savings)) best = m;
  return best;
}

/** Saved across finished months of one year ("2026"). */
export const savedInYear = (months: MonthSaved[], year: string): Paise => months.filter((m) => m.month.startsWith(year)).reduce((a, m) => a + m.savings, 0);

export const MILESTONES = [
  { at: 10, emoji: '🌱', label: '10%' },
  { at: 25, emoji: '🌿', label: '25%' },
  { at: 50, emoji: '🔥', label: 'Halfway' },
  { at: 75, emoji: '🚀', label: '75%' },
  { at: 100, emoji: '🏆', label: 'All funded' },
] as const;

/** The next milestone and how much more it takes (null once everything is funded). */
export function nextMilestone(saved: Paise, target: Paise): { at: number; emoji: string; label: string; more: Paise } | null {
  if (target <= 0) return null;
  for (const m of MILESTONES) {
    const need = Math.ceil((target * m.at) / 100);
    if (saved < need) return { ...m, more: need - saved };
  }
  return null;
}

/** A line to match where you are. */
export function cheerLine(percent: number, streak: number): string {
  const run = streak >= 3 ? ` ${streak} months of saving in a row!` : '';
  if (percent >= 100) return '🏆 Every goal is funded. You did it!';
  if (percent >= 75) return `🚀 The finish line is in sight.${run}`;
  if (percent >= 50) return `🔥 More than halfway there.${run}`;
  if (percent >= 25) return `🌿 A quarter done and growing.${run}`;
  if (percent > 0) return `🌱 Every rupee saved is a step forward.${run}`;
  return '🌱 Your first saved rupee starts the climb.';
}
