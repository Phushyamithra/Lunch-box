import { describe, expect, it } from 'vitest';
import { monthGrid } from '../layout/MonthCalendar';
import { gymDay, gymMonthStats } from './gymCalendar';

const s = (day: string, strength: boolean, cardio: boolean) => ({ day, completed: strength, slots_completed: 0, cardio_done: cardio });

describe('gym calendar', () => {
  const sessions = [s('2026-12-01', true, true), s('2026-12-02', true, false), { ...s('2026-12-03', false, false), slots_completed: 2 }, s('2026-12-04', false, true), s('2026-12-05', false, false)];
  const away = [{ id: 'a', starts_on: '2026-12-06', ends_on: '2026-12-06', label: 'Trip' }];

  it('tells strength + cardio, strength only and cardio only apart', () => {
    expect(['01', '02', '03', '04', '05', '06', '07'].map((d) => gymDay(sessions, away, `2026-12-${d}`))).toEqual(['both', 'strength', 'strength', 'cardio', null, 'away', null]);
  });

  it('scores the month and counts weeks in a row with 3+ gym days', () => {
    const st = gymMonthStats(sessions, away, '2026-12', '2026-12-07');
    expect(st).toMatchObject({ both: 1, strength: 2, cardio: 1, points: 3 + 2 + 2 + 1 });
    expect(st.weekStreak).toBe(1);
    const lastWeek = [s('2026-11-24', true, false), s('2026-11-25', true, false), s('2026-11-27', false, true)];
    expect(gymMonthStats([...sessions, ...lastWeek], away, '2026-12', '2026-12-07').weekStreak).toBe(2);
    // This week not there yet (Monday, one day in): the streak is last week's.
    expect(gymMonthStats([...sessions, s('2026-12-08', true, false)], away, '2026-12', '2026-12-08').weekStreak).toBe(1);
  });

  it('lays a month out Monday first', () => {
    const g = monthGrid('2026-12'); // 1 Dec 2026 is a Tuesday
    expect(g.slice(0, 2)).toEqual([null, '2026-12-01']);
    expect(g.length % 7).toBe(0);
    expect(g.filter(Boolean).length).toBe(31);
  });
});
