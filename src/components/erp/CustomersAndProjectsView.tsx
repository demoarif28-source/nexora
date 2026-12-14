import React, { useMemo, useState } from 'react';
import { Eye, Plus, Search, Trash2, Wallet, X } from 'lucide-react';
import {
  createCustomer,
  createProject,
  recordCustomerPayment,
  softDeleteCustomer,
  updateCustomer,
  updateProject,
  type ActorInfo,
  type ErpDataset,
} from '../../services/erpService';
import {
  PAYMENT_METHODS,
  type Customer,
  type PaymentMethod,
  type Project,
  type ProjectCategory,
  type ProjectStatus,
} from '../../types/nexora';
import {
  calculateCustomerSummary,
  calculateProjectFinancials,
  formatUSD,
  todayKarachiDate,
} from '../../utils/accounting';

interface Props {
  mode: 'customers' | 'projects';
  dataset: ErpDataset;
  actor: ActorInfo;
  onRefresh: () => Promise<void>;
  onOpenLedgerForCustomer: (customerId: string) => void;
}

export const CustomersAndProjectsView: React.FC<Props> = ({
  mode,
  dataset,
  actor,
  onRefresh,
  onOpenLedgerForCustomer,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Customer modal state
  const [showCustModal, setShowCustModal] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [custForm, setCustForm] = useState({
    fullName: '',
    businessName: '',
    phone: '',
    whatsapp: '',
    email: '',
    address: '',
    category: 'Corporate',
    registrationDate: todayKarachiDate(),
    notes: '',
    openingBalance: '0',
  });
  const [profileCustomer, setProfileCustomer] = useState<Customer | null>(null);
  const [confirmDeleteCust, setConfirmDeleteCust] = useState<Customer | null>(null);

  // Project modal & payment modal state
  const [showPrjModal, setShowPrjModal] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [prjForm, setPrjForm] = useState({
    customerId: '',
    title: '',
    category: 'Website Development' as ProjectCategory,
    description: '',
    price: '',
    advancePayment: '0',
    accountId: dataset.accounts[0]?.id || '',
    paymentMethod: 'Crypto' as PaymentMethod,
    startDate: todayKarachiDate(),
    deliveryDate: todayKarachiDate(),
    status: 'In Progress' as ProjectStatus,
    internalNotes: '',
  });
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [payModalProject, setPayModalProject] = useState<Project | null>(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    accountId: dataset.accounts[0]?.id || '',
    paymentMethod: 'Crypto' as PaymentMethod,
    referenceNumber: '',
    date: todayKarachiDate(),
    notes: '',
  });

  const activeCustomers = useMemo(
    () => dataset.customers.filter((c) => !c.deleted),
    [dataset.customers],
  );
  const activeProjects = useMemo(
    () => dataset.projects.filter((p) => !p.deleted),
    [dataset.projects],
  );

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeCustomers.filter((c) => {
      if (categoryFilter !== 'All' && c.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        (c.businessName || '').toLowerCase().includes(q) ||
        c.customerCode.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
      );
    });
  }, [activeCustomers, categoryFilter, search]);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProjects.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (statusFilter !== 'All' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.projectCode.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q)
      );
    });
  }, [activeProjects, categoryFilter, statusFilter, search]);

  const openNewCustomer = () => {
    setEditingCustomer(null);
    setCustForm({
      fullName: '',
      businessName: '',
      phone: '',
      whatsapp: '',
      email: '',
      address: '',
      category: 'Corporate',
      registrationDate: todayKarachiDate(),
      notes: '',
      openingBalance: '0',
    });
    setError(null);
    setShowCustModal(true);
  };

  const openEditCustomer = (c: Customer) => {
    setEditingCustomer(c);
    setCustForm({
      fullName: c.fullName,
      businessName: c.businessName || '',
      phone: c.phone,
      whatsapp: c.whatsapp || '',
      email: c.email || '',
      address: c.address || '',
      category: c.category,
      registrationDate: c.registrationDate,
      notes: c.notes || '',
      openingBalance: String(c.openingBalance || 0),
    });
    setError(null);
    setShowCustModal(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custForm.fullName.trim() || !custForm.phone.trim()) {
      setError('Customer name and phone are required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (editingCustomer) {
        await updateCustomer(actor, editingCustomer.id, {
          ...custForm,
          openingBalance: Number(custForm.openingBalance) || 0,
        });
      } else {
        await createCustomer(actor, dataset.customers, {
          ...custForm,
          openingBalance: Number(custForm.openingBalance) || 0,
        });
      }
      setShowCustModal(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save customer.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteCustomer = async () => {
    if (!confirmDeleteCust) return;
    setBusy(true);
    try {
      await softDeleteCustomer(actor, confirmDeleteCust);
      setConfirmDeleteCust(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete customer.');
    } finally {
      setBusy(false);
    }
  };

  const openNewProject = () => {
    setEditingProject(null);
    setPrjForm({
      customerId: activeCustomers[0]?.id || '',
      title: '',
      category: 'Website Development',
      description: '',
      price: '',
      advancePayment: '0',
      accountId: dataset.accounts[0]?.id || '',
      paymentMethod: 'Crypto',
      startDate: todayKarachiDate(),
      deliveryDate: todayKarachiDate(),
      status: 'In Progress',
      internalNotes: '',
    });
    setError(null);
    setShowPrjModal(true);
  };

  const openEditProject = (p: Project) => {
    setEditingProject(p);
    setPrjForm({
      customerId: p.customerId,
      title: p.title,
      category: p.category,
      description: p.description || '',
      price: String(p.price),
      advancePayment: String(p.advancePayment),
      accountId: dataset.accounts[0]?.id || '',
      paymentMethod: 'Crypto',
      startDate: p.startDate,
      deliveryDate: p.deliveryDate,
      status: p.status,
      internalNotes: p.internalNotes || '',
    });
    setError(null);
    setShowPrjModal(true);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const customer = activeCustomers.find((c) => c.id === prjForm.customerId);
    if (!customer) {
      setError('Please select a customer first.');
      return;
    }
    const price = Number(prjForm.price);
    const adv = Number(prjForm.advancePayment) || 0;
    if (!prjForm.title.trim() || !Number.isFinite(price) || price < 0) {
      setError('Enter a valid project title and price.');
      return;
    }
    const advAcc = dataset.accounts.find((a) => a.id === prjForm.accountId) || dataset.accounts[0];
    if (!editingProject && adv > 0 && !advAcc) {
      setError('Create a Crypto Wallet account before recording an advance payment.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      if (editingProject) {
        await updateProject(actor, editingProject.id, {
          title: prjForm.title,
          category: prjForm.category,
          description: prjForm.description,
          price,
          startDate: prjForm.startDate,
          deliveryDate: prjForm.deliveryDate,
          status: prjForm.status,
          internalNotes: prjForm.internalNotes,
        });
      } else {
        await createProject(
          actor,
          dataset.projects,
          dataset.projectPayments,
          dataset.income,
          dataset.ledgerEntries,
          dataset.accountTransactions,
          {
            customerId: customer.id,
            customerName: customer.fullName,
            title: prjForm.title,
            category: prjForm.category,
            description: prjForm.description,
            price,
            advancePayment: adv,
            startDate: prjForm.startDate,
            deliveryDate: prjForm.deliveryDate,
            status: prjForm.status,
            attachments: [],
            internalNotes: prjForm.internalNotes,
          },
          advAcc,
          prjForm.paymentMethod,
        );
      }
      setShowPrjModal(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save project.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordProjectPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalProject) return;
    const customer = activeCustomers.find((c) => c.id === payModalProject.customerId);
    const account = dataset.accounts.find((a) => a.id === payForm.accountId) || dataset.accounts[0];
    const amt = Number(payForm.amount);
    if (!customer || !account || !Number.isFinite(amt) || amt <= 0) {
      setError('Select an account and enter a positive payment amount.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await recordCustomerPayment({
        actor,
        customer,
        project: payModalProject,
        account,
        amount: amt,
        paymentMethod: payForm.paymentMethod,
        referenceNumber: payForm.referenceNumber,
        date: payForm.date,
        notes: payForm.notes,
        existingPayments: dataset.projectPayments,
        existingIncome: dataset.income,
        existingTxs: dataset.accountTransactions,
        existingLedger: dataset.ledgerEntries,
      });
      setPayModalProject(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment recording failed.');
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'customers') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Customer Management (CRM)</h1>
            <p className="text-xs text-slate-500 mt-1">
              Manage clients, corporate accounts, and reconciled USD ($) receivables.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewCustomer}
            className="inline-flex items-center gap-2 rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#82153A] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Customer
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, business, code, or phone..."
              className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 focus:border-[#6A102E] focus:outline-none"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
          >
            <option value="All">All Categories</option>
            <option value="Corporate">Corporate</option>
            <option value="SME">SME</option>
            <option value="International">International</option>
            <option value="Individual">Individual</option>
          </select>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {error}
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">ID</th>
                <th className="px-4 py-3 font-medium">Customer / Business</th>
                <th className="px-4 py-3 font-medium">Contact</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium text-right">Billed</th>
                <th className="px-4 py-3 font-medium text-right">Received</th>
                <th className="px-4 py-3 font-medium text-right">Outstanding</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No customers found. Click “Add Customer” to create your first CRM record.
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((c) => {
                  const sum = calculateCustomerSummary(c, dataset.ledgerEntries, dataset.invoices);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-[#6A102E]">{c.customerCode}</td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{c.fullName}</div>
                        {c.businessName && <div className="text-slate-500">{c.businessName}</div>}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>{c.phone}</div>
                        {c.email && <div className="text-slate-500">{c.email}</div>}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{c.category}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                        {formatUSD(sum.totalBilled)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600">
                        {formatUSD(sum.totalReceived)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700">
                        {formatUSD(sum.outstandingBalance)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => setProfileCustomer(c)}
                          className="text-slate-600 hover:text-slate-900 cursor-pointer"
                          aria-label={`View profile for ${c.fullName}`}
                        >
                          <Eye className="w-4 h-4 inline" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenLedgerForCustomer(c.id)}
                          className="text-[#6A102E] hover:underline cursor-pointer"
                        >
                          Ledger
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditCustomer(c)}
                          className="text-[#11428F] hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCust(c)}
                          className="text-rose-600 hover:text-rose-700 cursor-pointer"
                          aria-label={`Delete ${c.fullName}`}
                        >
                          <Trash2 className="w-4 h-4 inline" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Add/Edit Customer Modal */}
        {showCustModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
            <form
              onSubmit={handleSaveCustomer}
              className="w-full max-w-xl rounded-xl border border-slate-300 bg-white p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {editingCustomer ? `Edit ${editingCustomer.customerCode}` : 'New Customer'}
                </h2>
                <button type="button" onClick={() => setShowCustModal(false)} aria-label="Close modal">
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-600 mb-1">Full Name *</label>
                  <input
                    required
                    value={custForm.fullName}
                    onChange={(e) => setCustForm({ ...custForm, fullName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Business Name</label>
                  <input
                    value={custForm.businessName}
                    onChange={(e) => setCustForm({ ...custForm, businessName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Phone *</label>
                  <input
                    required
                    value={custForm.phone}
                    onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">WhatsApp</label>
                  <input
                    value={custForm.whatsapp}
                    onChange={(e) => setCustForm({ ...custForm, whatsapp: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Email</label>
                  <input
                    type="email"
                    value={custForm.email}
                    onChange={(e) => setCustForm({ ...custForm, email: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Category</label>
                  <select
                    value={custForm.category}
                    onChange={(e) => setCustForm({ ...custForm, category: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  >
                    <option value="Corporate">Corporate</option>
                    <option value="SME">SME</option>
                    <option value="International">International</option>
                    <option value="Individual">Individual</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Registration Date</label>
                  <input
                    type="date"
                    value={custForm.registrationDate}
                    onChange={(e) => setCustForm({ ...custForm, registrationDate: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Opening Balance (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={custForm.openingBalance}
                    onChange={(e) => setCustForm({ ...custForm, openingBalance: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-600 mb-1">Address</label>
                  <input
                    value={custForm.address}
                    onChange={(e) => setCustForm({ ...custForm, address: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-600 mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={custForm.notes}
                    onChange={(e) => setCustForm({ ...custForm, notes: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCustModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#6A102E] px-5 py-2 text-xs font-semibold text-white"
                >
                  {busy ? 'Saving...' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Customer Profile Drawer Modal */}
        {profileCustomer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
            <div className="w-full max-w-2xl rounded-xl border border-slate-300 bg-white p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <span className="font-mono text-xs text-[#6A102E]">{profileCustomer.customerCode}</span>
                  <h2 className="font-display text-xl font-bold text-slate-900">{profileCustomer.fullName}</h2>
                </div>
                <button type="button" onClick={() => setProfileCustomer(null)} aria-label="Close profile">
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
              {(() => {
                const sum = calculateCustomerSummary(profileCustomer, dataset.ledgerEntries, dataset.invoices);
                const custProjects = activeProjects.filter((p) => p.customerId === profileCustomer.id);
                const custIncome = dataset.income.filter((i) => i.customerId === profileCustomer.id);
                return (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-3 gap-3">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <span className="text-slate-500">Total Billed</span>
                        <div className="mt-1 font-mono text-sm font-bold text-slate-900">{formatUSD(sum.totalBilled)}</div>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <span className="text-slate-500">Total Received</span>
                        <div className="mt-1 font-mono text-sm font-bold text-emerald-600">{formatUSD(sum.totalReceived)}</div>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <span className="text-slate-500">Outstanding</span>
                        <div className="mt-1 font-mono text-sm font-bold text-amber-700">{formatUSD(sum.outstandingBalance)}</div>
                      </div>
                    </div>
                    <div>
                      <h3 className="font-semibold text-slate-900 mb-2">Projects ({custProjects.length})</h3>
                      <div className="space-y-1.5">
                        {custProjects.map((p) => (
                          <div key={p.id} className="flex justify-between rounded border border-slate-200 bg-slate-50 px-3 py-2">
                            <span>{p.projectCode} · {p.title} ({p.status})</span>
                            <span className="font-mono text-[#6A102E]">{formatUSD(p.price)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div>
                      <h3 className="font-semibold text-slate-900 mb-2">Payment History ({custIncome.length})</h3>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {custIncome.map((i) => (
                          <div key={i.id} className="flex justify-between rounded border border-slate-200 bg-slate-50 px-3 py-2">
                            <span>{i.date} · {i.incomeCode} · {i.paymentMethod}</span>
                            <span className="font-mono text-emerald-600">{formatUSD(i.amount)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const id = profileCustomer.id;
                    setProfileCustomer(null);
                    onOpenLedgerForCustomer(id);
                  }}
                  className="rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white"
                >
                  Open Full Ledger
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Confirm Delete Customer */}
        {confirmDeleteCust && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
            <div className="w-full max-w-sm rounded-xl border border-slate-300 bg-white p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-slate-900">Archive Customer?</h3>
              <p className="text-xs text-slate-600">
                Archive <strong>{confirmDeleteCust.fullName}</strong> ({confirmDeleteCust.customerCode})? Underlying accounting history and ledger entries are preserved safely.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteCust(null)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteCustomer}
                  disabled={busy}
                  className="rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Confirm Archive
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // PROJECTS MODE
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Project Management</h1>
          <p className="text-xs text-slate-500 mt-1">
            Track delivery milestones, advance payments, partial installments, and remaining USD ($) balances.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewProject}
          className="inline-flex items-center gap-2 rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#82153A] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Project
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects by title, code, or customer..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 focus:border-[#6A102E] focus:outline-none"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
        >
          <option value="All">All Categories</option>
          <option value="Graphic Design">Graphic Design</option>
          <option value="Website Development">Website Development</option>
          <option value="Software Development">Software Development</option>
          <option value="Other Services">Other Services</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
        >
          <option value="All">All Statuses</option>
          {['New', 'Pending', 'In Progress', 'Waiting for Client', 'Completed', 'Delivered', 'Cancelled'].map(
            (st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ),
          )}
        </select>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">ID</th>
              <th className="px-4 py-3 font-medium">Project & Customer</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Timeline</th>
              <th className="px-4 py-3 font-medium text-right">Price</th>
              <th className="px-4 py-3 font-medium text-right">Received</th>
              <th className="px-4 py-3 font-medium text-right">Remaining</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredProjects.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                  No projects found. Create a project or convert an accepted quotation.
                </td>
              </tr>
            ) : (
              filteredProjects.map((p) => {
                const fin = calculateProjectFinancials(p, dataset.projectPayments);
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-[#6A102E]">{p.projectCode}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{p.title}</div>
                      <div className="text-slate-500">{p.customerName}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{p.category}</td>
                    <td className="px-4 py-3 text-slate-700">{p.status}</td>
                    <td className="px-4 py-3 font-mono text-slate-500">
                      {p.startDate} → {p.deliveryDate}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                      {formatUSD(p.price)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600">
                      {formatUSD(fin.totalReceived)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700">
                      {formatUSD(fin.remainingBalance)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPayModalProject(p);
                          setPayForm({
                            amount: String(fin.remainingBalance > 0 ? fin.remainingBalance : ''),
                            accountId: dataset.accounts[0]?.id || '',
                            paymentMethod: 'Crypto',
                            referenceNumber: '',
                            date: todayKarachiDate(),
                            notes: `Payment for ${p.projectCode}`,
                          });
                        }}
                        className="inline-flex items-center gap-1 text-emerald-600 hover:underline cursor-pointer"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        Pay
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedProject(p)}
                        className="text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Transactions
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditProject(p)}
                        className="text-[#11428F] hover:underline cursor-pointer"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Add/Edit Project Modal */}
      {showPrjModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveProject}
            className="w-full max-w-xl rounded-xl border border-slate-300 bg-white p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingProject ? `Edit ${editingProject.projectCode}` : 'Create Project'}
              </h2>
              <button type="button" onClick={() => setShowPrjModal(false)} aria-label="Close">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Customer *</label>
                <select
                  required
                  disabled={!!editingProject}
                  value={prjForm.customerId}
                  onChange={(e) => setPrjForm({ ...prjForm, customerId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                >
                  <option value="">Select Customer</option>
                  {activeCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.customerCode} — {c.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Category *</label>
                <select
                  value={prjForm.category}
                  onChange={(e) => setPrjForm({ ...prjForm, category: e.target.value as ProjectCategory })}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                >
                  <option value="Graphic Design">Graphic Design</option>
                  <option value="Website Development">Website Development</option>
                  <option value="Software Development">Software Development</option>
                  <option value="Other Services">Other Services</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-600 mb-1">Project Title *</label>
                <input
                  required
                  value={prjForm.title}
                  onChange={(e) => setPrjForm({ ...prjForm, title: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Project Price (USD) *</label>
                <input
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  value={prjForm.price}
                  onChange={(e) => setPrjForm({ ...prjForm, price: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-mono"
                />
              </div>
              {!editingProject && (
                <div>
                  <label className="block text-slate-600 mb-1">Advance Received (USD)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={prjForm.advancePayment}
                    onChange={(e) => setPrjForm({ ...prjForm, advancePayment: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-mono"
                  />
                </div>
              )}
              {!editingProject && Number(prjForm.advancePayment) > 0 && (
                <>
                  <div>
                    <label className="block text-slate-600 mb-1">Deposit To Account</label>
                    <select
                      value={prjForm.accountId}
                      onChange={(e) => setPrjForm({ ...prjForm, accountId: e.target.value })}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                    >
                      {dataset.accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Payment Method</label>
                    <select
                      value={prjForm.paymentMethod}
                      onChange={(e) => setPrjForm({ ...prjForm, paymentMethod: e.target.value as PaymentMethod })}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              <div>
                <label className="block text-slate-600 mb-1">Start Date</label>
                <input
                  type="date"
                  value={prjForm.startDate}
                  onChange={(e) => setPrjForm({ ...prjForm, startDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Delivery Date</label>
                <input
                  type="date"
                  value={prjForm.deliveryDate}
                  onChange={(e) => setPrjForm({ ...prjForm, deliveryDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Status</label>
                <select
                  value={prjForm.status}
                  onChange={(e) => setPrjForm({ ...prjForm, status: e.target.value as ProjectStatus })}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                >
                  {['New', 'Pending', 'In Progress', 'Waiting for Client', 'Completed', 'Delivered', 'Cancelled'].map(
                    (st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ),
                  )}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-600 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={prjForm.description}
                  onChange={(e) => setPrjForm({ ...prjForm, description: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-600 mb-1">Internal Notes</label>
                <input
                  value={prjForm.internalNotes}
                  onChange={(e) => setPrjForm({ ...prjForm, internalNotes: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowPrjModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#6A102E] px-5 py-2 text-xs font-semibold text-white"
              >
                {busy ? 'Saving...' : 'Save Project'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Partial Payment Modal */}
      {payModalProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={handleRecordProjectPayment}
            className="w-full max-w-md rounded-xl border border-slate-300 bg-white p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="font-display text-lg font-bold text-slate-900">
                Record Payment — {payModalProject.projectCode}
              </h2>
              <button type="button" onClick={() => setPayModalProject(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Amount (USD) *</label>
              <input
                type="number"
                required
                min={1}
                step="0.01"
                value={payForm.amount}
                onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 mb-1">Account *</label>
                <select
                  value={payForm.accountId}
                  onChange={(e) => setPayForm({ ...payForm, accountId: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                >
                  {dataset.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Method *</label>
                <select
                  value={payForm.paymentMethod}
                  onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value as PaymentMethod })}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 mb-1">Date</label>
                <input
                  type="date"
                  value={payForm.date}
                  onChange={(e) => setPayForm({ ...payForm, date: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">TXID / Reference #</label>
                <input
                  value={payForm.referenceNumber}
                  onChange={(e) => setPayForm({ ...payForm, referenceNumber: e.target.value })}
                  placeholder="Crypto TXID / Hash"
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-600 mb-1">Notes</label>
              <input
                value={payForm.notes}
                onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayModalProject(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#6A102E] px-5 py-2 font-semibold text-white"
              >
                {busy ? 'Recording...' : 'Record Payment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Chronological Project Transactions Modal */}
      {selectedProject && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-300 bg-white p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {selectedProject.projectCode} — Payment History
              </h2>
              <button type="button" onClick={() => setSelectedProject(null)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {dataset.projectPayments
                .filter((pm) => pm.projectId === selectedProject.id)
                .sort((a, b) => a.date.localeCompare(b.date))
                .map((pm) => (
                  <div
                    key={pm.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5"
                  >
                    <div>
                      <div className="font-medium text-slate-900">
                        {pm.date} · {pm.paymentCode} ({pm.paymentMethod})
                      </div>
                      <div className="text-slate-500">
                        Ref: {pm.referenceNumber || '-'} {pm.notes ? `· ${pm.notes}` : ''}
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-emerald-600">{formatUSD(pm.amount)}</span>
                  </div>
                ))}
              {dataset.projectPayments.filter((pm) => pm.projectId === selectedProject.id).length === 0 && (
                <p className="py-6 text-center text-slate-500">No payments recorded against this project yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
