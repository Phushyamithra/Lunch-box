import { describe, expect, it } from 'vitest';
import { runningBalances, simpleBalance } from './balance';
import { combinedCap, monthSummary } from './engine';
import { emptyDoc, rupees, type MoneyEvent, type Transaction } from './model';
import { linkedRefunds, refundablePurchases, refundLanding, refundState } from './refunds';

const stamp = '2026-11-01T00:00:00Z';
const tx = (id: string, date: string, amount: number, category: string, method = 'UPI'): Transaction => ({ id, date, amount: rupees(amount), category, method, note: null, createdAt: stamp, updatedAt: stamp, deletedAt: null });
const refund = (refundOf: string | null, amount: number, on: string | null, account: MoneyEvent['account'] = 'bank', cardMethod: string | null = null): MoneyEvent => ({
  id: `r-${refundOf}-${amount}-${on}`,
  date: on ?? '2026-11-10',
  kind: 'refund',
  amount: rupees(amount),
  description: 'refund',
  status: on ? 'settled' : 'pending',
  settledOn: on,
  account,
  cardMethod,
  refundOf,
  updatedAt: stamp,
  deletedAt: null,
});

const doc = () => {
  const d = emptyDoc('2026-11-01', stamp);
  d.settings.startMonth = '2026-11';
  d.transactions = [tx('train', '2026-11-03', 1200, 'Travel', 'HDFC'), tx('movie', '2026-11-05', 500, 'Fun'), tx('gift', '2026-11-06', 300, 'Gifts', 'Amazon Pay')];
  return d;
};

describe('refunds', () => {
  it('goes back where the money came from by default', () => {
    const d = doc();
    expect(refundLanding(d, d.transactions[0]!)).toEqual({ account: 'card', cardMethod: 'HDFC' });
    expect(refundLanding(d, d.transactions[1]!)).toEqual({ account: 'bank', cardMethod: null });
    expect(refundLanding(d, d.transactions[2]!)).toEqual({ account: 'voucher', cardMethod: null });
  });

  it('tracks what came back, what is pending and what is left', () => {
    const d = doc();
    d.events = [refund('train', 800, '2026-11-08', 'card', 'HDFC'), refund('train', 100, null, 'card', 'HDFC')];
    expect(refundState(d, d.transactions[0]!)).toEqual({ received: rupees(800), pending: rupees(100), left: rupees(300), full: false });
    d.events.push(refund('movie', 500, '2026-11-07'));
    expect(refundState(d, d.transactions[1]!).full).toBe(true);
    // Fully refunded purchases drop out of the picker.
    expect(refundablePurchases(d, '2026-11-10').map((t) => t.id)).toEqual(['gift', 'train']);
  });

  it('a card refund lowers what the card owes, in the passbook too', () => {
    const d = doc();
    d.events = [refund('train', 1200, '2026-11-08', 'card', 'HDFC')];
    expect(simpleBalance(d, '2026-11-10').cards.find((c) => c.method === 'HDFC')?.owed).toBe(0);
    expect(runningBalances(d, '2026-11-10').get(d.events[0]!.id)).toEqual([{ account: 'HDFC', kind: 'card', before: rupees(1200), after: 0 }]);
    // The month's card cap gets the room back too.
    expect(combinedCap(d, '2026-11-10').spent).toBe(0);
    // The bank isn't touched by a card refund.
    expect(simpleBalance(d, '2026-11-10').balance).toBe(rupees(-500));
  });

  it('a bank refund adds to the bank', () => {
    const d = doc();
    d.events = [refund('movie', 500, '2026-11-07')];
    expect(simpleBalance(d, '2026-11-10').balance).toBe(0);
  });

  it('takes the spend back out of the category, keeping savings the same as before', () => {
    const d = doc();
    const before = monthSummary(d, '2026-11', '2026-12-15');
    d.events = [refund('movie', 500, '2026-11-07'), refund('train', 1200, '2026-11-08', 'card', 'HDFC')];
    expect(linkedRefunds(d, '2026-11')).toEqual(new Map([['Fun', rupees(500)], ['Travel', rupees(1200)]]));
    const after = monthSummary(d, '2026-11', '2026-12-15');
    expect(after.loggedTotal).toBe(before.loggedTotal - rupees(1700));
    expect(after.eventsIn).toBe(0); // not counted twice as money in
    expect(after.savings).toBe(before.savings + rupees(1700));
    expect(after.everyday.byCategory.find((c) => c.category === 'Fun')?.amount ?? 0).toBe(0);
  });

  it('pending and voucher refunds take nothing off; unlinked refunds stay money in', () => {
    const d = doc();
    d.events = [refund('movie', 500, null), refund('gift', 300, '2026-11-07', 'voucher'), refund(null, 250, '2026-11-09')];
    expect(linkedRefunds(d, '2026-11').size).toBe(0);
    expect(monthSummary(d, '2026-11', '2026-12-15').eventsIn).toBe(rupees(250));
  });

  it('a refund bigger than the category this month stays money in for the rest', () => {
    const d = doc();
    d.transactions[1] = { ...d.transactions[1]!, date: '2026-10-25' }; // bought last month
    d.settings.startMonth = '2026-10';
    d.events = [refund('movie', 500, '2026-11-07')];
    const nov = monthSummary(d, '2026-11', '2026-12-15');
    expect(nov.eventsIn).toBe(rupees(500));
  });
});
