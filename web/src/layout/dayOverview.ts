import dayjs from 'dayjs';
import { gymDay, type GymDay } from '../fitness/gymCalendar';
import type { AwayPeriod } from '../fitness/rules';
import { foodMark, hitTarget, type FoodMark } from '../nutrition/foodCalendar';
import type { DaySummary } from '../nutrition/trends';

/** One day at a glance: did food hit target, was there strength, was there cardio. */
export interface DayWins {
  food: FoodMark | null;
  foodHit: boolean;
  strength: boolean;
  cardio: boolean;
  away: boolean;
  /** 0–3: food on target + strength + cardio. */
  wins: number;
  /** All three in one day. */
  perfect: boolean;
  /** Anything logged at all (food or gym). */
  logged: boolean;
}

export function dayWins(food: DaySummary | undefined, gym: GymDay): DayWins {
  const mark = food ? foodMark(food) : null;
  const foodHit = hitTarget(mark);
  const strength = gym === 'both' || gym === 'strength';
  const cardio = gym === 'both' || gym === 'cardio';
  const wins = Number(foodHit) + Number(strength) + Number(cardio);
  return {
    food: mark,
    foodHit,
    strength,
    cardio,
    away: mark === 'away' || gym === 'away',
    wins,
    perfect: wins === 3,
    logged: wins > 0 || (mark !== null && mark !== 'away' && mark !== 'event'),
  };
}

interface SessionLike {
  day: string;
  completed: boolean;
  slots_completed: number;
  cardio_done: boolean;
}

export interface MonthOverview {
  gymDays: number;
  cardioDays: number;
  foodDays: number;
  perfectDays: number;
  /** Days of the month so far (up to today). */
  daysSoFar: number;
  /** 3 per perfect day's worth: food 1, strength 1, cardio 1, +2 bonus for a perfect day. */
  points: number;
}

export const PERFECT_BONUS = 2;

export function monthOverview(
  month: string,
  today: string,
  foodByDay: Map<string, DaySummary>,
  sessions: SessionLike[],
  away: AwayPeriod[],
): MonthOverview {
  const o: MonthOverview = { gymDays: 0, cardioDays: 0, foodDays: 0, perfectDays: 0, daysSoFar: 0, points: 0 };
  for (let d = dayjs(`${month}-01`); d.format('YYYY-MM') === month && d.format('YYYY-MM-DD') <= today; d = d.add(1, 'day')) {
    const key = d.format('YYYY-MM-DD');
    const w = dayWins(foodByDay.get(key), gymDay(sessions, away, key));
    o.daysSoFar += 1;
    if (w.strength) o.gymDays += 1;
    if (w.cardio) o.cardioDays += 1;
    if (w.foodHit) o.foodDays += 1;
    if (w.perfect) o.perfectDays += 1;
    o.points += w.wins + (w.perfect ? PERFECT_BONUS : 0);
  }
  return o;
}
