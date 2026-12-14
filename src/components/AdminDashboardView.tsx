import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  FilePlus2,
  Receipt,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import type { ErpDataset } from '../services/erpService';
import {
  calculateProjectFinancials,
  computeCustomerLedger,
  formatUSD,
  isDateInRange,
  resolveDateRange,
  roundCurrency,
  todayKarachiDate,
  type DateFilterPreset,
} from '../utils/accounting';
import { ErpCharts } from './ErpCharts';

interface AdminDashboardViewProps {
  dataset: ErpDataset;
  onSelectSection: (section: string) => void;
  onOpenLedgerForCustomer?: (customerId: string) => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  dataset,
  onSelectSection,
  onOpenLedgerForCustomer,
}) => {
  const [preset, setPreset] = useState<DateFilterPreset>('this_month');
  const [customStart, setCustomStart] = useState(todayKarachiDate());
  const [customEnd, setCustomEnd] = useState(todayKarachiDate());

  const today = todayKarachiDate();
  const thisMonthRange = resolveDateRange('this_month', undefined, today);
  const activeRange = useMemo(
    () => resolveDateRange(preset, { start: customStart, end: customEnd }, today),
    [preset, customStart, customEnd, today],
  );

  const monthlyIncome = roundCurrency(
    dataset.income
      .filter((i) => isDateInRange(i.date, thisMonthRange))
      .reduce((s, i) => s + (Number(i.amount) || 0), 0),
  );
  const monthlyExpenses = roundCurrency(
    dataset.expenses
      .filter((e) => e.expenseType === 'Business' && isDateInRange(e.date, thisMonthRange))
      .reduce((s, e) => s + (Number(e.amount) || 0), 0),
  );

  const periodIncome = roundCurrency(
    dataset.income
      .filter((i) => isDateInRange(i.date, activeRange))
      .reduce((s, i) => s + (Number(i.amount) || 0), 0),
  );
  const periodExpenses = roundCurrency(
    dataset.expenses
      .filter((e) => e.expenseType === 'Business' && isDateInRange(e.date, activeRange))
      .reduce((s, e) => s + (Number(e.amount) || 0), 0),
  );
  const periodProfit = roundCurrency(periodIncome - periodExpenses);

  const todayIncome = roundCurrency(
    dataset.income.filter((i) => i.date === today).reduce((s, i) => s + (Number(i.amount) || 0), 0),
  );
  const todayExpenses = roundCurrency(
    dataset.expenses
      .filter((e) => e.expenseType === 'Business' && e.date === today)
      .reduce((s, e) => s + (Number(e.amount) || 0), 0),
  );

  const activeCustomers = dataset.customers.filter((c) => !c.deleted);
  const activeProjects = dataset.projects.filter(
    (p) => !p.deleted && ['New', 'Pending', 'In Progress', 'Waiting for Client'].includes(p.status),
  );
  const completedProjects = dataset.projects.filter(
    (p) => !p.deleted && ['Completed', 'Delivered'].includes(p.status),
  ).length;
  const newLeads = dataset.leads.filter((l) => l.status === 'New').length;

  const previewCustomer = activeCustomers[0] || null;
  const previewLedger = useMemo(
    () => (previewCustomer ? computeCustomerLedger(previewCustomer, dataset.ledgerEntries, null) : null),
    [previewCustomer, dataset.ledgerEntries],
  );

  const presets: Array<{ id: DateFilterPreset; label: string }> = [
    { id: 'today', label: 'Today' },
    { id: 'yesterday', label: 'Yesterday' },
    { id: 'this_week', label: 'This Week' },
    { id: 'this_month', label: 'This Month' },
    { id: 'last_month', label: 'Last Month' },
    { id: 'this_year', label: 'This Year' },
    { id: 'all', label: 'All Time' },
    { id: 'custom', label: 'Custom' },
  ];

  // Top 4 Mockup-Matched Vibrant Gradient KPI Cards
  const heroKpis = [
    {
      label: 'Total Revenue',
      value: formatUSD(periodIncome),
      sub: `Today: ${formatUSD(todayIncome)}`,
      gradient: 'bg-gradient-to-br from-[#6A102E] to-[#9E1C44] text-white',
      icon: <TrendingUp className="h-6 w-6 text-white/85" />,
      go: 'income',
    },
    {
      label: 'Total Expenses',
      value: formatUSD(periodExpenses),
      sub: `Today: ${formatUSD(todayExpenses)}`,
      gradient: 'bg-gradient-to-br from-[#B97B12] to-[#E5A93B] text-white',
      icon: <Wallet className="h-6 w-6 text-white/85" />,
      go: 'expenses',
    },
    {
      label: 'Net Profit',
      value: formatUSD(periodProfit),
      sub: `Monthly Net: ${formatUSD(roundCurrency(monthlyIncome - monthlyExpenses))}`,
      gradient: 'bg-gradient-to-br from-[#5B136B] to-[#8C1D82] text-white',
      icon: <BarChart3 className="h-6 w-6 text-white/85" />,
      go: 'profit_loss',
    },
    {
      label: 'Total Customers',
      value: String(activeCustomers.length),
      sub: `New Leads: ${newLeads}`,
      gradient: 'bg-gradient-to-br from-[#11428F] to-[#1D6AD6] text-white',
      icon: <Users className="h-6 w-6 text-white/85" />,
      go: 'customers',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900">Admin Dashboard</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live database metrics calculated from reconciled USD ($) transactions (Asia/Karachi).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                preset === p.id
                  ? 'bg-[#6A102E] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-sm">
          <label className="text-slate-700 font-medium">
            From:
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="ml-2 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-slate-900"
            />
          </label>
          <label className="text-slate-700 font-medium">
            To:
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="ml-2 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-slate-900"
            />
          </label>
        </div>
      )}

      {/* 4 Mockup-Matched Gradient KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {heroKpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => onSelectSection(kpi.go)}
            className={`text-left rounded-xl p-5 shadow-md hover:shadow-lg transition-all cursor-pointer ${kpi.gradient}`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-white/90">{kpi.label}</span>
              {kpi.icon}
            </div>
            <div className="mt-2 font-mono text-2xl font-extrabold tabular-nums">
              {kpi.value}
            </div>
            <div className="mt-1.5 text-[11px] text-white/80 font-medium">{kpi.sub}</div>
          </button>
        ))}
      </div>

      {/* Main Charts Row */}
      <ErpCharts
        income={dataset.income}
        expenses={dataset.expenses}
        projects={dataset.projects}
        customers={dataset.customers}
        invoices={dataset.invoices}
        ledgerEntries={dataset.ledgerEntries}
        activityLogs={dataset.activityLogs}
      />

      {/* Bottom Executive Operations Strip Matching Mockup */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-12">
        {/* Expense Tracker Summary */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Expense Tracker</h3>
            <TrendingDown className="h-4 w-4 text-[#B97B12]" />
          </div>
          <div>
            <div className="font-mono text-xl font-extrabold text-slate-900">
              {formatUSD(monthlyExpenses)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">Business Expense This Month</div>
          </div>
          <button
            type="button"
            onClick={() => onSelectSection('expenses')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6A102E] hover:underline cursor-pointer"
          >
            Manage Expenses <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Profit & Loss Quick Card */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Profit & Loss Report</h3>
            <Receipt className="h-4 w-4 text-emerald-600" />
          </div>
          <div>
            <div
              className={`font-mono text-xl font-extrabold ${
                periodProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {formatUSD(periodProfit)}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">Net Operating Balance</div>
          </div>
          <button
            type="button"
            onClick={() => onSelectSection('profit_loss')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6A102E] hover:underline cursor-pointer"
          >
            Open P&L Statement <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Recent Projects Card */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Recent Projects</h3>
            <Briefcase className="h-4 w-4 text-[#11428F]" />
          </div>
          {activeProjects[0] ? (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-900 truncate">{activeProjects[0].title}</div>
              <div className="text-[11px] text-slate-500">
                {activeProjects[0].status} · {completedProjects} completed
              </div>
              {(() => {
                const fin = calculateProjectFinancials(activeProjects[0], dataset.projectPayments);
                const pct =
                  activeProjects[0].price > 0
                    ? Math.min(100, Math.round((fin.totalReceived / activeProjects[0].price) * 100))
                    : 0;
                return (
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-[#1D6AD6]" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="font-mono text-[10px] font-bold text-slate-700">{pct}%</span>
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="text-xs text-slate-500">
              {completedProjects} completed · Ready for new client project
            </div>
          )}
          <button
            type="button"
            onClick={() => onSelectSection('projects')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6A102E] hover:underline cursor-pointer"
          >
            View All Projects <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Reports & Invoices Action Card */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Invoices & Reports</h3>
            <FilePlus2 className="h-4 w-4 text-[#6A102E]" />
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Issue USD ($) invoices or export PDF & Excel accounting statements.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onSelectSection('invoices')}
              className="rounded-lg bg-[#6A102E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#82153A] cursor-pointer"
            >
              Create Invoice
            </button>
            <button
              type="button"
              onClick={() => onSelectSection('reports')}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              View Reports
            </button>
          </div>
        </div>
      </div>

      {/* Live Customer Ledger Preview Card Matching Mockup */}
      {previewCustomer && previewLedger && (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-[#6A102E] px-5 py-3.5 text-white">
            <div>
              <h3 className="font-display text-sm font-bold">Customer Ledger Snapshot</h3>
              <p className="text-[11px] text-rose-100">
                Customer: {previewCustomer.fullName} ({previewCustomer.customerCode})
              </p>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-rose-200">Outstanding</div>
                <div className="font-mono text-sm font-extrabold text-[#F2B94B]">
                  {formatUSD(previewLedger.closingBalance)}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onOpenLedgerForCustomer
                    ? onOpenLedgerForCustomer(previewCustomer.id)
                    : onSelectSection('ledger')
                }
                className="rounded-lg bg-[#F2B94B] px-3 py-1.5 text-xs font-bold text-[#1A050D] hover:bg-[#F7CA6E] cursor-pointer"
              >
                View Full Ledger →
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Date</th>
                  <th className="px-4 py-2.5 font-semibold">Entry</th>
                  <th className="px-4 py-2.5 font-semibold">Description</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewLedger.rows.slice(-4).map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-mono text-slate-600">{r.date}</td>
                    <td className="px-4 py-2.5 font-mono text-[#6A102E]">{r.entryCode}</td>
                    <td className="px-4 py-2.5 text-slate-800">{r.reference || r.entryType}</td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono font-semibold ${
                        r.credit > 0 ? 'text-emerald-600' : 'text-rose-600'
                      }`}
                    >
                      {r.credit > 0 ? `+${formatUSD(r.credit)}` : `-${formatUSD(r.debit)}`}
                    </td>
                  </tr>
                ))}
                {previewLedger.rows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                      No ledger entries recorded for this customer yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
