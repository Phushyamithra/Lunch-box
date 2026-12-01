import { Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Radio, RadioGroup, Stack, Typography } from '@mui/material';
import dayjs from 'dayjs';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSnackbar } from '../layout/Snackbar';
import { useFinance } from './FinanceContext';
import { formatINR, planFor, withCostAmount, type Paise } from './model';
import { AmountField } from './ui';

/** A fixed or periodic cost, as planned for one month. */
export interface CostRef {
  id: string;
  name: string;
  kind: 'fixed' | 'periodic';
}

const monthName = (ym: string) => dayjs(`${ym}-01`).format('MMMM YYYY');

/**
 * Change what a committed cost is planned at, from where you see it: for one
 * month only (a discount, a one-off price) or from that month on (a new
 * price). The plan for every other month stays as it was.
 */
export function CostEditDialog({ items, month, onClose }: { items: CostRef[]; month: string; onClose: () => void }) {
  const finance = useFinance();
  const toast = useSnackbar();
  const navigate = useNavigate();
  const settings = finance.doc!.settings;
  const planned = planFor(settings, month);
  const amountOf = (c: CostRef) => (c.kind === 'fixed' ? planned.fixed : planned.periodic).find((x) => x.id === c.id)?.amount ?? 0;
  const [amounts, setAmounts] = useState<Record<string, Paise | null>>(() => Object.fromEntries(items.map((c) => [c.id, amountOf(c)])));
  // A yearly bill paid at a different price is usually a one-off; a monthly cost usually changes for good.
  const [scope, setScope] = useState<'only' | 'on'>(items.every((c) => c.kind === 'periodic') ? 'only' : 'on');
  const changed = items.filter((c) => amounts[c.id] !== null && amounts[c.id] !== amountOf(c));
  const valid = items.every((c) => amounts[c.id] !== null);

  const save = async () => {
    let next = settings;
    for (const c of changed) next = withCostAmount(next, c.kind, c.id, amounts[c.id] as Paise, month, scope === 'only' ? month : null);
    await finance.updateSettings(next);
    toast(scope === 'only' ? `Planned for ${monthName(month)} only` : `Planned from ${monthName(month)} on`);
    onClose();
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Planned amount</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Paid less (a discount) or more? Set what it really costs. Logging a cheaper payment alone doesn’t lower it: a committed cost counts as the bigger of planned and logged.
        </Typography>
        <Stack spacing={2} sx={{ pt: 0.5 }}>
          {items.map((c, i) => (
            <AmountField
              key={c.id}
              autoFocus={i === 0}
              label={c.name}
              value={amounts[c.id]}
              onChange={(v) => setAmounts((a) => ({ ...a, [c.id]: v }))}
              helperText={`Planned: ${formatINR(amountOf(c))}${c.kind === 'periodic' ? ` (in ${dayjs(`${month}-01`).format('MMMM')})` : ' a month'}`}
            />
          ))}
        </Stack>
        <RadioGroup value={scope} onChange={(e) => setScope(e.target.value as 'only' | 'on')} sx={{ mt: 1.5 }}>
          <FormControlLabel value="only" control={<Radio />} label={`Only ${monthName(month)}`} />
          <FormControlLabel value="on" control={<Radio />} label={`From ${monthName(month)} on`} />
        </RadioGroup>
        <Button size="small" onClick={() => navigate('/finance/settings')} sx={{ px: 0, mt: 0.5 }}>
          Name, months and more in Settings
        </Button>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" disabled={!valid || changed.length === 0} onClick={() => void save()}>
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}
