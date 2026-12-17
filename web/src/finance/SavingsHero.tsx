import { Box, Paper, Stack, Typography, alpha, useTheme } from '@mui/material';
import dayjs from 'dayjs';
import { animate, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useState } from 'react';
import { MILESTONES, bestMonth, cheerLine, nextMilestone, savedInYear, savingStreak, type MonthSaved } from './cheer';
import { formatINR, type Paise } from './model';

const ym = (m: string, fmt = 'MMM YYYY') => dayjs(`${m}-01`).format(fmt);

/** A money figure that counts up from zero (whole rupees), or just shows it when motion is reduced. */
export function CountUp({ value }: { value: Paise }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  useEffect(() => {
    if (reduce) {
      setShown(value);
      return;
    }
    const c = animate(0, value, { duration: 1.2, ease: 'easeOut', onUpdate: (v) => setShown(Math.round(v / 100) * 100) });
    return () => c.stop();
  }, [value, reduce]);
  return <>{formatINR(shown)}</>;
}

/** A progress bar that fills in on arrival, green to blue, gold when done. */
export function GrowBar({ percent, done = false, dim = false, label, height = 12 }: { percent: number; done?: boolean; dim?: boolean; label: string; height?: number }) {
  const t = useTheme();
  const fill = done
    ? `linear-gradient(90deg, ${t.palette.warning.light}, ${t.palette.warning.main})`
    : `linear-gradient(90deg, ${t.palette.success.light}, ${t.palette.success.main} 55%, ${t.palette.primary.main})`;
  return (
    <Box role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} sx={{ height, borderRadius: height, bgcolor: alpha(t.palette.text.primary, 0.08), overflow: 'hidden' }}>
      <motion.div
        initial={{ width: 0 }}
        animate={{ width: `${Math.max(0, Math.min(100, percent))}%` }}
        transition={{ duration: 0.9, ease: 'easeOut' }}
        style={{ height: '100%', borderRadius: height, background: fill, opacity: dim ? 0.5 : 1, boxShadow: done ? `0 0 10px ${alpha(t.palette.warning.main, 0.5)}` : undefined }}
      />
    </Box>
  );
}

function Ring({ percent }: { percent: number }) {
  const t = useTheme();
  const id = useId();
  const r = 46;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, percent));
  return (
    <Box sx={{ position: 'relative', width: 112, height: 112, flexShrink: 0 }}>
      <svg viewBox="0 0 112 112" width={112} height={112} aria-hidden>
        <defs>
          <linearGradient id={`ring${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={p >= 100 ? t.palette.warning.light : t.palette.success.light} />
            <stop offset="100%" stopColor={p >= 100 ? t.palette.warning.main : t.palette.primary.main} />
          </linearGradient>
        </defs>
        <circle cx={56} cy={56} r={r} fill="none" stroke={alpha(t.palette.text.primary, 0.08)} strokeWidth={10} />
        {p > 0 && (
          <motion.circle
            cx={56}
            cy={56}
            r={r}
            fill="none"
            stroke={`url(#ring${id})`}
            strokeWidth={10}
            strokeLinecap="round"
            strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            animate={{ strokeDashoffset: c * (1 - p / 100) }}
            transition={{ duration: 1.2, ease: 'easeOut' }}
            transform="rotate(-90 56 56)"
          />
        )}
      </svg>
      <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
        <Box>
          <Typography sx={{ fontWeight: 800, fontSize: 26, lineHeight: 1 }}>{p}%</Typography>
          <Typography variant="caption" color="text.secondary">
            of all goals
          </Typography>
        </Box>
      </Box>
    </Box>
  );
}

function Stat({ emoji, value, caption }: { emoji: string; value: string; caption: string }) {
  return (
    <Box sx={{ p: 1.25, borderRadius: 2, bgcolor: (t) => alpha(t.palette.background.paper, 0.6), border: 1, borderColor: 'divider', minWidth: 0 }}>
      <Typography sx={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }} noWrap>
        {emoji} {value}
      </Typography>
      <Typography variant="caption" color="text.secondary" component="p" sx={{ lineHeight: 1.3 }}>
        {caption}
      </Typography>
    </Box>
  );
}

/** The top of the Savings page: how much you've saved, how far along, and what's next. */
export function SavingsHero({
  saved,
  target,
  months,
  currentProjected,
  allDoneBy,
}: {
  saved: Paise;
  target: Paise;
  months: MonthSaved[];
  currentProjected: Paise;
  allDoneBy: string | null;
}) {
  const t = useTheme();
  const percent = target > 0 ? Math.min(100, Math.floor((Math.max(0, saved) / target) * 100)) : 0;
  const streak = savingStreak(months);
  const best = bestMonth(months);
  const year = dayjs().format('YYYY');
  const thisYear = savedInYear(months, year);
  const next = nextMilestone(Math.max(0, saved), target);

  return (
    <Paper
      variant="outlined"
      sx={{
        p: { xs: 2.5, sm: 3 },
        borderRadius: 3,
        background: `linear-gradient(135deg, ${alpha(t.palette.success.main, 0.2)}, ${alpha(t.palette.primary.main, 0.12)} 60%, ${alpha(t.palette.warning.main, 0.12)})`,
      }}
    >
      <Stack direction="row" spacing={2} alignItems="center">
        <Ring percent={percent} />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
            You’ve saved
          </Typography>
          <Typography sx={{ fontWeight: 850, fontSize: { xs: 32, sm: 40 }, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', color: saved < 0 ? 'error.main' : 'success.main' }}>
            <CountUp value={saved} />
          </Typography>
          <Typography variant="body2" color="text.secondary">
            of {formatINR(target)}
          </Typography>
        </Box>
      </Stack>

      <Typography sx={{ mt: 2, fontWeight: 700 }}>{cheerLine(percent, streak)}</Typography>

      <Box sx={{ display: 'flex', gap: 0.75, mt: 1.5, flexWrap: 'wrap' }} role="list" aria-label="Milestones">
        {MILESTONES.map((m, i) => {
          const lit = percent >= m.at;
          return (
            <motion.div key={m.at} role="listitem" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.3 + i * 0.08, type: 'spring', stiffness: 300, damping: 18 }}>
              <Box
                aria-label={`${m.label} ${lit ? 'reached' : 'not yet'}`}
                sx={{
                  px: 1,
                  py: 0.25,
                  borderRadius: 99,
                  fontSize: 13,
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  border: 1,
                  borderColor: lit ? 'transparent' : 'divider',
                  bgcolor: lit ? alpha(m.at === 100 ? t.palette.warning.main : t.palette.success.main, 0.22) : 'transparent',
                  opacity: lit ? 1 : 0.5,
                  filter: lit ? 'none' : 'grayscale(1)',
                }}
              >
                {m.emoji} {m.label}
              </Box>
            </motion.div>
          );
        })}
      </Box>
      {next && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Next up: {next.emoji} {next.label} · just {formatINR(next.more)} more
        </Typography>
      )}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4, 1fr)' }, gap: 1, mt: 2 }}>
        <Stat emoji="🔥" value={`${streak} ${streak === 1 ? 'month' : 'months'}`} caption="saving streak" />
        <Stat emoji="⭐" value={best ? formatINR(best.savings) : '—'} caption={best ? `best month (${ym(best.month, 'MMM YY')})` : 'best month'} />
        <Stat emoji="📅" value={formatINR(thisYear)} caption={`saved in ${year} (finished months)`} />
        <Stat emoji={currentProjected >= 0 ? '🌤️' : '🌧️'} value={formatINR(currentProjected, { sign: true })} caption="this month, if the plan holds" />
      </Box>
      {allDoneBy && percent < 100 && (
        <Typography variant="body2" sx={{ mt: 1.5, fontWeight: 600 }}>
          🏁 Every goal funded by {ym(allDoneBy)} if the plan holds.
        </Typography>
      )}
    </Paper>
  );
}
