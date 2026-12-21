/**
 * Purchase details: reimbursements linked to a purchase, money moved to
 * savings, and suggestions for the detail fields. Pure; money in paise.
 */
import { eventsOf } from './extras';
import type { FinanceDoc, MoneyEvent, Paise, Transaction } from './model';

/** Reimbursements recorded for a purchase (claimed, filed or received). */
export const reimbursementsOf = (doc: FinanceDoc, txId: string): MoneyEvent[] => eventsOf(doc).filter((e) => e.kind === 'reimbursement' && e.reimburses === txId);

export type ReimbursementStatus = 'not_claimed' | 'claimed' | 'partly_received' | 'received';
export interface ReimbursementState {
  received: Paise;
  /** Claimed (pending or filed), not received yet. */
  claimed: Paise;
  /** Still to claim: paid minus received and claimed. */
  left: Paise;
  status: ReimbursementStatus;
}

export function reimbursementState(doc: FinanceDoc, tx: Transaction): ReimbursementState {
  const rs = reimbursementsOf(doc, tx.id);
  const received = rs.filter((e) => e.status === 'settled').reduce((a, e) => a + e.amount, 0);
  const claimed = rs.filter((e) => e.status !== 'settled').reduce((a, e) => a + e.amount, 0);
  const status: ReimbursementStatus = received >= tx.amount ? 'received' : received > 0 ? 'partly_received' : claimed > 0 ? 'claimed' : 'not_claimed';
  return { received, claimed, left: Math.max(0, tx.amount - received - claimed), status };
}

/** Money moved from the bank to savings, settled on or before `until` (all if omitted). */
export const savingsTransfers = (doc: FinanceDoc, until?: string): MoneyEvent[] => eventsOf(doc).filter((e) => e.toSavings && e.status === 'settled' && !!e.settledOn && (!until || e.settledOn <= until));
export const movedToSavings = (doc: FinanceDoc, until?: string): Paise => savingsTransfers(doc, until).reduce((a, e) => a + e.amount, 0);

/** Values used before for a detail field, most used first (for suggestions). */
export function usedValues(doc: FinanceDoc, key: 'merchant' | 'tag' | 'eventTag' | 'onBehalfOf' | 'reimbursableFrom', limit = 30): string[] {
  const count = new Map<string, { n: number; last: string }>();
  for (const t of doc.transactions) {
    const v = t.deletedAt ? null : t[key]?.trim();
    if (!v) continue;
    const c = count.get(v) ?? { n: 0, last: '' };
    count.set(v, { n: c.n + 1, last: t.date > c.last ? t.date : c.last });
  }
  return [...count].sort((a, b) => b[1].n - a[1].n || b[1].last.localeCompare(a[1].last)).slice(0, limit).map(([v]) => v);
}
