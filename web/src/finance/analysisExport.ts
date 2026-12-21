/**
 * Analysis export: the finance data as 11 flat tables for a spreadsheet,
 * as of any date. Pure; reuses the app's own calculations (month engine,
 * card cycles, bank reconciliation, savings waterfall) and only adds
 * derived fields. Amounts go out as rupees with two decimals, dates as ISO
 * text. Deleted rows are left out unless asked for (Transactions only).
 *
 * Details are filled when you've entered them on a purchase (shop, tags,
 * paid for someone, reimbursable, cashback); otherwise they're empty.
 * Nothing is guessed.
 */
import { balanceEntries } from './balance';
import { movedToSavings, reimbursementState } from './details';
import { addMonths, allocate, budgetMonth, cardCycles, cardStatus, commitmentsFor, cycleRange, dueDateAfter, monthOf, monthSummary, plannedSavings, savingsState, type MonthSummary } from './engine';
import { eventsOf, incomesOf, isInflow, pendingCash, receivedBonus, reliableIncome, voucherState } from './extras';
import { EVENT_KINDS, planFor, salaryDate, VOUCHER_METHOD, type Card, type FinanceDoc, type MoneyEvent, type Paise, type Transaction } from './model';
import { compareBalance, reconcile } from './projection';
import { linkedRefunds } from './refunds';
import type { Cell, Money, Table } from '../lib/xlsxWrite';

// ---------- headers (exactly as specified) ----------

export const COLUMNS = {
  Transactions: ['txn_id', 'txn_date', 'cash_out_date', 'accrual_month', 'cash_month', 'amount_inr', 'direction', 'category', 'subcategory_tag', 'need_or_want', 'method', 'account_id', 'card_cycle_id', 'merchant', 'note', 'one_off', 'event_tag', 'planned_item_id', 'counts_toward_budget', 'budget_category', 'on_behalf_of', 'reimbursable', 'reimbursable_from', 'reimbursed_amount', 'reimbursement_status', 'linked_txn_id', 'cashback_expected', 'cashback_received', 'voucher_used', 'created_at', 'updated_at', 'deleted_at'],
  Cash_Events: ['event_id', 'event_date', 'kind', 'amount_inr', 'from_source', 'to_account', 'settled_status', 'expected_date', 'settled_on', 'linked_txn_id', 'counts_as_income', 'counts_toward_savings', 'note'],
  Account_Balances: ['snapshot_date', 'account', 'balance_actual_entered', 'balance_calculated', 'difference', 'source', 'note'],
  Card_Cycles: ['card', 'cycle_start', 'cycle_end', 'statement_date', 'due_date', 'spend_gross', 'refund_credits', 'spend_net', 'card_limit', 'over_under_limit', 'share_of_combined_cap', 'unbilled_projected_to_cycle_end', 'bill_amount', 'paid_amount', 'paid_on', 'status', 'funded_from_salary_of'],
  Fixed_And_Periodic_Plan: ['item_id', 'name', 'category', 'planned_amount', 'due_month', 'due_day', 'funded_by_salary_month', 'paid_amount', 'paid_on', 'paid_txn_id', 'status', 'attribution_month', 'duplicate_flag'],
  Budget_vs_Actual: ['month', 'category', 'budget', 'rollover_in', 'available', 'actual_to_date', 'excluded_one_offs', 'reimbursed_offset', 'remaining', 'pct_used', 'pct_month_elapsed', 'pace_status', 'projected_month_end', 'projected_over_under'],
  Month_Summary: ['month', 'as_of_date', 'status', 'opening_bank', 'opening_savings', 'opening_wallet', 'salary_in', 'bonus_in', 'other_income_in', 'refunds_to_bank', 'refunds_to_card', 'reimbursements_in', 'transfers_to_savings', 'bank_spend', 'card_spend_accrued', 'card_bills_paid', 'fixed_planned', 'fixed_paid', 'fixed_remaining', 'own_net_spend', 'spend_on_behalf_of_others', 'reimbursed_by_others', 'needs_spend', 'wants_spend', 'eating_out_spend', 'one_off_spend', 'closing_bank_calculated', 'closing_bank_actual', 'reconciliation_difference', 'closing_savings', 'card_outstanding_end', 'plan_saved', 'actual_saved_accrual', 'actual_saved_cash', 'gap_vs_plan'],
  Mid_Month_Pulse: ['as_of_date', 'days_elapsed', 'days_left', 'discretionary_spend_to_date', 'daily_run_rate_7d', 'daily_run_rate_month', 'projected_month_end_discretionary', 'committed_still_due', 'cash_available_after_committed', 'safe_to_spend_per_day', 'card_unbilled_to_date', 'projected_next_card_bill', 'cash_runway_days', 'pending_inflows', 'flags'],
  Pending_Items: ['item_id', 'type', 'description', 'amount', 'from_whom', 'expected_date', 'status', 'linked_txn_id', 'hits_account', 'next_action'],
  Goals_Waterfall: ['goal', 'target', 'saved_so_far', 'funded_this_month', 'priority_order', 'source_of_funds', 'owed_to_goal', 'next_trigger'],
  Export_Meta: ['export_date', 'as_of_date', 'amount_unit', 'timezone', 'row_counts_per_tab', 'balance_check_pass', 'duplicate_flags_count', 'columns_added_since_last_export'],
} as const;
export type TabName = keyof typeof COLUMNS;
export const TAB_ORDER = Object.keys(COLUMNS) as TabName[];

/** Every "Tab.column", for spotting columns added since the last export. */
export const columnSignature = (): string[] => TAB_ORDER.flatMap((t) => COLUMNS[t].map((c) => `${t}.${c}`));

// ---------- small helpers ----------

const P = (p: Paise): Money => ({ inr: Math.round(p) / 100 });
const pct = (a: number, b: number): number | null => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const minDay = (a: string, b: string) => (a < b ? a : b);
const live = (doc: FinanceDoc) => doc.transactions.filter((t) => !t.deletedAt);
const EATING_OUT = /dinner|lunch|breakfast|eat|restaurant|food|cafe|café|swiggy|zomato|takeaway|snack/i;

/** The finance data as it stood at the end of `asOf`: nothing later, and money that settled later still pending. */
export function docAsOf(doc: FinanceDoc, asOf: string): FinanceDoc {
  return {
    ...doc,
    transactions: doc.transactions.filter((t) => t.date <= asOf),
    balances: doc.balances.filter((b) => b.date <= asOf),
    vouchers: (doc.vouchers ?? []).filter((v) => v.date <= asOf),
    events: (doc.events ?? [])
      .filter((e) => e.date <= asOf)
      .map((e) => (e.settledOn && e.settledOn > asOf ? { ...e, status: e.status === 'settled' ? 'pending' : e.status, settledOn: null } : e)),
    incomes: (doc.incomes ?? []).map((i) => (i.receivedOn && i.receivedOn > asOf ? { ...i, receivedOn: null, receivedAmount: null } : i)),
    salaries: (doc.salaries ?? []).filter((r) => r.date <= asOf),
    lists: doc.lists ?? [],
  };
}

/** What the bank should hold on `date`: the Bank page's figure, or (no opening balance) the Finance home notebook. */
export function bankAt(doc: FinanceDoc, date: string): Paise {
  const r = reconcile(doc, date, { savingsPot: 0, cardsOwed: 0 });
  return r.expected ?? sum(balanceEntries(doc, date).map((e) => e.amount));
}

const cardOf = (doc: FinanceDoc, method: string): Card | undefined => doc.settings.cards.find((c) => c.method === method);
const accountOf = (doc: FinanceDoc, method: string) => (method === VOUCHER_METHOD ? 'wallet' : cardOf(doc, method) ? method : 'bank');
const eventAccount = (e: MoneyEvent) => (e.account === 'card' ? e.cardMethod ?? 'card' : e.account === 'voucher' ? 'wallet' : 'bank');
/** Bill due date after a statement; with no due day set, the 5th of the next month (as the Bank page assumes). */
const dueFor = (card: Card, close: string) => dueDateAfter(card, close) ?? `${addMonths(monthOf(close), 1)}-05`;

/** How the month engine counts a category in a month: committed costs first, then budgets, else everyday. */
function lineOf(doc: FinanceDoc, ym: string, category: string): { kind: 'committed' | 'budget' | 'everyday'; name: string } {
  if (commitmentsFor(doc.settings, ym).some((c) => c.category === category)) return { kind: 'committed', name: category };
  if (planFor(doc.settings, ym).budgets.some((b) => b.category === category)) return { kind: 'budget', name: category };
  return { kind: 'everyday', name: 'Everyday' };
}

/** Tracked budget months up to the as-of month. */
function trackedMonths(doc: FinanceDoc, asOf: string): string[] {
  const out: string[] = [];
  const current = budgetMonth(doc, asOf);
  for (let m = doc.settings.startMonth; m <= current; m = addMonths(m, 1)) out.push(m);
  return out;
}

// ---------- card cycles ----------

export interface CycleRow {
  id: string;
  card: Card;
  start: string;
  end: string;
  due: string;
  dueAssumed: boolean;
  gross: Paise;
  credits: Paise;
  charges: Paise;
  net: Paise;
  open: boolean;
  projected: Paise | null;
  bill: Paise | null;
  paid: Paise;
  paidOn: string | null;
  status: string;
  oneOffs: Paise;
}

export function cycleRows(doc: FinanceDoc, asOf: string): CycleRow[] {
  const out: CycleRow[] = [];
  const first = cycleRange(doc, doc.settings.startMonth).start;
  const events = eventsOf(doc).filter((e) => e.status === 'settled' && !!e.settledOn);
  for (const card of doc.settings.cards) {
    const txs = live(doc).filter((t) => t.method === card.method);
    let cur = cardCycles(card, first).current;
    for (let guard = 0; guard < 600 && cur.start <= asOf; guard++) {
      const inC = (d: string) => d >= cur.start && d <= cur.end;
      const purchases = txs.filter((t) => inC(t.date));
      const onCard = events.filter((e) => e.account === 'card' && e.cardMethod === card.method && inC(e.settledOn as string));
      const gross = sum(purchases.map((t) => t.amount));
      const credits = sum(onCard.filter(isInflow).map((e) => e.amount));
      const charges = sum(onCard.filter((e) => !isInflow(e)).map((e) => e.amount));
      const net = gross - credits + charges;
      const oneOffs = sum(purchases.filter((t) => t.oneOff).map((t) => t.amount));
      const due = dueFor(card, cur.end);
      const next = cardCycles(card, addDays(cur.end, 1)).current;
      const payments = events.filter((e) => e.cardBill === card.method && (e.settledOn as string) > cur.end && (e.settledOn as string) <= next.end);
      const paid = sum(payments.map((e) => e.amount));
      const paidOn = payments.map((e) => e.settledOn as string).sort().pop() ?? null;
      const open = asOf <= cur.end;
      const days = dayDiff(cur.start, cur.end) + 1;
      const elapsed = Math.min(days, dayDiff(cur.start, asOf) + 1);
      const projected = open ? net + Math.round((Math.max(0, net - oneOffs) / elapsed) * (days - elapsed)) : null;
      const bill = open ? null : Math.max(0, net);
      const status = open ? 'open' : bill === 0 ? 'nothing_due' : paid >= (bill ?? 0) ? 'paid' : paid > 0 ? 'part_paid' : asOf > due ? 'past_due_no_payment_logged' : 'billed';
      out.push({ id: `${card.method}-${cur.end}`, card, start: cur.start, end: cur.end, due, dueAssumed: card.dueDay === null, gross, credits, charges, net, open, projected, bill, paid, paidOn, status, oneOffs });
      cur = next;
    }
  }
  return out;
}

// ---------- fixed and periodic plan ----------

interface PlanRow {
  itemId: string;
  name: string;
  category: string;
  kind: 'fixed' | 'periodic';
  planned: Paise;
  month: string;
  paid: Paise;
  txs: Transaction[];
  status: string;
  attribution: string;
  duplicate: boolean;
}

function planRows(doc: FinanceDoc, asOf: string): { rows: PlanRow[]; itemOfTx: Map<string, string> } {
  const current = budgetMonth(doc, asOf);
  const months = [...trackedMonths(doc, asOf), addMonths(current, 1)];
  const txs = live(doc).filter((t) => t.method !== VOUCHER_METHOD);
  const byMonth = new Map<string, Transaction[]>();
  for (const t of txs) {
    const m = budgetMonth(doc, t.date);
    byMonth.set(m, [...(byMonth.get(m) ?? []), t]);
  }
  const used = new Set<string>();
  const rows: PlanRow[] = [];
  const named = (t: Transaction, name: string) => !!t.note && t.note.toLowerCase().includes(name.toLowerCase());
  for (const m of months) {
    const monthTxs = (byMonth.get(m) ?? []).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
    for (const c of commitmentsFor(doc.settings, m)) {
      const pool = monthTxs.filter((t) => t.category === c.category && !used.has(t.id));
      const mine = c.items.map((i) => ({ item: i, txs: [] as Transaction[] }));
      // Exact amount or the item's name in the note first, then the rest in date order.
      for (const r of mine) {
        const hit = pool.find((t) => !used.has(t.id) && (t.amount === r.item.amount || named(t, r.item.name)));
        if (hit) {
          r.txs.push(hit);
          used.add(hit.id);
        }
      }
      for (const r of mine) {
        for (const t of pool) {
          if (used.has(t.id) || sum(r.txs.map((x) => x.amount)) >= r.item.amount) continue;
          r.txs.push(t);
          used.add(t.id);
        }
      }
      for (const r of mine) {
        const paid = sum(r.txs.map((t) => t.amount));
        const status = paid >= r.item.amount ? 'paid' : paid > 0 ? 'part_paid' : m > current ? 'upcoming' : m === current ? 'due' : 'assumed_paid';
        rows.push({ itemId: r.item.id, name: r.item.name, category: c.category, kind: r.item.kind, planned: r.item.amount, month: m, paid, txs: r.txs, status, attribution: m, duplicate: false });
      }
    }
  }
  // Planned in one month but already paid in another (e.g. a yearly bill paid early): the month engine would count it twice.
  // Each unmatched payment goes to the nearest planned month it fits (an early payment beats a late one at the same distance).
  const gap = (a: string, b: string) => {
    const [ay, am] = a.split('-').map(Number);
    const [by, bm] = b.split('-').map(Number);
    return by * 12 + bm - (ay * 12 + am);
  };
  const pairs: { r: PlanRow; t: Transaction; score: number }[] = [];
  for (const r of rows) {
    if (r.paid > 0) continue;
    const reach = r.kind === 'periodic' ? 2 : 1;
    for (const t of txs) {
      if (used.has(t.id) || t.amount !== r.planned || !(t.category === r.category || named(t, r.name))) continue;
      const g = gap(budgetMonth(doc, t.date), r.month);
      if (g !== 0 && Math.abs(g) <= reach) pairs.push({ r, t, score: Math.abs(g) * 2 + (g > 0 ? 0 : 1) });
    }
  }
  for (const { r, t } of pairs.sort((a, b) => a.score - b.score)) {
    if (used.has(t.id) || r.duplicate) continue;
    used.add(t.id);
    Object.assign(r, { paid: t.amount, txs: [t], status: 'paid_in_other_month', attribution: budgetMonth(doc, t.date), duplicate: true });
  }
  const itemOfTx = new Map<string, string>();
  for (const r of rows) for (const t of r.txs) itemOfTx.set(t.id, r.itemId);
  return { rows, itemOfTx };
}

// ---------- tabs ----------

function transactionsTab(doc: FinanceDoc, includeDeleted: boolean, itemOfTx: Map<string, string>): Cell[][] {
  type Row = { sort: string; cells: Cell[] };
  const rows: Row[] = [];
  const source = doc.transactions.filter((t) => includeDeleted || !t.deletedAt);
  const txById = new Map(doc.transactions.map((t) => [t.id, t]));
  for (const t of source) {
    const card = cardOf(doc, t.method);
    const voucher = t.method === VOUCHER_METHOD;
    const cycle = card ? cardCycles(card, t.date).current : null;
    const cashOut = voucher ? null : card && cycle ? dueFor(card, cycle.end) : t.date;
    const accrual = budgetMonth(doc, t.date);
    const line = lineOf(doc, accrual, t.category);
    const got = reimbursementState(doc, t);
    // Reimbursement fields: for purchases marked reimbursable, or that got a reimbursement anyway.
    const claim = t.reimbursable || got.received + got.claimed > 0 ? got : null;
    rows.push({
      sort: `${t.date}|${t.createdAt}`,
      cells: [
        t.id, t.date, cashOut, accrual, cashOut ? budgetMonth(doc, cashOut) : null, P(t.amount), 'expense', t.category, t.tag ?? null, line.kind === 'budget' ? 'want' : 'need', t.method, accountOf(doc, t.method), card && cycle ? `${card.method}-${cycle.end}` : null, t.merchant ?? null, t.note, !!t.oneOff, t.eventTag ?? null, itemOfTx.get(t.id) ?? null, !voucher && !t.deletedAt, voucher ? null : line.name, t.onBehalfOf ?? null, !!t.reimbursable, t.reimbursableFrom ?? null, claim ? P(claim.received) : null, claim ? claim.status : null, null, t.cashbackExpected ? P(t.cashbackExpected) : null, t.cashbackReceived ? P(t.cashbackReceived) : null, P(voucher ? t.amount : 0), t.createdAt, t.updatedAt, t.deletedAt ?? null,
      ],
    });
  }
  for (const e of eventsOf(doc)) {
    if (e.status !== 'settled' || !e.settledOn) continue;
    const when = e.settledOn;
    if (e.kind === 'refund') {
      const orig = e.refundOf ? txById.get(e.refundOf) : undefined;
      const card = e.account === 'card' && e.cardMethod ? cardOf(doc, e.cardMethod) : undefined;
      const cycle = card ? cardCycles(card, when).current : null;
      const cash = e.account === 'voucher' ? null : card && cycle ? dueFor(card, cycle.end) : when;
      const month = budgetMonth(doc, when);
      const line = orig ? lineOf(doc, month, orig.category) : null;
      const counts = e.account !== 'voucher' && (!orig || orig.method !== VOUCHER_METHOD);
      rows.push({
        sort: `${when}|${e.updatedAt}`,
        cells: [
          e.id, when, cash, month, cash ? budgetMonth(doc, cash) : null, P(-e.amount), 'refund', orig?.category ?? 'Refund', null, line ? (line.kind === 'budget' ? 'want' : 'need') : null, orig?.method ?? (e.account === 'card' ? e.cardMethod : e.account === 'voucher' ? VOUCHER_METHOD : 'Bank'), eventAccount(e), card && cycle ? `${card.method}-${cycle.end}` : null, null, e.description, false, null, null, counts, counts && line ? line.name : null, null, null, null, null, null, e.refundOf ?? null, null, null, P(0), null, e.updatedAt, null,
        ],
      });
    } else if (e.toSavings) {
      rows.push({
        sort: `${when}|${e.updatedAt}`,
        cells: [e.id, when, when, null, budgetMonth(doc, when), P(e.amount), 'transfer', 'Savings', null, null, 'Bank', 'bank', null, null, e.description, false, null, null, false, null, null, null, null, null, null, null, null, null, P(0), null, e.updatedAt, null],
      });
    } else if (e.cardBill) {
      rows.push({
        sort: `${when}|${e.updatedAt}`,
        cells: [e.id, when, when, null, budgetMonth(doc, when), P(e.amount), 'transfer', 'Card bill', null, null, 'Bank', 'bank', null, `${cardOf(doc, e.cardBill)?.name ?? e.cardBill} bill`, e.description, false, null, null, false, null, null, null, null, null, null, null, null, null, P(0), null, e.updatedAt, null],
      });
    } else if (!isInflow(e)) {
      rows.push({
        sort: `${when}|${e.updatedAt}`,
        cells: [e.id, when, e.account === 'voucher' ? null : when, budgetMonth(doc, when), e.account === 'voucher' ? null : budgetMonth(doc, when), P(e.amount), 'expense', 'Other money out', null, null, e.account === 'card' ? e.cardMethod : e.account === 'voucher' ? VOUCHER_METHOD : 'Bank', eventAccount(e), null, null, e.description, false, null, null, false, null, null, null, null, null, null, null, null, null, P(e.account === 'voucher' ? e.amount : 0), null, e.updatedAt, null],
      });
    }
  }
  return rows.sort((a, b) => a.sort.localeCompare(b.sort)).map((r) => r.cells);
}

const CASH_KIND: Record<string, string> = { refund: 'refund', reimbursement: 'reimbursement', income: 'income', exchange: 'other', cashback: 'other', expense: 'other' };

function cashEventsTab(doc: FinanceDoc, asOf: string): Cell[][] {
  type Row = { sort: string; cells: Cell[] };
  const rows: Row[] = [];
  const s = doc.settings;
  const current = budgetMonth(doc, asOf);
  for (const r of doc.salaries ?? []) {
    if (r.deletedAt) continue;
    rows.push({ sort: r.date, cells: [r.id, r.date, 'salary', P(r.amount), 'Salary', 'bank', 'settled', salaryDate(planFor(s, r.month), r.month), r.date, null, true, true, [`Pays ${addMonths(r.month, 1)}`, r.note].filter(Boolean).join(' · ')] });
  }
  // The salary that ends this budget month, if it hasn't been marked received.
  if (current >= s.startMonth && !(doc.salaries ?? []).some((r) => !r.deletedAt && r.month === current)) {
    const date = salaryDate(planFor(s, current), current);
    rows.push({ sort: date, cells: [`salary-${current}`, date, 'salary', P(planFor(s, current).salary), 'Salary', 'bank', 'expected', date, null, null, true, false, `Planned; pays ${addMonths(current, 1)}`] });
  }
  for (const i of incomesOf(doc)) {
    if (i.cadence === 'monthly') {
      for (let m = i.month; m <= current && (!i.until || m <= i.until); m = addMonths(m, 1)) {
        if (m < s.startMonth) continue;
        rows.push({ sort: `${m}-01`, cells: [`${i.id}:${m}`, `${m}-01`, i.reliability === 'bonus' ? 'bonus' : 'income', P(i.amount), i.name, 'bank', m < current ? 'assumed' : 'expected', `${m}-01`, null, null, true, i.reliability === 'reliable', `Monthly (${i.certainty})`] });
      }
    } else {
      const got = !!i.receivedOn;
      rows.push({ sort: i.receivedOn ?? `${i.month}-01`, cells: [i.id, i.receivedOn ?? `${i.month}-01`, i.reliability === 'bonus' ? 'bonus' : 'income', P(got && i.receivedAmount !== null ? i.receivedAmount : i.amount), i.name, 'bank', got ? 'settled' : 'expected', `${i.month}-01`, i.receivedOn, null, true, got || i.reliability === 'reliable', i.certainty] });
    }
  }
  for (const e of eventsOf(doc)) {
    const kind = e.cardBill ? 'card_bill_payment' : e.toSavings ? 'transfer_out' : CASH_KIND[e.kind] ?? 'other';
    const signed = e.cardBill || !isInflow(e) ? -e.amount : e.amount;
    const label = EVENT_KINDS.find((k) => k.key === e.kind)?.label ?? e.kind;
    const from = e.cardBill || e.toSavings ? 'bank' : isInflow(e) ? e.description : eventAccount(e);
    const to = e.cardBill ? e.cardBill : e.toSavings ? 'savings' : isInflow(e) ? eventAccount(e) : e.description;
    const settled = e.status === 'settled';
    const note = e.toSavings ? e.description : kind === 'other' ? label : null;
    rows.push({ sort: e.settledOn ?? e.date, cells: [e.id, e.date, kind, P(signed), from, to, e.status, null, e.settledOn, e.refundOf ?? e.reimburses ?? null, e.kind === 'income' && !e.cardBill, settled && e.account !== 'voucher' && !e.cardBill, note] });
  }
  for (const v of doc.vouchers ?? []) {
    if (v.deletedAt) continue;
    rows.push({ sort: v.date, cells: [v.id, v.date, v.kind === 'load' ? 'transfer_in' : 'other', P(v.amount), v.note || (v.kind === 'load' ? 'Amazon Pay load' : 'Correction'), 'wallet', 'settled', null, v.date, null, false, false, [v.kind === 'adjust' ? 'Wallet correction' : null, v.expiresOn ? `expires ${v.expiresOn}` : null, v.earmark ? `for ${v.earmark}` : null].filter(Boolean).join(' · ') || null] });
  }
  return rows.sort((a, b) => a.sort.localeCompare(b.sort)).map((r) => r.cells);
}

interface CheckLine {
  date: string;
  actual: Paise;
  calculated: Paise;
  diff: Paise;
  verdict: 'match' | 'explained' | 'unexplained';
  note: string | null;
}

function balanceChecks(doc: FinanceDoc): CheckLine[] {
  return doc.balances
    .filter((b) => !b.deletedAt)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((b) => {
      const r = reconcile(doc, b.date, { savingsPot: 0, cardsOwed: 0 });
      const c = compareBalance(r, b.amount);
      const calculated = r.expected ?? bankAt(doc, b.date);
      const diff = b.amount - calculated;
      return { date: b.date, actual: b.amount, calculated, diff, verdict: c ? c.verdict : Math.abs(diff) <= 50000 ? 'match' : 'unexplained', note: b.note };
    });
}

function accountTab(doc: FinanceDoc, asOf: string, checks: CheckLine[]): Cell[][] {
  const rows: Cell[][] = checks.map((c) => [c.date, 'bank', P(c.actual), P(c.calculated), P(c.diff), 'entered', [c.verdict, c.note].filter(Boolean).join(' · ')]);
  const todays = checks.filter((c) => c.date === asOf).pop();
  const bank = bankAt(doc, asOf);
  rows.push([asOf, 'bank', todays ? P(todays.actual) : null, P(bank), todays ? P(todays.actual - bank) : null, 'calculated', doc.settings.openingBalance === null ? 'Notebook balance (no opening balance set)' : 'What the bank should hold (Bank page)']);
  const moved = movedToSavings(doc, asOf);
  rows.push([asOf, 'savings', null, P(savingsState(doc, asOf).actualTotal), null, 'calculated', `Savings pot: saved before tracking + finished months${moved ? `; ${(moved / 100).toFixed(2)} of it moved to a savings account` : ''}`]);
  rows.push([asOf, 'wallet', null, P(voucherState(doc, asOf).balance), null, 'calculated', `${VOUCHER_METHOD} voucher balance (not cash)`]);
  for (const card of doc.settings.cards) rows.push([asOf, card.method, null, P(-cardStatus(doc, card, asOf).outstanding), null, 'calculated', 'Owed on the card (negative)']);
  return rows;
}

function cardTab(doc: FinanceDoc, cycles: CycleRow[]): Cell[][] {
  return cycles.map((c) => {
    const cap = planFor(doc.settings, budgetMonth(doc, c.end)).combinedCardCap;
    return [c.card.method, c.start, c.end, c.end, c.due, P(c.gross), P(c.credits), P(c.net), P(c.card.limit), P(c.card.limit - c.net), pct(c.net, cap), c.projected === null ? null : P(c.projected), c.bill === null ? null : P(c.bill), P(c.paid), c.paidOn, c.status + (c.dueAssumed ? ' (due day assumed 5th)' : ''), addMonths(budgetMonth(doc, c.due), -1)];
  });
}

function planTab(rows: PlanRow[]): Cell[][] {
  return rows.map((r) => [r.itemId, r.name, r.category, P(r.planned), r.month, null, addMonths(r.month, -1), P(r.paid), r.txs.map((t) => t.date).sort().pop() ?? null, r.txs.map((t) => t.id).join(';') || null, r.status, r.attribution, r.duplicate]);
}

interface Elapsed {
  days: number;
  elapsed: number;
  frac: number;
}
function elapsedIn(doc: FinanceDoc, ym: string, asOf: string): Elapsed {
  const cyc = cycleRange(doc, ym);
  const days = dayDiff(cyc.start, cyc.end) + 1;
  const elapsed = Math.max(0, Math.min(days, dayDiff(cyc.start, asOf) + 1));
  return { days, elapsed, frac: days ? elapsed / days : 1 };
}

function budgetTab(doc: FinanceDoc, asOf: string, months: string[], sums: Map<string, MonthSummary>): Cell[][] {
  const out: Cell[][] = [];
  for (const m of months) {
    const sm = sums.get(m) as MonthSummary;
    const el = sm.final ? { days: 1, elapsed: 1, frac: 1 } : elapsedIn(doc, m, asOf);
    const txs = live(doc).filter((t) => t.method !== VOUCHER_METHOD && budgetMonth(doc, t.date) === m);
    const gross = new Map<string, Paise>();
    const oneOff = new Map<string, Paise>();
    for (const t of txs) {
      gross.set(t.category, (gross.get(t.category) ?? 0) + t.amount);
      if (t.oneOff) oneOff.set(t.category, (oneOff.get(t.category) ?? 0) + t.amount);
    }
    const back = new Map<string, Paise>();
    for (const [c, a] of linkedRefunds(doc, m)) back.set(c, Math.min(a, gross.get(c) ?? 0));
    const committedCats = new Set(sm.committed.map((c) => c.category));
    const budgetCats = new Set(sm.budgets.map((b) => b.category));
    const everydayCats = [...new Set([...gross.keys(), ...back.keys()])].filter((c) => !committedCats.has(c) && !budgetCats.has(c));
    const over = (cats: string[], map: Map<string, Paise>) => sum(cats.map((c) => map.get(c) ?? 0));
    const lines = [
      ...sm.committed.map((c) => ({ name: c.category, kind: 'committed' as const, budget: c.planned, actual: c.logged, cats: [c.category] })),
      ...sm.budgets.map((b) => ({ name: b.category, kind: 'budget' as const, budget: b.planned, actual: b.logged, cats: [b.category] })),
      { name: 'Everyday', kind: 'everyday' as const, budget: sm.everyday.planned, actual: sm.everyday.logged, cats: everydayCats },
    ];
    for (const l of lines) {
      const ones = over(l.cats, oneOff);
      const refunded = over(l.cats, back);
      const usedPct = pct(l.actual, l.budget);
      const elapsedPct = Math.round(el.frac * 1000) / 10;
      const projected = l.kind === 'committed' ? Math.max(l.budget, l.actual) : sm.final ? l.actual : ones + Math.round(Math.max(0, l.actual - ones) / Math.max(el.frac, 1 / el.days));
      const pace =
        l.kind === 'committed'
          ? l.actual >= l.budget ? 'paid' : sm.final ? 'assumed_paid' : 'to_pay'
          : l.actual > l.budget ? 'over' : usedPct !== null && usedPct > elapsedPct + 10 ? 'ahead_of_pace' : sm.final ? 'within' : 'on_track';
      out.push([m, l.name, P(l.budget), P(0), P(l.budget), P(l.actual), P(ones), P(refunded), P(l.budget - l.actual), usedPct, elapsedPct, pace, P(projected), P(l.budget - projected)]);
    }
  }
  return out;
}

function monthTab(doc: FinanceDoc, asOf: string, months: string[], sums: Map<string, MonthSummary>, txRows: Cell[][], checks: CheckLine[]): Cell[][] {
  const s = doc.settings;
  const opening = s.goals.reduce((a, g) => a + g.savedAtStart, 0);
  const events = eventsOf(doc).filter((e) => e.status === 'settled' && !!e.settledOn);
  const cards = new Set(s.cards.map((c) => c.method));
  // Card purchases by accrual and by cash month (straight from the Transactions rows: never added twice).
  const iAcc = COLUMNS.Transactions.indexOf('accrual_month');
  const iCash = COLUMNS.Transactions.indexOf('cash_month');
  const iDir = COLUMNS.Transactions.indexOf('direction');
  const iAccount = COLUMNS.Transactions.indexOf('account_id');
  const iAmt = COLUMNS.Transactions.indexOf('amount_inr');
  const iDel = COLUMNS.Transactions.indexOf('deleted_at');
  const cardPurchases = txRows.filter((r) => r[iDir] === 'expense' && cards.has(String(r[iAccount])) && !r[iDel]);
  const paise = (c: Cell) => Math.round(((c as Money).inr ?? 0) * 100);
  const cardBy = (col: number, m: string) => sum(cardPurchases.filter((r) => r[col] === m).map((r) => paise(r[iAmt])));
  let savingsBefore = opening;
  const out: Cell[][] = [];
  for (const m of months) {
    const sm = sums.get(m) as MonthSummary;
    const cyc = cycleRange(doc, m);
    const close = minDay(cyc.end, asOf);
    const inM = (e: MoneyEvent) => budgetMonth(doc, e.settledOn as string) === m;
    const evs = events.filter(inM);
    const cash = (e: MoneyEvent) => e.account !== 'voucher' && !e.cardBill && !e.toSavings;
    const before = addDays(cyc.start, -1);
    const txs = live(doc).filter((t) => budgetMonth(doc, t.date) === m && t.method !== VOUCHER_METHOD);
    const bankSpend = sum(txs.filter((t) => !cards.has(t.method)).map((t) => t.amount)) + sum(evs.filter((e) => cash(e) && !isInflow(e) && e.account === 'bank').map((e) => e.amount));
    const fixedPlanned = sum(sm.committed.map((c) => c.planned));
    const fixedPaid = sum(sm.committed.map((c) => Math.min(c.planned, c.logged)));
    const eatingOut = sum([...sm.committed.map((c) => ({ category: c.category, amount: c.logged })), ...sm.budgets.map((b) => ({ category: b.category, amount: b.logged })), ...sm.everyday.byCategory].filter((x) => EATING_OUT.test(x.category)).map((x) => x.amount));
    const check = checks.filter((c) => c.date >= cyc.start && c.date <= close).pop();
    const plan = plannedSavings(s, m).savings + reliableIncome(doc, m);
    const reimbursed = sum(evs.filter((e) => cash(e) && e.kind === 'reimbursement').map((e) => e.amount));
    const forOthers = sum(txs.filter((t) => !!t.onBehalfOf).map((t) => t.amount));
    const saved = sm.savings;
    const savedCash = saved + cardBy(iAcc, m) - cardBy(iCash, m);
    const closeDoc = docAsOf(doc, close);
    out.push([
      m,
      asOf,
      sm.final ? 'final' : 'in_progress',
      P(bankAt(doc, before)),
      P(savingsBefore),
      P(voucherState(docAsOf(doc, before), before).balance),
      P(sum((doc.salaries ?? []).filter((r) => !r.deletedAt && r.date >= cyc.start && r.date <= close).map((r) => r.amount))),
      P(receivedBonus(doc, m)),
      P(reliableIncome(doc, m) + sum(evs.filter((e) => cash(e) && ['income', 'exchange', 'cashback'].includes(e.kind)).map((e) => e.amount))),
      P(sum(evs.filter((e) => e.kind === 'refund' && e.account === 'bank').map((e) => e.amount))),
      P(sum(evs.filter((e) => e.kind === 'refund' && e.account === 'card').map((e) => e.amount))),
      P(reimbursed),
      P(sum(evs.filter((e) => e.toSavings).map((e) => e.amount))),
      P(bankSpend),
      P(cardBy(iAcc, m)),
      P(sum(evs.filter((e) => !!e.cardBill).map((e) => e.amount))),
      P(fixedPlanned),
      P(fixedPaid),
      P(sm.stillToPay),
      P(sm.loggedTotal + sm.eventsOut - forOthers),
      P(forOthers),
      P(reimbursed),
      P(sum(sm.committed.map((c) => c.logged)) + sm.everyday.logged),
      P(sum(sm.budgets.map((b) => b.logged))),
      P(eatingOut),
      P(sum(txs.filter((t) => t.oneOff).map((t) => t.amount))),
      P(bankAt(doc, close)),
      check ? P(check.actual) : null,
      check ? P(check.diff) : null,
      P(savingsBefore + saved),
      P(sum(s.cards.map((c) => cardStatus(closeDoc, c, close).outstanding))),
      P(plan),
      P(saved),
      P(savedCash),
      P(saved - plan),
    ]);
    savingsBefore += saved;
  }
  return out;
}

/** One pulse line, as things stood at the end of `day`. */
function pulseRow(full: FinanceDoc, day: string, extraFlags: string[]): Cell[] {
  const doc = docAsOf(full, day);
  const m = budgetMonth(doc, day);
  const cyc = cycleRange(doc, m);
  const { days, elapsed } = elapsedIn(doc, m, day);
  const left = days - elapsed;
  const sm = monthSummary(doc, m, day);
  const committedCats = new Set(sm.committed.map((c) => c.category));
  const disc = sum(sm.budgets.map((b) => b.logged)) + sm.everyday.logged;
  const txs = live(doc).filter((t) => t.method !== VOUCHER_METHOD && !committedCats.has(t.category) && budgetMonth(doc, t.date) === m);
  const oneOffs = sum(txs.filter((t) => t.oneOff).map((t) => t.amount));
  const rateMonth = Math.round(Math.max(0, disc - oneOffs) / Math.max(1, elapsed));
  const from = addDays(day, -6) < cyc.start ? cyc.start : addDays(day, -6);
  const span = dayDiff(from, day) + 1;
  const rate7 = Math.round(sum(txs.filter((t) => !t.oneOff && t.date >= from && t.date <= day).map((t) => t.amount)) / span);
  const projected = disc + rateMonth * left;
  const cycles = cycleRows(doc, day);
  const open = cycles.filter((c) => c.open);
  const billsDue = sum(cycles.filter((c) => !c.open && c.due >= day && c.due <= cyc.end).map((c) => Math.max(0, (c.bill ?? 0) - c.paid))) + sum(open.filter((c) => c.due <= cyc.end).map((c) => c.projected ?? c.net));
  const committed = sm.stillToPay + billsDue;
  const bank = bankAt(doc, day);
  const after = bank - committed;
  const safe = Math.round(Math.max(0, Math.min(sm.leftInBudgets, after)) / (left + 1));
  const flags = [
    ...sm.budgets.filter((b) => b.logged > b.planned).map((b) => `over_budget:${b.category}`),
    ...(sm.everyday.logged > sm.everyday.planned ? ['over_budget:Everyday'] : []),
    ...doc.settings.cards.filter((c) => cardStatus(doc, c, day).level === 'over').map((c) => `card_over_limit:${c.method}`),
    ...(projected > sum(sm.budgets.map((b) => b.planned)) + sm.everyday.planned ? ['pace_over_plan'] : []),
    ...(after < 0 ? ['cash_short_after_committed'] : []),
    ...extraFlags,
  ];
  return [day, elapsed, left, P(disc), P(rate7), P(rateMonth), P(projected), P(committed), P(after), P(safe), P(sum(open.map((c) => c.net))), P(sum(open.map((c) => c.projected ?? c.net))), rateMonth > 0 ? Math.floor(Math.max(0, after) / rateMonth) : null, P(pendingCash(doc).in), flags.join(';') || null];
}

const PENDING_TYPE: Record<string, string> = { refund: 'refund', exchange: 'refund', reimbursement: 'reimbursement', cashback: 'cashback', income: 'task', expense: 'task' };

function pendingTab(doc: FinanceDoc, asOf: string, months: string[], monthRows: Cell[][]): Cell[][] {
  const rows: Cell[][] = [];
  const txById = new Map(live(doc).map((t) => [t.id, t]));
  for (const e of eventsOf(doc)) {
    if (e.status === 'settled') continue;
    const orig = e.refundOf ? txById.get(e.refundOf) : undefined;
    const type = PENDING_TYPE[e.kind] ?? 'task';
    const next = type === 'refund' ? 'Mark it received when it lands' : type === 'reimbursement' ? (e.status === 'filed' ? 'Follow up on the claim' : 'File the claim') : type === 'cashback' ? 'Check the statement' : e.kind === 'expense' ? 'Pay it, then mark it settled' : 'Mark it settled when it arrives';
    const forTx = e.reimburses ? txById.get(e.reimburses) : undefined;
    const fromWhom = forTx ? forTx.reimbursableFrom ?? null : orig ? [orig.category, orig.note].filter(Boolean).join(' · ') : null;
    rows.push([e.id, type, e.description, P(isInflow(e) ? e.amount : -e.amount), fromWhom, null, e.status, e.refundOf ?? e.reimburses ?? null, eventAccount(e), next]);
  }
  for (const t of live(doc)) {
    if (!t.reimbursable) continue;
    const r = reimbursementState(doc, t);
    if (r.left > 0) rows.push([`claim-${t.id}`, 'reimbursement', [t.note || t.merchant || t.category, t.onBehalfOf ? `for ${t.onBehalfOf}` : null].filter(Boolean).join(' · '), P(r.left), t.reimbursableFrom ?? null, null, 'not_claimed', t.id, 'bank', 'File the claim (purchase → 💼 Claim)']);
  }
  for (const t of live(doc)) {
    if (t.cashbackExpected && (t.cashbackReceived ?? 0) < t.cashbackExpected && !(t.cashbackVerified && !t.cashbackReceived)) {
      const card = cardOf(doc, t.method);
      rows.push([`cbx-${t.id}`, 'cashback', [t.note || t.merchant || t.category, 'expected cashback'].join(' · '), P(t.cashbackExpected - (t.cashbackReceived ?? 0)), card?.name ?? t.method, card ? cardCycles(card, t.date).current.end : null, t.cashbackReceived ? 'partly_received' : 'expected', t.id, accountOf(doc, t.method), 'Enter the cashback received on the purchase']);
      continue;
    }
    if (!t.cashbackCheck || t.cashbackVerified) continue;
    const card = cardOf(doc, t.method);
    const close = card ? cardCycles(card, t.date).current.end : null;
    rows.push([`cb-${t.id}`, 'cashback', [t.category, t.note].filter(Boolean).join(' · '), null, card?.name ?? t.method, close, close && close < asOf ? 'statement_closed' : 'waiting_for_statement', t.id, accountOf(doc, t.method), 'Check the statement, then tick cashback verified']);
  }
  for (const l of doc.lists ?? []) {
    if (l.deletedAt || l.kind !== 'task' || l.status !== 'open') continue;
    rows.push([l.id, 'task', l.title, l.amount === null ? null : P(l.amount), null, l.due, 'open', l.transactionId, null, l.note || 'Do it, then tick it off']);
  }
  const iPlan = COLUMNS.Month_Summary.indexOf('plan_saved');
  const iSaved = COLUMNS.Month_Summary.indexOf('actual_saved_accrual');
  const iStatus = COLUMNS.Month_Summary.indexOf('status');
  months.forEach((m, i) => {
    const r = monthRows[i];
    if (r[iStatus] !== 'final') return;
    const gap = Math.round(((r[iPlan] as Money).inr - (r[iSaved] as Money).inr) * 100);
    if (gap > 0) rows.push([`save-${m}`, 'owed_to_savings', `${m} saved less than the plan`, P(gap), 'Salary', null, 'open', null, 'savings', 'Top up savings, or accept the gap']);
  });
  return rows;
}

function goalsTab(doc: FinanceDoc, asOf: string): Cell[][] {
  const st = savingsState(doc, asOf);
  const before = allocate(doc.settings.goals, st.actualTotal);
  const after = allocate(doc.settings.goals, st.actualTotal + st.currentProjected);
  return st.goals.map((g, i) => {
    const prev = st.goals[i - 1];
    const firstOpen = st.goals.find((x) => !x.done);
    const trigger = g.done ? 'Funded' : firstOpen === g ? (g.eta ? `Filling now; expected full by ${g.eta}` : 'Filling now; beyond 10 years') : `Starts when ${prev?.goal.name ?? 'the goal before'} is full${g.eta ? `; expected full by ${g.eta}` : ''}`;
    return [g.goal.name, P(g.goal.target), P(g.saved), P(after[i].saved - before[i].saved), i + 1, g.goal.savedAtStart > 0 ? 'Saved before tracking + monthly savings' : 'Monthly savings', P(g.remaining), trigger];
  });
}

// ---------- the whole export ----------

export interface ExportOptions {
  asOf: string;
  includeDeleted?: boolean;
  /** Column signature of the last export (null: none yet). */
  lastColumns?: string[] | null;
  /** Export time, ISO with offset. */
  exportedAt: string;
  timezone: string;
}

export interface AnalysisExport {
  tables: Table[];
  duplicateFlags: number;
  balanceCheckPass: boolean;
}

export function analysisExport(full: FinanceDoc, o: ExportOptions): AnalysisExport {
  const doc = docAsOf(full, o.asOf);
  const asOf = o.asOf;
  const months = trackedMonths(doc, asOf);
  const sums = new Map(months.map((m) => [m, monthSummary(doc, m, asOf)]));
  const plan = planRows(doc, asOf);
  const duplicateFlags = plan.rows.filter((r) => r.duplicate).length;
  const checks = balanceChecks(doc);
  const latest = checks[checks.length - 1];
  const balanceCheckPass = !!latest && latest.verdict !== 'unexplained';
  const cycles = cycleRows(doc, asOf);

  const txRows = transactionsTab(doc, !!o.includeDeleted, plan.itemOfTx);
  const monthRows = monthTab(doc, asOf, months, sums, txRows, checks);
  const current = budgetMonth(doc, asOf);
  const pulseDays: string[] = [];
  if (current >= doc.settings.startMonth) for (let d = cycleRange(doc, current).start; d <= asOf; d = addDays(d, 1)) pulseDays.push(d);
  const lastFlags = [...(duplicateFlags ? [`duplicate_planned_items:${duplicateFlags}`] : []), ...(latest ? (latest.verdict === 'unexplained' ? ['bank_check_unexplained'] : []) : ['no_bank_check_yet'])];
  const pulse = pulseDays.map((d) => pulseRow(full, d, d === asOf ? lastFlags : []));

  const body: Record<Exclude<TabName, 'Export_Meta'>, Cell[][]> = {
    Transactions: txRows,
    Cash_Events: cashEventsTab(doc, asOf),
    Account_Balances: accountTab(doc, asOf, checks),
    Card_Cycles: cardTab(doc, cycles),
    Fixed_And_Periodic_Plan: planTab(plan.rows),
    Budget_vs_Actual: budgetTab(doc, asOf, months, sums),
    Month_Summary: monthRows,
    Mid_Month_Pulse: pulse,
    Pending_Items: pendingTab(doc, asOf, months, monthRows),
    Goals_Waterfall: goalsTab(doc, asOf),
  };
  const counts = (Object.keys(body) as (keyof typeof body)[]).map((k) => `${k}=${body[k].length}`).concat('Export_Meta=1').join('; ');
  const sig = columnSignature();
  const added = o.lastColumns ? sig.filter((c) => !o.lastColumns?.includes(c)) : null;
  const meta: Cell[][] = [[o.exportedAt, asOf, 'INR (rupees, 2 decimals)', o.timezone, counts, balanceCheckPass, duplicateFlags, added === null ? 'first export' : added.join('; ') || 'none']];
  const tables: Table[] = TAB_ORDER.map((name) => ({ name, columns: COLUMNS[name], rows: name === 'Export_Meta' ? meta : body[name] }));
  return { tables, duplicateFlags, balanceCheckPass };
}
