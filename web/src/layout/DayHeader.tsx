import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import { Box, Button, ButtonBase, Chip, Dialog, IconButton, LinearProgress, Stack, Typography } from '@mui/material';
import dayjs from 'dayjs';
import { motion } from 'framer-motion';
import { useMemo, useState, type ReactNode } from 'react';
import { gymDay, gymMonthStats } from '../fitness/gymCalendar';
import { useFitness } from '../fitness/FitnessContext';
import { addDays, isAway } from '../fitness/rules';
import type { FoodMark } from '../nutrition/foodCalendar';
import { foodMonthStats } from '../nutrition/foodCalendar';
import { useNutrition } from '../nutrition/NutritionContext';
import { activeTarget } from '../nutrition/nutritionApi';
import { summariseDays, type DaySummary } from '../nutrition/trends';
import { dayWins, monthOverview, type DayWins } from './dayOverview';
import { monthGrid, TONE, type CalendarTone } from './MonthCalendar';
import { useDaySwipe } from './useDaySwipe';

const KEY = 'YYYY-MM-DD';
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const FOOD: Record<FoodMark, { emoji: string; label: string }> = {
  on_track: { emoji: '✅', label: 'Food on target' },
  protein_short: { emoji: '🥚', label: 'On target, protein short' },
  below: { emoji: '⬇️', label: 'A bit under' },
  slightly_above: { emoji: '⬆️', label: 'A bit heavy' },
  way_below: { emoji: '🔻', label: 'Way under' },
  way_above: { emoji: '🍔', label: 'Heavy day' },
  partial: { emoji: '✏️', label: 'Food not fully logged' },
  event: { emoji: '🎉', label: 'Event day' },
  away: { emoji: '✈️', label: 'Away' },
};

/** Tile colour: food sets the tone (it's every day); a perfect day glows. */
function toneFor(w: DayWins): CalendarTone | null {
  if (w.perfect) return 'great';
  if (w.away) return 'neutral';
  if (w.foodHit) return 'good';
  if (w.food === 'below' || w.food === 'slightly_above') return 'ok';
  if (w.food === 'way_below' || w.food === 'way_above') return 'bad';
  if (w.strength || w.cardio) return 'good';
  return w.food ? 'neutral' : null;
}

/** The day being viewed, which way it moved (for the slide), and swipe handlers. */
export function useDayPager(initial: string, today: string) {
  const [day, setDayRaw] = useState(initial);
  const [dir, setDir] = useState(0);
  const setDay = (next: string) => {
    const capped = next > today ? today : next;
    if (capped === day) return;
    setDir(capped > day ? 1 : -1);
    setDayRaw(capped);
  };
  const swipe = useDaySwipe((d) => setDay(addDays(day, d === 'next' ? 1 : -1)));
  return { day, setDay, dir, swipe };
}

/** Slides the day's content in from the side it came from. */
export function DaySlide({ day, dir, children }: { day: string; dir: number; children: ReactNode }) {
  return (
    <Box component={motion.div} key={day} initial={{ opacity: 0, x: dir * 28 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2 }}>
      {children}
    </Box>
  );
}

/** Food summaries for a range of days, from the food log and fitness (away, events). */
function useFoodDays(from: string, to: string): Map<string, DaySummary> {
  const nd = useNutrition().data;
  const fit = useFitness().data;
  return useMemo(() => {
    if (!nd || from > to) return new Map();
    const days = summariseDays({
      from,
      to,
      entries: nd.entries,
      targetFor: (d) => activeTarget(nd.targets, d),
      isAway: (d) => (fit ? isAway(d, fit.away) : false),
      isEvent: (d) => (fit ? fit.diet.some((x) => x.day === d && x.tag === 'event') : false),
    });
    return new Map(days.map((d) => [d.day, d]));
  }, [nd, fit, from, to]);
}

function useWins(day: string, foods: Map<string, DaySummary>): DayWins {
  const fit = useFitness().data;
  return dayWins(foods.get(day), fit ? gymDay(fit.sessions, fit.away, day) : null);
}

/**
 * Day arrows, a tappable date that opens the month, and today's three wins
 * at a glance: food on target, gym (strength), cardio.
 */
export function DayHeader({ day, today, onChange }: { day: string; today: string; onChange: (day: string) => void }) {
  const [open, setOpen] = useState(false);
  const foods = useFoodDays(day, day);
  const w = useWins(day, foods);
  const food = w.food ? FOOD[w.food] : null;

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center' }}>
        <IconButton aria-label="Previous day" onClick={() => onChange(addDays(day, -1))} size="large">
          <ChevronLeftRoundedIcon />
        </IconButton>
        <ButtonBase
          onClick={() => setOpen(true)}
          aria-label={`${dayjs(day).format('dddd D MMMM')}. Open the month calendar`}
          sx={{ flexGrow: 1, borderRadius: 3, py: 0.75, gap: 0.75, '&:hover': { bgcolor: 'action.hover' } }}
        >
          <Typography variant="h6" component="span">
            {day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : dayjs(day).format('ddd D MMM')}
          </Typography>
          <CalendarMonthRoundedIcon fontSize="small" color="action" />
        </ButtonBase>
        <IconButton aria-label="Next day" disabled={day >= today} onClick={() => onChange(addDays(day, 1))} size="large">
          <ChevronRightRoundedIcon />
        </IconButton>
      </Box>
      <Stack direction="row" justifyContent="center" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.75 }} aria-label="This day at a glance">
        <GlanceChip done={w.foodHit} warn={w.food === 'way_above' || w.food === 'way_below'} label={food ? `${food.emoji} ${food.label}` : '🍽️ No food logged'} />
        <GlanceChip done={w.strength} label={w.strength ? '💪 Gym done' : '💪 No gym'} />
        <GlanceChip done={w.cardio} label={w.cardio ? '🏃 Cardio done' : '🏃 No cardio'} />
        {w.perfect && <Chip size="small" color="warning" label="⭐ Perfect day" sx={{ fontWeight: 700 }} />}
      </Stack>
      {open && (
        <DayPicker
          day={day}
          today={today}
          onClose={() => setOpen(false)}
          onPick={(d) => {
            onChange(d);
            setOpen(false);
          }}
        />
      )}
    </Box>
  );
}

function GlanceChip({ done, warn, label }: { done: boolean; warn?: boolean; label: string }) {
  return <Chip size="small" label={label} color={done ? 'success' : warn ? 'error' : 'default'} variant={done ? 'filled' : 'outlined'} sx={{ opacity: done || warn ? 1 : 0.6, fontWeight: done ? 700 : 500 }} />;
}

/** The month: every day's food, gym and cardio; tap a day to jump to it. */
function DayPicker({ day, today, onClose, onPick }: { day: string; today: string; onClose: () => void; onPick: (day: string) => void }) {
  const [month, setMonth] = useState(day.slice(0, 7));
  const current = today.slice(0, 7);
  const first = `${month}-01`;
  const last = dayjs(first).endOf('month').format(KEY);
  const foods = useFoodDays(first, last < today ? last : today);
  const fit = useFitness().data;
  const nd = useNutrition().data;
  const sessions = fit?.sessions ?? [];
  const away = fit?.away ?? [];
  const o = monthOverview(month, today, foods, sessions, away);
  const isCurrent = month === current;
  // Streaks look back past this month, so they use the wider history.
  const streakFoods = useFoodDays(addDays(today, -120), today);
  const gymStreak = isCurrent ? gymMonthStats(sessions, away, month, today).weekStreak : 0;
  const foodRun = isCurrent && nd ? foodMonthStats([...streakFoods.values()], month, today).currentRun : 0;
  const shift = (n: number) => setMonth(dayjs(first).add(n, 'month').format('YYYY-MM'));

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" PaperProps={{ sx: { m: 1.5, width: 'calc(100% - 24px)', borderRadius: 4 } }}>
      <Box sx={{ p: 2 }}>
        <Stack direction="row" alignItems="center" sx={{ mb: 1 }}>
          <IconButton size="small" aria-label="Previous month" onClick={() => shift(-1)}>
            <ChevronLeftRoundedIcon />
          </IconButton>
          <Typography sx={{ flexGrow: 1, textAlign: 'center', fontWeight: 800 }}>{dayjs(first).format('MMMM YYYY')}</Typography>
          <IconButton size="small" aria-label="Next month" disabled={month >= current} onClick={() => shift(1)}>
            <ChevronRightRoundedIcon />
          </IconButton>
          <IconButton size="small" aria-label="Close" onClick={onClose} sx={{ ml: 0.5 }}>
            <CloseRoundedIcon />
          </IconButton>
        </Stack>

        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.5 }} role="grid" aria-label={`${dayjs(first).format('MMMM YYYY')}: tap a day to open it`}>
          {WEEKDAYS.map((wd, i) => (
            <Typography key={i} variant="caption" color="text.secondary" sx={{ textAlign: 'center', fontWeight: 600 }}>
              {wd}
            </Typography>
          ))}
          {monthGrid(month).map((d, i) => {
            if (!d) return <Box key={`pad-${i}`} />;
            const future = d > today;
            const w = future ? null : dayWins(foods.get(d), gymDay(sessions, away, d));
            const tone = w ? toneFor(w) : null;
            const icons = w ? [w.food ? FOOD[w.food].emoji : '', w.strength ? '💪' : '', w.cardio ? '🏃' : ''].filter(Boolean) : [];
            const said = w ? [w.food ? FOOD[w.food].label : 'no food logged', w.strength ? 'gym' : null, w.cardio ? 'cardio' : null, w.perfect ? 'perfect day' : null].filter(Boolean).join(', ') : 'ahead';
            return (
              <Box
                key={d}
                component={motion.button}
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: Math.floor(i / 7) * 0.03, duration: 0.18 }}
                whileTap={{ scale: 0.9 }}
                disabled={future}
                onClick={() => onPick(d)}
                aria-label={`${dayjs(d).format('D MMMM')}: ${said}`}
                aria-current={d === day ? 'date' : undefined}
                sx={{
                  position: 'relative',
                  aspectRatio: '1',
                  minHeight: 40,
                  border: 0,
                  borderRadius: '12px',
                  p: 0,
                  cursor: future ? 'default' : 'pointer',
                  font: 'inherit',
                  color: 'inherit',
                  bgcolor: (t) => (tone ? TONE[tone](t) : 'transparent'),
                  opacity: future ? 0.3 : 1,
                  outline: (t) => (d === day ? `2px solid ${t.palette.text.primary}` : d === today ? `2px solid ${t.palette.primary.main}` : 'none'),
                  outlineOffset: -2,
                  boxShadow: (t) => (w?.perfect ? `0 0 10px ${t.palette.warning.main}` : 'none'),
                }}
              >
                <Typography component="span" sx={{ position: 'absolute', top: 2, left: 4, fontSize: 10, fontWeight: 700, color: 'text.secondary' }}>
                  {Number(d.slice(8))}
                </Typography>
                {w?.perfect && (
                  <Typography component="span" sx={{ position: 'absolute', top: 0, right: 2, fontSize: 10 }}>
                    ⭐
                  </Typography>
                )}
                <Typography component="span" sx={{ position: 'absolute', left: 0, right: 0, bottom: 3, fontSize: { xs: 10, sm: 13 }, lineHeight: 1, letterSpacing: -0.5, whiteSpace: 'nowrap', overflow: 'hidden', textAlign: 'center' }}>
                  {icons.join('')}
                </Typography>
              </Box>
            );
          })}
        </Box>

        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          ✅ food on target · 💪 gym · 🏃 cardio · ⭐ all three. Tap a day to open it.
        </Typography>

        <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.75, mt: 1.5 }}>
          <Chip color="warning" label={`🏆 ${o.points} pts`} sx={{ fontWeight: 800 }} />
          {isCurrent && gymStreak > 0 && <Chip variant="outlined" label={`🔥 ${gymStreak} wk gym streak`} />}
          {isCurrent && foodRun > 0 && <Chip variant="outlined" label={`🔥 ${foodRun}-day food streak`} />}
        </Stack>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1, mt: 1.5 }}>
          <Stat emoji="💪" label="Gym days" value={o.gymDays} of={o.daysSoFar} />
          <Stat emoji="🏃" label="Cardio days" value={o.cardioDays} of={o.daysSoFar} />
          <Stat emoji="✅" label="Food on target" value={o.foodDays} of={o.daysSoFar} />
          <Stat emoji="⭐" label="Perfect days" value={o.perfectDays} of={o.daysSoFar} />
        </Box>
        {day !== today && (
          <Button fullWidth variant="outlined" sx={{ mt: 1.5 }} onClick={() => onPick(today)}>
            Back to today
          </Button>
        )}
      </Box>
    </Dialog>
  );
}

function Stat({ emoji, label, value, of }: { emoji: string; label: string; value: number; of: number }) {
  return (
    <Box sx={{ p: 1.25, borderRadius: 2, bgcolor: 'action.hover' }}>
      <Typography variant="caption" color="text.secondary">
        {emoji} {label}
      </Typography>
      <Typography sx={{ fontWeight: 800, fontSize: 22, lineHeight: 1.2 }}>
        {value}
        <Typography component="span" variant="body2" color="text.secondary">
          {' '}
          / {of} days
        </Typography>
      </Typography>
      <LinearProgress variant="determinate" value={of ? (value / of) * 100 : 0} sx={{ mt: 0.75, height: 6, borderRadius: 3 }} />
    </Box>
  );
}
