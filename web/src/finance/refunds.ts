/**
 * Refunds of things you bought: a train ticket cancelled, a movie refunded,
 * an order returned. A refund is a settled (or pending) money-in event
 * linked to the purchase. Once received it goes back where the money came
 * from (the card lowers what's owed; the bank goes up) and takes the spend
 * back out of the purchase's category, as if it was never spent.
 */
import { eventsOf } from './extras';
import { budgetMonth, VOUCHER_METHOD, type FinanceDoc, type MoneyEvent, type Paise, type Transaction } from './model';

/** Refunds recorded against a purchase (received or still pending). */
export const refundsOf = (doc: FinanceDoc, txId: string): MoneyEvent[] => eventsOf(doc).filter((e) => e.kind === 'refund' && e.refundOf === txId);

export interface RefundState {
  received: Paise;
  pending: Paise;
  /** What could still come back: paid minus received and pending. */
  left: Paise;
  /** Everything paid has come back. */
  full: boolean;
}

export function refundState(doc: FinanceDoc, tx: Transaction): RefundState {
  const rs = refundsOf(doc, tx.id);
  const received = rs.filter((e) => e.status === 'settled').reduce((a, e) => a + e.amount, 0);
  const pending = rs.filter((e) => e.status !== 'settled').reduce((a, e) => a + e.amount, 0);
  return { received, pending, left: Math.max(0, tx.amount - received - pending), full: received >= tx.amount };
}

/** Where a refund normally lands: back on the card it was paid with, Amazon Pay for voucher spends, else the bank. */
export function refundLanding(doc: FinanceDoc, tx: Transaction): Pick<MoneyEvent, 'account' | 'cardMethod'> {
  if (tx.method === VOUCHER_METHOD) return { account: 'voucher', cardMethod: null };
  if (doc.settings.cards.some((c) => c.method === tx.method)) return { account: 'card', cardMethod: tx.method };
  return { account: 'bank', cardMethod: null };
}

/**
 * Received cash refunds of cash purchases, by the purchase's category, for
 * a budget month (the month the refund arrived). Voucher money on either
 * side isn't cash, so it stays out of this.
 */
export function linkedRefunds(doc: FinanceDoc, ym: string): Map<string, Paise> {
  const txs = new Map(doc.transactions.filter((t) => !t.deletedAt).map((t) => [t.id, t]));
  const out = new Map<string, Paise>();
  for (const e of eventsOf(doc)) {
    if (e.kind !== 'refund' || !e.refundOf || e.status !== 'settled' || !e.settledOn || e.account === 'voucher') continue;
    const tx = txs.get(e.refundOf);
    if (!tx || tx.method === VOUCHER_METHOD || budgetMonth(doc, e.settledOn) !== ym) continue;
    out.set(tx.category, (out.get(tx.category) ?? 0) + e.amount);
  }
  return out;
}

/** A purchase as picked in the refund sheet: newest first, the last few months. */
export function refundablePurchases(doc: FinanceDoc, today: string, days = 120): Transaction[] {
  const from = new Date(`${today}T00:00:00Z`);
  from.setUTCDate(from.getUTCDate() - days);
  const since = from.toISOString().slice(0, 10);
  return doc.transactions
    .filter((t) => !t.deletedAt && t.date >= since && t.date <= today && !refundState(doc, t).full)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}
