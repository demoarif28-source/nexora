import React, { useMemo, useState } from 'react';
import {
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { DEFAULT_ROLE_PERMISSIONS } from '../../data/defaults';
import {
  createDatabaseBackup,
  createStaffInviteProfile,
  deleteDatabaseBackup,
  restoreDatabaseBackup,
  saveUserRoleAndPermissions,
  type ActorInfo,
  type ErpDataset,
} from '../../services/erpService';
import type { BackupRecord, ModuleKey, UserAccount, UserRole } from '../../types/nexora';
import {
  buildMonthlyCashflowSeries,
  calculateAccountBalance,
  calculateCustomerSummary,
  calculateProfitAndLoss,
  calculateProjectFinancials,
  computeCustomerLedger,
  formatUSD,
  isDateInRange,
  resolveDateRange,
  todayKarachiDate,
  type DateFilterPreset,
} from '../../utils/accounting';
import { exportTablePdf, exportToCsv, exportToExcel } from '../../utils/exporters';

interface Props {
  mode: 'reports' | 'users' | 'backups';
  dataset: ErpDataset;
  actor: ActorInfo;
  currentUser: UserAccount;
  onRefresh: () => Promise<void>;
}

type ReportKey =
  | 'income'
  | 'expenses'
  | 'profit_loss'
  | 'customer_ledger'
  | 'outstanding_balances'
  | 'projects'
  | 'invoices'
  | 'quotations'
  | 'cash_flow'
  | 'account_statement';

const REPORT_LIST: Array<{ id: ReportKey; label: string }> = [
  { id: 'income', label: '1. Income Report' },
  { id: 'expenses', label: '2. Expense Report' },
  { id: 'profit_loss', label: '3. Profit & Loss' },
  { id: 'customer_ledger', label: '4. Customer Ledger' },
  { id: 'outstanding_balances', label: '5. Outstanding Balances' },
  { id: 'projects', label: '6. Project Report' },
  { id: 'invoices', label: '7. Invoice Report' },
  { id: 'quotations', label: '8. Quotation Report' },
  { id: 'cash_flow', label: '9. Cash Flow Report' },
  { id: 'account_statement', label: '10. Account Statement' },
];

const MODULE_LABELS: Array<{ key: ModuleKey; label: string }> = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'orders', label: 'Website Orders' },
  { key: 'jobs', label: 'Jobs & $1 Passes' },
  { key: 'customers', label: 'Customers' },
  { key: 'projects', label: 'Projects' },
  { key: 'income', label: 'Income' },
  { key: 'expenses', label: 'Expenses' },
  { key: 'ledger', label: 'Ledgers' },
  { key: 'invoices', label: 'Invoices' },
  { key: 'quotations', label: 'Quotations' },
  { key: 'profit_loss', label: 'Profit & Loss' },
  { key: 'accounts', label: 'Crypto Wallets' },
  { key: 'cms', label: 'Website CMS' },
  { key: 'leads', label: 'Leads' },
  { key: 'reports', label: 'Reports' },
  { key: 'users', label: 'Users & Logs' },
  { key: 'backups', label: 'Backups' },
];

export const ReportsUsersBackupsView: React.FC<Props> = ({
  mode,
  dataset,
  actor,
  currentUser,
  onRefresh,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // ---------------- REPORTS STATE ----------------
  const [activeReport, setActiveReport] = useState<ReportKey>('income');
  const [preset, setPreset] = useState<DateFilterPreset>('this_month');
  const [customStart, setCustomStart] = useState(todayKarachiDate());
  const [customEnd, setCustomEnd] = useState(todayKarachiDate());
  const [selectedCustId, setSelectedCustId] = useState(
    dataset.customers.find((c) => !c.deleted)?.id || '',
  );
  const [selectedAccId, setSelectedAccId] = useState(dataset.accounts[0]?.id || '');
  const [expenseTypeFilter, setExpenseTypeFilter] = useState<'All' | 'Business' | 'Personal'>('All');

  // ---------------- USERS & LOGS STATE ----------------
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    uid: '',
    email: '',
    displayName: '',
    role: 'staff' as UserRole,
  });
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('staff');
  const [editPerms, setEditPerms] = useState<Record<ModuleKey, boolean>>(DEFAULT_ROLE_PERMISSIONS.staff);
  const [editActive, setEditActive] = useState(true);
  const [logSearch, setLogSearch] = useState('');

  // ---------------- BACKUPS STATE ----------------
  const [backupLabel, setBackupLabel] = useState(`NEXORA Snapshot ${todayKarachiDate()}`);
  const [restoreConfirmBackup, setRestoreConfirmBackup] = useState<BackupRecord | null>(null);

  const today = todayKarachiDate();
  const range = useMemo(
    () => resolveDateRange(preset, { start: customStart, end: customEnd }, today),
    [preset, customStart, customEnd, today],
  );

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4500);
  };

  // ---------------- REPORT BUILDER ----------------
  const reportTable = useMemo(() => {
    const activeCustomers = dataset.customers.filter((c) => !c.deleted);
    const activeProjects = dataset.projects.filter((p) => !p.deleted);
    const activeInvoices = dataset.invoices.filter((i) => !i.deleted);
    const activeQuotes = dataset.quotations.filter((q) => !q.deleted);

    if (activeReport === 'income') {
      const rows = dataset.income.filter((i) => isDateInRange(i.date, range));
      return {
        title: 'Income Report',
        headers: ['Date', 'Code', 'Category', 'Customer / Project', 'Method', 'Amount (USD)'],
        rows: rows.map((r) => [
          r.date,
          r.incomeCode,
          r.category,
          r.customerName || r.description,
          r.paymentMethod,
          formatUSD(r.amount),
        ]),
        raw: rows.map((r) => ({
          Date: r.date,
          Code: r.incomeCode,
          Category: r.category,
          Customer: r.customerName || '',
          Project: r.projectTitle || '',
          Method: r.paymentMethod,
          Reference: r.referenceNumber || '',
          AmountUSD: r.amount,
        })),
      };
    }

    if (activeReport === 'expenses') {
      const rows = dataset.expenses.filter((e) => {
        if (!isDateInRange(e.date, range)) return false;
        if (expenseTypeFilter !== 'All' && e.expenseType !== expenseTypeFilter) return false;
        return true;
      });
      return {
        title: `Expense Report (${expenseTypeFilter})`,
        headers: ['Date', 'Code', 'Type', 'Category', 'Description', 'Amount (USD)'],
        rows: rows.map((r) => [
          r.date,
          r.expenseCode,
          r.expenseType,
          r.category,
          r.description,
          formatUSD(r.amount),
        ]),
        raw: rows.map((r) => ({
          Date: r.date,
          Code: r.expenseCode,
          Type: r.expenseType,
          Category: r.category,
          Description: r.description,
          Method: r.paymentMethod,
          AmountUSD: r.amount,
        })),
      };
    }

    if (activeReport === 'profit_loss') {
      const pnl = calculateProfitAndLoss({
        income: dataset.income,
        expenses: dataset.expenses,
        invoices: dataset.invoices,
        customers: dataset.customers,
        ledgerEntries: dataset.ledgerEntries,
        range,
      });
      const summaryRows: Array<Array<string | number>> = [
        ['Total Business Income', formatUSD(pnl.totalBusinessIncome)],
        ['Total Business Expenses', formatUSD(pnl.totalBusinessExpenses)],
        ['Net Business Profit', formatUSD(pnl.netBusinessProfit)],
        ['Total Personal Expenses (Owner Drawings)', formatUSD(pnl.totalPersonalExpenses)],
        [
          'Net Balance After Personal Expenses',
          formatUSD(pnl.netBusinessProfit - pnl.totalPersonalExpenses),
        ],
        ['Total Billed Invoices', formatUSD(pnl.invoicedRevenue)],
        ['Unpaid Receivables', formatUSD(pnl.unpaidReceivables)],
      ];
      return {
        title: 'Profit & Loss Statement',
        headers: ['Metric', 'Amount (USD)'],
        rows: summaryRows,
        raw: summaryRows.map(([Metric, Amount]) => ({ Metric, Amount })),
      };
    }

    if (activeReport === 'customer_ledger') {
      const cust = activeCustomers.find((c) => c.id === selectedCustId) || activeCustomers[0];
      if (!cust) {
        return { title: 'Customer Ledger', headers: ['Notice'], rows: [['No customers']], raw: [] };
      }
      const ldg = computeCustomerLedger(cust, dataset.ledgerEntries, range);
      return {
        title: `Customer Ledger — ${cust.fullName} (${cust.customerCode})`,
        headers: ['Date', 'Entry Code', 'Type', 'Reference', 'Debit', 'Credit', 'Balance'],
        rows: ldg.rows.map((r) => [
          r.date,
          r.entryCode,
          r.entryType,
          r.reference,
          r.debit ? formatUSD(r.debit) : '-',
          r.credit ? formatUSD(r.credit) : '-',
          formatUSD(r.runningBalance),
        ]),
        raw: ldg.rows.map((r) => ({
          Date: r.date,
          EntryCode: r.entryCode,
          Type: r.entryType,
          Reference: r.reference,
          DebitUSD: r.debit,
          CreditUSD: r.credit,
          BalanceUSD: r.runningBalance,
        })),
      };
    }

    if (activeReport === 'outstanding_balances') {
      const list = activeCustomers
        .map((c) => ({
          c,
          summary: calculateCustomerSummary(c, dataset.ledgerEntries, dataset.invoices),
        }))
        .filter((x) => x.summary.outstandingBalance > 0);
      return {
        title: 'Outstanding Customer Balances',
        headers: ['Code', 'Customer', 'Phone', 'Total Billed', 'Total Received', 'Outstanding Balance'],
        rows: list.map(({ c, summary }) => [
          c.customerCode,
          c.fullName,
          c.phone,
          formatUSD(summary.totalBilled),
          formatUSD(summary.totalReceived),
          formatUSD(summary.outstandingBalance),
        ]),
        raw: list.map(({ c, summary }) => ({
          Code: c.customerCode,
          Customer: c.fullName,
          Phone: c.phone,
          TotalBilledUSD: summary.totalBilled,
          TotalReceivedUSD: summary.totalReceived,
          OutstandingBalanceUSD: summary.outstandingBalance,
        })),
      };
    }

    if (activeReport === 'projects') {
      return {
        title: 'Projects Financial Report',
        headers: ['Code', 'Title', 'Customer', 'Status', 'Price', 'Received', 'Remaining'],
        rows: activeProjects.map((p) => {
          const fin = calculateProjectFinancials(p, dataset.projectPayments);
          return [
            p.projectCode,
            p.title,
            p.customerName,
            p.status,
            formatUSD(p.price),
            formatUSD(fin.totalReceived),
            formatUSD(fin.remainingBalance),
          ];
        }),
        raw: activeProjects.map((p) => {
          const fin = calculateProjectFinancials(p, dataset.projectPayments);
          return {
            Code: p.projectCode,
            Title: p.title,
            Customer: p.customerName,
            Status: p.status,
            PriceUSD: p.price,
            ReceivedUSD: fin.totalReceived,
            RemainingUSD: fin.remainingBalance,
          };
        }),
      };
    }

    if (activeReport === 'invoices') {
      const rows = activeInvoices.filter((i) => isDateInRange(i.invoiceDate, range));
      return {
        title: 'Invoices Report',
        headers: ['Invoice #', 'Date', 'Due Date', 'Customer', 'Total', 'Paid', 'Remaining', 'Status'],
        rows: rows.map((i) => [
          i.invoiceNumber,
          i.invoiceDate,
          i.dueDate,
          i.customerName,
          formatUSD(i.totalAmount),
          formatUSD(i.advanceReceived),
          formatUSD(i.remainingBalance),
          i.status,
        ]),
        raw: rows.map((i) => ({
          InvoiceNumber: i.invoiceNumber,
          InvoiceDate: i.invoiceDate,
          DueDate: i.dueDate,
          Customer: i.customerName,
          TotalUSD: i.totalAmount,
          PaidUSD: i.advanceReceived,
          RemainingUSD: i.remainingBalance,
          Status: i.status,
        })),
      };
    }

    if (activeReport === 'quotations') {
      return {
        title: 'Quotations Report',
        headers: ['Quote #', 'Customer', 'Valid Until', 'Total Value', 'Status'],
        rows: activeQuotes.map((q) => [
          q.quotationNumber,
          q.customerName,
          q.validityDate,
          formatUSD(q.totalValue),
          q.status,
        ]),
        raw: activeQuotes.map((q) => ({
          QuotationNumber: q.quotationNumber,
          Customer: q.customerName,
          ValidUntil: q.validityDate,
          TotalUSD: q.totalValue,
          Status: q.status,
        })),
      };
    }

    if (activeReport === 'cash_flow') {
      const series = buildMonthlyCashflowSeries(dataset.income, dataset.expenses, 12);
      return {
        title: '12-Month Business Cash Flow Report',
        headers: ['Month', 'Income (USD)', 'Business Expense (USD)', 'Net Cash Flow (USD)'],
        rows: series.map((m) => [
          m.month,
          formatUSD(m.income),
          formatUSD(m.expenses),
          formatUSD(m.profit),
        ]),
        raw: series.map((m) => ({
          Month: m.month,
          IncomeUSD: m.income,
          BusinessExpenseUSD: m.expenses,
          NetCashFlowUSD: m.profit,
        })),
      };
    }

    // Account Statement
    const acc = dataset.accounts.find((a) => a.id === selectedAccId) || dataset.accounts[0];
    const txs = acc
      ? dataset.accountTransactions.filter(
          (t) => t.accountId === acc.id && isDateInRange(t.date, range),
        )
      : [];
    const bal = acc ? calculateAccountBalance(acc, dataset.accountTransactions) : 0;
    return {
      title: `Account Statement — ${acc ? `${acc.name} (Current: ${formatUSD(bal)})` : 'All'}`,
      headers: ['Date', 'TX Code', 'Type', 'Reference', 'Description', 'Amount (USD)'],
      rows: txs.map((t) => [
        t.date,
        t.txCode,
        t.txType,
        t.relatedReference || '-',
        t.description,
        formatUSD(t.amount),
      ]),
      raw: txs.map((t) => ({
        Date: t.date,
        Code: t.txCode,
        Type: t.txType,
        Reference: t.relatedReference || '',
        Description: t.description,
        AmountUSD: t.amount,
      })),
    };
  }, [activeReport, dataset, range, selectedCustId, selectedAccId, expenseTypeFilter]);

  // =========================================================================
  // RENDER REPORTS MODE
  // =========================================================================
  if (mode === 'reports') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Financial Reports & Exports</h1>
            <p className="text-xs text-slate-500 mt-1">
              Export live database reports as PDF, Excel (.xlsx), CSV, or Print statements.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                exportTablePdf(
                  reportTable.title,
                  `${range?.start || 'All Time'} to ${range?.end || today}`,
                  reportTable.headers,
                  reportTable.rows,
                  `NEXORA_${activeReport}_${today}`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6A102E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#82153A]"
            >
              <FileText className="h-3.5 w-3.5" /> PDF
            </button>
            <button
              type="button"
              onClick={() =>
                exportToExcel(`NEXORA_${activeReport}_${today}`, reportTable.title, reportTable.raw)
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => exportToCsv(`NEXORA_${activeReport}_${today}`, reportTable.raw)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 hover:bg-slate-100"
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5 print:hidden">
          {REPORT_LIST.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setActiveReport(r.id)}
              className={`rounded-xl px-3 py-2.5 text-left text-xs font-medium transition ${
                activeReport === r.id
                  ? 'bg-[#6A102E] text-white font-semibold'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-xs print:hidden">
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as DateFilterPreset)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-900"
          >
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="this_week">This Week</option>
            <option value="this_month">This Month</option>
            <option value="last_month">Last Month</option>
            <option value="this_year">This Year</option>
            <option value="all">All Time</option>
            <option value="custom">Custom Range</option>
          </select>
          {preset === 'custom' && (
            <>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-900"
              />
              <span className="text-slate-500">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-900"
              />
            </>
          )}

          {activeReport === 'expenses' && (
            <select
              value={expenseTypeFilter}
              onChange={(e) => setExpenseTypeFilter(e.target.value as typeof expenseTypeFilter)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-900"
            >
              <option value="All">All Expenses</option>
              <option value="Business">Business Only</option>
              <option value="Personal">Personal Only</option>
            </select>
          )}

          {activeReport === 'customer_ledger' && (
            <select
              value={selectedCustId}
              onChange={(e) => setSelectedCustId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-900"
            >
              {dataset.customers
                .filter((c) => !c.deleted)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.customerCode} — {c.fullName}
                  </option>
                ))}
            </select>
          )}

          {activeReport === 'account_statement' && (
            <select
              value={selectedAccId}
              onChange={(e) => setSelectedAccId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-900"
            >
              {dataset.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.accountType})
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Report Table */}
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">{reportTable.title}</h2>
              <p className="text-[11px] text-slate-500">
                {reportTable.rows.length} rows · Currency: USD ($) · Generated {today}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  {reportTable.headers.map((h) => (
                    <th key={h} className="px-4 py-3">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportTable.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-4 py-3 text-slate-700 font-mono first:font-sans">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
                {!reportTable.rows.length && (
                  <tr>
                    <td colSpan={reportTable.headers.length} className="px-4 py-10 text-center text-slate-500">
                      No records match the selected date filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // RENDER USERS, PERMISSIONS & ACTIVITY LOGS MODE
  // =========================================================================
  if (mode === 'users') {
    const filteredLogs = dataset.activityLogs.filter((l) => {
      const q = logSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        l.summary.toLowerCase().includes(q) ||
        l.actorEmail.toLowerCase().includes(q) ||
        l.module.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q)
      );
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Staff Access, Roles & Audit Logs</h1>
            <p className="text-xs text-slate-500 mt-1">
              Manage Role-Based Access Control (RBAC), module permissions, and immutable activity history.
            </p>
          </div>
          {currentUser.role === 'super_admin' && (
            <button
              type="button"
              onClick={() => setShowInviteModal(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white"
            >
              <UserPlus className="h-4 w-4" /> Provision Staff Account
            </button>
          )}
        </div>

        {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}
        {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">{notice}</div>}

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Staff Member</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Enabled Modules</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dataset.users.map((u) => {
                const enabledCount = Object.values(u.permissions || {}).filter(Boolean).length;
                return (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{u.displayName}</div>
                      <div className="text-[11px] text-slate-500">{u.email}</div>
                      <div className="font-mono text-[10px] text-slate-500">UID: {u.uid}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded border border-[#6A102E]/25 bg-[#6A102E]/5 px-2 py-0.5 text-[11px] font-medium text-[#6A102E]">
                        <Shield className="h-3 w-3" /> {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={u.active ? 'text-emerald-700' : 'text-rose-600'}>
                        {u.active ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {enabledCount} / {MODULE_LABELS.length} modules
                    </td>
                    <td className="px-4 py-3 text-right">
                      {currentUser.role === 'super_admin' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUser(u);
                            setEditRole(u.role);
                            setEditPerms({ ...DEFAULT_ROLE_PERMISSIONS[u.role], ...(u.permissions || {}) });
                            setEditActive(u.active);
                          }}
                          className="rounded border border-slate-300 px-3 py-1 text-[11px] text-slate-900 hover:bg-slate-100"
                        >
                          Configure Permissions
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!dataset.users.length && (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    Signed in as {currentUser.email} ({currentUser.role}).
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Activity Logs */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-slate-900">Activity Audit Trail</h2>
            <input
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Filter logs by user, module, summary..."
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 w-64"
            />
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 text-xs">
            {filteredLogs.map((l) => (
              <div key={l.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] uppercase text-[#6A102E] mr-2">
                    {l.module} · {l.action}
                  </span>
                  <span className="text-slate-700">{l.summary}</span>
                </div>
                <div className="text-[11px] text-slate-500">{l.actorEmail}</div>
              </div>
            ))}
            {!filteredLogs.length && <div className="py-8 text-center text-slate-500">No audit entries found.</div>}
          </div>
        </div>

        {/* Provision Staff Modal */}
        {showInviteModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError(null);
                try {
                  await createStaffInviteProfile(actor, inviteForm);
                  setShowInviteModal(false);
                  setInviteForm({ uid: '', email: '', displayName: '', role: 'staff' });
                  await onRefresh();
                  showToast('Staff access profile provisioned.');
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Unable to provision staff user.');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full max-w-md rounded-2xl border border-slate-300 bg-white p-6 space-y-3 text-xs"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-slate-900">Provision Staff Access</h3>
                <button type="button" onClick={() => setShowInviteModal(false)}><X className="h-5 w-5 text-slate-500" /></button>
              </div>
              <p className="text-slate-500">
                Ask the team member to create or sign into their verified account on /admin/login and provide their UID, or paste their Firebase Auth UID below.
              </p>
              <input required placeholder="Firebase User UID *" value={inviteForm.uid} onChange={(e) => setInviteForm((f) => ({ ...f, uid: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 font-mono" />
              <input required type="email" placeholder="Staff Email *" value={inviteForm.email} onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
              <input required placeholder="Display Name *" value={inviteForm.displayName} onChange={(e) => setInviteForm((f) => ({ ...f, displayName: e.target.value }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900" />
              <select value={inviteForm.role} onChange={(e) => setInviteForm((f) => ({ ...f, role: e.target.value as UserRole }))} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900">
                <option value="staff">Staff</option>
                <option value="project_manager">Project Manager</option>
                <option value="accountant">Accountant</option>
                <option value="super_admin">Super Admin</option>
              </select>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowInviteModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
                <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-4 py-2 font-semibold text-white">Grant Access</button>
              </div>
            </form>
          </div>
        )}

        {/* Configure User Permissions Modal */}
        {editingUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setError(null);
                try {
                  await saveUserRoleAndPermissions(actor, editingUser, editRole, editPerms, editActive);
                  setEditingUser(null);
                  await onRefresh();
                  showToast(`Updated access permissions for ${editingUser.displayName}.`);
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Unable to save permissions.');
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full max-w-lg rounded-2xl border border-slate-300 bg-white p-6 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-slate-900">Permissions — {editingUser.displayName}</h3>
                <button type="button" onClick={() => setEditingUser(null)}><X className="h-5 w-5 text-slate-500" /></button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Role Preset</label>
                  <select
                    value={editRole}
                    onChange={(e) => {
                      const r = e.target.value as UserRole;
                      setEditRole(r);
                      setEditPerms({ ...DEFAULT_ROLE_PERMISSIONS[r] });
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                  >
                    <option value="super_admin">Super Admin</option>
                    <option value="accountant">Accountant</option>
                    <option value="project_manager">Project Manager</option>
                    <option value="staff">Staff</option>
                  </select>
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2 text-slate-700">
                    <input type="checkbox" checked={editActive} onChange={(e) => setEditActive(e.target.checked)} />
                    Account Active
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                {MODULE_LABELS.map((m) => (
                  <label key={m.key} className="flex items-center gap-2 text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(editPerms[m.key])}
                      onChange={(e) => setEditPerms((p) => ({ ...p, [m.key]: e.target.checked }))}
                    />
                    {m.label}
                  </label>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingUser(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
                <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-4 py-2 font-semibold text-white">Save Permissions</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // RENDER BACKUPS & DATABASE RESTORE MODE
  // =========================================================================
  const downloadBackupJson = (b: BackupRecord) => {
    const blob = new Blob([JSON.stringify(b.snapshotData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${b.label.replace(/[^a-z0-9_-]+/gi, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJsonBackup = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown[]>;
      const count = await restoreDatabaseBackup(actor, parsed, file.name);
      await onRefresh();
      showToast(`Imported and restored ${count} records from ${file.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid backup JSON file.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Backups & Database Recovery</h1>
          <p className="text-xs text-slate-500 mt-1">
            Create cloud snapshots, download offline JSON backups, or restore verified records into Firestore.
          </p>
        </div>
        <label className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-[#6A102E]/35 px-4 py-2 text-xs font-semibold text-[#6A102E] hover:bg-[#6A102E]/5">
          <Upload className="h-4 w-4" /> Upload & Restore JSON
          <input
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImportJsonBackup(f);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">{notice}</div>}

      <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-end gap-3 text-xs">
        <div className="flex-1 min-w-[220px]">
          <label className="block text-slate-500 mb-1">Snapshot Label</label>
          <input
            value={backupLabel}
            onChange={(e) => setBackupLabel(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
          />
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await createDatabaseBackup(actor, dataset, backupLabel, 'manual');
              await onRefresh();
              showToast('Manual database snapshot saved.');
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Backup failed.');
            } finally {
              setBusy(false);
            }
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-[#6A102E] px-4 py-2 font-semibold text-white hover:bg-[#82153A]"
        >
          <DatabaseBackup className="h-4 w-4" /> {busy ? 'Backing up...' : 'Create Backup Now'}
        </button>
      </div>

      <div className="space-y-3">
        {dataset.backups.map((b) => (
          <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-900">{b.label}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] uppercase text-[#6A102E]">
                  {b.backupType}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                By {b.createdByEmail} · Customers: {b.recordCounts?.customers ?? 0} · Projects:{' '}
                {b.recordCounts?.projects ?? 0} · Invoices: {b.recordCounts?.invoices ?? 0} · Income:{' '}
                {b.recordCounts?.income ?? 0} · Expenses: {b.recordCounts?.expenses ?? 0}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadBackupJson(b)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5" /> JSON
              </button>
              <button
                type="button"
                onClick={() => setRestoreConfirmBackup(b)}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-emerald-700 hover:bg-emerald-100"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restore
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteDatabaseBackup(actor, b.id, b.label);
                  await onRefresh();
                }}
                className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
        {!dataset.backups.length && (
          <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-xs text-slate-500">
            No backups recorded yet. Create your first snapshot above.
          </div>
        )}
      </div>

      {restoreConfirmBackup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-amber-500/30 bg-white p-6 space-y-4 text-xs">
            <h3 className="font-display text-lg font-bold text-slate-900">Confirm Database Restore</h3>
            <p className="text-slate-600">
              Restore snapshot <strong className="text-[#6A102E]">{restoreConfirmBackup.label}</strong>? Missing records will be re-created and mutable entity fields will be synced.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestoreConfirmBackup(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  try {
                    const count = await restoreDatabaseBackup(
                      actor,
                      restoreConfirmBackup.snapshotData,
                      restoreConfirmBackup.label,
                    );
                    setRestoreConfirmBackup(null);
                    await onRefresh();
                    showToast(`Restored ${count} records successfully.`);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Restore failed.');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-white"
              >
                {busy ? 'Restoring...' : 'Confirm Restore'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
