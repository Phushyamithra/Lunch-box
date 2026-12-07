import { dietVerdict, type DietBand } from '../fitness/dietAuto';
import type { DaySummary } from './trends';

/** How a day of eating went against its target, from the food log. */
export type FoodMark = DietBand | 'partial' | 'event' | 'away';

/** Fully logged days get a band (±10% on track, 10–25% near, beyond 25% way off); others say why they don't. */
export function foodMark(d: DaySummary): FoodMark | null {
  if (d.status === 'away') return 'away';
  if (d.status === 'event') return 'event';
  if (d.status === 'empty') return null;
  if (d.status === 'partial' || !d.target) return 'partial';
  return dietVerdict(d.total, d.target)?.band ?? 'partial';
}

/** Calories within ±10% of target: the streak counts these. */
export const hitTarget = (m: FoodMark | null) => m === 'on_track' || m === 'protein_short';

export interface FoodMonthStats {
  onTrack: number;
  proteinShort: number;
  near: number;
  wayOff: number;
  /** Longest run this month of days on target (away and event days don't break it). */
  bestRun: number;
  /** The run going on now: from today, or from yesterday while today is still being logged. */
  currentRun: number;
}

export function foodMonthStats(days: DaySummary[], month: string, today: string): FoodMonthStats {
  const s: FoodMonthStats = { onTrack: 0, proteinShort: 0, near: 0, wayOff: 0, bestRun: 0, currentRun: 0 };
  const sorted = [...days].filter((d) => d.day <= today).sort((a, b) => a.day.localeCompare(b.day));
  let run = 0;
  for (const d of sorted) {
    const m = foodMark(d);
    if (d.day.startsWith(month)) {
      if (m === 'on_track') s.onTrack += 1;
      else if (m === 'protein_short') s.proteinShort += 1;
      else if (m === 'below' || m === 'slightly_above') s.near += 1;
      else if (m === 'way_below' || m === 'way_above') s.wayOff += 1;
    }
    if (m === 'away' || m === 'event') continue;
    run = hitTarget(m) ? run + 1 : 0;
    if (d.day.startsWith(month)) s.bestRun = Math.max(s.bestRun, run);
  }
  // Current run, counted back from today (today may still be in progress).
  const back = [...sorted].reverse();
  if (back[0]?.day === today && !hitTarget(foodMark(back[0]))) back.shift();
  for (const d of back) {
    const m = foodMark(d);
    if (m === 'away' || m === 'event') continue;
    if (!hitTarget(m)) break;
    s.currentRun += 1;
  }
  return s;
}
