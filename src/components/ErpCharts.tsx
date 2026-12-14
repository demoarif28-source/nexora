import React from 'react';
import type {
  ActivityLog,
  Customer,
  ExpenseEntry,
  IncomeEntry,
  Invoice,
  LedgerEntry,
  Project,
} from '../types/nexora';
import {
  buildMonthlyCashflowSeries,
  calculateCustomerSummary,
  formatUSD,
  roundCurrency,
  todayKarachiDate,
  addDaysToDateStr,
} from '../utils/accounting';

interface ChartsProps {
  income: IncomeEntry[];
  expenses: ExpenseEntry[];
  projects: Project[];
  customers: Customer[];
  invoices: Invoice[];
  ledgerEntries: LedgerEntry[];
  activityLogs?: ActivityLog[];
}

export const ErpCharts: React.FC<ChartsProps> = ({
  income,
  expenses,
  projects,
  customers,
  invoices,
  ledgerEntries,
  activityLogs = [],
}) => {
  const today = todayKarachiDate();

  // 1. Daily Income vs Expense (last 7 days PKT)
  const dailySeries = Array.from({ length: 7 }, (_, i) => {
    const d = addDaysToDateStr(today, i - 6);
    const inc = roundCurrency(
      income.filter((x) => x.date === d).reduce((s, x) => s + (Number(x.amount) || 0), 0),
    );
    const exp = roundCurrency(
      expenses
        .filter((x) => x.expenseType === 'Business' && x.date === d)
        .reduce((s, x) => s + (Number(x.amount) || 0), 0),
    );
    return { date: d.slice(5), inc, exp };
  });
  const maxDaily = Math.max(1, ...dailySeries.flatMap((d) => [d.inc, d.exp]));

  // 2. Monthly Income vs Expenses & Net Profit (6 months)
  const monthlySeries = buildMonthlyCashflowSeries(income, expenses, 6, today);
  const maxMonthlyLine = Math.max(
    1,
    ...monthlySeries.flatMap((m) => [m.income, m.expenses]),
  );

  // Build smooth SVG polyline coordinates for Income vs Expenses
  const chartW = 480;
  const chartH = 140;
  const padX = 24;
  const padY = 16;
  const innerW = chartW - padX * 2;
  const innerH = chartH - padY * 2;

  const toCoords = (vals: number[]) =>
    vals.map((v, idx) => {
      const x = padX + (vals.length > 1 ? (idx / (vals.length - 1)) * innerW : innerW / 2);
      const y = padY + innerH - (v / maxMonthlyLine) * innerH;
      return { x, y };
    });

  const incPts = toCoords(monthlySeries.map((m) => m.income));
  const expPts = toCoords(monthlySeries.map((m) => m.expenses));
  const incLine = incPts.map((p) => `${p.x},${p.y}`).join(' ');
  const expLine = expPts.map((p) => `${p.x},${p.y}`).join(' ');
  const incArea = `${padX},${padY + innerH} ${incLine} ${padX + innerW},${padY + innerH}`;

  // 3. Project Status distribution (matching mockup Project Status donut/breakdown)
  const activeProjects = projects.filter((p) => !p.deleted);
  const completedCount = activeProjects.filter((p) =>
    ['Completed', 'Delivered'].includes(p.status),
  ).length;
  const inProgressCount = activeProjects.filter((p) =>
    ['In Progress', 'Waiting for Client'].includes(p.status),
  ).length;
  const pendingCount = activeProjects.filter((p) => ['New', 'Pending'].includes(p.status)).length;
  const totalPrj = Math.max(1, activeProjects.length);
  const completedPct = Math.round((completedCount / totalPrj) * 100);
  const inProgressPct = Math.round((inProgressCount / totalPrj) * 100);
  const pendingPct = Math.max(0, 100 - completedPct - inProgressPct);

  // 4. Customer Payment & Balances (top 5 customers by billed volume)
  const customerBars = customers
    .filter((c) => !c.deleted)
    .map((c) => {
      const sum = calculateCustomerSummary(c, ledgerEntries, invoices);
      return {
        name: c.fullName,
        received: sum.totalReceived,
        outstanding: Math.max(0, sum.outstandingBalance),
        total: sum.totalBilled,
      };
    })
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);
  const maxCustTotal = Math.max(1, ...customerBars.map((c) => c.received + c.outstanding));

  return (
    <div className="space-y-6">
      {/* Row 1: Mockup 3-column analytics strip: Income vs Expenses (wide) + Project Status + Recent Activities */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Income vs Expenses Area Chart */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">Income vs Expenses</h3>
            <div className="flex items-center gap-3 text-[11px] font-medium">
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#6A102E]" /> Income
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#E5A93B]" /> Expenses
              </span>
            </div>
          </div>

          <div className="w-full overflow-hidden">
            <svg viewBox={`0 0 ${chartW} ${chartH + 22}`} className="w-full h-44">
              <defs>
                <linearGradient id="nexoraIncArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6A102E" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#6A102E" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              {[0.25, 0.5, 0.75, 1].map((r) => {
                const y = padY + innerH * (1 - r);
                return (
                  <line
                    key={r}
                    x1={padX}
                    y1={y}
                    x2={chartW - padX}
                    y2={y}
                    stroke="#E2E8F0"
                    strokeDasharray="3 3"
                  />
                );
              })}
              <polygon points={incArea} fill="url(#nexoraIncArea)" />
              <polyline fill="none" stroke="#6A102E" strokeWidth="2.5" points={incLine} />
              <polyline fill="none" stroke="#E5A93B" strokeWidth="2.5" points={expLine} />
              {incPts.map((p, idx) => (
                <circle key={`inc-${idx}`} cx={p.x} cy={p.y} r="3.5" fill="#6A102E" />
              ))}
              {expPts.map((p, idx) => (
                <circle key={`exp-${idx}`} cx={p.x} cy={p.y} r="3.5" fill="#E5A93B" />
              ))}
              {monthlySeries.map((m, idx) => {
                const x =
                  padX +
                  (monthlySeries.length > 1 ? (idx / (monthlySeries.length - 1)) * innerW : innerW / 2);
                return (
                  <text
                    key={m.month}
                    x={x}
                    y={chartH + 14}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px] font-medium"
                  >
                    {m.month.slice(2)}
                  </text>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Project Status Donut Breakdown */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Project Status</h3>
          <div className="flex items-center justify-center gap-5">
            <div className="relative h-28 w-28 shrink-0">
              <svg viewBox="0 0 36 36" className="h-28 w-28 -rotate-90">
                <circle cx="18" cy="18" r="14" fill="none" stroke="#E2E8F0" strokeWidth="4.5" />
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill="none"
                  stroke="#6A102E"
                  strokeWidth="4.5"
                  strokeDasharray={`${completedPct} ${100 - completedPct}`}
                  strokeDashoffset="0"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill="none"
                  stroke="#1D6AD6"
                  strokeWidth="4.5"
                  strokeDasharray={`${inProgressPct} ${100 - inProgressPct}`}
                  strokeDashoffset={-completedPct}
                />
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill="none"
                  stroke="#E5A93B"
                  strokeWidth="4.5"
                  strokeDasharray={`${pendingPct} ${100 - pendingPct}`}
                  strokeDashoffset={-(completedPct + inProgressPct)}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-lg font-extrabold text-slate-900">
                  {activeProjects.length ? `${completedPct}%` : '0%'}
                </span>
                <span className="text-[10px] text-slate-500">Done</span>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#6A102E]" /> Completed
                </span>
                <span className="font-mono font-bold text-slate-900">{completedCount}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#1D6AD6]" /> Active
                </span>
                <span className="font-mono font-bold text-slate-900">{inProgressCount}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#E5A93B]" /> Pending
                </span>
                <span className="font-mono font-bold text-slate-900">{pendingCount}</span>
              </div>
            </div>
          </div>
          <div className="text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            Total Active Portfolio: {activeProjects.length} projects
          </div>
        </div>

        {/* Recent Activities Feed */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Recent Activities</h3>
            <span className="text-[11px] text-slate-500">Live Audit Feed</span>
          </div>
          <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
            {activityLogs.slice(0, 6).map((log) => (
              <div
                key={log.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 truncate">{log.summary}</div>
                  <div className="text-[10px] text-slate-500">
                    {log.module} · {log.action}
                  </div>
                </div>
                <span className="rounded bg-[#6A102E]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#6A102E] shrink-0">
                  {log.action}
                </span>
              </div>
            ))}
            {activityLogs.length === 0 && (
              <div className="py-10 text-center text-xs text-slate-400">
                No recent system activities logged yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Daily Bars + Customer Receivables Breakdown */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Daily Cashflow (7 Days)</h3>
            <span className="text-xs text-slate-500">Crimson: Income · Gold: Expense</span>
          </div>
          <div className="flex items-end justify-between gap-2 h-40 pt-4">
            {dailySeries.map((d) => (
              <div key={d.date} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                <div className="w-full flex items-end justify-center gap-1 h-28">
                  <div
                    title={`Income: ${formatUSD(d.inc)}`}
                    className="w-2.5 sm:w-3.5 rounded-t bg-[#6A102E] transition-all"
                    style={{ height: `${Math.max(4, (d.inc / maxDaily) * 100)}%` }}
                  />
                  <div
                    title={`Expense: ${formatUSD(d.exp)}`}
                    className="w-2.5 sm:w-3.5 rounded-t bg-[#E5A93B] transition-all"
                    style={{ height: `${Math.max(4, (d.exp / maxDaily) * 100)}%` }}
                  />
                </div>
                <span className="font-mono text-[11px] text-slate-500">{d.date}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">Customer Payments vs Outstanding</h3>
            <span className="text-xs text-slate-500">Emerald: Paid · Amber: Due</span>
          </div>
          {customerBars.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No customer billing records yet. Add a customer and project to view payment distribution.
            </div>
          ) : (
            <div className="space-y-3.5 pt-1">
              {customerBars.map((c) => {
                const paidPct = (c.received / maxCustTotal) * 100;
                const duePct = (c.outstanding / maxCustTotal) * 100;
                return (
                  <div key={c.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 truncate max-w-[180px]">{c.name}</span>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {formatUSD(c.received)} / {formatUSD(c.received + c.outstanding)}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                      <div className="h-full bg-emerald-600" style={{ width: `${paidPct}%` }} />
                      <div className="h-full bg-[#E5A93B]" style={{ width: `${duePct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
