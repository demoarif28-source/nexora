import React, { useEffect, useMemo, useState } from 'react';
import { signOut } from 'firebase/auth';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Briefcase,
  Camera,
  CheckCheck,
  DatabaseBackup,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareMore,
  Receipt,
  RefreshCw,
  Search,
  Shield,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  createDatabaseBackup,
  markAllNotificationsRead,
  markNotificationRead,
  type ActorInfo,
  type ErpDataset,
} from '../services/erpService';
import type { ModuleKey, UserAccount } from '../types/nexora';
import { formatUSD, todayKarachiDate } from '../utils/accounting';
import { AdminDashboardView } from './AdminDashboardView';
import { NexoraEmblem } from './PublicHeaderFooter';
import { CmsAndLeadsView } from './erp/CmsAndLeadsView';
import { CustomersAndProjectsView } from './erp/CustomersAndProjectsView';
import { FinancialModulesView } from './erp/FinancialModulesView';
import { InvoicesAndQuotationsView } from './erp/InvoicesAndQuotationsView';
import { JobsView } from './erp/JobsView';
import { OrdersView } from './erp/OrdersView';
import { ReportsUsersBackupsView } from './erp/ReportsUsersBackupsView';
import { WorkroomsView } from './erp/WorkroomsView';

interface AdminShellProps {
  currentUser: UserAccount;
  dataset: ErpDataset;
  loadingData: boolean;
  onRefresh: () => Promise<void>;
  onNavigatePublic: (path: string) => void;
}

interface NavGroup {
  group: string;
  items: Array<{ id: ModuleKey; label: string; icon: React.ReactNode }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    group: 'Executive',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
      { id: 'orders', label: 'Website Orders', icon: <ShoppingBag className="h-4 w-4" /> },
      { id: 'jobs', label: 'Jobs & $1 Passes', icon: <Briefcase className="h-4 w-4" /> },
      { id: 'workrooms', label: 'Workrooms & Chat', icon: <Camera className="h-4 w-4" /> },
      { id: 'leads', label: 'Leads & Quotes', icon: <MessageSquareMore className="h-4 w-4" /> },
    ],
  },
  {
    group: 'Operations & CRM',
    items: [
      { id: 'customers', label: 'Customers', icon: <Users className="h-4 w-4" /> },
      { id: 'projects', label: 'Projects', icon: <Briefcase className="h-4 w-4" /> },
      { id: 'quotations', label: 'Quotations', icon: <FileSpreadsheet className="h-4 w-4" /> },
      { id: 'invoices', label: 'Invoices', icon: <FileText className="h-4 w-4" /> },
    ],
  },
  {
    group: 'Accounting & Finance',
    items: [
      { id: 'income', label: 'Income', icon: <TrendingUp className="h-4 w-4" /> },
      { id: 'expenses', label: 'Expenses', icon: <TrendingDown className="h-4 w-4" /> },
      { id: 'ledger', label: 'Ledger', icon: <BookOpen className="h-4 w-4" /> },
      { id: 'profit_loss', label: 'Profit & Loss', icon: <Receipt className="h-4 w-4" /> },
      { id: 'accounts', label: 'Crypto Wallets', icon: <Wallet className="h-4 w-4" /> },
      { id: 'reports', label: 'Reports', icon: <BarChart3 className="h-4 w-4" /> },
    ],
  },
  {
    group: 'Administration',
    items: [
      { id: 'cms', label: 'Website CMS', icon: <Globe className="h-4 w-4" /> },
      { id: 'users', label: 'Users & Audit Logs', icon: <Shield className="h-4 w-4" /> },
      { id: 'backups', label: 'Backups & Restore', icon: <DatabaseBackup className="h-4 w-4" /> },
    ],
  },
];

export const AdminShell: React.FC<AdminShellProps> = ({
  currentUser,
  dataset,
  loadingData,
  onRefresh,
  onNavigatePublic,
}) => {
  const isSuperAdmin = currentUser.role === 'super_admin';
  const canAccess = (mod: ModuleKey) =>
    isSuperAdmin ||
    Boolean(currentUser.permissions?.[mod]) ||
    (mod === 'jobs' && Boolean(currentUser.permissions?.orders || currentUser.permissions?.projects)) ||
    (mod === 'workrooms' && Boolean(currentUser.permissions?.orders || currentUser.permissions?.projects));

  const firstAllowedModule = useMemo<ModuleKey>(() => {
    for (const g of NAV_GROUPS) {
      for (const item of g.items) {
        if (canAccess(item.id)) return item.id;
      }
    }
    return 'dashboard';
  }, [currentUser]);

  const [activeModule, setActiveModule] = useState<ModuleKey>(firstAllowedModule);
  const [selectedWorkroomOrderId, setSelectedWorkroomOrderId] = useState<string>('');
  const [ledgerCustomerId, setLedgerCustomerId] = useState<string>('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const actor: ActorInfo = useMemo(
    () => ({
      uid: currentUser.uid,
      email: currentUser.email,
      displayName: currentUser.displayName,
    }),
    [currentUser],
  );

  // Automatic daily cloud snapshot once per day for Super Admin
  useEffect(() => {
    if (!isSuperAdmin || loadingData) return;
    const today = todayKarachiDate();
    const key = 'nexora_last_autobackup';
    if (localStorage.getItem(key) === today) return;
    const alreadyToday = dataset.backups.some(
      (b) => b.backupType === 'auto' && b.label.includes(today),
    );
    if (alreadyToday) {
      localStorage.setItem(key, today);
      return;
    }
    localStorage.setItem(key, today);
    void createDatabaseBackup(actor, dataset, `Daily Auto Backup ${today}`, 'auto')
      .then(() => onRefresh())
      .catch(() => {
        // Ignore silent auto backup errors
      });
  }, [isSuperAdmin, loadingData]);

  // Dynamic deadline & overdue invoice alerts combined with stored notifications
  const computedAlerts = useMemo(() => {
    const today = todayKarachiDate();
    const alerts: Array<{ id: string; title: string; message: string; module: ModuleKey; severity: 'warn' | 'alert' }> = [];

    for (const inv of dataset.invoices) {
      if (
        !inv.deleted &&
        inv.remainingBalance > 0 &&
        inv.status !== 'Paid' &&
        inv.status !== 'Cancelled' &&
        inv.status !== 'Draft' &&
        inv.dueDate < today
      ) {
        alerts.push({
          id: `overdue_${inv.id}`,
          title: `Overdue Invoice ${inv.invoiceNumber}`,
          message: `${inv.customerName} — ${formatUSD(inv.remainingBalance)} past due (${inv.dueDate}).`,
          module: 'invoices',
          severity: 'alert',
        });
      }
    }

    for (const prj of dataset.projects) {
      if (
        !prj.deleted &&
        ['New', 'Pending', 'In Progress', 'Waiting for Client'].includes(prj.status) &&
        prj.deliveryDate <= today
      ) {
        alerts.push({
          id: `deadline_${prj.id}`,
          title: `Project Deadline: ${prj.projectCode}`,
          message: `${prj.title} (${prj.customerName}) target delivery: ${prj.deliveryDate}.`,
          module: 'projects',
          severity: 'warn',
        });
      }
    }

    return alerts;
  }, [dataset.invoices, dataset.projects]);

  const unreadNotifs = dataset.notifications.filter((n) => !n.read);
  const totalNotifCount = unreadNotifs.length + computedAlerts.length;

  // Global ERP Search across all records
  const globalSearchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: Array<{ id: string; badge: string; title: string; sub: string; module: ModuleKey }> = [];

    for (const c of dataset.customers) {
      if (c.deleted) continue;
      if (
        c.fullName.toLowerCase().includes(q) ||
        c.customerCode.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.businessName || '').toLowerCase().includes(q)
      ) {
        results.push({
          id: c.id,
          badge: c.customerCode,
          title: c.fullName,
          sub: `${c.phone}${c.businessName ? ` · ${c.businessName}` : ''}`,
          module: 'customers',
        });
      }
    }

    for (const p of dataset.projects) {
      if (p.deleted) continue;
      if (
        p.title.toLowerCase().includes(q) ||
        p.projectCode.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q)
      ) {
        results.push({
          id: p.id,
          badge: p.projectCode,
          title: p.title,
          sub: `${p.customerName} · ${formatUSD(p.price)} (${p.status})`,
          module: 'projects',
        });
      }
    }

    for (const i of dataset.invoices) {
      if (i.deleted) continue;
      if (i.invoiceNumber.toLowerCase().includes(q) || i.customerName.toLowerCase().includes(q)) {
        results.push({
          id: i.id,
          badge: i.invoiceNumber,
          title: `${i.invoiceNumber} — ${i.customerName}`,
          sub: `Total ${formatUSD(i.totalAmount)} · Balance ${formatUSD(i.remainingBalance)}`,
          module: 'invoices',
        });
      }
    }

    for (const qt of dataset.quotations) {
      if (qt.deleted) continue;
      if (qt.quotationNumber.toLowerCase().includes(q) || qt.customerName.toLowerCase().includes(q)) {
        results.push({
          id: qt.id,
          badge: qt.quotationNumber,
          title: `${qt.quotationNumber} — ${qt.customerName}`,
          sub: `${formatUSD(qt.totalValue)} (${qt.status})`,
          module: 'quotations',
        });
      }
    }

    for (const inc of dataset.income) {
      if (
        inc.incomeCode.toLowerCase().includes(q) ||
        inc.description.toLowerCase().includes(q) ||
        (inc.referenceNumber || '').toLowerCase().includes(q)
      ) {
        results.push({
          id: inc.id,
          badge: inc.incomeCode,
          title: inc.description,
          sub: `Income ${formatUSD(inc.amount)} · ${inc.date}`,
          module: 'income',
        });
      }
    }

    for (const exp of dataset.expenses) {
      if (
        exp.expenseCode.toLowerCase().includes(q) ||
        exp.description.toLowerCase().includes(q) ||
        exp.category.toLowerCase().includes(q)
      ) {
        results.push({
          id: exp.id,
          badge: exp.expenseCode,
          title: exp.description,
          sub: `${exp.expenseType} Expense ${formatUSD(exp.amount)} · ${exp.date}`,
          module: 'expenses',
        });
      }
    }

    for (const ord of dataset.orders) {
      if (
        ord.orderCode.toLowerCase().includes(q) ||
        ord.customerName.toLowerCase().includes(q) ||
        ord.serviceTitle.toLowerCase().includes(q) ||
        (ord.txHash || '').toLowerCase().includes(q)
      ) {
        results.push({
          id: ord.id,
          badge: ord.orderCode,
          title: `${ord.orderCode} — ${ord.serviceTitle}`,
          sub: `${ord.customerName} · ${formatUSD(ord.totalAmount)} (${ord.status})`,
          module: 'orders',
        });
      }
    }

    for (const job of dataset.jobs) {
      if (
        job.jobCode.toLowerCase().includes(q) ||
        job.title.toLowerCase().includes(q) ||
        (job.companyName || '').toLowerCase().includes(q)
      ) {
        results.push({
          id: job.id,
          badge: job.jobCode,
          title: job.title,
          sub: `${job.pricingModel} · ${job.proposalCount || 0} proposals (${job.status})`,
          module: 'jobs',
        });
      }
    }

    return results.slice(0, 14);
  }, [searchQuery, dataset]);

  const handleOpenModule = (mod: ModuleKey) => {
    if (!canAccess(mod)) return;
    setActiveModule(mod);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-slate-900 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Deep Crimson-Burgundy Sidebar Matching Mockup */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#240612] text-white flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 print:hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <NexoraEmblem className="w-7 h-7 shrink-0" />
            <div>
              <div className="font-display text-lg font-extrabold tracking-wider text-white">
                {dataset.settings.companyName || 'NEXORA'}
              </div>
              <div className="text-[10px] text-[#F2B94B]">Accounting & ERP Suite</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="text-slate-300 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((grp) => {
            const visibleItems = grp.items.filter((it) => canAccess(it.id));
            if (!visibleItems.length) return null;
            return (
              <div key={grp.group}>
                <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-rose-200/50">
                  {grp.group}
                </div>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const active = activeModule === item.id;
                    const badgeCount =
                      item.id === 'orders'
                        ? dataset.orders.filter((o) => o.status === 'Pending Payment').length
                        : item.id === 'jobs'
                          ? dataset.freelancerPasses.filter((p) => p.status === 'Pending Verification').length
                          : item.id === 'leads'
                            ? dataset.leads.filter((l) => l.status === 'New').length
                            : 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleOpenModule(item.id)}
                        className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-xs transition cursor-pointer ${
                          active
                            ? 'bg-gradient-to-r from-[#F2B94B] to-[#E5A93B] text-[#1A050D] font-bold shadow-sm'
                            : 'text-slate-200 font-medium hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          {item.icon}
                          {item.label}
                        </span>
                        {badgeCount > 0 && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                              active ? 'bg-[#240612] text-[#F2B94B]' : 'bg-[#F2B94B]/20 text-[#F2B94B]'
                            }`}
                          >
                            {badgeCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3 space-y-2">
          <div className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs">
            <div className="font-semibold text-white truncate">{currentUser.displayName}</div>
            <div className="text-[10px] text-[#F2B94B] uppercase tracking-wider">{currentUser.role}</div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onNavigatePublic('/')}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              <ExternalLink className="h-3 w-3" /> Website
            </button>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-400/30 px-2.5 py-1.5 text-[11px] text-rose-200 hover:bg-rose-500/20 cursor-pointer"
            >
              <LogOut className="h-3 w-3" /> Logout
            </button>
          </div>
        </div>
      </aside>

      {/* Main Light Executive Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md px-4 py-3 sm:px-6 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 flex-1 max-w-xl relative">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:text-slate-900 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customers, projects, invoices, receipts, codes..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-4 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-[#6A102E] focus:bg-white focus:outline-none"
              />
              {searchFocused && searchQuery.trim().length >= 2 && (
                <div className="absolute left-0 right-0 mt-2 rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden z-50 max-h-80 overflow-y-auto">
                  {globalSearchResults.map((res) => (
                    <button
                      key={`${res.module}-${res.id}`}
                      type="button"
                      onMouseDown={() => {
                        handleOpenModule(res.module);
                        setSearchQuery('');
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-slate-50 border-b border-slate-100 last:border-b-0 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">{res.title}</div>
                        <div className="text-[11px] text-slate-500">{res.sub}</div>
                      </div>
                      <span className="rounded bg-[#6A102E]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#6A102E] shrink-0">
                        {res.badge}
                      </span>
                    </button>
                  ))}
                  {!globalSearchResults.length && (
                    <div className="px-4 py-6 text-center text-xs text-slate-400">
                      No matching ERP records found.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loadingData}
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:text-[#6A102E] cursor-pointer"
              title="Refresh live database"
            >
              <RefreshCw className={`h-4 w-4 ${loadingData ? 'animate-spin text-[#6A102E]' : ''}`} />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:text-[#6A102E] cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {totalNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 rounded-full bg-[#6A102E] px-1.5 text-[10px] font-bold text-white">
                    {totalNotifCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 bg-white shadow-2xl z-50 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 text-xs">
                    <span className="font-bold text-slate-900">Notification Center ({totalNotifCount})</span>
                    {unreadNotifs.length > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          await markAllNotificationsRead(dataset.notifications);
                          await onRefresh();
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6A102E] hover:underline"
                      >
                        <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 text-xs">
                    {computedAlerts.map((al) => (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => {
                          handleOpenModule(al.module);
                          setNotifOpen(false);
                        }}
                        className="w-full text-left px-4 py-3 hover:bg-slate-50 flex items-start gap-2.5 bg-amber-50"
                      >
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold text-amber-900">{al.title}</div>
                          <div className="text-[11px] text-slate-600 mt-0.5">{al.message}</div>
                        </div>
                      </button>
                    ))}
                    {dataset.notifications.slice(0, 20).map((n) => (
                      <div
                        key={n.id}
                        className={`px-4 py-3 flex items-start justify-between gap-2 ${
                          n.read ? 'opacity-60' : 'bg-rose-50/40'
                        }`}
                      >
                        <button
                          type="button"
                          className="text-left flex-1"
                          onClick={async () => {
                            if (!n.read) {
                              await markNotificationRead(n.id);
                              await onRefresh();
                            }
                            if (n.relatedModule && canAccess(n.relatedModule as ModuleKey)) {
                              handleOpenModule(n.relatedModule as ModuleKey);
                              setNotifOpen(false);
                            }
                          }}
                        >
                          <div className="font-semibold text-slate-900">{n.title}</div>
                          <div className="text-[11px] text-slate-600 mt-0.5">{n.message}</div>
                        </button>
                        {!n.read && <span className="h-2 w-2 rounded-full bg-[#6A102E] mt-1.5 shrink-0" />}
                      </div>
                    ))}
                    {!computedAlerts.length && !dataset.notifications.length && (
                      <div className="px-4 py-8 text-center text-slate-400">All caught up!</div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="hidden sm:flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
              <div className="h-6 w-6 rounded-full bg-[#6A102E] text-white flex items-center justify-center font-bold text-[11px]">
                {(currentUser.displayName || 'D').slice(0, 1).toUpperCase()}
              </div>
              <span className="font-semibold text-slate-800">{currentUser.displayName || 'David'}</span>
            </div>
          </div>
        </header>

        {/* Workspace Module View */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">
          {activeModule === 'dashboard' && (
            <AdminDashboardView
              dataset={dataset}
              onSelectSection={(sec) => handleOpenModule(sec as ModuleKey)}
              onOpenLedgerForCustomer={(custId) => {
                setLedgerCustomerId(custId);
                if (canAccess('ledger')) setActiveModule('ledger');
              }}
            />
          )}

          {activeModule === 'orders' && (
            <OrdersView
              dataset={dataset}
              actor={actor}
              onRefresh={onRefresh}
              onOpenWorkroom={(orderId) => {
                setSelectedWorkroomOrderId(orderId);
                setActiveModule('workrooms');
              }}
            />
          )}

          {activeModule === 'jobs' && (
            <JobsView
              dataset={dataset}
              actor={actor}
              onRefresh={onRefresh}
              onOpenWorkroom={(orderId) => {
                setSelectedWorkroomOrderId(orderId);
                setActiveModule('workrooms');
              }}
            />
          )}

          {activeModule === 'workrooms' && (
            <WorkroomsView
              dataset={dataset}
              actor={actor}
              initialOrderId={selectedWorkroomOrderId}
            />
          )}

          {(activeModule === 'customers' || activeModule === 'projects') && (
            <CustomersAndProjectsView
              mode={activeModule}
              dataset={dataset}
              actor={actor}
              onRefresh={onRefresh}
              onOpenLedgerForCustomer={(custId) => {
                setLedgerCustomerId(custId);
                if (canAccess('ledger')) setActiveModule('ledger');
              }}
            />
          )}

          {(activeModule === 'income' ||
            activeModule === 'expenses' ||
            activeModule === 'ledger' ||
            activeModule === 'profit_loss' ||
            activeModule === 'accounts') && (
            <FinancialModulesView
              mode={activeModule}
              dataset={dataset}
              actor={actor}
              selectedCustomerId={ledgerCustomerId}
              onSelectCustomerId={setLedgerCustomerId}
              onRefresh={onRefresh}
            />
          )}

          {(activeModule === 'invoices' || activeModule === 'quotations') && (
            <InvoicesAndQuotationsView
              mode={activeModule}
              dataset={dataset}
              actor={actor}
              onRefresh={onRefresh}
            />
          )}

          {(activeModule === 'cms' || activeModule === 'leads') && (
            <CmsAndLeadsView
              mode={activeModule}
              dataset={dataset}
              actor={actor}
              onRefresh={onRefresh}
            />
          )}

          {(activeModule === 'reports' || activeModule === 'users' || activeModule === 'backups') && (
            <ReportsUsersBackupsView
              mode={activeModule}
              dataset={dataset}
              actor={actor}
              currentUser={currentUser}
              onRefresh={onRefresh}
            />
          )}
        </main>
      </div>
    </div>
  );
};
