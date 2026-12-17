import { Box, Chip, Stack, Typography } from '@mui/material';
import dayjs from 'dayjs';
import { motion } from 'framer-motion';
import { useMemo } from 'react';
import { Card } from '../fitness/ui';
import { bestMonth, nextMilestone } from './cheer';
import { GrowBar, SavingsHero } from './SavingsHero';
import { savingsState } from './engine';
import { useFinance } from './FinanceContext';
import { formatINR } from './model';

const ym = (m: string) => dayjs(`${m}-01`).format('MMM YYYY');

/** The waterfall: each goal fills only after the ones above it. */
export default function SavingsPage() {
  const { doc } = useFinance();
  const today = dayjs().format('YYYY-MM-DD');
  const st = useMemo(() => (doc ? savingsState(doc, today) : null), [doc, today]);
  if (!doc || !st) return null;
  const total = doc.settings.goals.reduce((a, g) => a + g.target, 0);
  const best = bestMonth(st.months);

  return (
    <Stack spacing={3} sx={{ maxWidth: 860 }}>
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
        <SavingsHero saved={st.actualTotal} target={total} months={st.months} currentProjected={st.currentProjected} allDoneBy={st.allDoneBy} />
      </motion.div>
      <Typography variant="caption" color="text.secondary" sx={{ px: 0.5, mt: '8px !important' }}>
        Saved = what you’d saved before tracking + every finished month (actual). This month adds about {formatINR(st.currentProjected, { sign: true })} (projected). Dates
        ahead follow your plan: salary, committed costs, budgets fully used, everyday spending at the card cap.
      </Typography>

      {st.goals.map((g, i) => {
        const active = !g.done && (i === 0 || st.goals[i - 1].done);
        const step = active ? nextMilestone(g.saved, g.goal.target) : null;
        return (
          <motion.div key={g.goal.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.2 }}>
            <Card
              title={`${i + 1}. ${g.goal.name}`}
              aside={g.done ? <Chip size="small" color="warning" label="🎉 Funded" /> : active ? <Chip size="small" color="success" label="🌱 Growing now" /> : <Chip size="small" variant="outlined" label="⏳ Up next" />}
            >
              <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.75 }}>
                <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  <Box component="span" sx={{ fontWeight: 800, color: g.saved > 0 ? 'success.main' : undefined }}>
                    {formatINR(g.saved)}
                  </Box>{' '}
                  of {formatINR(g.goal.target)}
                </Typography>
                <Typography variant="body2" sx={{ fontWeight: 700 }} color={g.done ? 'warning.main' : 'text.secondary'}>
                  {g.percent}%
                </Typography>
              </Stack>
              <GrowBar percent={g.percent} done={g.done} dim={!g.done && !active} label={`${g.goal.name} funded`} />
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {g.done
                  ? '🎉 Fully funded. Well done!'
                  : `${formatINR(g.remaining)} to go · ${g.eta ? `🏁 ${ym(g.eta)}` : 'beyond 10 years at this rate'} (estimate)`}
              </Typography>
              {step && step.at < 100 && (
                <Typography variant="body2" sx={{ mt: 0.5, fontWeight: 600 }}>
                  {step.emoji} {formatINR(step.more)} more to reach {step.label === 'Halfway' ? 'halfway' : step.label}
                </Typography>
              )}
              {g.goal.note && (
                <Typography variant="caption" color="text.secondary">
                  {g.goal.note}
                </Typography>
              )}
            </Card>
          </motion.div>
        );
      })}

      {st.months.length > 0 && (
        <Card title="📜 Finished months (actual)">
          <Stack spacing={1}>
            {[...st.months].reverse().map((m, i) => {
              const top = Math.max(1, ...st.months.map((x) => Math.abs(x.savings)));
              const isBest = best?.month === m.month;
              return (
                <Box key={m.month} sx={{ display: 'grid', gridTemplateColumns: '72px 1fr auto', gap: 1, alignItems: 'center' }}>
                  <Typography variant="body2" noWrap>
                    {dayjs(`${m.month}-01`).format('MMM YY')}
                  </Typography>
                  <Box sx={{ height: 10, borderRadius: 10, bgcolor: 'action.hover', overflow: 'hidden' }}>
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${(Math.abs(m.savings) / top) * 100}%` }}
                      transition={{ delay: Math.min(i, 12) * 0.03, duration: 0.6, ease: 'easeOut' }}
                      style={{ height: '100%', borderRadius: 10 }}
                    >
                      <Box sx={{ height: '100%', borderRadius: 10, bgcolor: m.savings < 0 ? 'error.main' : isBest ? 'warning.main' : 'success.main' }} />
                    </motion.div>
                  </Box>
                  <Typography variant="body2" sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: isBest ? 800 : 400 }} color={m.savings < 0 ? 'error.main' : undefined}>
                    {isBest ? '⭐ ' : ''}
                    {formatINR(m.savings, { sign: true })}
                  </Typography>
                </Box>
              );
            })}
          </Stack>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
            ⭐ your best month so far. Red: a month that dipped into savings.
          </Typography>
        </Card>
      )}
    </Stack>
  );
}
