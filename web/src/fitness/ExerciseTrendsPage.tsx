import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import { Box, Button, ButtonBase, Chip, Collapse, MenuItem, Paper, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography, useTheme } from '@mui/material';
import dayjs from 'dayjs';
import { useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { SectionBar } from '../layout/SectionNav';
import { exerciseTrends, sortTrends, type ExerciseDay, type ExerciseTrend, type TrendSort, type TrendStatus } from './exerciseTrends';
import { useFitness } from './FitnessContext';
import { MUSCLES, MUSCLE_EMOJI, buildMuscleMap, exerciseEmoji, type Muscle } from './muscles';
import { daysBetween } from './rules';
import { Card, Metric, signed } from './ui';

const KEY = 'YYYY-MM-DD';
const PATH = '/fitness/training/exercises';
const SESSIONS_SHOWN = 8;
/** After this many days without it, the row says so: its trend is old news. */
const STALE_DAYS = 28;

const STATUS: Record<TrendStatus, { icon: string; label: string; color: 'success' | 'default' | 'warning' }> = {
  growing: { icon: '📈', label: 'Growing', color: 'success' },
  steady: { icon: '➡️', label: 'Steady', color: 'default' },
  slipping: { icon: '📉', label: 'Slipping', color: 'warning' },
  new: { icon: '🌱', label: 'Done once', color: 'default' },
};
const STATUSES = Object.keys(STATUS) as TrendStatus[];

const SORTS: { value: TrendSort; label: string }[] = [
  { value: 'recent', label: 'Done most recently' },
  { value: 'growth', label: 'Most improved' },
  { value: 'attention', label: 'Needs attention' },
  { value: 'name', label: 'Name' },
];

/** 62.5 → "62.5", 60 → "60", 1240 → "1,240". */
const n = (v: number) => (Math.round(v * 10) / 10).toLocaleString('en-IN');
/** Non-breaking spaces keep one set on one line. */
const setText = (s: { weight: number; reps: number }) => (s.weight > 0 ? `${n(s.weight)} kg × ${s.reps}` : `${s.reps} reps`).replace(/ /g, '\u00a0');
const unitOf = (t: ExerciseTrend) => (t.measure === 'strength' ? 'kg' : 'reps');
const pctText = (v: number) => `${signed(v, Math.abs(v) < 10 ? 1 : 0)}%`;

interface View {
  key: string;
  label: string;
  unit: string;
  of: (d: ExerciseDay) => number | null;
}
const STRENGTH_VIEWS: View[] = [
  { key: 'max', label: 'Est. max', unit: 'kg', of: (d) => d.oneRepMax },
  { key: 'top', label: 'Top weight', unit: 'kg', of: (d) => (d.top.weight > 0 ? d.top.weight : null) },
  { key: 'volume', label: 'Volume', unit: 'kg', of: (d) => (d.volume > 0 ? d.volume : null) },
];
const REPS_VIEWS: View[] = [
  { key: 'best', label: 'Best set', unit: 'reps', of: (d) => d.bestReps },
  { key: 'total', label: 'Total reps', unit: 'reps', of: (d) => d.sets.reduce((a, s) => a + s.reps, 0) },
];

/** Every exercise ever logged, each with its own growth trend. */
export default function ExerciseTrendsPage() {
  const navigate = useNavigate();
  const { data } = useFitness();
  const [status, setStatus] = useState<TrendStatus | null>(null);
  const [muscle, setMuscle] = useState<Muscle | null>(null);
  const [sort, setSort] = useState<TrendSort>('recent');
  const [open, setOpen] = useState<string | null>(null);
  const trends = useMemo(() => (data ? exerciseTrends(data.sets, data.sessions, buildMuscleMap(data.slots, data.settings.finishers)) : []), [data]);
  if (!data) return null;

  const today = dayjs().format(KEY);
  const ofMuscle = trends.filter((t) => !muscle || t.muscle === muscle);
  const shown = sortTrends(ofMuscle.filter((t) => !status || t.status === status), sort);
  const muscles = MUSCLES.filter((m) => trends.some((t) => t.muscle === m));

  return (
    <Box sx={{ maxWidth: 900 }}>
      <SectionBar home="/fitness/training" sections={[{ path: PATH, label: 'Exercise trends', hint: '' }]} pathname={PATH} />
      {trends.length === 0 ? (
        <Card title="Exercise trends">
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            No sets logged yet. Every exercise you log shows up here with its own trend.
          </Typography>
          <Button variant="contained" onClick={() => navigate('/fitness')}>
            Log a workout
          </Button>
        </Card>
      ) : (
        <Stack spacing={2}>
          <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1} role="group" aria-label="Filter by trend">
            {STATUSES.map((s) => {
              const count = ofMuscle.filter((t) => t.status === s).length;
              return (
                <Chip
                  key={s}
                  label={`${STATUS[s].icon} ${STATUS[s].label} ${count}`}
                  variant={status === s ? 'filled' : 'outlined'}
                  color={status === s ? 'primary' : 'default'}
                  aria-pressed={status === s}
                  disabled={count === 0 && status !== s}
                  onClick={() => setStatus(status === s ? null : s)}
                />
              );
            })}
          </Stack>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
            <TextField select size="small" label="Muscle" value={muscle ?? 'all'} onChange={(e) => setMuscle(e.target.value === 'all' ? null : (e.target.value as Muscle))}>
              <MenuItem value="all">All muscles</MenuItem>
              {muscles.map((m) => (
                <MenuItem key={m} value={m}>
                  {MUSCLE_EMOJI[m]} {m}
                </MenuItem>
              ))}
            </TextField>
            <TextField select size="small" label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as TrendSort)}>
              {SORTS.map((s) => (
                <MenuItem key={s.value} value={s.value}>
                  {s.label}
                </MenuItem>
              ))}
            </TextField>
          </Box>

          {shown.length === 0 && <Typography color="text.secondary">No exercises match these filters.</Typography>}
          {shown.map((t) => (
            <ExerciseRow key={t.key} trend={t} today={today} open={open === t.key} onToggle={() => setOpen(open === t.key ? null : t.key)} />
          ))}

          <Typography variant="caption" color="text.secondary" component="p">
            Est. max is the most you could probably lift once, worked out from your best set (weight × (1 + reps ÷ 30)), so more reps at the same
            weight counts as growth. It’s a guide, and rougher above about 12 reps. Exercises done without weight are compared by reps. Growing or
            slipping means your latest sessions average more than 2% above or below the ones just before.
          </Typography>
        </Stack>
      )}
    </Box>
  );
}

function ExerciseRow({ trend: t, today, open, onToggle }: { trend: ExerciseTrend; today: string; open: boolean; onToggle: () => void }) {
  const id = useId();
  const last = t.days[t.days.length - 1].day;
  const ago = daysBetween(last, today);
  const s = STATUS[t.status];
  return (
    <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
      <ButtonBase onClick={onToggle} aria-expanded={open} aria-controls={id} sx={{ display: 'block', width: '100%', textAlign: 'left', p: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
              {exerciseEmoji(t.name)} {t.name}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {[t.muscle, `${t.days.length} session${t.days.length === 1 ? '' : 's'}`, ago > STALE_DAYS ? `last done ${Math.floor(ago / 7)} weeks ago` : dayjs(last).format('D MMM')]
                .filter(Boolean)
                .join(' · ')}
            </Typography>
          </Box>
          <Sparkline points={t.points} />
          <ExpandMoreRoundedIcon color="action" sx={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 200ms' }} />
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}>
          <Chip size="small" color={s.color} variant={s.color === 'default' ? 'outlined' : 'filled'} label={`${s.icon} ${s.label}`} sx={{ flexShrink: 0 }} />
          <Typography variant="body2" sx={{ minWidth: 0 }}>
            <strong>
              {n(t.latest)} {unitOf(t)}
            </strong>{' '}
            {t.measure === 'strength' ? 'est. max' : 'best set'}
            {t.changePct !== null && ` · ${Math.abs(t.changePct) < 0.05 ? 'no change' : pctText(t.changePct)} since first`}
          </Typography>
        </Box>
      </ButtonBase>
      <Collapse in={open} unmountOnExit id={id}>
        <ExerciseDetail trend={t} />
      </Collapse>
    </Paper>
  );
}

/** The trend's shape at a glance; the numbers are in the row's text. */
function Sparkline({ points }: { points: ExerciseTrend['points'] }) {
  const theme = useTheme();
  const w = 72;
  const h = 28;
  const pad = 4;
  const xs = points.map((p) => dayjs(p.day).valueOf());
  const ys = points.map((p) => p.value);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const x = (v: number) => (x1 === x0 ? w / 2 : pad + ((v - x0) / (x1 - x0)) * (w - 2 * pad));
  const y = (v: number) => (y1 === y0 ? h / 2 : h - pad - ((v - y0) / (y1 - y0)) * (h - 2 * pad));
  const at = points.map((_, i) => [x(xs[i]), y(ys[i])] as const);
  const end = at[at.length - 1];
  return (
    <Box component="svg" viewBox={`0 0 ${w} ${h}`} aria-hidden sx={{ width: w, height: h, flexShrink: 0 }}>
      {at.length > 1 && (
        <polyline points={at.map((p) => p.join(',')).join(' ')} fill="none" stroke={theme.palette.secondary.main} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      )}
      <circle cx={end[0]} cy={end[1]} r={3.5} fill={theme.palette.secondary.main} />
    </Box>
  );
}

function ExerciseDetail({ trend: t }: { trend: ExerciseTrend }) {
  const theme = useTheme();
  const views = t.measure === 'strength' ? STRENGTH_VIEWS : REPS_VIEWS;
  const [viewKey, setViewKey] = useState(views[0].key);
  const [all, setAll] = useState(false);
  const view = views.find((v) => v.key === viewKey) ?? views[0];
  const rows = t.days.flatMap((d) => {
    const v = view.of(d);
    return v === null ? [] : [{ x: dayjs(d.day).valueOf(), v: Math.round(v * 10) / 10, sets: d.sets.map(setText).join(', ') }];
  });
  const heaviest = t.days.reduce((a, b) => (b.top.weight > a.top.weight || (b.top.weight === a.top.weight && b.top.reps > a.top.reps) ? b : a));
  const history = [...t.days].reverse();
  const unit = unitOf(t);

  return (
    <Stack spacing={2} sx={{ px: 2, pb: 2 }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4, 1fr)' }, gap: 2 }}>
        <Metric value={n(t.latest)} unit={unit} caption={t.measure === 'strength' ? 'est. max, latest' : 'best set, latest'} />
        <Metric value={t.change === null ? '–' : `${t.change > 0 ? '+' : ''}${n(t.change)}`} unit={unit} caption={`since ${dayjs(t.points[0].day).format('D MMM')}`} />
        <Metric value={n(t.best.value)} unit={unit} caption={`🏆 best, ${dayjs(t.best.day).format('D MMM')}`} />
        {t.measure === 'strength' && <Metric value={n(heaviest.top.weight)} unit={`kg × ${heaviest.top.reps}`} caption={`heaviest set, ${dayjs(heaviest.day).format('D MMM')}`} />}
      </Box>
      <Typography variant="body2" color="text.secondary">
        {t.recentPct === null
          ? 'Do it once more to see which way it’s going.'
          : t.recentSpan === 1
            ? `Latest session against the one before: ${pctText(t.recentPct)}.`
            : `Last ${t.recentSpan} sessions against the ${t.recentSpan} before, on average: ${pctText(t.recentPct)}.`}
      </Typography>

      {rows.length > 1 && (
        <>
          <ToggleButtonGroup exclusive size="small" value={view.key} onChange={(_, v) => v && setViewKey(v)} aria-label={`What to chart for ${t.name}`}>
            {views.map((v) => (
              <ToggleButton key={v.key} value={v.key}>
                {v.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
          <Box sx={{ height: 200 }} role="img" aria-label={`${t.name}: ${view.label} by session`}>
            <ResponsiveContainer>
              <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: -8 }}>
                <CartesianGrid stroke={theme.palette.divider} vertical={false} />
                <XAxis
                  dataKey="x"
                  type="number"
                  scale="time"
                  domain={['dataMin', 'dataMax']}
                  tickFormatter={(v) => dayjs(v).format('D MMM')}
                  tick={{ fill: theme.palette.text.secondary, fontSize: 12 }}
                  stroke={theme.palette.divider}
                />
                <YAxis domain={['auto', 'auto']} tick={{ fill: theme.palette.text.secondary, fontSize: 12 }} stroke={theme.palette.divider} />
                <Tooltip
                  labelFormatter={(v, items) => `${dayjs(v as number).format('D MMM YYYY')} · ${items?.[0]?.payload?.sets ?? ''}`}
                  contentStyle={{ background: theme.palette.background.paper, border: `1px solid ${theme.palette.divider}`, borderRadius: 12, whiteSpace: 'normal', maxWidth: 260 }}
                  itemStyle={{ color: theme.palette.text.primary }}
                  formatter={(v: number) => [`${n(v)} ${view.unit}`, view.label]}
                />
                <Line dataKey="v" stroke={theme.palette.secondary.main} strokeWidth={2} dot={{ r: 4, fill: theme.palette.secondary.main, strokeWidth: 0 }} activeDot={{ r: 6 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </Box>
          {view.key === 'volume' && (
            <Typography variant="caption" color="text.secondary">
              Volume is weight × reps added up over the session, so it also moves with how many sets you did.
            </Typography>
          )}
        </>
      )}

      <Box>
        <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5 }}>
          Sessions
        </Typography>
        <Stack divider={<Box sx={{ borderTop: 1, borderColor: 'divider' }} />}>
          {(all ? history : history.slice(0, SESSIONS_SHOWN)).map((d) => (
            <Box key={d.day} sx={{ py: 0.75, display: 'grid', gridTemplateColumns: '64px 1fr auto', gap: 1, alignItems: 'baseline' }}>
              <Typography variant="body2">{dayjs(d.day).format('D MMM')}</Typography>
              <Typography variant="body2" color="text.secondary">
                {d.sets.map(setText).join(', ')}
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                {d.day === t.best.day && t.points.length > 1 ? '🏆 ' : ''}
                {t.measure === 'reps' ? d.bestReps : d.oneRepMax === null ? '–' : `${n(d.oneRepMax)} kg`}
              </Typography>
            </Box>
          ))}
        </Stack>
        {history.length > SESSIONS_SHOWN && (
          <Button size="small" onClick={() => setAll(!all)}>
            {all ? 'Show fewer' : `Show all ${history.length}`}
          </Button>
        )}
      </Box>
    </Stack>
  );
}
