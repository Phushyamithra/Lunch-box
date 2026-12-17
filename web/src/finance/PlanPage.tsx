import { Box, Chip, Stack, Table, TableBody, TableCell, TableHead, TableRow, ToggleButton, ToggleButtonGroup, Typography, alpha, useTheme } from '@mui/material';
import dayjs from 'dayjs';
import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Area, Bar, CartesianGrid, Cell, ComposedChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, Metric } from '../fitness/ui';
import { cardStatus } from './engine';
import { awaitedBonuses, pendingCash } from './extras';
import { YearlyBillsCard } from './PlannerCards';
import { useFinance } from './FinanceContext';
import { formatINR } from './model';
import { projection, type RowKind } from './projection';
import { CountUp } from './SavingsHero';

const ym = (m: string, fmt = 'MMM YY') => dayjs(`${m}-01`).format(fmt);
const KIND: Record<RowKind, string> = { actual: 'Actual', current: 'This month (part estimate)', projected: 'Estimate' };
const lakh = (p: number) => {
  const r = p / 100;
  return Math.abs(r) >= 100000 ? `${(r / 100000).toFixed(r % 100000 === 0 ? 0 : 1)}L` : Math.abs(r) >= 1000 ? `${Math.round(r / 1000)}k` : String(Math.round(r));
};

/** Month by month until the last goal: actual months, then the plan. */
export default function PlanPage() {
  const { doc } = useFinance();
  const theme = useTheme();
  const today = dayjs().format('YYYY-MM-DD');
  const [view, setView] = useState<'total' | 'goals'>('total');
  const rows = useMemo(() => {
    if (!doc) return [];
    const owed = doc.settings.cards.map((c) => cardStatus(doc, c, today).outstanding).reduce((a, b) => a + b, 0);
    return projection(doc, today, { cardOwed: owed });
  }, [doc, today]);
  if (!doc || !rows.length) return null;
  const goals = doc.settings.goals;
  const last = rows[rows.length - 1];
  const done = last.filling === -1;
  const current = rows.find((r) => r.kind === 'current');
  const thresholds = goals.reduce<{ name: string; at: number }[]>((acc, g) => [...acc, { name: g.name, at: (acc[acc.length - 1]?.at ?? 0) + g.target }], []);

  // Chart series: actual total solid, estimate dashed (the current month joins the two).
  const data = rows.map((r) => ({
    month: r.month,
    savings: r.savings / 100,
    actual: r.kind !== 'projected' ? r.total / 100 : null,
    estimate: r.kind !== 'actual' ? r.total / 100 : null,
    kind: r.kind,
    total: r.total / 100,
    completes: r.completes,
    ...Object.fromEntries(goals.map((_, i) => [`g${i}`, r.goals[i] / 100])),
  }));
  const goalColours = [theme.palette.success.main, theme.palette.primary.main, theme.palette.warning.main, theme.palette.info.main, theme.palette.secondary.main];
  const tip = { background: theme.palette.background.paper, border: `1px solid ${theme.palette.divider}`, borderRadius: 12 };
  const axis = { tick: { fill: theme.palette.text.secondary, fontSize: 11 }, stroke: theme.palette.divider };
  const green = theme.palette.success.main;
  const gold = theme.palette.warning.main;
  // The cheerful bits: where the total is a year from now, and the next goal to be funded.
  const inAYear = current ? rows.find((r) => r.month === dayjs(`${current.month}-01`).add(12, 'month').format('YYYY-MM')) : undefined;
  const nextWin = rows.find((r) => r.kind !== 'actual' && r.completes.length > 0);
  // Start the axis at 0 unless a month really dips: a small dip shouldn't push the axis down by lakhs.
  const lowest = Math.min(0, ...data.map((d) => d.savings));
  const highest = Math.max(0, ...data.map((d) => d.total));
  const yMin: number | 'auto' = lowest < -highest * 0.05 ? 'auto' : 0;

  return (
    <Stack spacing={3} sx={{ maxWidth: 960 }}>
      <Card title="🧭 Where the plan goes">
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
          <Metric value={done ? ym(last.month, 'MMM YYYY') : '10 yrs+'} caption="every goal funded (estimate)" />
          <Metric value={formatINR(goals.reduce((a, g) => a + g.target, 0))} caption={`across ${goals.length} goals`} />
        </Box>
        {current && inAYear && inAYear.total > current.total && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15, duration: 0.3 }}>
            <Box
              sx={{
                mt: 2,
                p: 2,
                borderRadius: 3,
                background: `linear-gradient(135deg, ${alpha(green, 0.2)}, ${alpha(theme.palette.primary.main, 0.12)} 60%, ${alpha(gold, 0.14)})`,
              }}
            >
              <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
                📈 By {ym(inAYear.month, 'MMMM YYYY')} you could have
              </Typography>
              <Typography sx={{ fontWeight: 850, fontSize: { xs: 30, sm: 36 }, lineHeight: 1.15, color: 'success.main', fontVariantNumeric: 'tabular-nums' }}>
                <CountUp value={inAYear.total} />
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                That’s {formatINR(inAYear.total - current.total, { sign: true })} more than now, in just 12 months.
              </Typography>
              {nextWin && (
                <Typography variant="body2" sx={{ mt: 0.75 }}>
                  🎉 Next goal funded: <b>{nextWin.completes.map((g) => goals[g].name).join(', ')}</b> in {ym(nextWin.month, 'MMMM YYYY')}
                </Typography>
              )}
            </Box>
          </motion.div>
        )}
        {pendingCash(doc).in + pendingCash(doc).out > 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            Not included: pending refunds and one-offs ({pendingCash(doc).in ? `+${formatINR(pendingCash(doc).in)}` : ''}
            {pendingCash(doc).in && pendingCash(doc).out ? ', ' : ''}
            {pendingCash(doc).out ? `−${formatINR(pendingCash(doc).out)}` : ''}). They count once settled.
          </Typography>
        )}
        {awaitedBonuses(doc).length > 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Not included: bonus income until received ({awaitedBonuses(doc)
              .map((b) => `${b.name} ${formatINR(b.amount)}${b.certainty === 'estimated' ? ' est.' : ''}`)
              .join(', ')}).
          </Typography>
        )}
        {current && current.pending > 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            Pending now: {formatINR(current.pending)} (committed costs not yet paid and card bills owed). Already counted in this month’s figures, not extra.
          </Typography>
        )}
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          Finished months are actual. This month mixes what you logged with the plan. Later months assume your salary and costs as set, Wants and Unplanned fully spent
          (anything left over is a bonus), and everyday spending at the card cap.
        </Typography>
      </Card>

      <Card
        title="📈 Savings over time"
        aside={
          <ToggleButtonGroup size="small" exclusive value={view} onChange={(_, v) => v && setView(v)} aria-label="Chart view">
            <ToggleButton value="total" sx={{ textTransform: 'none', py: 0.25 }}>
              Total
            </ToggleButton>
            <ToggleButton value="goals" sx={{ textTransform: 'none', py: 0.25 }}>
              By goal
            </ToggleButton>
          </ToggleButtonGroup>
        }
      >
        <Box sx={{ height: 260 }} role="img" aria-label={view === 'total' ? 'Total savings, actual then estimated, with goal milestones' : 'Savings in each goal over time'}>
          <ResponsiveContainer>
            {view === 'total' ? (
              <ComposedChart data={data} margin={{ top: 16, right: 8, bottom: 0, left: -4 }}>
                <defs>
                  <linearGradient id="planActual" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={green} stopOpacity={0.55} />
                    <stop offset="100%" stopColor={green} stopOpacity={0.04} />
                  </linearGradient>
                  <linearGradient id="planEstimate" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={green} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={green} stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="planBar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={theme.palette.primary.light} />
                    <stop offset="100%" stopColor={theme.palette.primary.main} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={theme.palette.divider} strokeDasharray="2 6" vertical={false} />
                <XAxis dataKey="month" tickFormatter={(v) => ym(v)} {...axis} minTickGap={16} />
                <YAxis tickFormatter={(v) => lakh(v * 100)} {...axis} width={44} domain={[yMin, 'auto']} allowDataOverflow={yMin === 0} />
                <Tooltip
                  contentStyle={tip}
                  labelFormatter={(v) => ym(v as string, 'MMMM YYYY')}
                  formatter={(v: number, name) => [formatINR(Math.round(v * 100)), name === 'savings' ? 'Saved that month' : name === 'actual' ? 'Total (actual)' : 'Total (estimate)']}
                />
                {thresholds.map((t) => (
                  <ReferenceLine key={t.name} y={t.at / 100} stroke={alpha(gold, 0.7)} strokeDasharray="3 5" label={{ value: `🏁 ${t.name}`, position: 'insideTopLeft', fill: theme.palette.text.secondary, fontSize: 10 }} />
                ))}
                {current && <ReferenceLine x={current.month} stroke={theme.palette.text.secondary} strokeDasharray="2 3" label={{ value: 'Today', position: 'top', fill: theme.palette.text.secondary, fontSize: 10 }} />}
                <Area dataKey="actual" stroke={green} strokeWidth={3} fill="url(#planActual)" dot={false} connectNulls={false} animationDuration={900} />
                <Area dataKey="estimate" stroke={green} strokeWidth={2} strokeDasharray="6 4" fill="url(#planEstimate)" dot={false} connectNulls={false} animationDuration={1200} />
                <Bar dataKey="savings" radius={[4, 4, 0, 0]} animationDuration={700}>
                  {data.map((d) => (
                    <Cell key={d.month} fill={d.savings < 0 ? theme.palette.error.main : 'url(#planBar)'} fillOpacity={d.kind === 'projected' ? 0.4 : 0.95} />
                  ))}
                </Bar>
                {data
                  .filter((d) => d.completes.length > 0)
                  .map((d) => (
                    <ReferenceDot
                      key={`win${d.month}`}
                      x={d.month}
                      y={d.total}
                      r={6}
                      fill={gold}
                      stroke={theme.palette.background.paper}
                      strokeWidth={2}
                      label={{ value: '🎉', position: 'top', fontSize: 14 }}
                    />
                  ))}
              </ComposedChart>
            ) : (
              <ComposedChart data={data} margin={{ top: 16, right: 8, bottom: 0, left: -4 }}>
                <CartesianGrid stroke={theme.palette.divider} vertical={false} />
                <XAxis dataKey="month" tickFormatter={(v) => ym(v)} {...axis} minTickGap={16} />
                <YAxis tickFormatter={(v) => lakh(v * 100)} {...axis} width={44} domain={[yMin, 'auto']} allowDataOverflow={yMin === 0} />
                <Tooltip contentStyle={tip} labelFormatter={(v) => ym(v as string, 'MMMM YYYY')} formatter={(v: number, name) => [formatINR(Math.round(v * 100)), goals[Number(String(name).slice(1))]?.name ?? name]} />
                <defs>
                  {goals.map((g, i) => (
                    <linearGradient key={g.id} id={`planGoal${i}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={goalColours[i % goalColours.length]} stopOpacity={0.7} />
                      <stop offset="100%" stopColor={goalColours[i % goalColours.length]} stopOpacity={0.2} />
                    </linearGradient>
                  ))}
                </defs>
                {current && <ReferenceLine x={current.month} stroke={theme.palette.text.secondary} strokeDasharray="2 3" label={{ value: 'Today', position: 'top', fill: theme.palette.text.secondary, fontSize: 10 }} />}
                {goals.map((g, i) => (
                  <Area key={g.id} dataKey={`g${i}`} stackId="1" stroke={goalColours[i % goalColours.length]} strokeWidth={2} fill={`url(#planGoal${i})`} animationDuration={900} />
                ))}
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </Box>
        <Typography variant="caption" color="text.secondary">
          {view === 'total'
            ? 'Bars: saved each month (faded = estimate, red = a month that dips into savings). Green: your growing total, solid = actual, dashed = estimate. 🏁 where each goal is full, 🎉 the month it gets there.'
            : 'Each colour is a goal, filled in order: the next one starts only when the one below is full.'}
        </Typography>
      </Card>

      <YearlyBillsCard />

      <Card title="🗓️ Month by month">
        <Box sx={{ overflowX: 'auto', mx: -1 }}>
          <Table size="small" aria-label="Monthly projection">
            <TableHead>
              <TableRow>
                <TableCell>Month</TableCell>
                <TableCell align="right">Saves</TableCell>
                <TableCell align="right">Total</TableCell>
                <TableCell>Filling</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.month} sx={{ opacity: r.kind === 'projected' ? 0.85 : 1, bgcolor: r.kind === 'current' ? (t) => t.tracker.tonal : undefined }}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Typography variant="body2" sx={{ fontWeight: r.kind === 'current' ? 700 : 400 }}>
                      {ym(r.month, 'MMM YYYY')}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {KIND[r.kind]}
                      {r.notes.length ? ` · ${r.notes.join(', ')}` : ''}
                    </Typography>
                  </TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', color: r.savings < 0 ? 'error.main' : undefined, fontStyle: r.kind === 'projected' ? 'italic' : undefined }}>
                    {formatINR(r.savings, { sign: true })}
                  </TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: 'tabular-nums', fontStyle: r.kind === 'projected' ? 'italic' : undefined }}>
                    {formatINR(r.total)}
                  </TableCell>
                  <TableCell>
                    {r.completes.length > 0 ? (
                      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
                        {r.completes.map((g) => (
                          <Chip key={g} size="small" color="success" label={`✓ ${goals[g].name}`} />
                        ))}
                      </Stack>
                    ) : (
                      <Typography variant="body2" color="text.secondary" noWrap>
                        {r.filling >= 0 ? goals[r.filling].name : 'All funded'}
                      </Typography>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        <Typography variant="caption" color="text.secondary">
          Italics: estimates. Totals include what you’d saved before tracking.
        </Typography>
      </Card>
    </Stack>
  );
}
