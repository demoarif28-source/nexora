import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Download, Plus, Printer, RotateCcw, Share2, Upload, X } from 'lucide-react';
import {
  addManualLedgerAdjustment,
  createAccount,
  createDirectIncome,
  createExpense,
  recordAccountMovementOrTransfer,
  reverseExpenseEntry,
  reverseIncomeEntry,
  type ActorInfo,
  type ErpDataset,
} from '../../services/erpService';
import {
  ACCOUNT_TYPES,
  BUSINESS_EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_METHODS,
  PERSONAL_EXPENSE_CATEGORIES,
  type AccountType,
  type PaymentMethod,
} from '../../types/nexora';
import {
  calculateAccountBalance,
  calculateProfitAndLoss,
  computeCustomerLedger,
  formatUSD,
  isDateInRange,
  resolveDateRange,
  roundCurrency,
  todayKarachiDate,
  type DateFilterPreset,
} from '../../utils/accounting';
import { compressImageToDataUrl, exportCustomerLedgerPdf } from '../../utils/exporters';

interface Props {
  mode: 'income' | 'expenses' | 'ledger' | 'profit_loss' | 'accounts';
  dataset: ErpDataset;
  actor: ActorInfo;
  selectedCustomerId?: string;
  onSelectCustomerId?: (id: string) => void;
  onRefresh: () => Promise<void>;
}

export const FinancialModulesView: React.FC<Props> = ({
  mode,
  dataset,
  actor,
  selectedCustomerId,
  onSelectCustomerId,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Income form
  const [showIncModal, setShowIncModal] = useState(false);
  const [incForm, setIncForm] = useState({
    date: todayKarachiDate(),
    category: INCOME_CATEGORIES[0] as string,
    customerId: '',
    accountId: dataset.accounts[0]?.id || '',
    description: '',
    amount: '',
    paymentMethod: 'Crypto' as PaymentMethod,
    referenceNumber: '',
  });

  // Expense form & filter
  const [expenseTab, setExpenseTab] = useState<'All' | 'Business' | 'Personal'>('All');
  const [showExpModal, setShowExpModal] = useState(false);
  const [expForm, setExpForm] = useState({
    date: todayKarachiDate(),
    expenseType: 'Business' as 'Business' | 'Personal',
    category: BUSINESS_EXPENSE_CATEGORIES[0] as string,
    description: '',
    amount: '',
    paymentMethod: 'Crypto' as PaymentMethod,
    accountId: dataset.accounts[0]?.id || '',
    receiptName: '',
    receiptDataUrl: '',
    notes: '',
  });

  // Ledger state
  const activeCustomers = useMemo(() => dataset.customers.filter((c) => !c.deleted), [dataset.customers]);
  const currentLedgerCustomer =
    activeCustomers.find((c) => c.id === selectedCustomerId) || activeCustomers[0] || null;
  const [ledgerStart, setLedgerStart] = useState('');
  const [ledgerEnd, setLedgerEnd] = useState('');
  const [showAdjModal, setShowAdjModal] = useState(false);
  const [adjForm, setAdjForm] = useState({
    date: todayKarachiDate(),
    side: 'debit' as 'debit' | 'credit',
    amount: '',
    reference: '',
    reason: '',
  });

  // P&L Date Filter
  const [pnlPreset, setPnlPreset] = useState<DateFilterPreset>('this_month');
  const [pnlStart, setPnlStart] = useState(todayKarachiDate());
  const [pnlEnd, setPnlEnd] = useState(todayKarachiDate());

  // Accounts state
  const [showAccModal, setShowAccModal] = useState(false);
  const [accForm, setAccForm] = useState({
    name: '',
    accountType: 'Crypto Wallet' as AccountType,
    accountNumber: '',
    openingBalance: '0',
  });
  const [showTxModal, setShowTxModal] = useState(false);
  const [txForm, setTxForm] = useState({
    mode: 'Transfer' as 'Deposit' | 'Withdrawal' | 'Transfer',
    fromAccountId: dataset.accounts[0]?.id || '',
    toAccountId: dataset.accounts[1]?.id || dataset.accounts[0]?.id || '',
    amount: '',
    date: todayKarachiDate(),
    description: '',
  });

  // Handlers
  const handleAddIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    const account = dataset.accounts.find((a) => a.id === incForm.accountId) || dataset.accounts[0];
    const amt = Number(incForm.amount);
    if (!account || !Number.isFinite(amt) || amt <= 0) {
      setError('Select an account and enter a positive income amount.');
      return;
    }
    const cust = activeCustomers.find((c) => c.id === incForm.customerId);
    setBusy(true);
    setError(null);
    try {
      await createDirectIncome(actor, dataset.income, dataset.accountTransactions, {
        date: incForm.date,
        category: incForm.category,
        customerId: cust?.id,
        customerName: cust?.fullName,
        account,
        description: incForm.description,
        amount: amt,
        paymentMethod: incForm.paymentMethod,
        referenceNumber: incForm.referenceNumber,
      });
      setShowIncModal(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record income.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const account = dataset.accounts.find((a) => a.id === expForm.accountId) || dataset.accounts[0];
    const amt = Number(expForm.amount);
    if (!account || !Number.isFinite(amt) || amt <= 0) {
      setError('Select a payment account and enter a positive amount.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createExpense(actor, dataset.expenses, dataset.accountTransactions, {
        date: expForm.date,
        expenseType: expForm.expenseType,
        category: expForm.category,
        description: expForm.description,
        amount: amt,
        paymentMethod: expForm.paymentMethod,
        account,
        receiptName: expForm.receiptName,
        receiptDataUrl: expForm.receiptDataUrl,
        notes: expForm.notes,
      });
      setShowExpModal(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save expense.');
    } finally {
      setBusy(false);
    }
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await compressImageToDataUrl(file, 900, 0.72);
      setExpForm((prev) => ({ ...prev, receiptName: file.name, receiptDataUrl: res.dataUrl }));
    } catch {
      setError('Could not process receipt image.');
    }
  };

  const handleAddAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentLedgerCustomer) return;
    const amt = Number(adjForm.amount);
    if (!Number.isFinite(amt) || amt <= 0 || !adjForm.reason.trim()) {
      setError('Amount and adjustment reason are required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addManualLedgerAdjustment(actor, currentLedgerCustomer, dataset.ledgerEntries, {
        date: adjForm.date,
        side: adjForm.side,
        amount: amt,
        reference: adjForm.reference,
        reason: adjForm.reason,
      });
      setShowAdjModal(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post adjustment.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accForm.name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await createAccount(actor, {
        name: accForm.name,
        accountType: accForm.accountType,
        accountNumber: accForm.accountNumber,
        openingBalance: Number(accForm.openingBalance) || 0,
      });
      setShowAccModal(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create account.');
    } finally {
      setBusy(false);
    }
  };

  const handleAccountMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    const fromAcc = dataset.accounts.find((a) => a.id === txForm.fromAccountId);
    const toAcc = dataset.accounts.find((a) => a.id === txForm.toAccountId);
    if (!fromAcc) {
      setError('Select a source account.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await recordAccountMovementOrTransfer({
        actor,
        mode: txForm.mode,
        fromAccount: fromAcc,
        toAccount: toAcc,
        amount: Number(txForm.amount),
        date: txForm.date,
        description: txForm.description || txForm.mode,
        existingTxs: dataset.accountTransactions,
      });
      setShowTxModal(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transaction failed.');
    } finally {
      setBusy(false);
    }
  };

  // =========================================================================
  // INCOME MANAGEMENT
  // =========================================================================
  if (mode === 'income') {
    const today = todayKarachiDate();
    const monthRange = resolveDateRange('this_month', undefined, today);
    const yearRange = resolveDateRange('this_year', undefined, today);
    const dailyTotal = roundCurrency(dataset.income.filter((i) => i.date === today).reduce((s, i) => s + i.amount, 0));
    const monthlyTotal = roundCurrency(
      dataset.income.filter((i) => isDateInRange(i.date, monthRange)).reduce((s, i) => s + i.amount, 0),
    );
    const yearlyTotal = roundCurrency(
      dataset.income.filter((i) => isDateInRange(i.date, yearRange)).reduce((s, i) => s + i.amount, 0),
    );
    const q = search.trim().toLowerCase();
    const rows = dataset.income.filter(
      (i) =>
        !q ||
        i.incomeCode.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q) ||
        (i.customerName || '').toLowerCase().includes(q) ||
        i.category.toLowerCase().includes(q),
    );

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Income Management</h1>
            <p className="text-xs text-slate-500 mt-1">
              Recognized business income synced with projects, invoices, customer ledgers, and accounts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowIncModal(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Record Income
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <span className="text-xs text-slate-500">Daily Income ({today})</span>
            <div className="mt-1 font-mono text-lg font-bold text-[#6A102E]">{formatUSD(dailyTotal)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <span className="text-xs text-slate-500">Monthly Income</span>
            <div className="mt-1 font-mono text-lg font-bold text-emerald-600">{formatUSD(monthlyTotal)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <span className="text-xs text-slate-500">Yearly Income</span>
            <div className="mt-1 font-mono text-lg font-bold text-slate-900">{formatUSD(yearlyTotal)}</div>
          </div>
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search income entries by code, customer, category, or description..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900"
        />

        {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>}

        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Customer / Project</th>
                <th className="px-4 py-3 font-medium">Description</th>
                <th className="px-4 py-3 font-medium">Method / Ref</th>
                <th className="px-4 py-3 font-medium text-right">Amount</th>
                <th className="px-4 py-3 font-medium text-right">Reversal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((inc) => {
                const alreadyReversed = dataset.income.some((x) => x.reversedId === inc.id);
                return (
                  <tr key={inc.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-[#6A102E]">{inc.incomeCode}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">{inc.date}</td>
                    <td className="px-4 py-3 text-slate-700">{inc.category}</td>
                    <td className="px-4 py-3 text-slate-600">{inc.customerName || 'Direct'}</td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs truncate">{inc.description}</td>
                    <td className="px-4 py-3 text-slate-500">
                      {inc.paymentMethod} {inc.referenceNumber ? `· ${inc.referenceNumber}` : ''}
                    </td>
                    <td className={`px-4 py-3 text-right font-mono tabular-nums ${inc.amount >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {formatUSD(inc.amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!inc.isReversal && !alreadyReversed ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const acc = dataset.accounts.find((a) => a.id === inc.accountId);
                            await reverseIncomeEntry(actor, inc, acc, dataset.income, dataset.accountTransactions);
                            await onRefresh();
                          }}
                          className="inline-flex items-center gap-1 text-rose-600 hover:underline cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Reverse
                        </button>
                      ) : (
                        <span className="text-slate-500">{inc.isReversal ? 'Reversal' : 'Reversed'}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No income records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {showIncModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
            <form onSubmit={handleAddIncome} className="w-full max-w-lg rounded-xl border border-slate-300 bg-white p-6 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h2 className="font-display text-lg font-bold text-slate-900">Record Direct Income</h2>
                <button type="button" onClick={() => setShowIncModal(false)}>
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Date *</label>
                  <input type="date" required value={incForm.date} onChange={(e) => setIncForm({ ...incForm, date: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Category *</label>
                  <select value={incForm.category} onChange={(e) => setIncForm({ ...incForm, category: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                    {INCOME_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Amount (USD) *</label>
                  <input type="number" required min={1} step="0.01" value={incForm.amount} onChange={(e) => setIncForm({ ...incForm, amount: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Deposit Account *</label>
                  <select value={incForm.accountId} onChange={(e) => setIncForm({ ...incForm, accountId: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                    {dataset.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Payment Method</label>
                  <select value={incForm.paymentMethod} onChange={(e) => setIncForm({ ...incForm, paymentMethod: e.target.value as PaymentMethod })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                    {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Customer (Optional)</label>
                  <select value={incForm.customerId} onChange={(e) => setIncForm({ ...incForm, customerId: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                    <option value="">Non-customer / Direct</option>
                    {activeCustomers.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Reference #</label>
                  <input value={incForm.referenceNumber} onChange={(e) => setIncForm({ ...incForm, referenceNumber: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
                <div className="col-span-2">
                  <label className="block text-slate-600 mb-1">Description *</label>
                  <input required value={incForm.description} onChange={(e) => setIncForm({ ...incForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowIncModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
                <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-5 py-2 font-semibold text-white">{busy ? 'Saving...' : 'Save Income'}</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // DAILY EXPENSE MANAGEMENT
  // =========================================================================
  if (mode === 'expenses') {
    const bizTotal = roundCurrency(
      dataset.expenses.filter((e) => e.expenseType === 'Business').reduce((s, e) => s + e.amount, 0),
    );
    const persTotal = roundCurrency(
      dataset.expenses.filter((e) => e.expenseType === 'Personal').reduce((s, e) => s + e.amount, 0),
    );
    const rows = dataset.expenses.filter((e) => {
      if (expenseTab !== 'All' && e.expenseType !== expenseTab) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        e.expenseCode.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q)
      );
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Daily Expense Management</h1>
            <p className="text-xs text-slate-500 mt-1">
              Strict separation between Business Operating Expenses and Personal Expenses.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowExpModal(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Expense
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <span className="text-xs text-slate-500">Total Business Expenses (Included in P&L)</span>
            <div className="mt-1 font-mono text-xl font-bold text-[#11428F]">{formatUSD(bizTotal)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <span className="text-xs text-slate-500">Total Personal Expenses (Tracked Separately)</span>
            <div className="mt-1 font-mono text-xl font-bold text-amber-700">{formatUSD(persTotal)}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
            {(['All', 'Business', 'Personal'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setExpenseTab(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  expenseTab === tab ? 'bg-[#6A102E] text-white' : 'text-slate-600'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search expenses..."
            className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900"
          />
        </div>

        {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>}

        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Description</th>
                <th className="px-4 py-3 font-medium">Method</th>
                <th className="px-4 py-3 font-medium text-right">Amount</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((exp) => {
                const alreadyRev = dataset.expenses.some((x) => x.reversedId === exp.id);
                return (
                  <tr key={exp.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-[#6A102E]">{exp.expenseCode}</td>
                    <td className="px-4 py-3 font-mono text-slate-600">{exp.date}</td>
                    <td className="px-4 py-3">{exp.expenseType}</td>
                    <td className="px-4 py-3 text-slate-700">{exp.category}</td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs truncate">{exp.description}</td>
                    <td className="px-4 py-3 text-slate-500">{exp.paymentMethod}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">{formatUSD(exp.amount)}</td>
                    <td className="px-4 py-3 text-right">
                      {!exp.isReversal && !alreadyRev ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const acc = dataset.accounts.find((a) => a.id === exp.accountId);
                            await reverseExpenseEntry(actor, exp, acc, dataset.expenses, dataset.accountTransactions);
                            await onRefresh();
                          }}
                          className="text-rose-600 hover:underline cursor-pointer"
                        >
                          Reverse
                        </button>
                      ) : (
                        <span className="text-slate-500">{exp.isReversal ? 'Reversal' : 'Reversed'}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No expense entries recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {showExpModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
            <form onSubmit={handleAddExpense} className="w-full max-w-lg rounded-xl border border-slate-300 bg-white p-6 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h2 className="font-display text-lg font-bold text-slate-900">Log Expense</h2>
                <button type="button" onClick={() => setShowExpModal(false)}>
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Expense Type *</label>
                  <select
                    value={expForm.expenseType}
                    onChange={(e) => {
                      const nextType = e.target.value as 'Business' | 'Personal';
                      setExpForm({
                        ...expForm,
                        expenseType: nextType,
                        category: nextType === 'Business' ? BUSINESS_EXPENSE_CATEGORIES[0] : PERSONAL_EXPENSE_CATEGORIES[0],
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  >
                    <option value="Business">Business</option>
                    <option value="Personal">Personal</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Category *</label>
                  <select
                    value={expForm.category}
                    onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  >
                    {(expForm.expenseType === 'Business' ? BUSINESS_EXPENSE_CATEGORIES : PERSONAL_EXPENSE_CATEGORIES).map(
                      (c) => <option key={c} value={c}>{c}</option>,
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Date *</label>
                  <input type="date" required value={expForm.date} onChange={(e) => setExpForm({ ...expForm, date: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Amount (USD) *</label>
                  <input type="number" required min={1} step="0.01" value={expForm.amount} onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Paid From Account *</label>
                  <select value={expForm.accountId} onChange={(e) => setExpForm({ ...expForm, accountId: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                    {dataset.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Method</label>
                  <select value={expForm.paymentMethod} onChange={(e) => setExpForm({ ...expForm, paymentMethod: e.target.value as PaymentMethod })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                    {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-slate-600 mb-1">Description *</label>
                  <input required value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
                <div className="col-span-2">
                  <label className="block text-slate-600 mb-1">Receipt Attachment</label>
                  <label className="flex items-center justify-between rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-slate-600 cursor-pointer">
                    <span>{expForm.receiptName || 'Upload receipt image'}</span>
                    <Upload className="w-4 h-4 text-[#6A102E]" />
                    <input type="file" onChange={handleReceiptUpload} className="sr-only" />
                  </label>
                </div>
                <div className="col-span-2">
                  <label className="block text-slate-600 mb-1">Notes</label>
                  <input value={expForm.notes} onChange={(e) => setExpForm({ ...expForm, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowExpModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
                <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-5 py-2 font-semibold text-white">{busy ? 'Saving...' : 'Save Expense'}</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // CUSTOMER LEDGER
  // =========================================================================
  if (mode === 'ledger') {
    const range = ledgerStart || ledgerEnd ? { start: ledgerStart || '1900-01-01', end: ledgerEnd || '2999-12-31' } : null;
    const ledger = currentLedgerCustomer
      ? computeCustomerLedger(currentLedgerCustomer, dataset.ledgerEntries, range)
      : null;

    const handleShareLedger = async () => {
      if (!currentLedgerCustomer || !ledger) return;
      const summary = `NEXORA Ledger — ${currentLedgerCustomer.fullName} (${currentLedgerCustomer.customerCode})\nClosing Balance: ${formatUSD(ledger.closingBalance)}`;
      if (navigator.share) {
        await navigator.share({ title: 'NEXORA Customer Ledger', text: summary }).catch(() => undefined);
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(summary);
        setNotice('Ledger summary copied to clipboard.');
      }
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 no-print">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Customer Ledger</h1>
            <p className="text-xs text-slate-500 mt-1">
              Double-entry customer debit/credit statement reconciled with invoices and payments.
            </p>
          </div>
          {currentLedgerCustomer && ledger && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowAdjModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-900 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#6A102E]" /> Adjustment
              </button>
              <button
                type="button"
                onClick={() =>
                  exportCustomerLedgerPdf(
                    currentLedgerCustomer,
                    ledger.rows,
                    ledger.openingBalanceInPeriod,
                    ledger.closingBalance,
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#6A102E] px-3 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> PDF
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print
              </button>
              <button
                type="button"
                onClick={handleShareLedger}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" /> Share
              </button>
            </div>
          )}
        </div>

        {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
        {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>}

        <div className="flex flex-wrap items-center gap-3 no-print">
          <select
            value={currentLedgerCustomer?.id || ''}
            onChange={(e) => onSelectCustomerId?.(e.target.value)}
            className="min-w-[240px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          >
            {activeCustomers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.customerCode} — {c.fullName}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={ledgerStart}
            onChange={(e) => setLedgerStart(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          />
          <input
            type="date"
            value={ledgerEnd}
            onChange={(e) => setLedgerEnd(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          />
        </div>

        {currentLedgerCustomer && ledger ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <span className="text-xs text-slate-500">Opening Balance</span>
                <div className="mt-1 font-mono text-base font-bold text-slate-900">{formatUSD(ledger.openingBalanceInPeriod)}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <span className="text-xs text-slate-500">Total Debits (Billed)</span>
                <div className="mt-1 font-mono text-base font-bold text-[#11428F]">{formatUSD(ledger.totalDebits)}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <span className="text-xs text-slate-500">Total Credits (Paid)</span>
                <div className="mt-1 font-mono text-base font-bold text-emerald-600">{formatUSD(ledger.totalCredits)}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <span className="text-xs text-slate-500">Closing Balance</span>
                <div className="mt-1 font-mono text-base font-bold text-[#6A102E]">{formatUSD(ledger.closingBalance)}</div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Entry ID</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Reference / Reason</th>
                    <th className="px-4 py-3 font-medium text-right">Debit</th>
                    <th className="px-4 py-3 font-medium text-right">Credit</th>
                    <th className="px-4 py-3 font-medium text-right">Running Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledger.rows.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-mono text-slate-600">{r.date}</td>
                      <td className="px-4 py-3 font-mono text-[#6A102E]">{r.entryCode}</td>
                      <td className="px-4 py-3 text-slate-900">{r.entryType}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {r.reference} {r.reason ? `· ${r.reason}` : ''}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[#11428F]">
                        {r.debit > 0 ? formatUSD(r.debit) : '-'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600">
                        {r.credit > 0 ? formatUSD(r.credit) : '-'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatUSD(r.runningBalance)}
                      </td>
                    </tr>
                  ))}
                  {ledger.rows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                        No ledger transactions in this range.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
            Create a customer in CRM to view their individual ledger.
          </div>
        )}

        {showAdjModal && currentLedgerCustomer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
            <form onSubmit={handleAddAdjustment} className="w-full max-w-md rounded-xl border border-slate-300 bg-white p-6 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h2 className="font-display text-lg font-bold text-slate-900">Manual Ledger Adjustment</h2>
                <button type="button" onClick={() => setShowAdjModal(false)}><X className="w-5 h-5 text-slate-500" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Side *</label>
                  <select value={adjForm.side} onChange={(e) => setAdjForm({ ...adjForm, side: e.target.value as 'debit' | 'credit' })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                    <option value="debit">Debit (Increase Receivable)</option>
                    <option value="credit">Credit (Discount / Settlement)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Amount (USD) *</label>
                  <input type="number" required min={1} step="0.01" value={adjForm.amount} onChange={(e) => setAdjForm({ ...adjForm, amount: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Date</label>
                  <input type="date" value={adjForm.date} onChange={(e) => setAdjForm({ ...adjForm, date: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Reference</label>
                  <input value={adjForm.reference} onChange={(e) => setAdjForm({ ...adjForm, reference: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
                <div className="col-span-2">
                  <label className="block text-slate-600 mb-1">Adjustment Reason *</label>
                  <input required value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} placeholder="Required audit explanation" className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowAdjModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
                <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-5 py-2 font-semibold text-white">Post Entry</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // PROFIT & LOSS ACCOUNTING
  // =========================================================================
  if (mode === 'profit_loss') {
    const range = resolveDateRange(pnlPreset, { start: pnlStart, end: pnlEnd });
    const pnl = calculateProfitAndLoss({
      income: dataset.income,
      expenses: dataset.expenses,
      invoices: dataset.invoices,
      customers: dataset.customers,
      ledgerEntries: dataset.ledgerEntries,
      range,
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Profit & Loss Statement</h1>
            <p className="text-xs text-slate-500 mt-1">
              Cash-recognized business income minus business expenses. Advances and invoices are never double-counted.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
            {([
              ['today', 'Daily'],
              ['this_week', 'Weekly'],
              ['this_month', 'Monthly'],
              ['this_year', 'Yearly'],
              ['all', 'All Time'],
              ['custom', 'Custom'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPnlPreset(id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  pnlPreset === id ? 'bg-[#6A102E] text-white' : 'text-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {pnlPreset === 'custom' && (
          <div className="flex flex-wrap gap-3 text-xs">
            <input type="date" value={pnlStart} onChange={(e) => setPnlStart(e.target.value)} className="rounded border border-slate-300 bg-white px-3 py-1.5 text-slate-900" />
            <input type="date" value={pnlEnd} onChange={(e) => setPnlEnd(e.target.value)} className="rounded border border-slate-300 bg-white px-3 py-1.5 text-slate-900" />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <span className="text-xs text-slate-500">Total Business Income (Cash Recognized)</span>
            <div className="mt-2 font-mono text-2xl font-bold text-[#6A102E]">{formatUSD(pnl.totalBusinessIncome)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <span className="text-xs text-slate-500">Total Business Expenses</span>
            <div className="mt-2 font-mono text-2xl font-bold text-[#11428F]">{formatUSD(pnl.totalBusinessExpenses)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <span className="text-xs text-slate-500">Net Business Profit</span>
            <div className={`mt-2 font-mono text-2xl font-bold ${pnl.netBusinessProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {formatUSD(pnl.netBusinessProfit)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <span className="text-xs text-slate-500">Invoiced Revenue (Period)</span>
            <div className="mt-1 font-mono text-lg font-semibold text-slate-900">{formatUSD(pnl.invoicedRevenue)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <span className="text-xs text-slate-500">Unpaid Customer Receivables</span>
            <div className="mt-1 font-mono text-lg font-semibold text-amber-700">{formatUSD(pnl.unpaidReceivables)}</div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <span className="text-xs text-slate-500">Personal Expenses (Excluded from P&L)</span>
            <div className="mt-1 font-mono text-lg font-semibold text-slate-600">{formatUSD(pnl.totalPersonalExpenses)}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Income by Category</h3>
            {pnl.incomeByCategory.map((c) => (
              <div key={c.category} className="flex justify-between text-xs border-b border-slate-100 pb-2">
                <span className="text-slate-600">{c.category}</span>
                <span className="font-mono text-emerald-600">{formatUSD(c.amount)}</span>
              </div>
            ))}
            {pnl.incomeByCategory.length === 0 && <p className="text-xs text-slate-500">No income in this period.</p>}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Business Expenses by Category</h3>
            {pnl.expensesByCategory.map((c) => (
              <div key={c.category} className="flex justify-between text-xs border-b border-slate-100 pb-2">
                <span className="text-slate-600">{c.category}</span>
                <span className="font-mono text-[#11428F]">{formatUSD(c.amount)}</span>
              </div>
            ))}
            {pnl.expensesByCategory.length === 0 && <p className="text-xs text-slate-500">No business expenses in this period.</p>}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // CASH & BANK MANAGEMENT
  // =========================================================================
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Crypto Wallets & Treasury Accounts</h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage Crypto Wallets, Exchanges, and Cold Storage reserves. Wallet transfers never inflate income or expenses.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowTxModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-900 cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4 text-[#6A102E]" />
            Deposit / Withdraw / Transfer
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowAccModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Account
          </button>
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {dataset.accounts.map((acc) => {
          const bal = calculateAccountBalance(acc, dataset.accountTransactions);
          return (
            <div key={acc.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{acc.accountType}</span>
                <span className="font-mono">{acc.accountNumber || '-'}</span>
              </div>
              <div className="font-display text-lg font-bold text-slate-900">{acc.name}</div>
              <div className="font-mono text-2xl font-bold text-[#6A102E] tabular-nums">{formatUSD(bal)}</div>
              <div className="text-[11px] text-slate-500">Opening: {formatUSD(acc.openingBalance)}</div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
          Account Statement & Transaction History
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">TX Code</th>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Account</th>
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">Description</th>
              <th className="px-4 py-3 font-medium text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {dataset.accountTransactions.map((tx) => {
              const inflow = tx.txType === 'Deposit' || tx.txType === 'Transfer In' || tx.txType === 'Income';
              return (
                <tr key={tx.id}>
                  <td className="px-4 py-3 font-mono text-[#6A102E]">{tx.txCode}</td>
                  <td className="px-4 py-3 font-mono text-slate-600">{tx.date}</td>
                  <td className="px-4 py-3 text-slate-900">{tx.accountName}</td>
                  <td className="px-4 py-3 text-slate-600">{tx.txType}</td>
                  <td className="px-4 py-3 text-slate-600">{tx.description}</td>
                  <td className={`px-4 py-3 text-right font-mono tabular-nums ${inflow ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {inflow ? '+' : '-'}{formatUSD(tx.amount)}
                  </td>
                </tr>
              );
            })}
            {dataset.accountTransactions.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">No account movements yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showAccModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={handleCreateAccount} className="w-full max-w-md rounded-xl border border-slate-300 bg-white p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="font-display text-lg font-bold text-slate-900">Add Crypto Wallet / Treasury Account</h2>
              <button type="button" onClick={() => setShowAccModal(false)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Wallet / Account Name *</label>
              <input required value={accForm.name} onChange={(e) => setAccForm({ ...accForm, name: e.target.value })} placeholder="e.g., Binance USDT / Cold Storage BTC" className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Type *</label>
              <select value={accForm.accountType} onChange={(e) => setAccForm({ ...accForm, accountType: e.target.value as AccountType })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                {ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Wallet Address / Network</label>
              <input value={accForm.accountNumber} onChange={(e) => setAccForm({ ...accForm, accountNumber: e.target.value })} placeholder="e.g., TRC20 / ERC20 / BTC address" className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Opening Balance (USD)</label>
              <input type="number" step="0.01" value={accForm.openingBalance} onChange={(e) => setAccForm({ ...accForm, openingBalance: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-mono" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAccModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-5 py-2 font-semibold text-white">Create Account</button>
            </div>
          </form>
        </div>
      )}

      {showTxModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form onSubmit={handleAccountMovement} className="w-full max-w-md rounded-xl border border-slate-300 bg-white p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="font-display text-lg font-bold text-slate-900">Account Movement / Transfer</h2>
              <button type="button" onClick={() => setShowTxModal(false)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Operation</label>
              <select value={txForm.mode} onChange={(e) => setTxForm({ ...txForm, mode: e.target.value as 'Deposit' | 'Withdrawal' | 'Transfer' })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                <option value="Transfer">Inter-Account Transfer</option>
                <option value="Deposit">Owner Deposit</option>
                <option value="Withdrawal">Owner Withdrawal</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">{txForm.mode === 'Transfer' ? 'From Account' : 'Account'}</label>
              <select value={txForm.fromAccountId} onChange={(e) => setTxForm({ ...txForm, fromAccountId: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                {dataset.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            {txForm.mode === 'Transfer' && (
              <div>
                <label className="block text-slate-600 mb-1">To Account</label>
                <select value={txForm.toAccountId} onChange={(e) => setTxForm({ ...txForm, toAccountId: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                  {dataset.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 mb-1">Amount (USD) *</label>
                <input type="number" required min={1} step="0.01" value={txForm.amount} onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-mono" />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Date</label>
                <input type="date" value={txForm.date} onChange={(e) => setTxForm({ ...txForm, date: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
              </div>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Description</label>
              <input value={txForm.description} onChange={(e) => setTxForm({ ...txForm, description: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowTxModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
              <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-5 py-2 font-semibold text-white">Execute</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
