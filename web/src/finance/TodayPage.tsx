import AddRoundedIcon from '@mui/icons-material/AddRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, LinearProgress, Paper, Stack, TextField, Typography } from '@mui/material';
import dayjs from 'dayjs';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, Metric } from '../fitness/ui';
import { useSnackbar } from '../layout/Snackbar';
import { cardStatus, combinedCap, monthOf, monthSummary, salaryDate, salaryReceipt } from './engine';
import { useFinance } from './FinanceContext';
import { balanceEntries, cardEventEntries, MONEY_IN_KINDS, runningBalances, simpleBalance, type BalanceEntry, type CardOwed, type MoneyInKind } from './balance';
import { MoneyInRow } from './MoneyInRow';
import { RefundDialog } from './RefundDialog';
import { budgetMonth, formatINR, planFor, type MoneyEvent, type Paise, type SalaryReceipt, type Transaction } from './model';
import { FitFigure } from '../layout/Fit';
import { SectionTiles } from '../layout/SectionNav';
import { tornMask } from '../moods';
import { WeeklyCapBar } from './PlannerCards';
import { BalancesNow, EditTransactionDialog, QuickAdd, TransactionRow } from './TransactionForm';
import { AmountField, FINANCE_SECTIONS } from './ui';

const KEY = 'YYYY-MM-DD';

/** What's still unknown from setup (asked, never guessed). */
function setupGaps(s: NonNullable<ReturnType<typeof useFinance>['doc']>['settings']): string[] {
  const gaps: string[] = [];
  if (s.cards.some((c) => c.statementDay === null || c.dueDay === null)) gaps.push('card statement and due days');
  return gaps;
}

function MoneyInDialog({ plannedSalary, onClose, onRefund }: { plannedSalary: Paise; onClose: () => void; onRefund: () => void }) {
  const { update } = useFinance();
  const toast = useSnackbar();
  const [kind, setKind] = useState<MoneyInKind>('salary');
  const [amount, setAmount] = useState<Paise | null>(plannedSalary);
  const [date, setDate] = useState(dayjs().format(KEY));
  const [note, setNote] = useState('');
  const save = async () => {
    if (amount === null || amount <= 0 || !date) return;
    const stamp = new Date().toISOString();
    const label = MONEY_IN_KINDS.find((k) => k.key === kind)!.label;
    if (kind === 'salary') {
      const month = date.slice(0, 7);
      await update((d) => {
        // One salary per month: a second one for the same month replaces it.
        const salaries = (d.salaries ?? []).map((r) => (!r.deletedAt && r.month === month ? { ...r, deletedAt: stamp, updatedAt: stamp } : r));
        const row: SalaryReceipt = { id: crypto.randomUUID(), month, date, amount, note: note.trim() || null, updatedAt: stamp, deletedAt: null };
        return { ...d, salaries: [...salaries, row] };
      });
    } else {
      const row: MoneyEvent = { id: crypto.randomUUID(), date, kind, amount, description: note.trim() || label, status: 'settled', settledOn: date, account: 'bank', cardMethod: null, updatedAt: stamp, deletedAt: null };
      await update((d) => ({ ...d, events: [...(d.events ?? []), row] }));
    }
    toast(`➕ ${label} ${formatINR(amount)} added`);
    onClose();
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Add money in</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Stack direction="row" spacing={1}>
            {MONEY_IN_KINDS.map((k) => (
              <Chip
                key={k.key}
                label={k.label}
                color={kind === k.key ? 'primary' : 'default'}
                variant={kind === k.key ? 'filled' : 'outlined'}
                onClick={() => {
                  // Refunds have their own sheet: it links the purchase and puts the money back where it came from.
                  if (k.key === 'refund') return onRefund();
                  setKind(k.key);
                  if (k.key === 'salary' && amount === null) setAmount(plannedSalary);
                }}
              />
            ))}
          </Stack>
          <AmountField label="Amount" value={amount} onChange={setAmount} autoFocus />
          <TextField type="date" label="Date" value={date} onChange={(e) => setDate(e.target.value)} InputLabelProps={{ shrink: true }} />
          <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={amount === null || amount <= 0 || !date} onClick={() => void save()}>
          Add
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function PayBillDialog({ cards, onClose }: { cards: CardOwed[]; onClose: () => void }) {
  const { update } = useFinance();
  const toast = useSnackbar();
  const first = cards.find((c) => c.owed > 0) ?? cards[0];
  const [method, setMethod] = useState(first.method);
  const [amount, setAmount] = useState<Paise | null>(first.owed || null);
  const [date, setDate] = useState(dayjs().format(KEY));
  const card = cards.find((c) => c.method === method)!;
  const save = async () => {
    if (amount === null || amount <= 0 || !date) return;
    const stamp = new Date().toISOString();
    const row: MoneyEvent = { id: crypto.randomUUID(), date, kind: 'expense', amount, description: `${card.name} bill`, status: 'settled', settledOn: date, account: 'bank', cardMethod: null, cardBill: method, updatedAt: stamp, deletedAt: null };
    await update((d) => ({ ...d, events: [...(d.events ?? []), row] }));
    toast(`💳 ${card.name} bill ${formatINR(amount)} paid`);
    onClose();
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Pay card bill</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', rowGap: 1 }}>
            {cards.map((c) => (
              <Chip
                key={c.method}
                label={`${c.name} · ${formatINR(c.owed)}`}
                color={method === c.method ? 'primary' : 'default'}
                variant={method === c.method ? 'filled' : 'outlined'}
                onClick={() => {
                  setMethod(c.method);
                  setAmount(c.owed || null);
                }}
              />
            ))}
          </Stack>
          <AmountField label="Amount paid" value={amount} onChange={setAmount} autoFocus helperText="Comes out of your bank balance. The card spends themselves were already counted." />
          <TextField type="date" label="Paid on" value={date} onChange={(e) => setDate(e.target.value)} InputLabelProps={{ shrink: true }} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={amount === null || amount <= 0 || !date} onClick={() => void save()}>
          Pay
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** Money moved from the bank to a savings account, FD or RD: it leaves the bank but is saving, not spending. */
function ToSavingsDialog({ onClose }: { onClose: () => void }) {
  const { update } = useFinance();
  const toast = useSnackbar();
  const today = dayjs().format(KEY);
  const [amount, setAmount] = useState<Paise | null>(null);
  const [date, setDate] = useState(today);
  const [where, setWhere] = useState('');
  const ok = amount !== null && amount > 0 && !!date && date <= today;
  const save = async () => {
    if (!ok) return;
    const stamp = new Date().toISOString();
    const row: MoneyEvent = { id: crypto.randomUUID(), date, kind: 'expense', amount, description: where.trim() ? `To savings: ${where.trim()}` : 'Moved to savings', status: 'settled', settledOn: date, account: 'bank', cardMethod: null, toSavings: true, updatedAt: stamp, deletedAt: null };
    await update((d) => ({ ...d, events: [...(d.events ?? []), row] }));
    toast(`🐷 ${formatINR(amount)} moved to savings`);
    onClose();
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>🐷 Move to savings</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <AmountField label="Amount moved" value={amount} onChange={setAmount} autoFocus helperText="Comes out of this bank balance. It’s saving, so it never counts as spending." />
          <TextField label="Where to (optional)" value={where} onChange={(e) => setWhere(e.target.value)} placeholder="Savings account, FD, RD…" inputProps={{ maxLength: 80 }} />
          <TextField type="date" label="On" value={date} onChange={(e) => setDate(e.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ max: today }} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!ok} onClick={() => void save()}>
          Move
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** Finance home: the money in your account, what the cards have used, then everything else. */
export default function FinanceToday() {
  const { doc } = useFinance();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [adding, setAdding] = useState(false);
  const [moneyIn, setMoneyIn] = useState(false);
  const [payBill, setPayBill] = useState(false);
  const [refund, setRefund] = useState(false);
  const [toSavings, setToSavings] = useState(false);
  const today = dayjs().format(KEY);
  const month = doc ? budgetMonth(doc, today) : today.slice(0, 7);
  const account = useMemo(() => (doc ? simpleBalance(doc, today) : null), [doc, today]);
  const running = useMemo(() => (doc ? runningBalances(doc, today) : new Map()), [doc, today]);
  // Bank entries plus card spends (listed, though they only leave the bank when the bill is paid).
  const recent = useMemo(() => {
    if (!doc) return [];
    const cardMethods = new Set(doc.settings.cards.map((c) => c.method));
    const cardSpends: BalanceEntry[] = doc.transactions
      .filter((t) => !t.deletedAt && cardMethods.has(t.method) && t.date <= today)
      .map((t) => ({ id: t.id, date: t.date, amount: -t.amount, label: t.category, note: t.note, source: 'transaction', stamp: t.createdAt }));
    return [...balanceEntries(doc, today), ...cardEventEntries(doc, today), ...cardSpends].sort((x, y) => y.date.localeCompare(x.date) || y.stamp.localeCompare(x.stamp)).slice(0, 8);
  }, [doc, today]);
  if (!doc || !account) return null;

  const gaps = setupGaps(doc.settings);
  const summary = monthSummary(doc, month, today);
  const cards = doc.settings.cards.map((c) => cardStatus(doc, c, today));
  const owed = cards.reduce((a, c) => a + c.outstanding, 0);
  const cap = combinedCap(doc, today);
  const plan = planFor(doc.settings, month);
  const plannedDate = salaryDate(plan, month);
  const salaryNear = !salaryReceipt(doc, monthOf(plannedDate)) && dayjs(plannedDate).diff(today, 'day') <= 3 && dayjs(plannedDate).diff(today, 'day') >= 0;

  return (
    <Stack spacing={3} sx={{ maxWidth: 860 }}>
      {/* The balance slip, torn off the pad; its shadow sits on a wrapper since the tear masks it. */}
      <Box sx={(t) => ({ filter: t.tracker.minimal ? 'none' : 'drop-shadow(5px 5px 6px rgba(80,58,46,0.22)) drop-shadow(0 0 0.5px rgba(80,58,46,0.35))' })}>
      <Paper variant="outlined" sx={(t) => ({ p: 3, pb: 4, boxShadow: 'none', borderBottomLeftRadius: 0, borderBottomRightRadius: 0, ...(t.tracker.torn ? tornMask('bottom') : {}) })}>
        <Typography color="text.secondary">Bank balance</Typography>
        <FitFigure value={formatINR(account.balance)} max={34} weight={650} sx={{ my: 0.5 }} color={account.balance < 0 ? 'error.main' : undefined} />
        <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: 'tabular-nums' }}>
          In {formatINR(account.moneyIn)} · Out {formatINR(account.moneyOut)}
        </Typography>
        {account.onCards > 0 && (
          <Typography sx={{ mt: 1, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
            {formatINR(account.onCards)} on cards{' '}
            <Typography component="span" variant="body2" color="text.secondary">
              ({account.cards.filter((c) => c.owed > 0).map((c) => `${c.name} ${formatINR(c.owed)}`).join(', ')}): leaves the bank when you pay the bill
            </Typography>
          </Typography>
        )}
        <Stack direction="row" useFlexGap spacing={1} sx={{ mt: 2, flexWrap: 'wrap', rowGap: 1 }}>
          <Button variant="contained" startIcon={<AddRoundedIcon />} onClick={() => setMoneyIn(true)}>
            Money in
          </Button>
          <Button variant="contained" color="secondary" startIcon={<RemoveRoundedIcon />} onClick={() => setAdding(true)}>
            Expense
          </Button>
          <Button variant="outlined" onClick={() => setRefund(true)}>
            ↩️ Refund
          </Button>
          {account.cards.length > 0 && (
            <Button variant="outlined" onClick={() => setPayBill(true)}>
              Pay card bill
            </Button>
          )}
          <Button variant="outlined" onClick={() => setToSavings(true)}>
            🐷 To savings
          </Button>
        </Stack>
        {salaryNear && (
          <Typography variant="body2" color="primary" sx={{ mt: 1.5 }}>
            Salary is due {dayjs(plannedDate).format('ddd D MMM')}. Add it with Money in when it lands.
          </Typography>
        )}
      </Paper>
      </Box>

      {gaps.length > 0 && (
        <Alert severity="info" action={<Button color="inherit" onClick={() => navigate('/finance/settings')}>Settings</Button>}>
          To finish setup, add {gaps.join(' and ')}.
        </Alert>
      )}

      <Card title="💳 Cards used" aside={<Typography variant="body2" color="text.secondary">Owed {formatINR(owed)}</Typography>}>
        <Stack spacing={2}>
          {cards.map((c) => {
            const ratio = c.card.limit > 0 ? c.spent / c.card.limit : 0;
            return (
              <Box key={c.card.id} component="button" onClick={() => navigate('/finance/cards')} sx={{ display: 'block', width: '100%', p: 0, border: 0, bgcolor: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.75 }}>
                  <Typography sx={{ fontWeight: 600 }}>{c.card.name}</Typography>
                  <Typography sx={{ fontVariantNumeric: 'tabular-nums' }} color={c.level === 'over' ? 'error.main' : undefined}>
                    {formatINR(c.spent)} <Typography component="span" variant="body2" color="text.secondary">/ {formatINR(c.card.limit)}</Typography>
                  </Typography>
                </Stack>
                <LinearProgress variant="determinate" value={Math.min(100, ratio * 100)} color={c.level === 'over' ? 'error' : c.level === 'warn' ? 'warning' : 'primary'} sx={{ height: 8, borderRadius: 1 }} aria-label={`${c.card.name} used`} />
              </Box>
            );
          })}
          <Typography variant="body2" color="text.secondary">
            Both this month: {formatINR(cap.spent)} of {formatINR(cap.cap)}
          </Typography>
        </Stack>
      </Card>

      <WeeklyCapBar />

      <Card title={`📅 ${dayjs(`${month}-01`).format('MMMM')}`}>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
          <Metric value={formatINR(summary.leftInBudgets)} caption="left in budgets" />
          <Metric value={formatINR(summary.savings)} caption="expected to save" />
        </Box>
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>
          Left: still yours to spend this month (budgets plus the everyday card allowance) without touching savings. Save: what’s left at month end if you
          spend all of that. Spend less and it grows.
        </Typography>
      </Card>

      <SectionTiles sections={FINANCE_SECTIONS} />

      <Card title="🧾 Recent" aside={<Button size="small" onClick={() => navigate('/finance/transactions')}>All</Button>}>
        {recent.length ? (
          recent.map((e) => {
            const t = e.source === 'transaction' ? doc.transactions.find((x) => x.id === e.id) : undefined;
            return t ? <TransactionRow key={e.id} tx={t} onOpen={() => setEditing(t)} running={running.get(e.id)} /> : <MoneyInRow key={e.id} entry={e} running={running.get(e.id)} />;
          })
        ) : (
          <Typography variant="body2" color="text.secondary">
            Nothing yet. Add money in (salary, refunds) and your expenses: the balance is in minus out.
          </Typography>
        )}
        {recent.length > 0 && <BalancesNow balance={account.balance} cards={account.cards} />}
      </Card>

      {editing && <EditTransactionDialog tx={editing} onClose={() => setEditing(null)} />}
      {moneyIn && (
        <MoneyInDialog
          plannedSalary={plan.salary}
          onClose={() => setMoneyIn(false)}
          onRefund={() => {
            setMoneyIn(false);
            setRefund(true);
          }}
        />
      )}
      {refund && <RefundDialog onClose={() => setRefund(false)} />}
      {payBill && <PayBillDialog cards={account.cards} onClose={() => setPayBill(false)} />}
      {toSavings && <ToSavingsDialog onClose={() => setToSavings(false)} />}
      <Dialog open={adding} onClose={() => setAdding(false)} fullWidth maxWidth="sm">
        <DialogTitle>Add expense</DialogTitle>
        <DialogContent>
          <Box sx={{ pt: 1 }}>
            <QuickAdd />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAdding(false)}>Done</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
