import type {
  Account,
  AccountTransaction,
  Customer,
  ExpenseEntry,
  IncomeEntry,
  Invoice,
  InvoiceStatus,
  LedgerEntry,
  LineItem,
  OrderPricingModel,
  Project,
  ProjectPayment,
} from '../types/nexora';

export type DateFilterPreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export interface DateRange {
  start: string;
  end: string;
}

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatUSD(amount: number): string {
  const safe = Number.isFinite(amount) ? roundCurrency(amount) : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return safe < 0 ? `-$${formatted}` : `$${formatted}`;
}

export const formatPKR = formatUSD;

export function todayKarachiDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  return dt.toISOString().slice(0, 10);
}

export function resolveDateRange(
  preset: DateFilterPreset,
  customRange?: Partial<DateRange>,
  referenceDateStr: string = todayKarachiDate(),
): DateRange | null {
  if (preset === 'all') return null;
  if (preset === 'today') return { start: referenceDateStr, end: referenceDateStr };
  if (preset === 'yesterday') {
    const yest = addDaysToDateStr(referenceDateStr, -1);
    return { start: yest, end: yest };
  }
  const [y, m, d] = referenceDateStr.split('-').map(Number);
  if (preset === 'this_week') {
    const dt = new Date(Date.UTC(y, m - 1, d));
    const dayOfWeek = dt.getUTCDay(); // 0=Sun..6=Sat
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    return {
      start: addDaysToDateStr(referenceDateStr, diffToMonday),
      end: referenceDateStr,
    };
  }
  if (preset === 'this_month') {
    return {
      start: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`,
      end: referenceDateStr,
    };
  }
  if (preset === 'last_month') {
    const prevMonthDate = new Date(Date.UTC(y, m - 2, 1));
    const py = prevMonthDate.getUTCFullYear();
    const pm = prevMonthDate.getUTCMonth() + 1;
    const lastDay = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    return {
      start: `${String(py).padStart(4, '0')}-${String(pm).padStart(2, '0')}-01`,
      end: `${String(py).padStart(4, '0')}-${String(pm).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
    };
  }
  if (preset === 'this_year') {
    return {
      start: `${String(y).padStart(4, '0')}-01-01`,
      end: referenceDateStr,
    };
  }
  if (preset === 'custom') {
    const start = customRange?.start || '1900-01-01';
    const end = customRange?.end || '2999-12-31';
    return { start, end };
  }
  return null;
}

export function isDateInRange(dateStr: string, range: DateRange | null): boolean {
  if (!range) return true;
  if (!dateStr) return false;
  return dateStr >= range.start && dateStr <= range.end;
}

export function generateSequentialCode(prefix: string, existingCodes: string[]): string {
  let maxNum = 0;
  const regex = new RegExp(`^${prefix}-(\\d+)$`);
  for (const code of existingCodes) {
    const match = regex.exec(code || '');
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(4, '0')}`;
}

export function calculateDocumentTotals(
  rawItems: Array<{ description: string; quantity: number; unitPrice: number }>,
  discount: number = 0,
  taxRate: number = 0,
): {
  items: LineItem[];
  subtotal: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
} {
  const items: LineItem[] = rawItems.map((it) => {
    const qty = Math.max(0, Number(it.quantity) || 0);
    const unitPrice = Math.max(0, Number(it.unitPrice) || 0);
    return {
      description: it.description.trim(),
      quantity: qty,
      unitPrice: roundCurrency(unitPrice),
      total: roundCurrency(qty * unitPrice),
    };
  });
  const subtotal = roundCurrency(items.reduce((sum, item) => sum + item.total, 0));
  const safeDiscount = Math.min(subtotal, Math.max(0, roundCurrency(Number(discount) || 0)));
  const taxableBase = Math.max(0, roundCurrency(subtotal - safeDiscount));
  const safeTaxRate = Math.max(0, Number(taxRate) || 0);
  const taxAmount = roundCurrency((taxableBase * safeTaxRate) / 100);
  const totalAmount = roundCurrency(taxableBase + taxAmount);

  return {
    items,
    subtotal,
    discount: safeDiscount,
    taxRate: safeTaxRate,
    taxAmount,
    totalAmount,
  };
}

export const ORDER_PACKAGE_MULTIPLIERS = {
  Standard: 1,
  Priority: 1.25,
  Enterprise: 2,
} as const;

export function getEffectiveHourlyRate(service: { pricePkr: number; hourlyRate?: number }): number {
  if (typeof service.hourlyRate === 'number' && Number.isFinite(service.hourlyRate) && service.hourlyRate >= 0) {
    return roundCurrency(service.hourlyRate);
  }
  return Math.max(5, roundCurrency((Number(service.pricePkr) || 0) / 20));
}

export function calculateOrderTotals(params: {
  basePrice: number;
  quantity?: number;
  packageTier?: keyof typeof ORDER_PACKAGE_MULTIPLIERS;
  discountPercent?: number;
  pricingModel?: OrderPricingModel;
}): {
  pricingModel: OrderPricingModel;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  totalAmount: number;
} {
  const pricingModel: OrderPricingModel = params.pricingModel === 'Hourly' ? 'Hourly' : 'Project Contract';
  const safeBase = Math.max(0, Number(params.basePrice) || 0);
  const multiplier = ORDER_PACKAGE_MULTIPLIERS[params.packageTier || 'Standard'] ?? 1;
  const unitPrice = roundCurrency(safeBase * multiplier);
  const maxUnits = pricingModel === 'Hourly' ? 500 : 50;
  const quantity = Math.max(1, Math.min(maxUnits, Math.floor(Number(params.quantity) || 1)));
  const subtotal = roundCurrency(unitPrice * quantity);
  const discountPercent = Math.min(90, Math.max(0, Number(params.discountPercent) || 0));
  const discountAmount = roundCurrency((subtotal * discountPercent) / 100);
  const totalAmount = roundCurrency(Math.max(0, subtotal - discountAmount));
  return {
    pricingModel,
    unitPrice,
    quantity,
    subtotal,
    discountPercent,
    discountAmount,
    totalAmount,
  };
}

export function deriveInvoiceStatus(
  totalAmount: number,
  advanceReceived: number,
  dueDate: string,
  currentStatus: InvoiceStatus,
  todayStr: string = todayKarachiDate(),
): InvoiceStatus {
  if (currentStatus === 'Cancelled' || currentStatus === 'Draft') return currentStatus;
  const remaining = roundCurrency(totalAmount - advanceReceived);
  if (remaining <= 0 && totalAmount > 0) return 'Paid';
  if (advanceReceived > 0 && remaining > 0) {
    return dueDate && dueDate < todayStr ? 'Overdue' : 'Partially Paid';
  }
  if (dueDate && dueDate < todayStr && remaining > 0) return 'Overdue';
  return 'Unpaid';
}

export function calculateProjectFinancials(
  project: Project,
  payments: ProjectPayment[],
): {
  totalReceived: number;
  remainingBalance: number;
} {
  const projectPayments = payments.filter((p) => p.projectId === project.id);
  const totalReceived = roundCurrency(
    projectPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
  );
  const remainingBalance = roundCurrency(Math.max(0, (Number(project.price) || 0) - totalReceived));
  return { totalReceived, remainingBalance };
}

export interface ComputedLedgerRow extends LedgerEntry {
  runningBalance: number;
}

export function computeCustomerLedger(
  customer: Customer,
  entries: LedgerEntry[],
  range: DateRange | null = null,
): {
  openingBalanceInPeriod: number;
  rows: ComputedLedgerRow[];
  totalDebits: number;
  totalCredits: number;
  closingBalance: number;
} {
  const customerEntries = entries
    .filter((e) => e.customerId === customer.id)
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.entryCode || '').localeCompare(b.entryCode || '');
    });

  let runningBalance = roundCurrency(Number(customer.openingBalance) || 0);
  let openingBalanceInPeriod = runningBalance;
  const rows: ComputedLedgerRow[] = [];
  let totalDebits = roundCurrency(Math.max(0, Number(customer.openingBalance) || 0));
  let totalCredits = 0;

  for (const entry of customerEntries) {
    const debit = roundCurrency(Number(entry.debit) || 0);
    const credit = roundCurrency(Number(entry.credit) || 0);
    if (range && entry.date < range.start) {
      runningBalance = roundCurrency(runningBalance + debit - credit);
      openingBalanceInPeriod = runningBalance;
      continue;
    }
    if (range && entry.date > range.end) {
      continue;
    }
    runningBalance = roundCurrency(runningBalance + debit - credit);
    totalDebits = roundCurrency(totalDebits + debit);
    totalCredits = roundCurrency(totalCredits + credit);
    rows.push({
      ...entry,
      runningBalance,
    });
  }

  return {
    openingBalanceInPeriod,
    rows,
    totalDebits,
    totalCredits,
    closingBalance: runningBalance,
  };
}

export function calculateCustomerSummary(
  customer: Customer,
  ledgerEntries: LedgerEntry[],
  invoices: Invoice[],
): {
  totalBilled: number;
  totalReceived: number;
  outstandingBalance: number;
} {
  const activeInvoices = invoices.filter(
    (inv) =>
      inv.customerId === customer.id &&
      !inv.deleted &&
      inv.status !== 'Cancelled' &&
      inv.status !== 'Draft',
  );
  const ledger = computeCustomerLedger(customer, ledgerEntries);

  // Use reconciled ledger totals, while cross-checking invoice volume when no ledger invoice lines exist
  const billedFromLedger = roundCurrency(
    (Number(customer.openingBalance) || 0) +
      ledgerEntries
        .filter((e) => e.customerId === customer.id)
        .reduce((s, e) => s + (Number(e.debit) || 0), 0),
  );
  const billedFromInvoices = roundCurrency(
    (Number(customer.openingBalance) || 0) +
      activeInvoices.reduce((s, inv) => s + (Number(inv.totalAmount) || 0), 0),
  );
  const totalBilled = Math.max(billedFromLedger, billedFromInvoices);
  const totalReceived = roundCurrency(
    ledgerEntries
      .filter((e) => e.customerId === customer.id)
      .reduce((s, e) => s + (Number(e.credit) || 0), 0),
  );

  return {
    totalBilled,
    totalReceived,
    outstandingBalance: ledger.closingBalance,
  };
}

export function calculateAccountBalance(
  account: Account,
  transactions: AccountTransaction[],
): number {
  let balance = roundCurrency(Number(account.openingBalance) || 0);
  for (const tx of transactions) {
    if (tx.accountId !== account.id) continue;
    const amt = roundCurrency(Number(tx.amount) || 0);
    if (tx.txType === 'Deposit' || tx.txType === 'Transfer In' || tx.txType === 'Income') {
      balance = roundCurrency(balance + amt);
    } else if (
      tx.txType === 'Withdrawal' ||
      tx.txType === 'Transfer Out' ||
      tx.txType === 'Expense'
    ) {
      balance = roundCurrency(balance - amt);
    }
  }
  return balance;
}

export interface ProfitAndLossSummary {
  totalBusinessIncome: number; // Cash/Bank recognized business income (no double counting)
  totalBusinessExpenses: number;
  netBusinessProfit: number;
  totalPersonalExpenses: number; // Tracked separately, never mixed into business P&L
  invoicedRevenue: number;
  unpaidReceivables: number;
  cashReceivedFromInvoices: number;
  expensesByCategory: Array<{ category: string; amount: number }>;
  incomeByCategory: Array<{ category: string; amount: number }>;
}

export function calculateProfitAndLoss(params: {
  income: IncomeEntry[];
  expenses: ExpenseEntry[];
  invoices: Invoice[];
  customers: Customer[];
  ledgerEntries: LedgerEntry[];
  range?: DateRange | null;
}): ProfitAndLossSummary {
  const range = params.range ?? null;

  const filteredIncome = params.income.filter((inc) => isDateInRange(inc.date, range));
  const filteredExpenses = params.expenses.filter((exp) => isDateInRange(exp.date, range));
  const activeInvoices = params.invoices.filter(
    (inv) =>
      !inv.deleted &&
      inv.status !== 'Cancelled' &&
      inv.status !== 'Draft' &&
      isDateInRange(inv.invoiceDate, range),
  );

  // Recognized business income = actual income entries (advances & settlements recorded once)
  const totalBusinessIncome = roundCurrency(
    filteredIncome.reduce((sum, inc) => sum + (Number(inc.amount) || 0), 0),
  );

  const businessExpensesList = filteredExpenses.filter((e) => e.expenseType === 'Business');
  const personalExpensesList = filteredExpenses.filter((e) => e.expenseType === 'Personal');

  const totalBusinessExpenses = roundCurrency(
    businessExpensesList.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0),
  );

  const totalPersonalExpenses = roundCurrency(
    personalExpensesList.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0),
  );

  const netBusinessProfit = roundCurrency(totalBusinessIncome - totalBusinessExpenses);

  const invoicedRevenue = roundCurrency(
    activeInvoices.reduce((sum, inv) => sum + (Number(inv.totalAmount) || 0), 0),
  );

  const cashReceivedFromInvoices = roundCurrency(
    activeInvoices.reduce((sum, inv) => sum + (Number(inv.advanceReceived) || 0), 0),
  );

  // Outstanding balances across active customers (from reconciled ledger)
  const unpaidReceivables = roundCurrency(
    params.customers
      .filter((c) => !c.deleted)
      .reduce((sum, c) => {
        const summary = calculateCustomerSummary(c, params.ledgerEntries, params.invoices);
        return sum + Math.max(0, summary.outstandingBalance);
      }, 0),
  );

  const expCategoryMap = new Map<string, number>();
  for (const exp of businessExpensesList) {
    expCategoryMap.set(
      exp.category,
      roundCurrency((expCategoryMap.get(exp.category) || 0) + (Number(exp.amount) || 0)),
    );
  }
  const expensesByCategory = Array.from(expCategoryMap.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  const incCategoryMap = new Map<string, number>();
  for (const inc of filteredIncome) {
    incCategoryMap.set(
      inc.category,
      roundCurrency((incCategoryMap.get(inc.category) || 0) + (Number(inc.amount) || 0)),
    );
  }
  const incomeByCategory = Array.from(incCategoryMap.entries())
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  return {
    totalBusinessIncome,
    totalBusinessExpenses,
    netBusinessProfit,
    totalPersonalExpenses,
    invoicedRevenue,
    unpaidReceivables,
    cashReceivedFromInvoices,
    expensesByCategory,
    incomeByCategory,
  };
}

export function buildMonthlyCashflowSeries(
  income: IncomeEntry[],
  expenses: ExpenseEntry[],
  monthsCount: number = 6,
  referenceDateStr: string = todayKarachiDate(),
): Array<{ month: string; income: number; expenses: number; profit: number }> {
  const [y, m] = referenceDateStr.split('-').map(Number);
  const series: Array<{ month: string; income: number; expenses: number; profit: number }> = [];

  for (let i = monthsCount - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(y, m - 1 - i, 1));
    const ym = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = dt.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });

    const inc = roundCurrency(
      income
        .filter((x) => x.date.startsWith(ym))
        .reduce((s, x) => s + (Number(x.amount) || 0), 0),
    );
    const exp = roundCurrency(
      expenses
        .filter((x) => x.expenseType === 'Business' && x.date.startsWith(ym))
        .reduce((s, x) => s + (Number(x.amount) || 0), 0),
    );
    series.push({
      month: label,
      income: inc,
      expenses: exp,
      profit: roundCurrency(inc - exp),
    });
  }
  return series;
}
