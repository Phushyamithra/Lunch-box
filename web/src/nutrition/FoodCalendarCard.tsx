import { Chip, Stack } from '@mui/material';
import { MonthCalendar, type CalendarCell } from '../layout/MonthCalendar';
import { Card } from '../fitness/ui';
import { foodMark, foodMonthStats, type FoodMark } from './foodCalendar';
import type { DaySummary } from './trends';

const CELLS: Record<FoodMark, CalendarCell> = {
  on_track: { emoji: '✅', tone: 'great', label: 'On target: calories within ±10%, protein met' },
  protein_short: { emoji: '🥚', tone: 'good', label: 'Calories on target, protein short' },
  below: { emoji: '⬇️', tone: 'ok', label: 'A bit under (10–25% below)' },
  slightly_above: { emoji: '⬆️', tone: 'ok', label: 'A bit heavy (10–25% above)' },
  way_below: { emoji: '🔻', tone: 'bad', label: 'Way under (more than 25% below)' },
  way_above: { emoji: '🍔', tone: 'bad', label: 'Heavy day (more than 25% above)' },
  partial: { emoji: '✏️', tone: 'neutral', label: 'Not fully logged' },
  event: { emoji: '🎉', tone: 'neutral', label: 'Event / travel' },
  away: { emoji: '✈️', tone: 'neutral', label: 'Away' },
};

/** Food by day against target: good days green, heavy or light days amber or red. */
export function FoodCalendarCard({ days, today }: { days: DaySummary[]; today: string }) {
  const byDay = new Map(days.map((d) => [d.day, d]));
  return (
    <Card title="🗓️ Food calendar">
      <MonthCalendar
        today={today}
        cell={(day) => {
          const d = byDay.get(day);
          const m = d ? foodMark(d) : null;
          if (!d || !m) return null;
          const c = CELLS[m];
          return d.target && (m !== 'partial' || d.total.kcal > 0) ? { ...c, label: `${c.label} · ${Math.round(d.total.kcal).toLocaleString('en-IN')} / ${Math.round(d.target.kcal).toLocaleString('en-IN')} kcal, protein ${Math.round(d.total.protein)} g` } : c;
        }}
        legend={[
          { emoji: '✅', label: 'On target', tone: 'great' },
          { emoji: '🥚', label: 'Protein short', tone: 'good' },
          { emoji: '⬆️', label: 'A bit heavy', tone: 'ok' },
          { emoji: '⬇️', label: 'A bit under', tone: 'ok' },
          { emoji: '🍔', label: 'Heavy day', tone: 'bad' },
          { emoji: '🔻', label: 'Way under', tone: 'bad' },
          { emoji: '✏️', label: 'Not fully logged', tone: 'neutral' },
        ]}
        summary={(month) => {
          const st = foodMonthStats(days, month, today);
          return (
            <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.75 }}>
              <Chip color="success" label={`✅ ${st.onTrack} on target`} />
              {st.proteinShort > 0 && <Chip variant="outlined" label={`🥚 ${st.proteinShort} protein short`} />}
              <Chip variant="outlined" label={`⬆️⬇️ ${st.near} a bit off`} />
              <Chip color={st.wayOff ? 'error' : 'default'} variant="outlined" label={`🍔🔻 ${st.wayOff} way off`} />
              <Chip variant="outlined" label={`🏅 Best run ${st.bestRun} day${st.bestRun === 1 ? '' : 's'}`} />
              {month === today.slice(0, 7) && <Chip color={st.currentRun ? 'warning' : 'default'} label={st.currentRun ? `🔥 ${st.currentRun}-day streak` : '🔥 Hit today’s target to start a streak'} />}
            </Stack>
          );
        }}
      />
    </Card>
  );
}
