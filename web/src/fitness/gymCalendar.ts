import dayjs from 'dayjs';
import { isAway, type AwayPeriod } from './rules';

/** What a day at the gym was: strength and cardio, one of them, away, or nothing. */
export type GymDay = 'both' | 'strength' | 'cardio' | 'away' | null;

interface SessionLike {
  day: string;
  completed: boolean;
  slots_completed: number;
  cardio_done: boolean;
}

/** Strength counts once a session is finished or has at least one exercise done; cardio is the session's cardio tick. */
export function gymDay(sessions: SessionLike[], away: AwayPeriod[], day: string): GymDay {
  const mine = sessions.filter((s) => s.day === day);
  const strength = mine.some((s) => s.completed || s.slots_completed > 0);
  const cardio = mine.some((s) => s.cardio_done);
  if (strength && cardio) return 'both';
  if (strength) return 'strength';
  if (cardio) return 'cardio';
  return isAway(day, away) ? 'away' : null;
}

/** Points for the month's score: both = 3, strength = 2, cardio = 1. */
export const GYM_POINTS: Record<Exclude<GymDay, 'away' | null>, number> = { both: 3, strength: 2, cardio: 1 };
/** A week counts toward the streak with this many gym days. */
export const STREAK_WEEK_DAYS = 3;

export interface GymMonthStats {
  both: number;
  strength: number;
  cardio: number;
  points: number;
  /** Weeks in a row (Mon–Sun) with 3+ gym days, ending this week if it's already there, else last week. */
  weekStreak: number;
}

export function gymMonthStats(sessions: SessionLike[], away: AwayPeriod[], month: string, today: string): GymMonthStats {
  const s: GymMonthStats = { both: 0, strength: 0, cardio: 0, points: 0, weekStreak: 0 };
  const first = dayjs(`${month}-01`);
  for (let d = first; d.format('YYYY-MM') === month && d.format('YYYY-MM-DD') <= today; d = d.add(1, 'day')) {
    const g = gymDay(sessions, away, d.format('YYYY-MM-DD'));
    if (g && g !== 'away') {
      s[g] += 1;
      s.points += GYM_POINTS[g];
    }
  }
  const trained = new Set(sessions.filter((x) => x.completed || x.slots_completed > 0 || x.cardio_done).map((x) => x.day));
  const weekDays = (monday: dayjs.Dayjs) => Array.from({ length: 7 }, (_, i) => monday.add(i, 'day').format('YYYY-MM-DD')).filter((d) => trained.has(d)).length;
  let monday = dayjs(today).subtract((dayjs(today).day() + 6) % 7, 'day');
  if (weekDays(monday) < STREAK_WEEK_DAYS) monday = monday.subtract(7, 'day');
  while (weekDays(monday) >= STREAK_WEEK_DAYS && s.weekStreak < 520) {
    s.weekStreak += 1;
    monday = monday.subtract(7, 'day');
  }
  return s;
}
