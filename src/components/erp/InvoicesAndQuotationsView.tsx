import React, { useState } from 'react';
import { ArrowRightCircle, Download, Eye, Plus, Printer, Share2, Wallet, X } from 'lucide-react';
import {
  createInvoice,
  createProject,
  createQuotation,
  recordCustomerPayment,
  updateInvoice,
  updateQuotation,
  type ActorInfo,
  type ErpDataset,
} from '../../services/erpService';
import {
  PAYMENT_METHODS,
  type Invoice,
  type InvoiceStatus,
  type PaymentMethod,
  type Quotation,
  type QuotationStatus,
} from '../../types/nexora';
import {
  addDaysToDateStr,
  calculateDocumentTotals,
  deriveInvoiceStatus,
  formatUSD,
  roundCurrency,
  todayKarachiDate,
} from '../../utils/accounting';
import { exportInvoiceOrQuotePdf } from '../../utils/exporters';

interface Props {
  mode: 'invoices' | 'quotations';
  dataset: ErpDataset;
  actor: ActorInfo;
  onRefresh: () => Promise<void>;
}

export const InvoicesAndQuotationsView: React.FC<Props> = ({
  mode,
  dataset,
  actor,
  onRefresh,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const activeCustomers = dataset.customers.filter((c) => !c.deleted);
  const activeProjects = dataset.projects.filter((p) => !p.deleted);

  // Invoice Modal
  const [showInvModal, setShowInvModal] = useState(false);
  const [invForm, setInvForm] = useState({
    customerId: activeCustomers[0]?.id || '',
    projectId: '',
    invoiceDate: todayKarachiDate(),
    dueDate: addDaysToDateStr(todayKarachiDate(), 14),
    discount: '0',
    taxRate: '0',
    status: 'Unpaid' as InvoiceStatus,
    terms: 'Payment due within 14 days via Crypto only (USDT, BTC, ETH, USDC).',
    items: [{ description: 'Software / Web Engineering Services', quantity: 1, unitPrice: 100000 }],
  });
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [payInvModal, setPayInvModal] = useState<Invoice | null>(null);
  const [payForm, setPayForm] = useState({
    amount: '',
    accountId: dataset.accounts[0]?.id || '',
    paymentMethod: 'Crypto' as PaymentMethod,
    referenceNumber: '',
    date: todayKarachiDate(),
  });

  // Quotation Modal
  const [showQtnModal, setShowQtnModal] = useState(false);
  const [editingQuote, setEditingQuote] = useState<Quotation | null>(null);
  const [qtnForm, setQtnForm] = useState({
    customerId: '',
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    validityDate: addDaysToDateStr(todayKarachiDate(), 15),
    discount: '0',
    taxRate: '0',
    status: 'Draft' as QuotationStatus,
    terms: 'Quotation valid for 15 days. 50% advance initiates design and engineering.',
    items: [{ description: 'Custom Corporate Website & Brand Identity', quantity: 1, unitPrice: 125000 }],
  });

  const handleSaveInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const customer = activeCustomers.find((c) => c.id === invForm.customerId);
    if (!customer) {
      setError('Select a customer first.');
      return;
    }
    const project = activeProjects.find((p) => p.id === invForm.projectId);
    const calc = calculateDocumentTotals(invForm.items, Number(invForm.discount), Number(invForm.taxRate));
    const derived = deriveInvoiceStatus(calc.totalAmount, 0, invForm.dueDate, invForm.status);

    setBusy(true);
    setError(null);
    try {
      await createInvoice(actor, dataset.invoices, dataset.ledgerEntries, {
        customerId: customer.id,
        customerName: customer.fullName,
        projectId: project?.id || '',
        projectTitle: project?.title || '',
        invoiceDate: invForm.invoiceDate,
        dueDate: invForm.dueDate,
        items: calc.items,
        subtotal: calc.subtotal,
        discount: calc.discount,
        taxRate: calc.taxRate,
        taxAmount: calc.taxAmount,
        totalAmount: calc.totalAmount,
        advanceReceived: 0,
        remainingBalance: calc.totalAmount,
        status: derived,
        terms: invForm.terms,
      });
      setShowInvModal(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create invoice.');
    } finally {
      setBusy(false);
    }
  };

  const handlePayInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvModal) return;
    const customer = activeCustomers.find((c) => c.id === payInvModal.customerId);
    const project = activeProjects.find((p) => p.id === payInvModal.projectId);
    const account = dataset.accounts.find((a) => a.id === payForm.accountId) || dataset.accounts[0];
    const amt = Number(payForm.amount);
    if (!customer || !account || !Number.isFinite(amt) || amt <= 0) {
      setError('Valid customer, account, and positive amount are required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await recordCustomerPayment({
        actor,
        customer,
        project,
        invoice: payInvModal,
        account,
        amount: amt,
        paymentMethod: payForm.paymentMethod,
        referenceNumber: payForm.referenceNumber,
        date: payForm.date,
        notes: `Settlement for ${payInvModal.invoiceNumber}`,
        existingPayments: dataset.projectPayments,
        existingIncome: dataset.income,
        existingTxs: dataset.accountTransactions,
        existingLedger: dataset.ledgerEntries,
      });
      setPayInvModal(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    const cust = activeCustomers.find((c) => c.id === qtnForm.customerId);
    const custName = cust?.fullName || qtnForm.customerName.trim();
    if (!custName) {
      setError('Enter or select a customer name.');
      return;
    }
    const calc = calculateDocumentTotals(qtnForm.items, Number(qtnForm.discount), Number(qtnForm.taxRate));
    setBusy(true);
    setError(null);
    try {
      if (editingQuote) {
        await updateQuotation(actor, editingQuote.id, {
          customerId: cust?.id || editingQuote.customerId || '',
          customerName: custName,
          customerPhone: cust?.phone || qtnForm.customerPhone,
          customerEmail: cust?.email || qtnForm.customerEmail,
          items: calc.items,
          subtotal: calc.subtotal,
          discount: calc.discount,
          taxRate: calc.taxRate,
          taxAmount: calc.taxAmount,
          totalValue: calc.totalAmount,
          validityDate: qtnForm.validityDate,
          status: qtnForm.status,
          terms: qtnForm.terms,
        });
      } else {
        await createQuotation(actor, dataset.quotations, {
          customerId: cust?.id || '',
          customerName: custName,
          customerPhone: cust?.phone || qtnForm.customerPhone,
          customerEmail: cust?.email || qtnForm.customerEmail,
          items: calc.items,
          subtotal: calc.subtotal,
          discount: calc.discount,
          taxRate: calc.taxRate,
          taxAmount: calc.taxAmount,
          totalValue: calc.totalAmount,
          validityDate: qtnForm.validityDate,
          status: qtnForm.status,
          terms: qtnForm.terms,
        });
      }
      setShowQtnModal(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save quotation.');
    } finally {
      setBusy(false);
    }
  };

  const handleConvertQuoteToProject = async (q: Quotation) => {
    const cust = activeCustomers.find((c) => c.id === q.customerId) || activeCustomers[0];
    if (!cust) {
      setError('Assign a registered CRM customer to this quotation before converting to a project.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const prjId = await createProject(
        actor,
        dataset.projects,
        dataset.projectPayments,
        dataset.income,
        dataset.ledgerEntries,
        dataset.accountTransactions,
        {
          customerId: cust.id,
          customerName: cust.fullName,
          title: q.items[0]?.description || `Project from ${q.quotationNumber}`,
          category: 'Software Development',
          description: q.items.map((it) => `${it.description} (${it.quantity})`).join(', '),
          price: q.totalValue,
          advancePayment: 0,
          startDate: todayKarachiDate(),
          deliveryDate: q.validityDate,
          status: 'New',
          attachments: [],
          internalNotes: `Converted from ${q.quotationNumber}`,
        },
      );
      await updateQuotation(actor, q.id, { status: 'Accepted', convertedProjectId: prjId });
      setNotice(`Converted ${q.quotationNumber} into a live Project.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleConvertQuoteToInvoice = async (q: Quotation) => {
    const cust = activeCustomers.find((c) => c.id === q.customerId) || activeCustomers[0];
    if (!cust) {
      setError('Assign a registered CRM customer before converting to an invoice.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const invId = await createInvoice(actor, dataset.invoices, dataset.ledgerEntries, {
        customerId: cust.id,
        customerName: cust.fullName,
        projectId: q.convertedProjectId || '',
        projectTitle: q.items[0]?.description || '',
        invoiceDate: todayKarachiDate(),
        dueDate: addDaysToDateStr(todayKarachiDate(), 14),
        items: q.items,
        subtotal: q.subtotal,
        discount: q.discount,
        taxRate: q.taxRate,
        taxAmount: q.taxAmount,
        totalAmount: q.totalValue,
        advanceReceived: 0,
        remainingBalance: q.totalValue,
        status: 'Unpaid',
        terms: q.terms,
      });
      await updateQuotation(actor, q.id, { status: 'Accepted', convertedInvoiceId: invId });
      setNotice(`Converted ${q.quotationNumber} into an active Invoice.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invoice conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'invoices') {
    const activeInvoices = dataset.invoices.filter((i) => !i.deleted);
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">Invoice Management</h1>
            <p className="text-xs text-slate-500 mt-1">
              Luxury USD ($) invoices with automated ledger posting, PDF export, and payment tracking.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowInvModal(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create Invoice
          </button>
        </div>

        {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>}

        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Invoice #</th>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Date / Due</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Total</th>
                <th className="px-4 py-3 font-medium text-right">Paid</th>
                <th className="px-4 py-3 font-medium text-right">Balance</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeInvoices.map((inv) => {
                const cust = activeCustomers.find((c) => c.id === inv.customerId);
                return (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-[#6A102E]">{inv.invoiceNumber}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{inv.customerName}</div>
                      {inv.projectTitle && <div className="text-slate-500">{inv.projectTitle}</div>}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {inv.invoiceDate} → {inv.dueDate}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{inv.status}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">{formatUSD(inv.totalAmount)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-600">{formatUSD(inv.advanceReceived)}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700">{formatUSD(inv.remainingBalance)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button type="button" onClick={() => setPreviewInvoice(inv)} className="text-slate-600 hover:text-slate-900 cursor-pointer" aria-label={`Preview ${inv.invoiceNumber}`}>
                        <Eye className="w-4 h-4 inline" />
                      </button>
                      <button
                        type="button"
                        onClick={() => exportInvoiceOrQuotePdf('INVOICE', inv, dataset.settings, cust)}
                        className="text-[#6A102E] hover:underline cursor-pointer"
                      >
                        PDF
                      </button>
                      {inv.remainingBalance > 0 && inv.status !== 'Cancelled' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayInvModal(inv);
                            setPayForm({
                              amount: String(inv.remainingBalance),
                              accountId: dataset.accounts[0]?.id || '',
                              paymentMethod: 'Crypto',
                              referenceNumber: '',
                              date: todayKarachiDate(),
                            });
                          }}
                          className="inline-flex items-center gap-1 text-emerald-600 hover:underline cursor-pointer"
                        >
                          <Wallet className="w-3.5 h-3.5" /> Pay
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {activeInvoices.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No invoices generated yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Create Invoice Modal */}
        {showInvModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
            <form onSubmit={handleSaveInvoice} className="w-full max-w-2xl rounded-xl border border-slate-300 bg-white p-6 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h2 className="font-display text-lg font-bold text-slate-900">Create Luxury Invoice</h2>
                <button type="button" onClick={() => setShowInvModal(false)}><X className="w-5 h-5 text-slate-500" /></button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Customer *</label>
                  <select required value={invForm.customerId} onChange={(e) => setInvForm({ ...invForm, customerId: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                    <option value="">Select Customer</option>
                    {activeCustomers.map((c) => <option key={c.id} value={c.id}>{c.customerCode} — {c.fullName}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Project (Optional)</label>
                  <select value={invForm.projectId} onChange={(e) => setInvForm({ ...invForm, projectId: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                    <option value="">No linked project</option>
                    {activeProjects.map((p) => <option key={p.id} value={p.id}>{p.projectCode} — {p.title}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Invoice Date</label>
                  <input type="date" value={invForm.invoiceDate} onChange={(e) => setInvForm({ ...invForm, invoiceDate: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Due Date</label>
                  <input type="date" value={invForm.dueDate} onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">Line Items</span>
                  <button
                    type="button"
                    onClick={() => setInvForm({ ...invForm, items: [...invForm.items, { description: '', quantity: 1, unitPrice: 0 }] })}
                    className="text-[#6A102E] hover:underline cursor-pointer"
                  >
                    + Add Line
                  </button>
                </div>
                {invForm.items.map((it, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <input
                      required
                      placeholder="Item description"
                      value={it.description}
                      onChange={(e) => {
                        const next = [...invForm.items];
                        next[idx] = { ...it, description: e.target.value };
                        setInvForm({ ...invForm, items: next });
                      }}
                      className="col-span-6 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900"
                    />
                    <input
                      type="number"
                      min={1}
                      value={it.quantity}
                      onChange={(e) => {
                        const next = [...invForm.items];
                        next[idx] = { ...it, quantity: Number(e.target.value) };
                        setInvForm({ ...invForm, items: next });
                      }}
                      className="col-span-2 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900 font-mono"
                    />
                    <input
                      type="number"
                      min={0}
                      value={it.unitPrice}
                      onChange={(e) => {
                        const next = [...invForm.items];
                        next[idx] = { ...it, unitPrice: Number(e.target.value) };
                        setInvForm({ ...invForm, items: next });
                      }}
                      className="col-span-3 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setInvForm({ ...invForm, items: invForm.items.filter((_, i) => i !== idx) })}
                      className="col-span-1 text-rose-600"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Discount (USD)</label>
                  <input type="number" min={0} value={invForm.discount} onChange={(e) => setInvForm({ ...invForm, discount: e.target.value })} className="w-full rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Tax (%)</label>
                  <input type="number" min={0} value={invForm.taxRate} onChange={(e) => setInvForm({ ...invForm, taxRate: e.target.value })} className="w-full rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Initial Status</label>
                  <select value={invForm.status} onChange={(e) => setInvForm({ ...invForm, status: e.target.value as InvoiceStatus })} className="w-full rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900">
                    <option value="Unpaid">Unpaid (Post to Ledger)</option>
                    <option value="Draft">Draft</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-200 pt-3">
                <span className="font-mono text-sm font-bold text-[#6A102E]">
                  Total: {formatUSD(calculateDocumentTotals(invForm.items, Number(invForm.discount), Number(invForm.taxRate)).totalAmount)}
                </span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setShowInvModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
                  <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-5 py-2 font-semibold text-white">Issue Invoice</button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* Luxury Invoice Preview Modal */}
        {previewInvoice && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-4 overflow-y-auto">
            <div className="w-full max-w-2xl rounded-xl border border-[#6A102E]/25 bg-white text-slate-900 p-8 space-y-6">
              <div className="flex items-start justify-between border-b-2 border-[#D4AF37] pb-4">
                <div>
                  <div className="font-display text-2xl font-bold text-slate-900">{dataset.settings.companyName}</div>
                  <div className="text-xs text-slate-600">{dataset.settings.tagline} · {dataset.settings.location} · {dataset.settings.phone}</div>
                </div>
                <div className="text-right">
                  <div className="font-display text-xl font-bold text-slate-900">INVOICE</div>
                  <div className="font-mono text-sm font-semibold text-amber-700">{previewInvoice.invoiceNumber}</div>
                  <div className="text-xs text-slate-500">{previewInvoice.status}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="font-semibold text-slate-500">BILLED TO</div>
                  <div className="text-sm font-bold">{previewInvoice.customerName}</div>
                </div>
                <div className="text-right font-mono">
                  <div>Issued: {previewInvoice.invoiceDate}</div>
                  <div>Due: {previewInvoice.dueDate}</div>
                </div>
              </div>

              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="p-2.5 text-left">Description</th>
                    <th className="p-2.5 text-right">Qty</th>
                    <th className="p-2.5 text-right">Unit Price</th>
                    <th className="p-2.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {previewInvoice.items.map((it, idx) => (
                    <tr key={idx} className="border-b border-slate-200">
                      <td className="p-2.5">{it.description}</td>
                      <td className="p-2.5 text-right font-mono">{it.quantity}</td>
                      <td className="p-2.5 text-right font-mono">{formatUSD(it.unitPrice)}</td>
                      <td className="p-2.5 text-right font-mono">{formatUSD(it.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end text-xs">
                <div className="w-64 space-y-1.5">
                  <div className="flex justify-between"><span>Subtotal</span><span className="font-mono">{formatUSD(previewInvoice.subtotal)}</span></div>
                  <div className="flex justify-between"><span>Discount</span><span className="font-mono">{formatUSD(previewInvoice.discount)}</span></div>
                  <div className="flex justify-between"><span>Tax ({previewInvoice.taxRate}%)</span><span className="font-mono">{formatUSD(previewInvoice.taxAmount)}</span></div>
                  <div className="flex justify-between font-bold text-sm border-t border-slate-300 pt-1.5"><span>Total</span><span className="font-mono">{formatUSD(previewInvoice.totalAmount)}</span></div>
                  <div className="flex justify-between text-emerald-700"><span>Paid</span><span className="font-mono">{formatUSD(previewInvoice.advanceReceived)}</span></div>
                  <div className="flex justify-between font-bold text-amber-700"><span>Balance Due</span><span className="font-mono">{formatUSD(previewInvoice.remainingBalance)}</span></div>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-4 border-t border-slate-200 no-print">
                <button
                  type="button"
                  onClick={() => exportInvoiceOrQuotePdf('INVOICE', previewInvoice, dataset.settings)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-900 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const txt = `Invoice ${previewInvoice.invoiceNumber} — Total: ${formatUSD(previewInvoice.totalAmount)}, Balance Due: ${formatUSD(previewInvoice.remainingBalance)}`;
                    navigator.clipboard?.writeText(txt);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" /> Copy Summary
                </button>
                <button type="button" onClick={() => setPreviewInvoice(null)} className="rounded-lg bg-slate-200 px-4 py-2 text-xs font-semibold text-slate-800 cursor-pointer">
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Pay Invoice Modal */}
        {payInvModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
            <form onSubmit={handlePayInvoice} className="w-full max-w-md rounded-xl border border-slate-300 bg-white p-6 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h2 className="font-display text-lg font-bold text-slate-900">Pay {payInvModal.invoiceNumber}</h2>
                <button type="button" onClick={() => setPayInvModal(null)}><X className="w-5 h-5 text-slate-500" /></button>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Amount (USD) *</label>
                <input type="number" required min={1} step="0.01" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-mono" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Account *</label>
                  <select value={payForm.accountId} onChange={(e) => setPayForm({ ...payForm, accountId: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                    {dataset.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Method</label>
                  <select value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value as PaymentMethod })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                    {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Date</label>
                  <input type="date" value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">TXID / Reference #</label>
                  <input value={payForm.referenceNumber} onChange={(e) => setPayForm({ ...payForm, referenceNumber: e.target.value })} placeholder="Crypto TXID / Hash" className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPayInvModal(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
                <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-5 py-2 font-semibold text-white">Record Payment</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // QUOTATION MANAGEMENT
  // =========================================================================
  const activeQuotations = dataset.quotations.filter((q) => !q.deleted);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Quotation Management</h1>
          <p className="text-xs text-slate-500 mt-1">
            Generate commercial USD ($) quotations, export PDFs, and convert approved proposals directly into projects or invoices.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingQuote(null);
            setError(null);
            setShowQtnModal(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Quotation
        </button>
      </div>

      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">{notice}</div>}
      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">{error}</div>}

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Quote #</th>
              <th className="px-4 py-3 font-medium">Customer</th>
              <th className="px-4 py-3 font-medium">Valid Until</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium text-right">Value</th>
              <th className="px-4 py-3 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {activeQuotations.map((q) => (
              <tr key={q.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 font-mono text-[#6A102E]">{q.quotationNumber}</td>
                <td className="px-4 py-3 font-semibold text-slate-900">{q.customerName}</td>
                <td className="px-4 py-3 font-mono text-slate-600">{q.validityDate}</td>
                <td className="px-4 py-3 text-slate-700">{q.status}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">{formatUSD(q.totalValue)}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                  <button
                    type="button"
                    onClick={() => exportInvoiceOrQuotePdf('QUOTATION', q, dataset.settings)}
                    className="text-[#6A102E] hover:underline cursor-pointer"
                  >
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingQuote(q);
                      setQtnForm({
                        customerId: q.customerId || '',
                        customerName: q.customerName,
                        customerPhone: q.customerPhone || '',
                        customerEmail: q.customerEmail || '',
                        validityDate: q.validityDate,
                        discount: String(q.discount),
                        taxRate: String(q.taxRate),
                        status: q.status,
                        terms: q.terms || '',
                        items: q.items,
                      });
                      setShowQtnModal(true);
                    }}
                    className="text-[#11428F] hover:underline cursor-pointer"
                  >
                    Edit
                  </button>
                  {!q.convertedProjectId && (
                    <button
                      type="button"
                      onClick={() => handleConvertQuoteToProject(q)}
                      className="inline-flex items-center gap-1 text-emerald-600 hover:underline cursor-pointer"
                    >
                      <ArrowRightCircle className="w-3.5 h-3.5" /> Project
                    </button>
                  )}
                  {!q.convertedInvoiceId && (
                    <button
                      type="button"
                      onClick={() => handleConvertQuoteToInvoice(q)}
                      className="inline-flex items-center gap-1 text-amber-700 hover:underline cursor-pointer"
                    >
                      <ArrowRightCircle className="w-3.5 h-3.5" /> Invoice
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {activeQuotations.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                  No quotations created yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showQtnModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
          <form onSubmit={handleSaveQuotation} className="w-full max-w-2xl rounded-xl border border-slate-300 bg-white p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingQuote ? `Edit ${editingQuote.quotationNumber}` : 'Create Quotation'}
              </h2>
              <button type="button" onClick={() => setShowQtnModal(false)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 mb-1">Registered Customer (Optional)</label>
                <select value={qtnForm.customerId} onChange={(e) => {
                  const c = activeCustomers.find((x) => x.id === e.target.value);
                  setQtnForm({
                    ...qtnForm,
                    customerId: e.target.value,
                    customerName: c ? c.fullName : qtnForm.customerName,
                    customerPhone: c ? c.phone : qtnForm.customerPhone,
                    customerEmail: c?.email || qtnForm.customerEmail,
                  });
                }} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                  <option value="">Prospect / Unregistered</option>
                  {activeCustomers.map((c) => <option key={c.id} value={c.id}>{c.customerCode} — {c.fullName}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Client / Prospect Name *</label>
                <input required value={qtnForm.customerName} onChange={(e) => setQtnForm({ ...qtnForm, customerName: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Validity Date *</label>
                <input type="date" required value={qtnForm.validityDate} onChange={(e) => setQtnForm({ ...qtnForm, validityDate: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900" />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Status</label>
                <select value={qtnForm.status} onChange={(e) => setQtnForm({ ...qtnForm, status: e.target.value as QuotationStatus })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900">
                  {['Draft', 'Sent', 'Accepted', 'Rejected', 'Expired'].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900">Quoted Services</span>
                <button type="button" onClick={() => setQtnForm({ ...qtnForm, items: [...qtnForm.items, { description: '', quantity: 1, unitPrice: 0 }] })} className="text-[#6A102E] hover:underline">+ Add Line</button>
              </div>
              {qtnForm.items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2">
                  <input required value={it.description} onChange={(e) => {
                    const next = [...qtnForm.items];
                    next[idx] = { ...it, description: e.target.value };
                    setQtnForm({ ...qtnForm, items: next });
                  }} placeholder="Service / Deliverable" className="col-span-6 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900" />
                  <input type="number" min={1} value={it.quantity} onChange={(e) => {
                    const next = [...qtnForm.items];
                    next[idx] = { ...it, quantity: Number(e.target.value) };
                    setQtnForm({ ...qtnForm, items: next });
                  }} className="col-span-2 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900 font-mono" />
                  <input type="number" min={0} value={it.unitPrice} onChange={(e) => {
                    const next = [...qtnForm.items];
                    next[idx] = { ...it, unitPrice: Number(e.target.value) };
                    setQtnForm({ ...qtnForm, items: next });
                  }} className="col-span-3 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-slate-900 font-mono" />
                  <button type="button" onClick={() => setQtnForm({ ...qtnForm, items: qtnForm.items.filter((_, i) => i !== idx) })} className="col-span-1 text-rose-600">×</button>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 mb-1">Discount (USD)</label>
                <input type="number" min={0} value={qtnForm.discount} onChange={(e) => setQtnForm({ ...qtnForm, discount: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-mono" />
              </div>
              <div>
                <label className="block text-slate-600 mb-1">Tax (%)</label>
                <input type="number" min={0} value={qtnForm.taxRate} onChange={(e) => setQtnForm({ ...qtnForm, taxRate: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-mono" />
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 pt-3">
              <span className="font-mono text-sm font-bold text-[#6A102E]">
                Total Value: {formatUSD(roundCurrency(calculateDocumentTotals(qtnForm.items, Number(qtnForm.discount), Number(qtnForm.taxRate)).totalAmount))}
              </span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setShowQtnModal(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600">Cancel</button>
                <button type="submit" disabled={busy} className="rounded-lg bg-[#6A102E] px-5 py-2 font-semibold text-white">Save Quotation</button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
