import { Chip, Stack } from '@mui/material';
import dayjs from 'dayjs';
import { MonthCalendar, type CalendarCell } from '../layout/MonthCalendar';
import { useFitness } from './FitnessContext';
import { gymDay, gymMonthStats, STREAK_WEEK_DAYS } from './gymCalendar';
import { Card } from './ui';

const CELLS: Record<'both' | 'strength' | 'cardio' | 'away', CalendarCell> = {
  both: { emoji: '⭐', tone: 'great', label: 'Strength + cardio' },
  strength: { emoji: '💪', tone: 'good', label: 'Strength' },
  cardio: { emoji: '🏃', tone: 'ok', label: 'Cardio only' },
  away: { emoji: '✈️', tone: 'neutral', label: 'Away' },
};

/** The gym month at a glance: strength + cardio days, strength-only, cardio-only, and the score. */
export function GymCalendarCard() {
  const { data } = useFitness();
  if (!data) return null;
  const today = dayjs().format('YYYY-MM-DD');
  return (
    <Card title="🗓️ Gym calendar">
      <MonthCalendar
        today={today}
        cell={(day) => {
          const g = gymDay(data.sessions, data.away, day);
          return g ? CELLS[g] : null;
        }}
        legend={[
          { emoji: '⭐', label: 'Strength + cardio (3 pts)', tone: 'great' },
          { emoji: '💪', label: 'Strength (2 pts)', tone: 'good' },
          { emoji: '🏃', label: 'Cardio only (1 pt)', tone: 'ok' },
          { emoji: '✈️', label: 'Away', tone: 'neutral' },
        ]}
        summary={(month) => {
          const st = gymMonthStats(data.sessions, data.away, month, today);
          const days = st.both + st.strength + st.cardio;
          return (
            <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.75 }}>
              <Chip color="primary" label={`🏆 ${st.points} pts`} />
              <Chip variant="outlined" label={`${days} gym day${days === 1 ? '' : 's'}`} />
              <Chip variant="outlined" label={`⭐ ${st.both} · 💪 ${st.strength} · 🏃 ${st.cardio}`} />
              {month === today.slice(0, 7) && (
                <Chip color={st.weekStreak > 0 ? 'warning' : 'default'} variant={st.weekStreak > 0 ? 'filled' : 'outlined'} label={st.weekStreak > 0 ? `🔥 ${st.weekStreak} week${st.weekStreak === 1 ? '' : 's'} in a row with ${STREAK_WEEK_DAYS}+ gym days` : `🔥 ${STREAK_WEEK_DAYS} gym days this week starts a streak`} />
              )}
            </Stack>
          );
        }}
      />
    </Card>
  );
}
