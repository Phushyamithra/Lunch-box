import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import { Box, IconButton, Stack, Typography } from '@mui/material';
import { alpha, type Theme } from '@mui/material/styles';
import dayjs from 'dayjs';
import { motion } from 'framer-motion';
import { useState, type ReactNode } from 'react';

/** How a day went: green for good days, amber for near misses, red for off days. */
export type CalendarTone = 'great' | 'good' | 'ok' | 'bad' | 'neutral';

export interface CalendarCell {
  emoji: string;
  tone: CalendarTone;
  /** Shown when you tap the day, e.g. "Strength + cardio". */
  label: string;
}

export const TONE: Record<CalendarTone, (t: Theme) => string> = {
  great: (t) => alpha(t.palette.success.main, 0.38),
  good: (t) => alpha(t.palette.success.main, 0.18),
  ok: (t) => alpha(t.palette.warning.main, 0.32),
  bad: (t) => alpha(t.palette.error.main, 0.5),
  neutral: (t) => t.palette.action.hover,
};

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** The days of a month as a Monday-first grid: null pads the first and last week. */
export function monthGrid(month: string): (string | null)[] {
  const first = dayjs(`${month}-01`);
  const pad = (first.day() + 6) % 7;
  const days = Array.from({ length: first.daysInMonth() }, (_, i) => first.add(i, 'day').format('YYYY-MM-DD'));
  const cells: (string | null)[] = [...Array<null>(pad).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  return cells;
}

/**
 * A month at a glance: one emoji per day on a coloured tile, a legend, and
 * the month's score. Tap a day for what happened; arrows move by month.
 */
export function MonthCalendar({
  cell,
  legend,
  summary,
  today = dayjs().format('YYYY-MM-DD'),
}: {
  cell: (day: string) => CalendarCell | null;
  legend: { emoji: string; label: string; tone: CalendarTone }[];
  summary: (month: string) => ReactNode;
  today?: string;
}) {
  const current = today.slice(0, 7);
  const [month, setMonth] = useState(current);
  const [picked, setPicked] = useState<string | null>(null);
  const shift = (n: number) => {
    setMonth(dayjs(`${month}-01`).add(n, 'month').format('YYYY-MM'));
    setPicked(null);
  };
  const pickedCell = picked ? cell(picked) : null;

  return (
    <Box sx={{ maxWidth: 480, mx: 'auto' }}>
      <Stack direction="row" alignItems="center" sx={{ mb: 1 }}>
        <IconButton size="small" aria-label="Previous month" onClick={() => shift(-1)}>
          <ChevronLeftRoundedIcon />
        </IconButton>
        <Typography sx={{ flexGrow: 1, textAlign: 'center', fontWeight: 700 }}>{dayjs(`${month}-01`).format('MMMM YYYY')}</Typography>
        <IconButton size="small" aria-label="Next month" disabled={month >= current} onClick={() => shift(1)}>
          <ChevronRightRoundedIcon />
        </IconButton>
      </Stack>
      <Box sx={{ mb: 1.5 }}>{summary(month)}</Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.5 }} role="grid" aria-label={`${dayjs(`${month}-01`).format('MMMM YYYY')} calendar`}>
        {WEEKDAYS.map((w, i) => (
          <Typography key={i} variant="caption" color="text.secondary" sx={{ textAlign: 'center', fontWeight: 600 }}>
            {w}
          </Typography>
        ))}
        {monthGrid(month).map((day, i) => {
          if (!day) return <Box key={`pad-${i}`} />;
          const future = day > today;
          const c = future ? null : cell(day);
          return (
            <Box
              key={day}
              component={motion.button}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: (i % 7) * 0.015 + Math.floor(i / 7) * 0.03, duration: 0.18 }}
              whileTap={{ scale: 0.92 }}
              disabled={future}
              onClick={() => setPicked(picked === day ? null : day)}
              aria-label={`${dayjs(day).format('D MMMM')}: ${c?.label ?? (future ? 'ahead' : 'nothing logged')}`}
              aria-pressed={picked === day}
              sx={{
                position: 'relative',
                aspectRatio: '1',
                minHeight: 36,
                border: 0,
                borderRadius: '12px',
                p: 0,
                cursor: future ? 'default' : 'pointer',
                font: 'inherit',
                color: 'inherit',
                bgcolor: (t) => (c ? TONE[c.tone](t) : 'transparent'),
                opacity: future ? 0.35 : 1,
                outline: (t) => (day === today ? `2px solid ${t.palette.primary.main}` : picked === day ? `2px solid ${t.palette.text.secondary}` : 'none'),
                outlineOffset: -2,
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <Typography component="span" sx={{ position: 'absolute', top: 2, left: 5, fontSize: 10, fontWeight: 600, color: 'text.secondary' }}>
                {Number(day.slice(8))}
              </Typography>
              <Typography component="span" sx={{ fontSize: { xs: 16, sm: 20 }, lineHeight: 1, mt: 1 }}>
                {c?.emoji ?? ''}
              </Typography>
            </Box>
          );
        })}
      </Box>
      <Typography variant="body2" sx={{ mt: 1, minHeight: 20 }} color={pickedCell ? 'text.primary' : 'text.secondary'}>
        {picked ? `${dayjs(picked).format('ddd D MMM')}: ${pickedCell?.label ?? 'nothing logged'}` : 'Tap a day to see it.'}
      </Typography>
      <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 1, mt: 1 }}>
        {legend.map((l) => (
          <Stack key={l.label} direction="row" alignItems="center" spacing={0.5}>
            <Box sx={{ width: 22, height: 22, borderRadius: 1, display: 'grid', placeItems: 'center', fontSize: 13, bgcolor: (t) => TONE[l.tone](t) }}>{l.emoji}</Box>
            <Typography variant="caption" color="text.secondary">
              {l.label}
            </Typography>
          </Stack>
        ))}
      </Stack>
    </Box>
  );
}
