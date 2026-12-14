import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMonthlyCashflowSeries,
  calculateAccountBalance,
  calculateCustomerSummary,
  calculateDocumentTotals,
  calculateOrderTotals,
  calculateProfitAndLoss,
  calculateProjectFinancials,
  computeCustomerLedger,
  deriveInvoiceStatus,
  formatUSD,
  generateSequentialCode,
  getEffectiveHourlyRate,
  resolveDateRange,
} from './accounting';
import type {
  Account,
  AccountTransaction,
  Customer,
  ExpenseEntry,
  IncomeEntry,
  Invoice,
  LedgerEntry,
  Project,
  ProjectPayment,
} from '../types/nexora';

test('formatUSD formats currency cleanly in US Dollars', () => {
  assert.equal(formatUSD(125000), '$125,000');
  assert.equal(formatUSD(-5000.5), '-$5,000.50');
});

test('generateSequentialCode increments existing codes safely', () => {
  assert.equal(generateSequentialCode('INV', []), 'INV-0001');
  assert.equal(generateSequentialCode('INV', ['INV-0001', 'INV-0009']), 'INV-0010');
});

test('calculateDocumentTotals handles items, discount, and percentage tax', () => {
  const res = calculateDocumentTotals(
    [
      { description: 'Custom ERP Development', quantity: 1, unitPrice: 200000 },
      { description: 'Brand Identity Package', quantity: 2, unitPrice: 25000 },
    ],
    10000,
    10,
  );
  assert.equal(res.subtotal, 250000);
  assert.equal(res.discount, 10000);
  assert.equal(res.taxAmount, 24000); // 10% of 240,000
  assert.equal(res.totalAmount, 264000);
});

test('calculateOrderTotals computes package tier, quantity, and promo discount in USD', () => {
  const standard = calculateOrderTotals({ basePrice: 150, quantity: 2, packageTier: 'Standard', discountPercent: 10 });
  assert.equal(standard.unitPrice, 150);
  assert.equal(standard.subtotal, 300);
  assert.equal(standard.discountAmount, 30);
  assert.equal(standard.totalAmount, 270);

  const priority = calculateOrderTotals({ basePrice: 400, quantity: 1, packageTier: 'Priority', discountPercent: 0 });
  assert.equal(priority.unitPrice, 500);
  assert.equal(priority.subtotal, 500);
  assert.equal(priority.totalAmount, 500);

  const enterprise = calculateOrderTotals({ basePrice: 250, quantity: 1, packageTier: 'Enterprise', discountPercent: 10 });
  assert.equal(enterprise.unitPrice, 500);
  assert.equal(enterprise.discountAmount, 50);
  assert.equal(enterprise.totalAmount, 450);

  const hourlyPriority = calculateOrderTotals({
    basePrice: 12,
    quantity: 10,
    packageTier: 'Priority',
    discountPercent: 10,
    pricingModel: 'Hourly',
  });
  assert.equal(hourlyPriority.pricingModel, 'Hourly');
  assert.equal(hourlyPriority.unitPrice, 15);
  assert.equal(hourlyPriority.quantity, 10);
  assert.equal(hourlyPriority.subtotal, 150);
  assert.equal(hourlyPriority.discountAmount, 15);
  assert.equal(hourlyPriority.totalAmount, 135);

  const hourlyMaxCap = calculateOrderTotals({
    basePrice: 10,
    quantity: 700,
    packageTier: 'Standard',
    pricingModel: 'Hourly',
  });
  assert.equal(hourlyMaxCap.quantity, 500);
  assert.equal(hourlyMaxCap.totalAmount, 5000);

  assert.equal(getEffectiveHourlyRate({ pricePkr: 220, hourlyRate: 12 }), 12);
  assert.equal(getEffectiveHourlyRate({ pricePkr: 220 }), 11);
});

test('End-to-end ERP accounting workflow: Customer -> Project -> Invoice -> Advance -> Expenses -> Final Payment -> Transfer -> P&L', () => {
  const customer: Customer = {
    id: 'cust-1',
    customerCode: 'CUST-0001',
    fullName: 'Usman Tariq',
    businessName: 'Islamabad Logistics Ltd',
    phone: '03001234567',
    category: 'Corporate',
    registrationDate: '2026-12-01',
    openingBalance: 0,
    deleted: false,
  };

  const project: Project = {
    id: 'prj-1',
    projectCode: 'PRJ-0001',
    customerId: 'cust-1',
    customerName: 'Usman Tariq',
    title: 'Logistics ERP Portal',
    category: 'Software Development',
    price: 300000,
    advancePayment: 100000,
    startDate: '2026-12-01',
    deliveryDate: '2026-12-30',
    status: 'In Progress',
    deleted: false,
  };

  const invoice: Invoice = {
    id: 'inv-1',
    invoiceNumber: 'INV-0001',
    customerId: 'cust-1',
    customerName: 'Usman Tariq',
    projectId: 'prj-1',
    projectTitle: 'Logistics ERP Portal',
    invoiceDate: '2026-12-02',
    dueDate: '2026-12-20',
    items: [{ description: 'Logistics ERP Portal', quantity: 1, unitPrice: 300000, total: 300000 }],
    subtotal: 300000,
    discount: 0,
    taxRate: 0,
    taxAmount: 0,
    totalAmount: 300000,
    advanceReceived: 100000,
    remainingBalance: 200000,
    status: 'Partially Paid',
    deleted: false,
  };

  // Payments: 100,000 advance + 200,000 final settlement
  const payments: ProjectPayment[] = [
    {
      id: 'pay-1',
      paymentCode: 'PAY-0001',
      projectId: 'prj-1',
      customerId: 'cust-1',
      invoiceId: 'inv-1',
      accountId: 'acc-usdt',
      amount: 100000,
      paymentMethod: 'Crypto',
      date: '2026-12-02',
      isReversal: false,
    },
    {
      id: 'pay-2',
      paymentCode: 'PAY-0002',
      projectId: 'prj-1',
      customerId: 'cust-1',
      invoiceId: 'inv-1',
      accountId: 'acc-vault',
      amount: 200000,
      paymentMethod: 'Crypto',
      date: '2026-12-10',
      isReversal: false,
    },
  ];

  // Check project balance calculation
  const prjStats = calculateProjectFinancials(project, payments);
  assert.equal(prjStats.totalReceived, 300000);
  assert.equal(prjStats.remainingBalance, 0);

  // Invoice status transitions to Paid once full 300k received
  const updatedInvoice: Invoice = {
    ...invoice,
    advanceReceived: 300000,
    remainingBalance: 0,
    status: deriveInvoiceStatus(300000, 300000, '2026-12-20', 'Partially Paid', '2026-12-13'),
  };
  assert.equal(updatedInvoice.status, 'Paid');

  // Reconciled Customer Ledger entries
  const ledgerEntries: LedgerEntry[] = [
    {
      id: 'ldg-1',
      entryCode: 'LDG-0001',
      customerId: 'cust-1',
      date: '2026-12-02',
      entryType: 'Invoice',
      debit: 300000,
      credit: 0,
      reference: 'INV-0001',
      invoiceId: 'inv-1',
      projectId: 'prj-1',
    },
    {
      id: 'ldg-2',
      entryCode: 'LDG-0002',
      customerId: 'cust-1',
      date: '2026-12-02',
      entryType: 'Advance Payment',
      debit: 0,
      credit: 100000,
      reference: 'PAY-0001',
      invoiceId: 'inv-1',
      projectId: 'prj-1',
    },
    {
      id: 'ldg-3',
      entryCode: 'LDG-0003',
      customerId: 'cust-1',
      date: '2026-12-10',
      entryType: 'Partial Payment',
      debit: 0,
      credit: 200000,
      reference: 'PAY-0002',
      invoiceId: 'inv-1',
      projectId: 'prj-1',
    },
  ];

  const ledger = computeCustomerLedger(customer, ledgerEntries);
  assert.equal(ledger.rows[0].runningBalance, 300000);
  assert.equal(ledger.rows[1].runningBalance, 200000);
  assert.equal(ledger.rows[2].runningBalance, 0);
  assert.equal(ledger.closingBalance, 0);

  const summary = calculateCustomerSummary(customer, ledgerEntries, [updatedInvoice]);
  assert.equal(summary.totalBilled, 300000);
  assert.equal(summary.totalReceived, 300000);
  assert.equal(summary.outstandingBalance, 0);

  // Income entries (no double counting with invoice total)
  const income: IncomeEntry[] = [
    {
      id: 'inc-1',
      incomeCode: 'INC-0001',
      date: '2026-12-02',
      category: 'Project Advance',
      customerId: 'cust-1',
      projectId: 'prj-1',
      invoiceId: 'inv-1',
      accountId: 'acc-usdt',
      description: 'Advance for Logistics ERP',
      amount: 100000,
      paymentMethod: 'Crypto',
      isReversal: false,
    },
    {
      id: 'inc-2',
      incomeCode: 'INC-0002',
      date: '2026-12-10',
      category: 'Project Payment',
      customerId: 'cust-1',
      projectId: 'prj-1',
      invoiceId: 'inv-1',
      accountId: 'acc-vault',
      description: 'Final payment for Logistics ERP',
      amount: 200000,
      paymentMethod: 'Crypto',
      isReversal: false,
    },
  ];

  // Expenses: 45,000 Business + 15,000 Personal (must stay isolated!)
  const expenses: ExpenseEntry[] = [
    {
      id: 'exp-1',
      expenseCode: 'EXP-0001',
      date: '2026-12-05',
      expenseType: 'Business',
      category: 'Office Rent',
      description: 'Islamabad Office Rent',
      amount: 45000,
      paymentMethod: 'Crypto',
      accountId: 'acc-usdt',
      isReversal: false,
    },
    {
      id: 'exp-2',
      expenseCode: 'EXP-0002',
      date: '2026-12-06',
      expenseType: 'Personal',
      category: 'Groceries',
      description: 'Personal groceries',
      amount: 15000,
      paymentMethod: 'Crypto',
      accountId: 'acc-vault',
      isReversal: false,
    },
  ];

  const pnl = calculateProfitAndLoss({
    income,
    expenses,
    invoices: [updatedInvoice],
    customers: [customer],
    ledgerEntries,
  });

  // Total Business Income = 300,000 (NOT 600,000!)
  assert.equal(pnl.totalBusinessIncome, 300000);
  // Business Expenses = 45,000 (Personal 15,000 excluded!)
  assert.equal(pnl.totalBusinessExpenses, 45000);
  assert.equal(pnl.totalPersonalExpenses, 15000);
  assert.equal(pnl.netBusinessProfit, 255000);
  assert.equal(pnl.unpaidReceivables, 0);

  // Crypto Wallet balances with an inter-wallet transfer of 50,000 (USDT -> Cold Storage)
  const usdtWallet: Account = {
    id: 'acc-usdt',
    name: 'Primary Crypto Wallet (USDT)',
    accountType: 'Crypto Wallet',
    openingBalance: 50000,
  };
  const coldVault: Account = {
    id: 'acc-vault',
    name: 'Cold Storage (BTC / ETH)',
    accountType: 'Cold Storage',
    openingBalance: 20000,
  };
  const txs: AccountTransaction[] = [
    {
      id: 'tx-1',
      txCode: 'TX-0001',
      date: '2026-12-02',
      accountId: 'acc-usdt',
      accountName: 'Primary Crypto Wallet (USDT)',
      txType: 'Income',
      amount: 100000,
      description: 'Advance',
    },
    {
      id: 'tx-2',
      txCode: 'TX-0002',
      date: '2026-12-05',
      accountId: 'acc-usdt',
      accountName: 'Primary Crypto Wallet (USDT)',
      txType: 'Expense',
      amount: 45000,
      description: 'Rent',
    },
    {
      id: 'tx-3',
      txCode: 'TX-0003',
      date: '2026-12-06',
      accountId: 'acc-vault',
      accountName: 'Cold Storage (BTC / ETH)',
      txType: 'Expense',
      amount: 15000,
      description: 'Personal groceries',
    },
    {
      id: 'tx-4',
      txCode: 'TX-0004',
      date: '2026-12-07',
      accountId: 'acc-usdt',
      accountName: 'Primary Crypto Wallet (USDT)',
      txType: 'Transfer Out',
      amount: 50000,
      relatedAccountId: 'acc-vault',
      description: 'Transfer to Cold Storage',
    },
    {
      id: 'tx-5',
      txCode: 'TX-0005',
      date: '2026-12-07',
      accountId: 'acc-vault',
      accountName: 'Cold Storage (BTC / ETH)',
      txType: 'Transfer In',
      amount: 50000,
      relatedAccountId: 'acc-usdt',
      description: 'Transfer from Primary Crypto Wallet',
    },
  ];

  // USDT Wallet: 50k + 100k - 45k - 50k = 55k
  assert.equal(calculateAccountBalance(usdtWallet, txs), 55000);
  // Cold Storage: 20k - 15k + 50k = 55k
  assert.equal(calculateAccountBalance(coldVault, txs), 55000);
});

test('resolveDateRange and buildMonthlyCashflowSeries work accurately', () => {
  const range = resolveDateRange('this_month', undefined, '2026-12-13');
  assert.deepEqual(range, { start: '2026-12-01', end: '2026-12-13' });

  const lastMonth = resolveDateRange('last_month', undefined, '2026-12-13');
  assert.deepEqual(lastMonth, { start: '2026-11-01', end: '2026-11-30' });

  const series = buildMonthlyCashflowSeries([], [], 3, '2026-12-13');
  assert.equal(series.length, 3);
  assert.equal(series[2].profit, 0);
});
