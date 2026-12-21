/**
 * The bank balance on the Finance home, kept as simple as a notebook: it
 * starts at ₹0, money you add as coming in adds, and every payment from the
 * bank (UPI, debit…) subtracts. Card spends don't touch it until you pay
 * the card bill, which subtracts once. Amazon Pay is voucher money, never
 * cash. Nothing is planned, assumed or carried over.
 */
import { EVENT_KINDS, VOUCHER_METHOD, type FinanceDoc, type Paise } from './model';

export interface BalanceEntry {
  id: string;
  date: string;
  /** Positive: money in. Negative: money out. */
  amount: Paise;
  label: string;
  note: string | null;
  source: 'salary' | 'event' | 'transaction';
  /** A card bill paid from the bank (that card's method). */
  cardBill?: string;
  /** Money moved to savings. */
  toSavings?: boolean;
  /** Money back to (or charged on) a card, not the bank: that card's method. */
  card?: string;
  /** Sorts entries on the same day: newest last. */
  stamp: string;
}

export const MONEY_IN_KINDS = [
  { key: 'salary', label: 'Salary' },
  { key: 'refund', label: 'Refund' },
  { key: 'income', label: 'Other money in' },
] as const;
export type MoneyInKind = (typeof MONEY_IN_KINDS)[number]['key'];

const inflow = (kind: string) => !!EVENT_KINDS.find((k) => k.key === kind)?.inflow;

/** Every entry that moves the balance, oldest first. */
export function balanceEntries(doc: FinanceDoc, today: string): BalanceEntry[] {
  const out: BalanceEntry[] = [];
  for (const r of doc.salaries ?? []) {
    if (!r.deletedAt && r.date <= today) out.push({ id: r.id, date: r.date, amount: r.amount, label: 'Salary', note: r.note, source: 'salary', stamp: r.updatedAt });
  }
  for (const e of doc.events ?? []) {
    if (e.deletedAt || e.status !== 'settled' || e.account !== 'bank' || !e.settledOn || e.settledOn > today) continue;
    out.push({ id: e.id, date: e.settledOn, amount: inflow(e.kind) ? e.amount : -e.amount, label: e.description, note: null, source: 'event', stamp: e.updatedAt, cardBill: e.cardBill ?? undefined, toSavings: e.toSavings || undefined });
  }
  const cards = new Set(doc.settings.cards.map((c) => c.method));
  for (const t of doc.transactions) {
    if (t.deletedAt || t.method === VOUCHER_METHOD || cards.has(t.method) || t.date > today) continue;
    out.push({ id: t.id, date: t.date, amount: -t.amount, label: t.category, note: t.note, source: 'transaction', stamp: t.createdAt });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.stamp.localeCompare(b.stamp));
}

/**
 * Settled refunds and one-offs that land on a card rather than the bank.
 * Positive: money back (the card owes less). They never touch the bank.
 */
export function cardEventEntries(doc: FinanceDoc, today: string): BalanceEntry[] {
  const out: BalanceEntry[] = [];
  for (const e of doc.events ?? []) {
    if (e.deletedAt || e.status !== 'settled' || e.account !== 'card' || !e.cardMethod || !e.settledOn || e.settledOn > today) continue;
    out.push({ id: e.id, date: e.settledOn, amount: inflow(e.kind) ? e.amount : -e.amount, label: e.description, note: null, source: 'event', stamp: e.updatedAt, card: e.cardMethod });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.stamp.localeCompare(b.stamp));
}

/** One account's balance just before and just after an entry. */
export interface RunningLine {
  /** "Bank", or the card's short name (its method, e.g. "HDFC"). */
  account: string;
  kind: 'bank' | 'card';
  before: Paise;
  after: Paise;
}

/**
 * The running balance after every entry, like a passbook: the bank balance
 * before and after each money in and bank payment, and for each card what's
 * owed before and after each spend and bill payment. A card bill paid from
 * the bank moves both. Amazon Pay (voucher money) and future-dated entries
 * have none.
 */
export function runningBalances(doc: FinanceDoc, today: string): Map<string, RunningLine[]> {
  const out = new Map<string, RunningLine[]>();
  const push = (id: string, line: RunningLine) => out.set(id, [...(out.get(id) ?? []), line]);
  const entries = balanceEntries(doc, today);
  const onCards = cardEventEntries(doc, today);
  let bank = 0;
  for (const e of entries) {
    push(e.id, { account: 'Bank', kind: 'bank', before: bank, after: bank + e.amount });
    bank += e.amount;
  }
  for (const c of doc.settings.cards) {
    const moves = [
      ...doc.transactions.filter((t) => !t.deletedAt && t.method === c.method && t.date <= today).map((t) => ({ id: t.id, date: t.date, stamp: t.createdAt, amount: t.amount })),
      ...entries.filter((e) => e.cardBill === c.method).map((e) => ({ id: e.id, date: e.date, stamp: e.stamp, amount: e.amount })),
      // A refund to the card lowers what it owes.
      ...onCards.filter((e) => e.card === c.method).map((e) => ({ id: e.id, date: e.date, stamp: e.stamp, amount: -e.amount })),
    ].sort((a, b) => a.date.localeCompare(b.date) || a.stamp.localeCompare(b.stamp));
    let owed = 0;
    for (const m of moves) {
      push(m.id, { account: c.method, kind: 'card', before: owed, after: owed + m.amount });
      owed += m.amount;
    }
  }
  return out;
}

export interface CardOwed {
  method: string;
  name: string;
  /** Card spends logged minus card bills paid: what's still to pay from the bank. */
  owed: Paise;
}

export function simpleBalance(doc: FinanceDoc, today: string): { balance: Paise; moneyIn: Paise; moneyOut: Paise; cards: CardOwed[]; onCards: Paise } {
  const entries = balanceEntries(doc, today);
  const onCards = cardEventEntries(doc, today);
  const moneyIn = entries.filter((e) => e.amount > 0).reduce((a, e) => a + e.amount, 0);
  const moneyOut = entries.filter((e) => e.amount < 0).reduce((a, e) => a - e.amount, 0);
  const cards = doc.settings.cards.map((c) => {
    const spent = doc.transactions.filter((t) => !t.deletedAt && t.method === c.method && t.date <= today).reduce((a, t) => a + t.amount, 0);
    const paid = entries.filter((e) => e.cardBill === c.method).reduce((a, e) => a - e.amount, 0);
    const back = onCards.filter((e) => e.card === c.method).reduce((a, e) => a + e.amount, 0);
    return { method: c.method, name: c.name, owed: Math.max(0, spent - paid - back) };
  });
  return { balance: moneyIn - moneyOut, moneyIn, moneyOut, cards, onCards: cards.reduce((a, c) => a + c.owed, 0) };
}

/** Finance with every record removed and every amount back to zero; your plan (salary, budgets, cards, goals) stays. */
export function clearedDoc(doc: FinanceDoc): FinanceDoc {
  return {
    ...doc,
    settings: { ...doc.settings, openingBalance: 0, goals: doc.settings.goals.map((g) => ({ ...g, savedAtStart: 0 })) },
    transactions: [],
    balances: [],
    vouchers: [],
    events: [],
    incomes: [],
    lists: [],
    salaries: [],
  };
}
