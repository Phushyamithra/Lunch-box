import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from '@mui/material';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useSnackbar } from '../layout/Snackbar';
import type { BalanceEntry, RunningLine } from './balance';
import { useFinance } from './FinanceContext';
import { formatINR } from './model';
import { RunningNote } from './TransactionForm';

/** A money-in entry: shown, and removable. */
export function MoneyInRow({ entry, running }: { entry: BalanceEntry; running?: RunningLine[] }) {
  const { update } = useFinance();
  const toast = useSnackbar();
  const [confirm, setConfirm] = useState(false);
  const remove = async () => {
    const stamp = new Date().toISOString();
    const gone = <T extends { id: string }>(rows: T[] | undefined) => (rows ?? []).map((r) => (r.id === entry.id ? { ...r, deletedAt: stamp, updatedAt: stamp } : r));
    await update((d) => (entry.source === 'salary' ? { ...d, salaries: gone(d.salaries) } : { ...d, events: gone(d.events) }));
    toast('Removed');
    setConfirm(false);
  };
  return (
    <>
      <Box
        component="button"
        onClick={() => setConfirm(true)}
        sx={{ display: 'flex', alignItems: 'center', gap: 1.5, width: '100%', py: 1, px: 0.5, border: 0, borderBottom: 1, borderColor: 'divider', bgcolor: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
      >
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600 }}>{entry.label}</Typography>
          <Typography variant="body2" color="text.secondary" noWrap>
            {dayjs(entry.date).format('ddd D MMM')} · {entry.cardBill ? 'card bill from the bank' : entry.toSavings ? '🐷 moved to savings' : entry.card ? (entry.amount > 0 ? `back to ${entry.card}` : `charged on ${entry.card}`) : entry.amount > 0 ? 'money in' : 'money out'}
            {entry.note ? ` · ${entry.note}` : ''}
          </Typography>
        </Box>
        <Box sx={{ flexShrink: 0, textAlign: 'right' }}>
          <Typography sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }} color={entry.amount > 0 ? 'success.main' : undefined}>
            {formatINR(entry.amount, { sign: entry.amount > 0 })}
          </Typography>
          <RunningNote lines={running} />
        </Box>
      </Box>
      <Dialog open={confirm} onClose={() => setConfirm(false)}>
        <DialogTitle>Remove this entry?</DialogTitle>
        <DialogContent>
          <Typography>
            {entry.label}, {formatINR(entry.amount)} on {dayjs(entry.date).format('D MMM')}.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirm(false)}>Cancel</Button>
          <Button color="error" onClick={() => void remove()}>
            Remove
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
