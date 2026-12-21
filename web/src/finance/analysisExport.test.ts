import { describe, expect, it } from 'vitest';
import { analysisExport, COLUMNS, columnSignature, docAsOf, TAB_ORDER } from './analysisExport';
import { emptyDoc, rupees, type MoneyEvent, type Transaction } from './model';
import type { Cell, Money, Table } from '../lib/xlsxWrite';

const stamp = '2026-11-01T00:00:00Z';
const tx = (id: string, date: string, amount: number, category: string, method = 'UPI', extra: Partial<Transaction> = {}): Transaction => ({ id, date, amount: rupees(amount), category, method, note: null, createdAt: `${date}T10:00:00Z`, updatedAt: stamp, deletedAt: null, ...extra });
const ev = (id: string, e: Partial<MoneyEvent>): MoneyEvent => ({ id, date: '2026-12-05', kind: 'refund', amount: rupees(100), description: id, status: 'settled', settledOn: '2026-12-05', account: 'bank', cardMethod: null, updatedAt: stamp, deletedAt: null, ...e });

const doc = () => {
  const d = emptyDoc('2026-11-01', stamp);
  d.settings.startMonth = '2026-11';
  d.settings.openingBalance = rupees(50000);
  d.settings.cards = d.settings.cards.map((c) => ({ ...c, statementDay: 15, dueDay: 5 }));
  d.transactions = [
    tx('rent', '2026-12-01', 20000, 'Rent'),
    tx('groc', '2026-12-10', 800, 'Groceries', 'HDFC'),
    tx('want', '2026-12-12', 600, 'Wants'),
    // Next quarter's insurance (planned for January) paid early in December.
    tx('ins', '2026-12-14', 3170, 'Health', 'UPI', { note: 'Insurance' }),
    tx('gone', '2026-12-11', 999, 'Groceries', 'UPI', { deletedAt: '2026-12-12T00:00:00Z' }),
    tx('later', '2026-12-25', 400, 'Groceries'),
  ];
  d.events = [
    ev('ret', { kind: 'refund', amount: rupees(300), refundOf: 'groc', account: 'card', cardMethod: 'HDFC', settledOn: '2026-12-13', date: '2026-12-12' }),
    ev('bill', { kind: 'expense', amount: rupees(1500), cardBill: 'HDFC', settledOn: '2026-12-05' }),
    ev('late', { kind: 'refund', amount: rupees(50), settledOn: '2026-12-22', date: '2026-12-18' }),
  ];
  return d;
};
const opts = { asOf: '2026-12-20', exportedAt: '2026-12-20T09:00:00+05:30', timezone: 'Asia/Kolkata' };
const tab = (t: Table[], name: string) => t.find((x) => x.name === name) as Table;
const col = (t: Table, row: Cell[], c: string) => row[t.columns.indexOf(c)];
const inr = (c: Cell) => (c as Money).inr;

describe('analysis export', () => {
  it('has the 11 tabs with exactly the agreed headers', () => {
    const { tables } = analysisExport(doc(), opts);
    expect(tables.map((t) => t.name)).toEqual(['Transactions', 'Cash_Events', 'Account_Balances', 'Card_Cycles', 'Fixed_And_Periodic_Plan', 'Budget_vs_Actual', 'Month_Summary', 'Mid_Month_Pulse', 'Pending_Items', 'Goals_Waterfall', 'Export_Meta']);
    for (const t of tables) {
      expect(t.columns).toEqual(COLUMNS[t.name as keyof typeof COLUMNS]);
      for (const r of t.rows) expect(r).toHaveLength(t.columns.length);
    }
    expect(TAB_ORDER).toHaveLength(11);
  });

  it('sees the data as it was on the as-of date', () => {
    const d = docAsOf(doc(), '2026-12-20');
    expect(d.transactions.map((t) => t.id)).not.toContain('later');
    expect(d.events.find((e) => e.id === 'late')).toMatchObject({ status: 'pending', settledOn: null });
  });

  it('lists purchases, refunds and transfers with accrual and cash months', () => {
    const { tables } = analysisExport(doc(), opts);
    const t = tab(tables, 'Transactions');
    const row = (id: string) => t.rows.find((r) => r[0] === id) as Cell[];
    expect(t.rows.map((r) => r[0])).not.toContain('gone');
    // Card purchase on 10 Dec: statement closes 15 Dec, due 5 Jan → paid from January's money.
    expect([col(t, row('groc'), 'cash_out_date'), col(t, row('groc'), 'accrual_month'), col(t, row('groc'), 'cash_month')]).toEqual(['2027-01-05', '2026-12', '2027-01']);
    expect(col(t, row('groc'), 'card_cycle_id')).toBe('HDFC-2026-12-15');
    expect(col(t, row('ret'), 'direction')).toBe('refund');
    expect(inr(col(t, row('ret'), 'amount_inr'))).toBe(-300);
    expect(col(t, row('ret'), 'linked_txn_id')).toBe('groc');
    expect([col(t, row('bill'), 'direction'), col(t, row('bill'), 'counts_toward_budget')]).toEqual(['transfer', false]);
    expect([col(t, row('want'), 'need_or_want'), col(t, row('rent'), 'need_or_want')]).toEqual(['want', 'need']);
    expect(col(t, row('rent'), 'planned_item_id')).toBe('rent');
    // Deleted rows only on request.
    expect(tab(analysisExport(doc(), { ...opts, includeDeleted: true }).tables, 'Transactions').rows.map((r) => r[0])).toContain('gone');
  });

  it('flags a planned cost already paid in another month', () => {
    const { tables, duplicateFlags } = analysisExport(doc(), opts);
    const p = tab(tables, 'Fixed_And_Periodic_Plan');
    const jan = p.rows.find((r) => r[0] === 'insurance' && col(p, r, 'due_month') === '2027-01') as Cell[];
    expect([col(p, jan, 'status'), col(p, jan, 'attribution_month'), col(p, jan, 'paid_txn_id'), col(p, jan, 'duplicate_flag')]).toEqual(['paid_in_other_month', '2026-12', 'ins', true]);
    expect(duplicateFlags).toBe(1);
    const meta = tab(tables, 'Export_Meta');
    expect(col(meta, meta.rows[0], 'duplicate_flags_count')).toBe(1);
  });

  it('keeps card spending to one total per view', () => {
    const { tables } = analysisExport(doc(), opts);
    const m = tab(tables, 'Month_Summary');
    const dec = m.rows.find((r) => r[0] === '2026-12') as Cell[];
    expect(inr(col(m, dec, 'card_spend_accrued'))).toBe(800);
    // December's card purchase is January cash: the cash view saves that much more than the accrual view.
    expect(inr(col(m, dec, 'actual_saved_cash')) - inr(col(m, dec, 'actual_saved_accrual'))).toBe(800);
    expect(inr(col(m, dec, 'card_bills_paid'))).toBe(1500);
    expect(col(m, dec, 'status')).toBe('in_progress');
  });

  it('reconciles against entered balances and says whether the books tally', () => {
    const d = doc();
    expect(analysisExport(d, opts).balanceCheckPass).toBe(false); // no balance entered yet
    const { tables } = analysisExport(d, opts);
    const expected = inr(col(tab(tables, 'Account_Balances'), tab(tables, 'Account_Balances').rows[0], 'balance_calculated'));
    d.balances = [{ id: 'b1', date: '2026-12-20', amount: rupees(expected), note: null, updatedAt: stamp, deletedAt: null }];
    const r = analysisExport(d, opts);
    expect(r.balanceCheckPass).toBe(true);
    const a = tab(r.tables, 'Account_Balances');
    expect(inr(col(a, a.rows[0], 'difference'))).toBe(0);
    const m = tab(r.tables, 'Month_Summary');
    expect(inr(col(m, m.rows[1], 'reconciliation_difference'))).toBe(0);
  });

  it('runs the pulse for every day of the month so far', () => {
    const { tables } = analysisExport(doc(), opts);
    const p = tab(tables, 'Mid_Month_Pulse');
    const last = p.rows[p.rows.length - 1];
    expect(p.rows[0][0]).toBe('2026-11-30'); // salary day that starts December
    expect(last[0]).toBe('2026-12-20');
    expect((col(p, last, 'days_elapsed') as number) + (col(p, last, 'days_left') as number)).toBe(31);
    expect(String(col(p, last, 'flags'))).toContain('duplicate_planned_items:1');
    expect(inr(col(p, last, 'pending_inflows'))).toBe(50);
  });

  it('lists pending money and goal funding', () => {
    const { tables } = analysisExport(doc(), opts);
    const pend = tab(tables, 'Pending_Items');
    expect(pend.rows.find((r) => r[0] === 'late')).toBeTruthy();
    const g = tab(tables, 'Goals_Waterfall');
    expect(g.rows.map((r) => col(g, r, 'priority_order'))).toEqual([1, 2, 3, 4, 5]);
  });

  it('notes columns added since the last export', () => {
    const sig = columnSignature();
    const meta = (last: string[] | null) => {
      const t = tab(analysisExport(doc(), { ...opts, lastColumns: last }).tables, 'Export_Meta');
      return col(t, t.rows[0], 'columns_added_since_last_export');
    };
    expect(meta(null)).toBe('first export');
    expect(meta(sig)).toBe('none');
    expect(meta(sig.filter((c) => c !== 'Card_Cycles.paid_on'))).toBe('Card_Cycles.paid_on');
  });
});

describe('double-count flags', () => {
  it('give an early payment to the nearest planned month', () => {
    const d = doc();
    d.settings.startMonth = '2026-10';
    // October's insurance wasn't logged; the December payment is January's, one month away.
    const { tables } = analysisExport(d, opts);
    const p = tab(tables, 'Fixed_And_Periodic_Plan');
    const flagged = p.rows.filter((r) => col(p, r, 'duplicate_flag') === true).map((r) => col(p, r, 'due_month'));
    expect(flagged).toEqual(['2027-01']);
  });
});

describe('purchase details', () => {
  const withDetails = () => {
    const d = doc();
    d.transactions.push(
      tx('cab', '2026-12-15', 900, 'Travel', 'UPI', { merchant: 'Uber', tag: 'cab', eventTag: 'Client visit', reimbursable: true, reimbursableFrom: 'Office' }),
      tx('gift', '2026-12-16', 500, 'Wants', 'UPI', { onBehalfOf: 'Asha' }),
      tx('phone', '2026-12-09', 2000, 'Wants', 'HDFC', { cashbackCheck: true, cashbackExpected: rupees(100) }),
    );
    d.events.push(
      ev('claim1', { kind: 'reimbursement', amount: rupees(400), reimburses: 'cab', settledOn: '2026-12-18', date: '2026-12-17' }),
      ev('save1', { kind: 'expense', amount: rupees(5000), toSavings: true, settledOn: '2026-12-02', date: '2026-12-02', description: 'To savings: FD' }),
    );
    return d;
  };

  it('fills the detail columns and links reimbursements', () => {
    const { tables } = analysisExport(withDetails(), opts);
    const t = tab(tables, 'Transactions');
    const cab = t.rows.find((r) => r[0] === 'cab') as Cell[];
    expect(['merchant', 'subcategory_tag', 'event_tag', 'reimbursable', 'reimbursable_from', 'reimbursement_status'].map((c) => col(t, cab, c))).toEqual(['Uber', 'cab', 'Client visit', true, 'Office', 'partly_received']);
    expect(inr(col(t, cab, 'reimbursed_amount'))).toBe(400);
    const phone = t.rows.find((r) => r[0] === 'phone') as Cell[];
    expect(inr(col(t, phone, 'cashback_expected'))).toBe(100);
    expect(col(t, phone, 'cashback_received')).toBe(null);
    const save = t.rows.find((r) => r[0] === 'save1') as Cell[];
    expect([col(t, save, 'direction'), col(t, save, 'category'), col(t, save, 'counts_toward_budget')]).toEqual(['transfer', 'Savings', false]);
    const c = tab(tables, 'Cash_Events');
    const claim = c.rows.find((r) => r[0] === 'claim1') as Cell[];
    expect([col(c, claim, 'kind'), col(c, claim, 'linked_txn_id')]).toEqual(['reimbursement', 'cab']);
    expect(col(c, c.rows.find((r) => r[0] === 'save1') as Cell[], 'kind')).toBe('transfer_out');
  });

  it('keeps savings transfers and spending for others out of own spend', () => {
    const plain = tab(analysisExport(doc(), opts).tables, 'Month_Summary');
    const m = tab(analysisExport(withDetails(), opts).tables, 'Month_Summary');
    const dec = (t: Table) => t.rows.find((r) => r[0] === '2026-12') as Cell[];
    expect(inr(col(m, dec(m), 'transfers_to_savings'))).toBe(5000);
    expect(inr(col(m, dec(m), 'spend_on_behalf_of_others'))).toBe(500);
    // Own spend grows only by the cab (900) and the phone (2000): not the gift for Asha, not the FD.
    expect(inr(col(m, dec(m), 'own_net_spend')) - inr(col(plain, dec(plain), 'own_net_spend'))).toBe(2900);
    // Moving money to savings doesn't lower what the month saved: only the purchases do (Wants was already
    // counted at its ₹1,000 budget, so it grows by 2,100) and the ₹400 paid back offsets some.
    expect(inr(col(m, dec(m), 'actual_saved_accrual')) - inr(col(plain, dec(plain), 'actual_saved_accrual'))).toBe(400 - 900 - 2100);
  });

  it('lists what is still to claim and expected cashback as pending', () => {
    const p = tab(analysisExport(withDetails(), opts).tables, 'Pending_Items');
    const claim = p.rows.find((r) => r[0] === 'claim-cab') as Cell[];
    expect([col(p, claim, 'type'), inr(col(p, claim, 'amount')), col(p, claim, 'from_whom')]).toEqual(['reimbursement', 500, 'Office']);
    const cb = p.rows.find((r) => r[0] === 'cbx-phone') as Cell[];
    expect([col(p, cb, 'type'), inr(col(p, cb, 'amount'))]).toEqual(['cashback', 100]);
  });
});
