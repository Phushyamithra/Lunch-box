import { describe, expect, it } from 'vitest';
import { movedToSavings, reimbursementState, usedValues } from './details';
import { monthSummary } from './engine';
import { cleanDetails, emptyDoc, newTransaction, rupees, validateTransaction, type MoneyEvent } from './model';
import { simpleBalance } from './balance';

const stamp = '2026-12-01T00:00:00Z';
const ev = (id: string, e: Partial<MoneyEvent>): MoneyEvent => ({ id, date: '2026-12-05', kind: 'reimbursement', amount: rupees(100), description: id, status: 'settled', settledOn: '2026-12-05', account: 'bank', cardMethod: null, updatedAt: stamp, deletedAt: null, ...e });

describe('purchase details', () => {
  it('tidies details before saving', () => {
    expect(cleanDetails({ merchant: '  DMart ', tag: '', reimbursable: false, reimbursableFrom: 'Office', cashbackExpected: 0 })).toEqual({ merchant: 'DMart', tag: null, eventTag: null, onBehalfOf: null, reimbursable: false, reimbursableFrom: null, cashbackExpected: null, cashbackReceived: null });
    const t = newTransaction({ date: '2026-12-03', amount: rupees(250), category: 'Groceries', method: 'UPI', note: null, merchant: ' DMart ' });
    expect(t.merchant).toBe('DMart');
  });

  it('checks detail lengths and cashback', () => {
    const s = emptyDoc('2026-12-01').settings;
    const base = { date: '2026-12-03', amount: rupees(250), category: 'Groceries', method: 'UPI', note: null };
    expect(validateTransaction({ ...base, merchant: 'x'.repeat(81) }, s)).toMatch(/shop/);
    expect(validateTransaction({ ...base, cashbackExpected: rupees(300) }, s)).toMatch(/Cashback/);
    expect(validateTransaction({ ...base, cashbackExpected: rupees(20) }, s)).toBeNull();
  });

  it('tracks a reimbursement from claim to paid back', () => {
    const d = emptyDoc('2026-12-01', stamp);
    const t = { ...newTransaction({ date: '2026-12-03', amount: rupees(900), category: 'Travel', method: 'UPI', note: null, reimbursable: true }), id: 'cab' };
    d.transactions = [t];
    expect(reimbursementState(d, t)).toMatchObject({ status: 'not_claimed', left: rupees(900) });
    d.events = [ev('a', { reimburses: 'cab', amount: rupees(900), status: 'filed', settledOn: null })];
    expect(reimbursementState(d, t)).toMatchObject({ status: 'claimed', claimed: rupees(900), left: 0 });
    d.events = [ev('a', { reimburses: 'cab', amount: rupees(900) })];
    expect(reimbursementState(d, t)).toMatchObject({ status: 'received', received: rupees(900) });
  });

  it('moving money to savings leaves the bank but is never spending', () => {
    const d = emptyDoc('2026-12-01', stamp);
    d.settings.startMonth = '2026-12';
    const before = monthSummary(d, '2026-12', '2026-12-10');
    d.events = [ev('s', { kind: 'expense', toSavings: true, amount: rupees(5000), settledOn: '2026-12-02', date: '2026-12-02' })];
    const after = monthSummary(d, '2026-12', '2026-12-10');
    expect(after.savings).toBe(before.savings);
    expect(after.eventsOut).toBe(0);
    expect(simpleBalance(d, '2026-12-10').balance).toBe(-rupees(5000));
    expect(movedToSavings(d)).toBe(rupees(5000));
  });

  it('suggests values used before, most used first', () => {
    const d = emptyDoc('2026-12-01', stamp);
    const mk = (merchant: string, date: string) => newTransaction({ date, amount: 100, category: 'Groceries', method: 'UPI', note: null, merchant });
    d.transactions = [mk('DMart', '2026-12-01'), mk('Zepto', '2026-12-02'), mk('DMart', '2026-12-03')];
    expect(usedValues(d, 'merchant')).toEqual(['DMart', 'Zepto']);
  });
});
