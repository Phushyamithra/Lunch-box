/**
 * Growth trend for every exercise ever logged. Pure.
 *
 * Sets of different weight and reps are compared through the estimated
 * one-rep max (Epley: weight × (1 + reps ÷ 30)), so 60 kg × 10 counts as
 * progress over 60 kg × 8. Exercises done without weight are compared by
 * their best reps. Names match exactly (ignoring case): bench press and
 * chest press are never merged.
 */
import type { Muscle } from './muscles';
import { muscleOf } from './muscles';
import type { Session, SetRow } from './rules';

/** Growth within ±2% is "steady": one more rep on a set of 8–10 is about 2.5%. */
export const STEADY_PCT = 2;

/** What "stronger" means for this exercise. */
export type Measure = 'strength' | 'reps';
export type TrendStatus = 'growing' | 'steady' | 'slipping' | 'new';

export interface ExerciseDay {
  day: string;
  sets: { weight: number; reps: number }[];
  /** Best estimated one-rep max that day; null when no set had weight. */
  oneRepMax: number | null;
  /** The heaviest set (most reps breaks a tie). */
  top: { weight: number; reps: number };
  /** Σ weight × reps, kg. */
  volume: number;
  /** Most reps in one set. */
  bestReps: number;
}

export interface ExerciseTrend {
  key: string;
  /** Spelled as it was last logged. */
  name: string;
  muscle: Muscle | null;
  measure: Measure;
  /** Every day it was done, oldest first. */
  days: ExerciseDay[];
  /** The days that can be compared on `measure`, oldest first. */
  points: { day: string; value: number }[];
  latest: number;
  /** Latest against the first day; null with a single day. */
  change: number | null;
  changePct: number | null;
  /** Recent days' average against the same number of days just before. */
  recentPct: number | null;
  /** How many days each side of `recentPct` averages (1–3). */
  recentSpan: number;
  status: TrendStatus;
  best: { day: string; value: number };
}

export const estimateOneRepMax = (weight: number, reps: number): number => (reps <= 1 ? weight : weight * (1 + reps / 30));

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const pct = (now: number, before: number): number | null => (before > 0 ? ((now - before) / before) * 100 : null);

function dayOfSets(day: string, sets: SetRow[]): ExerciseDay {
  const rows = [...sets].sort((a, b) => a.set_number - b.set_number).map((s) => ({ weight: Number(s.weight_kg), reps: Number(s.reps) }));
  const weighted = rows.filter((s) => s.weight > 0);
  return {
    day,
    sets: rows,
    oneRepMax: weighted.length ? Math.max(...weighted.map((s) => estimateOneRepMax(s.weight, s.reps))) : null,
    top: rows.reduce((a, b) => (b.weight > a.weight || (b.weight === a.weight && b.reps > a.reps) ? b : a)),
    volume: rows.reduce((a, s) => a + s.weight * s.reps, 0),
    bestReps: Math.max(...rows.map((s) => s.reps)),
  };
}

/** One trend per exercise, most recently done first. Sets with no reps are ignored. */
export function exerciseTrends(sets: SetRow[], sessions: Pick<Session, 'id' | 'day'>[], muscles: Map<string, Muscle>): ExerciseTrend[] {
  const dayOf = new Map(sessions.map((s) => [s.id, s.day]));
  const groups = new Map<string, { name: string; lastDay: string; byDay: Map<string, SetRow[]> }>();
  for (const set of sets) {
    const day = dayOf.get(set.session_id);
    const name = set.exercise.trim();
    if (!day || !name || !(set.reps > 0)) continue;
    const key = name.toLowerCase();
    const g = groups.get(key) ?? { name, lastDay: day, byDay: new Map<string, SetRow[]>() };
    if (day >= g.lastDay) {
      g.name = name;
      g.lastDay = day;
    }
    g.byDay.set(day, [...(g.byDay.get(day) ?? []), set]);
    groups.set(key, g);
  }

  return [...groups]
    .map(([key, g]): ExerciseTrend => {
      const days = [...g.byDay].map(([day, rows]) => dayOfSets(day, rows)).sort((a, b) => a.day.localeCompare(b.day));
      const weighted = days.filter((d) => d.oneRepMax !== null);
      // Mostly done without weight (e.g. push-ups): reps are the only fair comparison.
      const measure: Measure = weighted.length * 2 >= days.length ? 'strength' : 'reps';
      const points =
        measure === 'strength' ? weighted.map((d) => ({ day: d.day, value: d.oneRepMax as number })) : days.map((d) => ({ day: d.day, value: d.bestReps }));
      const values = points.map((p) => p.value);
      const latest = values[values.length - 1];
      const recentSpan = Math.min(3, Math.floor(values.length / 2));
      const recentPct = recentSpan ? pct(mean(values.slice(-recentSpan)), mean(values.slice(-2 * recentSpan, -recentSpan))) : null;
      return {
        key,
        name: g.name,
        muscle: muscleOf(g.name, muscles),
        measure,
        days,
        points,
        latest,
        change: values.length > 1 ? latest - values[0] : null,
        changePct: values.length > 1 ? pct(latest, values[0]) : null,
        recentPct,
        recentSpan,
        status: recentPct === null ? 'new' : recentPct > STEADY_PCT ? 'growing' : recentPct < -STEADY_PCT ? 'slipping' : 'steady',
        // The first day the best was reached.
        best: points.reduce((a, b) => (b.value > a.value ? b : a)),
      };
    })
    .sort((a, b) => b.days[b.days.length - 1].day.localeCompare(a.days[a.days.length - 1].day) || a.name.localeCompare(b.name));
}

export type TrendSort = 'recent' | 'growth' | 'attention' | 'name';

/** Sorted copy. Exercises with nothing to compare yet go last when sorting by growth. */
export function sortTrends(trends: ExerciseTrend[], by: TrendSort): ExerciseTrend[] {
  if (by === 'recent') return [...trends];
  if (by === 'name') return [...trends].sort((a, b) => a.name.localeCompare(b.name));
  // Most improved looks at all the growth so far; needs attention at the latest direction.
  const value = (t: ExerciseTrend) => (by === 'growth' ? t.changePct : t.recentPct === null ? null : -t.recentPct);
  return [...trends].sort((a, b) => (value(b) ?? -Infinity) - (value(a) ?? -Infinity) || a.name.localeCompare(b.name));
}
