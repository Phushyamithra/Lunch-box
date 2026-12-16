import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, Stack, TextField, Typography } from '@mui/material';
import dayjs from 'dayjs';
import { useMemo, useState } from 'react';
import { useSnackbar } from '../layout/Snackbar';
import { validateEvent } from './extras';
import { useFinance } from './FinanceContext';
import { formatINR, VOUCHER_METHOD, type MoneyEvent, type Paise, type Transaction } from './model';
import { refundablePurchases, refundLanding, refundsOf, refundState } from './refunds';
import { AmountField } from './ui';

const KEY = 'YYYY-MM-DD';
type Landing = Pick<MoneyEvent, 'account' | 'cardMethod'>;
const sameLanding = (a: Landing, b: Landing) => a.account === b.account && (a.account !== 'card' || a.cardMethod === b.cardMethod);

/**
 * Add a refund: pick the purchase it's for (or none), how much came back,
 * where it went (the card, the bank or Amazon Pay) and whether it has
 * arrived yet. Pending refunds are shown but count nowhere until received.
 */
export function RefundDialog({ tx: start, onClose, onSaved }: { tx?: Transaction | null; onClose: () => void; onSaved?: () => void }) {
  const { doc } = useFinance();
  const [tx, setTx] = useState<Transaction | null | undefined>(start);
  if (!doc) return null;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>↩️ Add a refund</DialogTitle>
      {tx === undefined ? (
        <PickPurchase onPick={setTx} onClose={onClose} />
      ) : (
        <RefundForm
          key={tx?.id ?? 'none'}
          tx={tx}
          onBack={start === undefined ? () => setTx(undefined) : undefined}
          onClose={onClose}
          onSaved={() => {
            onSaved?.();
            onClose();
          }}
        />
      )}
    </Dialog>
  );
}

/** Step 1 (from Finance home): which purchase came back? */
function PickPurchase({ onPick, onClose }: { onPick: (tx: Transaction | null) => void; onClose: () => void }) {
  const { doc } = useFinance();
  const [q, setQ] = useState('');
  const today = dayjs().format(KEY);
  const all = useMemo(() => (doc ? refundablePurchases(doc, today) : []), [doc, today]);
  const needle = q.trim().toLowerCase();
  const shown = (needle ? all.filter((t) => `${t.category} ${t.note ?? ''} ${t.method} ${t.amount / 100}`.toLowerCase().includes(needle)) : all).slice(0, 40);
  return (
    <>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Which purchase was refunded? Linking it puts the money back on the same card or account, and takes the spend out of its category.
        </Typography>
        <TextField
          fullWidth
          size="small"
          placeholder="Search: train, movie, 450…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" /></InputAdornment> }}
          sx={{ mb: 1 }}
        />
        <Box sx={{ maxHeight: 340, overflowY: 'auto' }}>
          {shown.map((t) => {
            const r = doc ? refundState(doc, t) : null;
            return (
              <Box
                key={t.id}
                component="button"
                onClick={() => onPick(t)}
                sx={{ display: 'flex', alignItems: 'center', gap: 1, width: '100%', py: 1, px: 0.5, border: 0, borderBottom: 1, borderColor: 'divider', bgcolor: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}
              >
                <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600 }} noWrap>
                    {t.note || t.category}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" noWrap>
                    {dayjs(t.date).format('ddd D MMM')} · {t.method}
                    {t.note ? ` · ${t.category}` : ''}
                    {r && r.received + r.pending > 0 ? ` · ${formatINR(r.received + r.pending)} back already` : ''}
                  </Typography>
                </Box>
                <Typography sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{formatINR(t.amount)}</Typography>
              </Box>
            );
          })}
          {!shown.length && (
            <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
              {needle ? 'No purchase matches.' : 'No purchases in the last four months.'}
            </Typography>
          )}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => onPick(null)} sx={{ mr: 'auto' }}>
          Not a logged purchase
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </DialogActions>
    </>
  );
}

/** Step 2: the refund itself. */
function RefundForm({ tx, onBack, onClose, onSaved }: { tx: Transaction | null; onBack?: () => void; onClose: () => void; onSaved: () => void }) {
  const { doc, update } = useFinance();
  const toast = useSnackbar();
  const today = dayjs().format(KEY);
  const state = tx && doc ? refundState(doc, tx) : null;
  const pendingOnes = tx && doc ? refundsOf(doc, tx.id).filter((e) => e.status !== 'settled') : [];
  const cards = doc?.settings.cards ?? [];
  const [amount, setAmount] = useState<Paise | null>(state ? state.left || null : null);
  const [landing, setLanding] = useState<Landing>(tx && doc ? refundLanding(doc, tx) : { account: 'bank', cardMethod: null });
  const [arrived, setArrived] = useState(true);
  const [on, setOn] = useState(today);
  const [description, setDescription] = useState(tx ? `${tx.note || tx.category} refund` : '');

  const draft = { date: arrived ? on : today, amount: amount ?? 0, description, status: arrived ? ('settled' as const) : ('pending' as const), settledOn: arrived ? on : null, ...landing };
  const problem =
    amount === null
      ? 'Enter the amount that came back.'
      : state && amount > state.left
        ? `That’s more than what’s left to refund (${formatINR(state.left)}).`
        : validateEvent(draft);

  const save = async () => {
    if (problem || amount === null) return;
    const stamp = new Date().toISOString();
    const row: MoneyEvent = {
      id: crypto.randomUUID(),
      kind: 'refund',
      date: arrived ? on : today,
      amount,
      description: description.trim(),
      status: arrived ? 'settled' : 'pending',
      settledOn: arrived ? on : null,
      account: landing.account,
      cardMethod: landing.account === 'card' ? landing.cardMethod : null,
      refundOf: tx?.id ?? null,
      updatedAt: stamp,
      deletedAt: null,
    };
    await update((d) => ({ ...d, events: [...(d.events ?? []), row] }));
    toast(arrived ? `↩️ Refund ${formatINR(amount)} added` : `↩️ Refund ${formatINR(amount)} noted as pending`);
    onSaved();
  };

  const markReceived = async (e: MoneyEvent) => {
    const stamp = new Date().toISOString();
    await update((d) => ({ ...d, events: (d.events ?? []).map((x) => (x.id === e.id ? { ...x, status: 'settled', settledOn: today < x.date ? x.date : today, updatedAt: stamp } : x)) }));
    toast(`↩️ ${formatINR(e.amount)} received`);
    onSaved();
  };

  const landings: { label: string; value: Landing }[] = [
    ...cards.map((c) => ({ label: `💳 ${c.name}`, value: { account: 'card' as const, cardMethod: c.method } })),
    { label: '🏦 Bank / UPI', value: { account: 'bank', cardMethod: null } },
    { label: `🎟️ ${VOUCHER_METHOD}`, value: { account: 'voucher', cardMethod: null } },
  ];
  const where = landing.account === 'card' ? `lowers what ${cards.find((c) => c.method === landing.cardMethod)?.name ?? 'the card'} owes` : landing.account === 'bank' ? 'adds to the bank balance' : 'adds Amazon Pay balance (not cash)';

  return (
    <>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {tx ? (
            <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }}>
              <Typography variant="caption" color="text.secondary">
                Refund for
              </Typography>
              <Typography sx={{ fontWeight: 700 }}>
                {tx.note || tx.category} · {formatINR(tx.amount)}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {dayjs(tx.date).format('ddd D MMM')} · {tx.method} · {tx.category}
              </Typography>
              {state && state.received + state.pending > 0 && (
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  Already back: {formatINR(state.received)}
                  {state.pending ? ` · pending ${formatINR(state.pending)}` : ''}
                </Typography>
              )}
            </Box>
          ) : (
            <Typography variant="body2" color="text.secondary">
              Not linked to a purchase: it counts as money in, like other refunds.
            </Typography>
          )}

          {pendingOnes.map((e) => (
            <Alert key={e.id} severity="info" action={<Button color="inherit" size="small" onClick={() => void markReceived(e)}>Received</Button>}>
              {formatINR(e.amount)} pending since {dayjs(e.date).format('D MMM')}
            </Alert>
          ))}

          {state && state.left === 0 ? (
            pendingOnes.length ? (
              <Typography variant="body2" color="text.secondary">
                The rest is on its way: tap Received when it lands.
              </Typography>
            ) : (
              <Alert severity="success">Fully refunded already.</Alert>
            )
          ) : (
            <>
              <Stack direction="row" spacing={1} alignItems="flex-start">
                <Box sx={{ flexGrow: 1 }}>
                  <AmountField label="Amount back" value={amount} onChange={setAmount} autoFocus={!tx} />
                </Box>
                {state && state.left > 0 && amount !== state.left && (
                  <Button size="small" onClick={() => setAmount(state.left)} sx={{ mt: 1 }}>
                    Full {formatINR(state.left)}
                  </Button>
                )}
              </Stack>
              <TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Train ticket cancelled" inputProps={{ maxLength: 120 }} />
              <Box>
                <Typography variant="body2" sx={{ mb: 0.75, fontWeight: 600 }}>
                  Money went back to
                </Typography>
                <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                  {landings.map((l) => (
                    <Chip key={l.label} label={l.label} color={sameLanding(l.value, landing) ? 'primary' : 'default'} variant={sameLanding(l.value, landing) ? 'filled' : 'outlined'} onClick={() => setLanding(l.value)} />
                  ))}
                </Stack>
              </Box>
              <Stack direction="row" spacing={1}>
                <Chip label="✅ Received" color={arrived ? 'success' : 'default'} variant={arrived ? 'filled' : 'outlined'} onClick={() => setArrived(true)} />
                <Chip label="⏳ Not yet (pending)" color={!arrived ? 'warning' : 'default'} variant={!arrived ? 'filled' : 'outlined'} onClick={() => setArrived(false)} />
              </Stack>
              {arrived && <TextField type="date" label="Received on" value={on} onChange={(e) => setOn(e.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ max: today }} />}
              <Typography variant="caption" color="text.secondary">
                {arrived
                  ? `Counts in ${dayjs(on).format('MMMM')}: ${where}${tx && landing.account !== 'voucher' && tx.method !== VOUCHER_METHOD ? `, and takes ${formatINR(amount ?? 0)} off ${tx.category}` : ''}.`
                  : 'Pending: shown on the purchase, but not counted anywhere until you mark it received.'}
              </Typography>
              {amount !== null && problem && <Alert severity="warning">{problem}</Alert>}
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        {onBack && (
          <Button onClick={onBack} sx={{ mr: 'auto' }}>
            Back
          </Button>
        )}
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!!problem || (!!state && state.left === 0)} onClick={() => void save()}>
          Save refund
        </Button>
      </DialogActions>
    </>
  );
}
