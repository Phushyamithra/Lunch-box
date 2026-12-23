import { describe, expect, it } from 'vitest';
import { estimateOneRepMax, exerciseTrends, sortTrends } from './exerciseTrends';
import type { SetRow } from './rules';

const sessions = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'].map((day, i) => ({ id: `s${i}`, day }));
const set = (s: number, exercise: string, weight_kg: number, reps: number, set_number = 1): SetRow => ({ session_id: `s${s}`, exercise, set_number, reps, weight_kg });
const run = (sets: SetRow[]) => exerciseTrends(sets, sessions, new Map());

describe('estimated one-rep max', () => {
  it('uses Epley, and a single is its own max', () => {
    expect(estimateOneRepMax(60, 10)).toBeCloseTo(80);
    expect(estimateOneRepMax(100, 1)).toBe(100);
  });
});

describe('exercise trends', () => {
  it('covers every logged exercise, never merging different names', () => {
    const t = run([set(0, 'Bench Press', 60, 8), set(1, ' bench press ', 60, 10), set(1, 'Chest Press', 50, 10)]);
    expect(t.map((x) => [x.name, x.days.length])).toEqual([['bench press', 2], ['Chest Press', 1]]);
    expect(t[0].muscle).toBe('Chest');
  });

  it('counts more reps at the same weight as growth', () => {
    const [t] = run([set(0, 'Bench Press', 60, 8), set(1, 'Bench Press', 60, 10)]);
    expect(t.status).toBe('growing');
    expect(t.change).toBeCloseTo(4);
    expect(t.changePct).toBeCloseTo((4 / 76) * 100);
  });

  it('takes the best set of a day, and sums the volume', () => {
    const [t] = run([set(0, 'Squat', 100, 3, 2), set(0, 'Squat', 90, 10, 1)]);
    expect(t.days[0].oneRepMax).toBeCloseTo(120);
    expect(t.days[0].top).toEqual({ weight: 100, reps: 3 });
    expect(t.days[0].volume).toBe(1200);
    expect(t.days[0].sets.map((s) => s.weight)).toEqual([90, 100]);
  });

  it('is new after one day: nothing to compare', () => {
    const [t] = run([set(0, 'Squat', 100, 5)]);
    expect(t).toMatchObject({ status: 'new', change: null, changePct: null, recentPct: null });
  });

  it('judges the recent direction, separately from growth since the start', () => {
    const [t] = run([set(0, 'Squat', 60, 5), set(1, 'Squat', 100, 5), set(2, 'Squat', 80, 5), set(3, 'Squat', 70, 5)]);
    expect(t.recentSpan).toBe(2);
    expect(t.recentPct).toBeCloseTo(-6.25);
    expect(t.status).toBe('slipping');
    expect(t.changePct).toBeGreaterThan(0);
    expect(t.best.day).toBe('2026-11-09');
  });

  it('calls small moves steady', () => {
    expect(run([set(0, 'Squat', 100, 5), set(1, 'Squat', 101, 5)])[0].status).toBe('steady');
  });

  it('compares unweighted exercises by reps', () => {
    const [t] = run([set(0, 'Push-up', 0, 10), set(1, 'Push-up', 0, 15)]);
    expect(t).toMatchObject({ measure: 'reps', latest: 15, change: 5, status: 'growing' });
  });

  it('leaves an odd day without weight out of the strength line', () => {
    const [t] = run([set(0, 'Dips', 10, 8), set(1, 'Dips', 0, 12), set(2, 'Dips', 12.5, 8)]);
    expect(t.measure).toBe('strength');
    expect(t.points.map((p) => p.day)).toEqual(['2026-11-02', '2026-11-16']);
    expect(t.days).toHaveLength(3);
  });

  it('ignores empty sets and sets without a session', () => {
    expect(run([set(0, 'Squat', 100, 0), { ...set(0, 'Squat', 100, 5), session_id: 'gone' }])).toEqual([]);
  });

  it('sorts by growth and by what needs attention, new ones last', () => {
    const all = run([
      set(3, 'Curl', 10, 10),
      set(0, 'Squat', 100, 5), set(1, 'Squat', 90, 5),
      set(0, 'Row', 50, 5), set(1, 'Row', 60, 5),
    ]);
    expect(all[0].name).toBe('Curl');
    expect(sortTrends(all, 'growth').map((t) => t.name)).toEqual(['Row', 'Squat', 'Curl']);
    expect(sortTrends(all, 'attention').map((t) => t.name)).toEqual(['Squat', 'Row', 'Curl']);
  });
});
