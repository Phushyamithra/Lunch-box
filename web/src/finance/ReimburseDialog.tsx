import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useSnackbar } from '../layout/Snackbar';
import { reimbursementsOf, reimbursementState } from './details';
import { validateEvent } from './extras';
import { useFinance } from './FinanceContext';
import { formatINR, type MoneyEvent, type Paise, type Transaction } from './model';
import { AmountField } from './ui';

const KEY = 'YYYY-MM-DD';
type Stage = 'settled' | 'filed' | 'pending';
const STAGES: { key: Stage; label: string }[] = [
  { key: 'settled', label: '✅ Paid back' },
  { key: 'filed', label: '📨 Claim filed' },
  { key: 'pending', label: '⏳ Not filed yet' },
];

/**
 * A reimbursement for a purchase someone pays back (office, a friend):
 * linked to the purchase, received into the bank. Like other money in, it
 * counts only once it's received.
 */
export function ReimburseDialog({ tx, onClose, onSaved }: { tx: Transaction; onClose: () => void; onSaved?: () => void }) {
  const { doc, update } = useFinance();
  const toast = useSnackbar();
  const today = dayjs().format(KEY);
  const state = doc ? reimbursementState(doc, tx) : null;
  const open = doc ? reimbursementsOf(doc, tx.id).filter((e) => e.status !== 'settled') : [];
  const [amount, setAmount] = useState<Paise | null>(state?.left || null);
  const [stage, setStage] = useState<Stage>('settled');
  const [on, setOn] = useState(today);
  if (!doc || !state) return null;
  const from = tx.reimbursableFrom || 'Reimbursement';
  const description = `${from}: ${tx.note || tx.merchant || tx.category}`.slice(0, 120);
  const draft = { date: on, amount: amount ?? 0, description, status: stage, settledOn: stage === 'settled' ? on : null, account: 'bank' as const, cardMethod: null };
  const problem = amount === null ? 'Enter the amount.' : amount > state.left ? `That’s more than what’s left to claim (${formatINR(state.left)}).` : validateEvent(draft);
  const done = () => {
    onSaved?.();
    onClose();
  };

  const save = async () => {
    if (problem || amount === null) return;
    const stamp = new Date().toISOString();
    const row: MoneyEvent = { id: crypto.randomUUID(), kind: 'reimbursement', ...draft, amount, reimburses: tx.id, updatedAt: stamp, deletedAt: null };
    await update((d) => ({ ...d, events: [...(d.events ?? []), row] }));
    toast(stage === 'settled' ? `💼 ${formatINR(amount)} paid back` : `💼 Claim for ${formatINR(amount)} noted`);
    done();
  };
  const move = async (e: MoneyEvent, status: Stage) => {
    const stamp = new Date().toISOString();
    await update((d) => ({ ...d, events: (d.events ?? []).map((x) => (x.id === e.id ? { ...x, status, settledOn: status === 'settled' ? (today < x.date ? x.date : today) : null, updatedAt: stamp } : x)) }));
    toast(status === 'settled' ? `💼 ${formatINR(e.amount)} received` : 'Claim marked as filed');
    done();
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>💼 Claim it back</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }}>
            <Typography sx={{ fontWeight: 700 }}>
              {tx.note || tx.merchant || tx.category} · {formatINR(tx.amount)}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {dayjs(tx.date).format('ddd D MMM')} · {tx.method} · from {from}
            </Typography>
            {state.received + state.claimed > 0 && (
              <Typography variant="body2" sx={{ mt: 0.5 }}>
                Paid back {formatINR(state.received)}
                {state.claimed ? ` · claimed ${formatINR(state.claimed)}` : ''}
              </Typography>
            )}
          </Box>
          {open.map((e) => (
            <Alert
              key={e.id}
              severity="info"
              action={
                <Stack direction="row">
                  {e.status === 'pending' && (
                    <Button color="inherit" size="small" onClick={() => void move(e, 'filed')}>
                      Filed
                    </Button>
                  )}
                  <Button color="inherit" size="small" onClick={() => void move(e, 'settled')}>
                    Received
                  </Button>
                </Stack>
              }
            >
              {formatINR(e.amount)} {e.status === 'filed' ? 'claim filed' : 'to file'} · {dayjs(e.date).format('D MMM')}
            </Alert>
          ))}
          {state.left === 0 ? (
            <Alert severity="success">{state.claimed ? 'All of it is claimed: tap Received when it lands.' : 'Fully paid back.'}</Alert>
          ) : (
            <>
              <AmountField label="Amount" value={amount} onChange={setAmount} />
              <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.75 }}>
                {STAGES.map((s) => (
                  <Chip key={s.key} label={s.label} color={stage === s.key ? 'primary' : 'default'} variant={stage === s.key ? 'filled' : 'outlined'} onClick={() => setStage(s.key)} />
                ))}
              </Stack>
              <TextField type="date" label={stage === 'settled' ? 'Received on' : stage === 'filed' ? 'Filed on' : 'Date'} value={on} onChange={(e) => setOn(e.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ max: today }} />
              <Typography variant="caption" color="text.secondary">
                {stage === 'settled' ? `Adds ${formatINR(amount ?? 0)} to the bank in ${dayjs(on).format('MMMM')}, as money in.` : 'Shown on the purchase and in pending items; counted only once it’s received.'}
              </Typography>
              {amount !== null && problem && <Alert severity="warning">{problem}</Alert>}
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!!problem || state.left === 0} onClick={() => void save()}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}
