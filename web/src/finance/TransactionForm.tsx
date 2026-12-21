import { Alert, Autocomplete, Box, Button, Checkbox, Chip, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, Switch, TextField, Typography } from '@mui/material';
import dayjs from 'dayjs';
import { useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { useSnackbar } from '../layout/Snackbar';
import { useFinance } from './FinanceContext';
import { RefundDialog } from './RefundDialog';
import { refundState } from './refunds';
import type { RunningLine } from './balance';
import { voucherState } from './extras';
import { cleanDetails, DETAIL_KEYS, formatINR, newTransaction, VOUCHER_METHOD, validateTransaction, type Paise, type Transaction, type TransactionInput } from './model';
import { reimbursementState, usedValues } from './details';
import { ReimburseDialog } from './ReimburseDialog';
import { AmountField } from './ui';

const KEY = 'YYYY-MM-DD';
/** The form while typing: the amount may still be empty. */
export type DraftTx = Omit<TransactionInput, 'amount'> & { amount: number | null };

function ChipPicker({ label, options, value, onChange }: { label: string; options: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary" component="div" sx={{ mb: 0.5 }}>
        {label}
      </Typography>
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.75 }} role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <Chip key={o} label={o} role="radio" aria-checked={value === o} color={value === o ? 'primary' : 'default'} variant={value === o ? 'filled' : 'outlined'} onClick={() => onChange(o)} sx={{ minHeight: 36 }} />
        ))}
      </Stack>
    </Box>
  );
}

type TextDetail = 'merchant' | 'tag' | 'eventTag' | 'onBehalfOf' | 'reimbursableFrom';

/** A text detail with suggestions from what you've typed before. */
function DetailField({ k, label, placeholder, value, onChange }: { k: TextDetail; label: string; placeholder: string; value: DraftTx; onChange: Dispatch<SetStateAction<DraftTx>> }) {
  const { doc } = useFinance();
  const options = useMemo(() => (doc ? usedValues(doc, k) : []), [doc, k]);
  return (
    <Autocomplete
      freeSolo
      fullWidth
      sx={{ flex: 1, minWidth: 0 }}
      options={options}
      value={value[k] ?? ''}
      inputValue={value[k] ?? ''}
      onInputChange={(_, v) => onChange((d) => ({ ...d, [k]: v }))}
      renderInput={(params) => <TextField {...params} size="small" label={label} placeholder={placeholder} inputProps={{ ...params.inputProps, maxLength: 80 }} />}
    />
  );
}

const hasDetails = (v: DraftTx) => DETAIL_KEYS.some((k) => !!v[k]);

/** Optional details: shop, tags, paid for someone, reimbursable, cashback amounts. */
function DetailFields({ value, onChange }: { value: DraftTx; onChange: Dispatch<SetStateAction<DraftTx>> }) {
  const [open, setOpen] = useState(() => hasDetails(value));
  const n = DETAIL_KEYS.filter((k) => !!value[k]).length;
  return (
    <Box>
      <Button size="small" onClick={() => setOpen((o) => !o)} aria-expanded={open} sx={{ px: 0.5 }}>
        {open ? '▾' : '▸'} More details{n && !open ? ` (${n})` : ''}
      </Button>
      <Collapse in={open} unmountOnExit>
        <Stack spacing={1.5} sx={{ pt: 1 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <DetailField k="merchant" label="Shop or service" placeholder="DMart, Swiggy…" value={value} onChange={onChange} />
            <DetailField k="tag" label="Tag" placeholder="vegetables, snacks…" value={value} onChange={onChange} />
          </Stack>
          <DetailField k="eventTag" label="Trip or occasion" placeholder="Goa trip, Diwali…" value={value} onChange={onChange} />
          <DetailField k="onBehalfOf" label="Paid for someone else (their name)" placeholder="Leave empty if it’s yours" value={value} onChange={onChange} />
          <FormControlLabel
            control={<Switch size="small" checked={!!value.reimbursable} onChange={(e) => onChange((v) => ({ ...v, reimbursable: e.target.checked }))} />}
            label={<Typography variant="body2">💼 Someone will pay this back</Typography>}
          />
          {value.reimbursable && <DetailField k="reimbursableFrom" label="Who pays it back" placeholder="Office, Asha…" value={value} onChange={onChange} />}
          {value.cashbackCheck && (
            <Stack direction="row" spacing={1}>
              <AmountField label="Cashback expected" value={value.cashbackExpected ?? null} onChange={(a) => onChange((v) => ({ ...v, cashbackExpected: a ?? null }))} />
              <AmountField label="Cashback received" value={value.cashbackReceived ?? null} onChange={(a) => onChange((v) => ({ ...v, cashbackReceived: a ?? null }))} />
            </Stack>
          )}
        </Stack>
      </Collapse>
    </Box>
  );
}

/** Amount, category, how you paid, date and an optional note. Used for quick-add and edit. */
export function TransactionFields({ value, onChange, autoFocus }: { value: DraftTx; onChange: Dispatch<SetStateAction<DraftTx>>; autoFocus?: boolean }) {
  const { doc } = useFinance();
  const s = doc!.settings;
  return (
    <Stack spacing={1.75}>
      <AmountField label="Amount" value={value.amount} onChange={(amount) => onChange((v) => ({ ...v, amount: amount ?? null }))} autoFocus={autoFocus} />
      <ChipPicker label="Category" options={s.categories} value={value.category} onChange={(category) => onChange((v) => ({ ...v, category }))} />
      <ChipPicker label="Paid with" options={s.methods} value={value.method} onChange={(method) => onChange((v) => ({ ...v, method }))} />
      <Stack direction="row" spacing={1}>
        <TextField label="Date" type="date" value={value.date} onChange={(e) => onChange((v) => ({ ...v, date: e.target.value }))} InputLabelProps={{ shrink: true }} sx={{ minWidth: 150 }} />
        <TextField label="Note (optional)" value={value.note ?? ''} onChange={(e) => onChange((v) => ({ ...v, note: e.target.value }))} fullWidth inputProps={{ maxLength: 200 }} />
      </Stack>
      {s.cards.some((c) => c.method === value.method) && (
        <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', columnGap: 2 }}>
          <FormControlLabel
            control={<Switch size="small" checked={!!value.oneOff} onChange={(e) => onChange((v) => ({ ...v, oneOff: e.target.checked }))} />}
            label={<Typography variant="body2">Planned one-off (no limit warning)</Typography>}
          />
          <FormControlLabel
            control={<Switch size="small" checked={!!value.cashbackCheck} onChange={(e) => onChange((v) => ({ ...v, cashbackCheck: e.target.checked }))} />}
            label={<Typography variant="body2">Check cashback on next statement</Typography>}
          />
        </Stack>
      )}
      <DetailFields value={value} onChange={onChange} />
    </Stack>
  );
}

export const blankInput = (category = 'Groceries', method = 'UPI'): DraftTx => ({ date: dayjs().format(KEY), amount: null as number | null, category, method, note: null as string | null });

/** Quick add: saved on this device at once, synced (encrypted) in the background. */
export function QuickAdd() {
  const { doc, update } = useFinance();
  const toast = useSnackbar();
  const [form, setForm] = useState(blankInput());
  const [key, setKey] = useState(0);
  const input = { ...form, ...cleanDetails(form), amount: form.amount ?? 0 };
  const error = form.amount === null ? null : validateTransaction(input, doc!.settings);
  const add = async () => {
    const t = newTransaction(input);
    await update((d) => ({ ...d, transactions: [...d.transactions, t] }));
    toast(`Added ${formatINR(t.amount)} · ${t.category}`, {
      action: { label: 'Undo', run: () => void update((d) => ({ ...d, transactions: d.transactions.map((x) => (x.id === t.id ? { ...x, deletedAt: new Date().toISOString(), updatedAt: new Date().toISOString() } : x)) })) },
    });
    // Keep category, method, date and the trip: the next entry is often similar.
    setForm((f) => ({ ...f, amount: null, note: null, oneOff: false, cashbackCheck: false, merchant: null, tag: null, onBehalfOf: null, reimbursable: false, reimbursableFrom: null, cashbackExpected: null, cashbackReceived: null }));
    setKey((k) => k + 1);
  };
  return (
    <Box component="form" onSubmit={(e) => (e.preventDefault(), form.amount !== null && !error && void add())}>
      <TransactionFields key={key} value={form} onChange={setForm} />
      {form.method === VOUCHER_METHOD && <VoucherHint amount={form.amount} />}
      {error && <Alert severity="warning" sx={{ mt: 1.5 }}>{error}</Alert>}
      <Button type="submit" variant="contained" size="large" fullWidth sx={{ mt: 2 }} disabled={form.amount === null || !!error}>
        Add {form.amount ? formatINR(form.amount) : ''}
      </Button>
    </Box>
  );
}

/** Amazon Pay purchases use voucher value, not cash; say how much is left. */
function VoucherHint({ amount }: { amount: number | null }) {
  const { doc } = useFinance();
  const v = voucherState(doc!, dayjs().format(KEY));
  const short = amount !== null && amount > v.balance;
  return (
    <Alert severity={short ? 'warning' : 'info'} sx={{ mt: 1.5 }}>
      Paid from your Amazon Pay voucher balance ({formatINR(v.balance)}): not cash, so it doesn’t touch budgets or savings.
      {short ? ` That’s ${formatINR((amount as number) - v.balance)} more than the balance; add the gift card under Vouchers & refunds.` : ''}
    </Alert>
  );
}

export function EditTransactionDialog({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const { doc, update } = useFinance();
  const toast = useSnackbar();
  const [refunding, setRefunding] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [form, setForm] = useState<DraftTx>({ date: tx.date, amount: tx.amount, category: tx.category, method: tx.method, note: tx.note, oneOff: tx.oneOff, cashbackCheck: tx.cashbackCheck, ...cleanDetails(tx) });
  const input = { ...form, ...cleanDetails(form), amount: form.amount ?? 0 };
  const error = validateTransaction(input, doc!.settings);
  const stamp = () => new Date().toISOString();
  const save = async () => {
    // Entering the cashback that came also ticks off the "check cashback" reminder.
    const verified = input.cashbackReceived ? { cashbackVerified: true } : {};
    await update((d) => ({ ...d, transactions: d.transactions.map((x) => (x.id === tx.id ? { ...x, ...input, ...verified, note: input.note?.trim() || null, updatedAt: stamp() } : x)) }));
    toast('Saved');
    onClose();
  };
  const remove = async () => {
    await update((d) => ({ ...d, transactions: d.transactions.map((x) => (x.id === tx.id ? { ...x, deletedAt: stamp(), updatedAt: stamp() } : x)) }));
    toast(`Deleted ${formatINR(tx.amount)} · ${tx.category}`, {
      action: { label: 'Undo', run: () => void update((d) => ({ ...d, transactions: d.transactions.map((x) => (x.id === tx.id ? { ...x, deletedAt: null, updatedAt: stamp() } : x)) })) },
    });
    onClose();
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Edit transaction</DialogTitle>
      <DialogContent>
        <Box sx={{ pt: 1 }}>
          <TransactionFields value={form} onChange={setForm} />
        </Box>
        {error && <Alert severity="warning" sx={{ mt: 1.5 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button color="error" onClick={() => void remove()}>
          Delete
        </Button>
        <Button onClick={() => setRefunding(true)} sx={{ mr: tx.reimbursable ? 0 : 'auto', whiteSpace: 'nowrap' }}>
          ↩️ Refund
        </Button>
        {tx.reimbursable && (
          <Button onClick={() => setClaiming(true)} sx={{ mr: 'auto', whiteSpace: 'nowrap' }}>
            💼 Claim
          </Button>
        )}
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!!error} onClick={() => void save()}>
          Save
        </Button>
      </DialogActions>
      {refunding && <RefundDialog tx={tx} onClose={() => setRefunding(false)} onSaved={onClose} />}
      {claiming && <ReimburseDialog tx={tx} onClose={() => setClaiming(false)} onSaved={onClose} />}
    </Dialog>
  );
}

/** One line per transaction; tap to edit. */
/** Under an amount: the account's balance before and after it ("Bank ₹12,000 → ₹11,500"). */
export function RunningNote({ lines }: { lines?: RunningLine[] }) {
  if (!lines?.length) return null;
  return (
    <>
      {lines.map((l) => (
        <Typography key={l.account} variant="caption" color="text.secondary" component="div" sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', textAlign: 'right' }}>
          {l.kind === 'card' ? `${l.account} owed` : l.account} {formatINR(l.before)} → <Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>{formatINR(l.after)}</Box>
        </Typography>
      ))}
    </>
  );
}

/** The totals at the bottom of a list: what the bank holds and what each card owes now. */
export function BalancesNow({ balance, cards }: { balance: Paise; cards: { method: string; name: string; owed: Paise }[] }) {
  const rows: [string, Paise][] = [['Bank balance now', balance], ...cards.map((c): [string, Paise] => [`${c.name} owed now`, c.owed])];
  return (
    <Box sx={{ mt: 1.5, pt: 1, borderTop: 2, borderColor: 'divider' }}>
      {rows.map(([label, v], i) => (
        <Stack key={label} direction="row" justifyContent="space-between" sx={{ py: 0.25 }}>
          <Typography variant="body2" sx={{ fontWeight: i === 0 ? 700 : 500 }}>
            {label}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: i === 0 ? 700 : 500, fontVariantNumeric: 'tabular-nums' }} color={i === 0 && v < 0 ? 'error.main' : undefined}>
            {formatINR(v)}
          </Typography>
        </Stack>
      ))}
    </Box>
  );
}

export function TransactionRow({ tx, onOpen, selected, running }: { tx: Transaction; onOpen: () => void; selected?: boolean; running?: RunningLine[] }) {
  const { doc } = useFinance();
  const refund = doc ? refundState(doc, tx) : null;
  const claim = doc && tx.reimbursable ? reimbursementState(doc, tx) : null;
  return (
    <Box
      component="button"
      onClick={onOpen}
      aria-pressed={selected}
      sx={{ display: 'flex', alignItems: 'center', gap: 1.5, width: '100%', py: 1, px: 0.5, border: 0, borderBottom: 1, borderColor: 'divider', bgcolor: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
    >
      {selected !== undefined && <Checkbox checked={selected} tabIndex={-1} sx={{ p: 0.5, pointerEvents: 'none' }} inputProps={{ 'aria-label': `Select ${tx.category} ${formatINR(tx.amount)}` }} />}
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography sx={{ fontWeight: 600 }}>{tx.category}</Typography>
        <Typography variant="body2" color="text.secondary" noWrap>
          {dayjs(tx.date).format('ddd D MMM')} · {tx.method}
          {tx.merchant ? ` · ${tx.merchant}` : ''}
          {tx.oneOff ? ' · one-off' : ''}
          {tx.onBehalfOf ? ` · for ${tx.onBehalfOf}` : ''}
          {tx.eventTag ? ` · ${tx.eventTag}` : ''}
          {tx.note ? ` · ${tx.note}` : ''}
        </Typography>
      </Box>
      <Box sx={{ flexShrink: 0, textAlign: 'right' }}>
        <Typography sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', textDecoration: refund?.full ? 'line-through' : 'none', opacity: refund?.full ? 0.6 : 1 }}>{formatINR(tx.amount)}</Typography>
        {refund && refund.received > 0 && (
          <Typography variant="caption" color="success.main" component="div" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
            ↩️ {refund.full ? 'Refunded' : `${formatINR(refund.received)} refunded`}
          </Typography>
        )}
        {claim && (
          <Typography variant="caption" color={claim.status === 'received' ? 'success.main' : 'warning.main'} component="div" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
            💼 {claim.status === 'received' ? 'Paid back' : claim.status === 'partly_received' ? `${formatINR(claim.received)} paid back` : claim.status === 'claimed' ? `${formatINR(claim.claimed)} claimed` : 'To claim'}
          </Typography>
        )}
        {refund && refund.pending > 0 && (
          <Typography variant="caption" color="warning.main" component="div" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
            ⏳ {formatINR(refund.pending)} refund pending
          </Typography>
        )}
        <RunningNote lines={running} />
      </Box>
    </Box>
  );
}
