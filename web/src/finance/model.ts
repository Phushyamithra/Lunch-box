/**
 * Finance data model. Pure.
 *
 * Money is whole paise (integers), never floating rupees. Every record has
 * an id and `updatedAt`, and deletes are soft (`deletedAt`), so devices can
 * merge and anything can be undone.
 */

export const FINANCE_SCHEMA = 'tracker.finance';
export const FINANCE_VERSION = 1;

export type Paise = number;
export const rupees = (r: number): Paise => Math.round(r * 100);
export const toRupees = (p: Paise): number => p / 100;

/** ₹1,00,000 · ₹2,450.50 (Indian grouping; paise only when present). */
export function formatINR(p: Paise, opts: { sign?: boolean } = {}): string {
  const neg = p < 0;
  const abs = Math.abs(p);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const s = whole.toString();
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  const grouped = rest ? `${rest},${last3}` : last3;
  const body = `₹${grouped}${frac ? `.${String(frac).padStart(2, '0')}` : ''}`;
  return neg ? `−${body}` : opts.sign && p > 0 ? `+${body}` : body;
}

/** "1,50,000.5" / "₹ 2450" → paise; null when not a valid amount. */
export function parseINR(input: string): Paise | null {
  const s = input.replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return rupees(Number(s));
}

export const CATEGORIES = ['Rent', 'Groceries', 'Fuel', 'Pet', 'Dinner', 'Protein', 'Wants', 'Unplanned', 'Travel', 'Health', 'Bills', 'Gym', 'Other'] as const;
export const METHODS = ['UPI', 'Debit', 'HDFC', 'ICICI', 'Amazon Pay'] as const;
export type Method = string;

export interface Stamped {
  id: string;
  /** ISO timestamp; the newest wins when two devices edited the same record. */
  updatedAt: string;
  deletedAt?: string | null;
}

export interface Transaction extends Stamped {
  /** YYYY-MM-DD */
  date: string;
  amount: Paise;
  category: string;
  method: Method;
  note: string | null;
  createdAt: string;
  /** A planned one-off (e.g. a big card purchase for cashback): spending still counts, but card limit warnings ignore it. */
  oneOff?: boolean;
  /** Remind me to check the cashback on the next statement. */
  cashbackCheck?: boolean;
  /** Cashback checked (the reminder is done). */
  cashbackVerified?: boolean;
  /** Shop or service (e.g. "DMart", "Swiggy"). */
  merchant?: string | null;
  /** A finer label inside the category (e.g. "vegetables"). */
  tag?: string | null;
  /** A trip or occasion it belongs to (e.g. "Goa trip"). */
  eventTag?: string | null;
  /** Paid for someone else (their name): not your own spending in the analysis export. */
  onBehalfOf?: string | null;
  /** Someone (office, friend) will pay it back; reimbursements link back with `reimburses`. */
  reimbursable?: boolean;
  /** Who pays it back. */
  reimbursableFrom?: string | null;
  /** Cashback you expect on this purchase, and what actually came. */
  cashbackExpected?: Paise | null;
  cashbackReceived?: Paise | null;
}

/** The optional details on a purchase (all can be empty). */
export const DETAIL_KEYS = ['merchant', 'tag', 'eventTag', 'onBehalfOf', 'reimbursable', 'reimbursableFrom', 'cashbackExpected', 'cashbackReceived'] as const;
export type TransactionDetails = Pick<Transaction, (typeof DETAIL_KEYS)[number]>;

export interface Card {
  id: string;
  name: string;
  /** The payment method that means "this card". */
  method: Method;
  limit: Paise;
  purpose: string;
  /** Day of month the statement closes (1–28; null until you set it). */
  statementDay: number | null;
  /** Day of month the bill is due. */
  dueDay: number | null;
}

export interface FixedExpense {
  id: string;
  name: string;
  amount: Paise;
  category: string;
  /** Last month it's paid (YYYY-MM), or null for ongoing. */
  endsOn: string | null;
}

export interface PeriodicExpense {
  id: string;
  name: string;
  amount: Paise;
  category: string;
  /** Months it falls in (1–12). */
  months: number[];
}

export interface VariableBudget {
  category: string;
  amount: Paise;
  /** Unspent amount goes to savings at month end. */
  rollover: boolean;
}

export interface SavingsGoal {
  id: string;
  name: string;
  /** Amount this step adds (a top-up is only the extra, not the full fund). */
  target: Paise;
  /** Already saved toward it when tracking started. */
  savedAtStart: Paise;
  note: string | null;
}

export interface FinanceSettings {
  updatedAt: string;
  salary: Paise;
  /**
   * When it's credited: 'last' day of the month, 'lastWorking' (last
   * Mon–Fri), or a day number. That salary pays next month's bills, so a
   * budget month runs from one salary to the day before the next.
   */
  salaryDay: 'last' | 'lastWorking' | number;
  fixed: FixedExpense[];
  periodic: PeriodicExpense[];
  budgets: VariableBudget[];
  cards: Card[];
  combinedCardCap: Paise;
  /** Waterfall order: earlier goals fill first. */
  goals: SavingsGoal[];
  categories: string[];
  methods: Method[];
  /** First month tracked (YYYY-MM). */
  startMonth: string;
  /** Bank balance when tracking started (null until set). */
  openingBalance: Paise | null;
  /**
   * Earlier plan values, so a change never rewrites past months: each entry
   * holds the values that applied up to and including `until` (YYYY-MM).
   * Oldest first.
   */
  planHistory?: { until: string; values: PlanValues }[];
  /**
   * Card-free mode: from this month, everyday spending is paid the same
   * month (UPI/debit) instead of on cards paid next month. The switch month
   * pays twice once (last month's card bill + this month's spending).
   */
  cardFree?: { from: string; weeklyCap: Paise } | null;
}

/** Income besides salary. Bonus-only income never enters projections until received. */
export interface IncomeSource extends Stamped {
  name: string;
  amount: Paise;
  cadence: 'monthly' | 'once';
  /** Monthly: first month; once: the month it's expected (YYYY-MM). */
  month: string;
  /** Monthly only: last month (YYYY-MM) or null. */
  until: string | null;
  reliability: 'reliable' | 'bonus';
  /** Is the amount confirmed or an estimate? */
  certainty: 'confirmed' | 'estimated';
  /** Bonus (or one-time) income: the day it actually arrived. */
  receivedOn: string | null;
  /** Actual amount received, if different. */
  receivedAmount: Paise | null;
}

/** Open checklist items and "buy later" wants. */
export interface ListItem extends Stamped {
  kind: 'task' | 'want';
  title: string;
  status: 'open' | 'done';
  due: string | null;
  amount: Paise | null;
  category: string | null;
  note: string | null;
  createdAt: string;
  /** Set when converted into an expense. */
  transactionId: string | null;
}

/** The parts of the settings that decide a month's numbers. */
export const PLAN_KEYS = ['salary', 'salaryDay', 'fixed', 'periodic', 'budgets', 'combinedCardCap'] as const;
export type PlanValues = Pick<FinanceSettings, (typeof PLAN_KEYS)[number]>;
export const planValues = (s: FinanceSettings): PlanValues => Object.fromEntries(PLAN_KEYS.map((k) => [k, s[k]])) as unknown as PlanValues;

/** Settings as they applied in month `ym` (later changes don't reach back). */
export function planFor(s: FinanceSettings, ym: string): FinanceSettings {
  const h = s.planHistory?.find((e) => ym <= e.until);
  return h ? { ...s, ...h.values } : s;
}

/**
 * New settings whose plan values change from month `from` on; the values in
 * force before it are kept for the months before. Same-month repeats just
 * replace (nothing to keep).
 */
export function withPlanFrom(old: FinanceSettings, next: FinanceSettings, from: string): FinanceSettings {
  const changed = JSON.stringify(planValues(old)) !== JSON.stringify(planValues(next));
  const until = (() => {
    const [y, m] = from.split('-').map(Number);
    const t = y * 12 + (m - 1) - 1;
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
  })();
  if (!changed || until < old.startMonth) return { ...next, planHistory: (old.planHistory ?? []).filter((e) => e.until < from) };
  const kept = (old.planHistory ?? []).filter((e) => e.until < until);
  return { ...next, planHistory: [...kept, { until, values: planValues(old) }] };
}

/** The month after / before `ym` (YYYY-MM). */
const shiftMonth = (ym: string, by: number): string => {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + by;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

/**
 * Change one fixed or periodic cost's amount for the months from `from` to
 * `to` (inclusive; null = from then on), leaving every other month's plan as
 * it was. Works on any month, past ones included: the plan history is cut at
 * the edges of the range and joined back where values match again.
 */
export function withCostAmount(s: FinanceSettings, kind: 'fixed' | 'periodic', id: string, amount: Paise, from: string, to: string | null): FinanceSettings {
  // The plan as runs of months: [start, until] → values (start '' = always before; until null = from then on).
  type Run = { start: string; until: string | null; values: PlanValues };
  let start = '';
  const runs: Run[] = [];
  for (const h of s.planHistory ?? []) {
    runs.push({ start, until: h.until, values: h.values });
    start = shiftMonth(h.until, 1);
  }
  runs.push({ start, until: null, values: planValues(s) });
  // Cut runs so the range's edges fall on run boundaries.
  const cut = (at: string) => {
    const i = runs.findIndex((r) => r.start < at && (r.until === null || at <= r.until));
    if (i < 0) return;
    const r = runs[i];
    runs.splice(i, 1, { ...r, until: shiftMonth(at, -1) }, { ...r, start: at });
  };
  cut(from);
  if (to) cut(shiftMonth(to, 1));
  const inRange = (r: Run) => r.start >= from && (to === null || (r.until !== null && r.until <= to));
  const edited = runs.map((r) => {
    if (!inRange(r)) return r;
    const v = r.values;
    const values: PlanValues =
      kind === 'fixed'
        ? { ...v, fixed: v.fixed.map((f) => (f.id === id ? { ...f, amount } : f)) }
        : { ...v, periodic: v.periodic.map((p) => (p.id === id ? { ...p, amount } : p)) };
    return { ...r, values };
  });
  // Join neighbours that ended up the same.
  const merged: Run[] = [];
  for (const r of edited) {
    const last = merged[merged.length - 1];
    if (last && JSON.stringify(last.values) === JSON.stringify(r.values)) merged[merged.length - 1] = { ...last, until: r.until };
    else merged.push(r);
  }
  const current = merged[merged.length - 1].values;
  return { ...s, ...current, planHistory: merged.slice(0, -1).map((r) => ({ until: r.until as string, values: r.values })) };
}

export interface BalanceCheck extends Stamped {
  date: string;
  amount: Paise;
  note: string | null;
  /** When it was entered: anything logged for that day after this is on top of it. */
  recordedAt?: string;
}

/** Payments with this method come out of the Amazon Pay voucher balance: not cash. */
export const VOUCHER_METHOD = 'Amazon Pay';

/** Money put on the Amazon Pay balance (gift card, cashback) or a correction. Spending is a transaction paid with Amazon Pay. */
export interface VoucherEntry extends Stamped {
  date: string;
  kind: 'load' | 'adjust';
  /** Loads are positive; an adjustment can be negative. */
  amount: Paise;
  /** Loads only: the last day it can be used. */
  expiresOn: string | null;
  note: string | null;
  /** What it's set aside for (e.g. "pet food"). */
  earmark?: string | null;
}

export type EventKind = 'refund' | 'reimbursement' | 'exchange' | 'cashback' | 'income' | 'expense';
export const EVENT_KINDS: { key: EventKind; label: string; inflow: boolean }[] = [
  { key: 'refund', label: 'Refund', inflow: true },
  { key: 'reimbursement', label: 'Reimbursement claim', inflow: true },
  { key: 'exchange', label: 'Exchange amount', inflow: true },
  { key: 'cashback', label: 'Cashback', inflow: true },
  { key: 'income', label: 'Other money in', inflow: true },
  { key: 'expense', label: 'Other money out', inflow: false },
];

/** A one-off: counted in actual figures only once settled; pending ones are shown, labelled, never added. */
export interface MoneyEvent extends Stamped {
  date: string;
  kind: EventKind;
  amount: Paise;
  description: string;
  /** 'filed' (claims): submitted, still not money. Only 'settled' (received) counts. */
  status: 'pending' | 'filed' | 'settled';
  settledOn: string | null;
  /** Where the money lands (or leaves from). Voucher credit is never cash. */
  account: 'bank' | 'card' | 'voucher';
  /** account = 'card': which card's method. */
  cardMethod: string | null;
  /** Paying a card bill from the bank: that card's method. It settles card spending already counted, so it's never spending itself. */
  cardBill?: string | null;
  /** A refund of a logged purchase: that transaction's id. It takes the spend back out of the purchase's category. */
  refundOf?: string | null;
  /** A reimbursement (kind 'reimbursement') for a logged purchase: that transaction's id. */
  reimburses?: string | null;
  /** Money moved from the bank to savings (kind 'expense'): it leaves the bank but is saving, never spending. */
  toSavings?: boolean;
}

/** A salary that actually arrived (overrides the planned amount and date for that month). */
export interface SalaryReceipt extends Stamped {
  /** The month it's credited in (YYYY-MM); it pays the month after. */
  month: string;
  date: string;
  amount: Paise;
  note: string | null;
}

export interface FinanceDoc {
  schema: typeof FINANCE_SCHEMA;
  version: number;
  settings: FinanceSettings;
  transactions: Transaction[];
  balances: BalanceCheck[];
  vouchers: VoucherEntry[];
  events: MoneyEvent[];
  incomes: IncomeSource[];
  lists: ListItem[];
  salaries: SalaryReceipt[];
}

const id = () => crypto.randomUUID();

// ---------- months and salary cycles ----------

export const addMonths = (ym: string, n: number): string => {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
export const monthOf = (day: string) => day.slice(0, 7);
const lastDay = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0));
};
const shiftDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export function salaryDate(s: Pick<FinanceSettings, 'salaryDay'>, ym: string): string {
  const end = lastDay(ym);
  if (s.salaryDay === 'last') return end.toISOString().slice(0, 10);
  if (s.salaryDay === 'lastWorking') {
    // Saturday → Friday, Sunday → Friday. Bank holidays aren't known; record the real date when it lands.
    const back = end.getUTCDay() === 6 ? 1 : end.getUTCDay() === 0 ? 2 : 0;
    return shiftDay(end.toISOString().slice(0, 10), -back);
  }
  return `${ym}-${String(Math.min(s.salaryDay, end.getUTCDate())).padStart(2, '0')}`;
}

/** The recorded salary credited in month `ym`, if you've marked it received. */
export const salaryReceipt = (doc: FinanceDoc, ym: string) => (doc.salaries ?? []).find((r) => !r.deletedAt && r.month === ym) ?? null;

/** First day of budget month `ym`: the day the salary that pays it was credited (actual if recorded, else planned). */
export function cycleStart(doc: FinanceDoc, ym: string): string {
  const prev = addMonths(ym, -1);
  const r = salaryReceipt(doc, prev);
  return r ? r.date : salaryDate(planFor(doc.settings, prev), prev);
}

/** Budget month `ym` as dates: salary day to the day before the next salary. */
export const cycleRange = (doc: FinanceDoc, ym: string) => ({ start: cycleStart(doc, ym), end: shiftDay(cycleStart(doc, addMonths(ym, 1)), -1) });

/** The budget month a date belongs to: from salary day on, it's next month's money (30 Oct → November). */
export function budgetMonth(doc: FinanceDoc, date: string): string {
  const next = addMonths(monthOf(date), 1);
  return date >= cycleStart(doc, next) ? next : monthOf(date);
}

/** Starting values from your brief. Card dates, balances and savings so far are asked for, never guessed. */
export function defaultSettings(today: string, now = new Date().toISOString()): FinanceSettings {
  return {
    updatedAt: now,
    salary: rupees(62000),
    salaryDay: 'last',
    fixed: [
      { id: 'rent', name: 'Rent', amount: rupees(20000), category: 'Rent', endsOn: null },
      { id: 'gold', name: 'Gold scheme', amount: rupees(10000), category: 'Bills', endsOn: '2027-08' },
      { id: 'sip', name: 'SIP', amount: rupees(3000), category: 'Bills', endsOn: null },
      { id: 'dinner', name: 'Dinner', amount: rupees(3500), category: 'Dinner', endsOn: null },
      { id: 'protein', name: 'Protein', amount: rupees(2500), category: 'Protein', endsOn: null },
    ],
    periodic: [
      { id: 'insurance', name: 'Insurance', amount: rupees(3170), category: 'Health', months: [1, 4, 7, 10] },
      { id: 'gym', name: 'Gym', amount: rupees(17750), category: 'Gym', months: [12] },
    ],
    budgets: [
      { category: 'Wants', amount: rupees(1000), rollover: true },
      { category: 'Unplanned', amount: rupees(1000), rollover: true },
    ],
    cards: [
      { id: 'hdfc', name: 'HDFC RuPay / UPI', method: 'HDFC', limit: rupees(6000), purpose: 'Groceries and chai', statementDay: null, dueDay: null },
      { id: 'icici', name: 'ICICI Amazon', method: 'ICICI', limit: rupees(4000), purpose: 'Petrol, pet food and essentials', statementDay: null, dueDay: null },
    ],
    combinedCardCap: rupees(10000),
    goals: [
      { id: 'starter', name: 'Starter emergency fund', target: rupees(30000), savedAtStart: 0, note: null },
      { id: 'switch', name: 'Switch fund', target: rupees(100000), savedAtStart: 0, note: null },
      { id: 'lasik', name: 'LASIK', target: rupees(210000), savedAtStart: 0, note: null },
      { id: 'ef_topup', name: 'Emergency fund top-up', target: rupees(70000), savedAtStart: 0, note: 'Brings the emergency fund from ₹30,000 to ₹1,00,000; not another full ₹1,00,000.' },
      { id: 'bike', name: 'Bike down payment', target: rupees(224000), savedAtStart: 0, note: null },
    ],
    categories: [...CATEGORIES],
    methods: [...METHODS],
    startMonth: today.slice(0, 7),
    openingBalance: null,
  };
}

export function emptyDoc(today: string, now?: string): FinanceDoc {
  return { schema: FINANCE_SCHEMA, version: FINANCE_VERSION, settings: defaultSettings(today, now), transactions: [], balances: [], vouchers: [], events: [], incomes: [], lists: [], salaries: [] };
}

export interface TransactionInput {
  date: string;
  amount: Paise;
  category: string;
  method: Method;
  note: string | null;
  oneOff?: boolean;
  cashbackCheck?: boolean;
  merchant?: string | null;
  tag?: string | null;
  eventTag?: string | null;
  onBehalfOf?: string | null;
  reimbursable?: boolean;
  reimbursableFrom?: string | null;
  cashbackExpected?: Paise | null;
  cashbackReceived?: Paise | null;
}

/** Details tidied for saving: trimmed text, empty → null, "who pays back" only when reimbursable. */
export function cleanDetails(t: Partial<TransactionDetails>): TransactionDetails {
  const text = (v: string | null | undefined) => v?.trim() || null;
  return {
    merchant: text(t.merchant),
    tag: text(t.tag),
    eventTag: text(t.eventTag),
    onBehalfOf: text(t.onBehalfOf),
    reimbursable: !!t.reimbursable,
    reimbursableFrom: t.reimbursable ? text(t.reimbursableFrom) : null,
    cashbackExpected: t.cashbackExpected || null,
    cashbackReceived: t.cashbackReceived || null,
  };
}

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

export function validateTransaction(t: TransactionInput, s: Pick<FinanceSettings, 'categories' | 'methods'>): string | null {
  if (!Number.isInteger(t.amount) || t.amount <= 0) return 'Enter an amount more than ₹0.';
  if (t.amount > rupees(10_000_000)) return 'That amount looks too large; check it.';
  if (!isDay(t.date)) return 'Pick a date.';
  if (!s.categories.includes(t.category)) return 'Pick a category.';
  if (!s.methods.includes(t.method)) return 'Pick how you paid.';
  if (t.note && t.note.length > 200) return 'Keep the note under 200 characters.';
  for (const [k, label] of [['merchant', 'shop'], ['tag', 'tag'], ['eventTag', 'trip or occasion'], ['onBehalfOf', 'name'], ['reimbursableFrom', 'who pays it back']] as const) {
    if ((t[k]?.length ?? 0) > 80) return `Keep the ${label} under 80 characters.`;
  }
  for (const v of [t.cashbackExpected, t.cashbackReceived]) if (v != null && !(Number.isInteger(v) && v >= 0)) return 'Check the cashback amount.';
  if (t.cashbackExpected && t.amount && t.cashbackExpected > t.amount) return 'Cashback can’t be more than what you paid.';
  return null;
}

export function newTransaction(t: TransactionInput, now = new Date().toISOString()): Transaction {
  return { ...t, ...cleanDetails(t), note: t.note?.trim() || null, id: id(), createdAt: now, updatedAt: now, deletedAt: null };
}

export function validateSettings(s: FinanceSettings): string | null {
  const money = (v: number) => Number.isInteger(v) && v >= 0;
  if (!money(s.salary) || s.salary === 0) return 'Salary must be more than ₹0.';
  if (s.salaryDay !== 'last' && s.salaryDay !== 'lastWorking' && !(Number.isInteger(s.salaryDay) && s.salaryDay >= 1 && s.salaryDay <= 28)) return 'Salary day must be 1–28, the last day or the last working day.';
  for (const f of s.fixed) {
    if (!f.name.trim() || !money(f.amount)) return `Check the fixed cost “${f.name || '?'}”.`;
    if (f.endsOn && !/^\d{4}-(0[1-9]|1[0-2])$/.test(f.endsOn)) return `“${f.name}” end month must look like 2027-08.`;
  }
  for (const p of s.periodic) {
    if (!p.name.trim() || !money(p.amount) || !p.months.length || p.months.some((m) => !(m >= 1 && m <= 12))) return `Check the periodic cost “${p.name || '?'}”.`;
  }
  for (const c of s.cards) {
    if (!c.name.trim() || !money(c.limit)) return `Check the card “${c.name || '?'}”.`;
    for (const d of [c.statementDay, c.dueDay]) if (d !== null && !(Number.isInteger(d) && d >= 1 && d <= 28)) return `${c.name}: statement and due days must be 1–28.`;
    if (!s.methods.includes(c.method)) return `${c.name}: its payment method isn’t in your list.`;
  }
  if (!money(s.combinedCardCap)) return 'Check the combined card cap.';
  for (const g of s.goals) if (!g.name.trim() || !money(g.target) || g.target === 0 || !money(g.savedAtStart)) return `Check the goal “${g.name || '?'}”.`;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s.startMonth)) return 'Start month must look like 2026-10.';
  if (s.openingBalance !== null && !Number.isInteger(s.openingBalance)) return 'Check the opening balance.';
  if (s.cardFree && (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s.cardFree.from) || !money(s.cardFree.weeklyCap))) return 'Check the card-free start month and weekly cap.';
  return null;
}

/** A finance document from anywhere (backup file, decrypted vault) → checked, or why not. */
export function parseFinanceDoc(raw: unknown): { doc: FinanceDoc } | { error: string } {
  if (!raw || typeof raw !== 'object') return { error: 'This isn’t a Tracker finance file.' };
  const d = raw as Partial<FinanceDoc>;
  if (d.schema !== FINANCE_SCHEMA) return { error: 'This isn’t a Tracker finance file.' };
  if (typeof d.version !== 'number' || d.version < 1) return { error: 'The file has no version.' };
  if (d.version > FINANCE_VERSION) return { error: `Made by a newer version of the app (format ${d.version}). Update the app first.` };
  if (!d.settings || !Array.isArray(d.transactions) || !Array.isArray(d.balances)) return { error: 'The file is missing parts.' };
  const bad = validateSettings(d.settings as FinanceSettings);
  if (bad) return { error: `Settings in the file are invalid: ${bad}` };
  for (const t of d.transactions) {
    if (!t || typeof t.id !== 'string' || typeof t.updatedAt !== 'string' || !Number.isInteger(t.amount) || !isDay(String(t.date))) return { error: 'A transaction in the file is damaged.' };
  }
  for (const b of d.balances) {
    if (!b || typeof b.id !== 'string' || !Number.isInteger(b.amount) || !isDay(String(b.date))) return { error: 'A balance entry in the file is damaged.' };
  }
  // Older copies (before vouchers and events) simply have none.
  const vouchers = Array.isArray(d.vouchers) ? d.vouchers : [];
  const events = Array.isArray(d.events) ? d.events : [];
  for (const v of vouchers) {
    if (!v || typeof v.id !== 'string' || !Number.isInteger(v.amount) || !isDay(String(v.date))) return { error: 'A voucher entry in the file is damaged.' };
  }
  for (const e of events) {
    if (!e || typeof e.id !== 'string' || !Number.isInteger(e.amount) || e.amount <= 0 || !isDay(String(e.date)) || !['pending', 'filed', 'settled'].includes(e.status)) return { error: 'An event in the file is damaged.' };
  }
  const incomes = Array.isArray(d.incomes) ? d.incomes : [];
  const lists = Array.isArray(d.lists) ? d.lists : [];
  const salaries = Array.isArray(d.salaries) ? d.salaries : [];
  for (const r of salaries) {
    if (!r || typeof r.id !== 'string' || !Number.isInteger(r.amount) || !isDay(String(r.date))) return { error: 'A salary entry in the file is damaged.' };
  }
  for (const i of incomes) {
    if (!i || typeof i.id !== 'string' || !Number.isInteger(i.amount) || !/^\d{4}-\d{2}$/.test(String(i.month))) return { error: 'An income entry in the file is damaged.' };
  }
  for (const l of lists) {
    if (!l || typeof l.id !== 'string' || typeof l.title !== 'string') return { error: 'A list item in the file is damaged.' };
  }
  return { doc: { ...(d as FinanceDoc), vouchers, events, incomes, lists, salaries } };
}

/** Live transactions for a budget month (YYYY-MM, salary to salary), newest first. */
export const monthTransactions = (doc: FinanceDoc, month: string) =>
  doc.transactions.filter((t) => !t.deletedAt && budgetMonth(doc, t.date) === month).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
