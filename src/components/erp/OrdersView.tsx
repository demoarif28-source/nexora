import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Coins,
  ExternalLink,
  MessageSquare,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import {
  convertOrderToErpRecords,
  updateServiceOrder,
  type ActorInfo,
  type ErpDataset,
} from '../../services/erpService';
import type { OrderStatus, ProjectCategory, ServiceOrder } from '../../types/nexora';
import { formatUSD, todayKarachiDate } from '../../utils/accounting';

interface Props {
  dataset: ErpDataset;
  actor: ActorInfo;
  onRefresh: () => Promise<void>;
  onOpenWorkroom?: (orderId: string) => void;
}

const ORDER_STATUSES: OrderStatus[] = [
  'Pending Payment',
  'Payment Verified',
  'In Progress',
  'Completed',
  'Cancelled',
];

function mapServiceCategoryToProjectCategory(serviceCategory: string): ProjectCategory {
  const c = serviceCategory.toLowerCase();
  if (c.includes('graphic') || c.includes('ui/ux') || c.includes('brand')) return 'Graphic Design';
  if (c.includes('web') || c.includes('e-commerce')) return 'Website Development';
  if (c.includes('software') || c.includes('erp') || c.includes('cloud') || c.includes('ai') || c.includes('cyber')) {
    return 'Software Development';
  }
  if (c.includes('seo') || c.includes('marketing') || c.includes('ads')) return 'Digital Marketing & SEO';
  if (c.includes('android') || c.includes('mobile')) return 'Mobile App Development';
  return 'Other Services';
}

function getStatusBadgeClasses(status: OrderStatus): string {
  switch (status) {
    case 'Pending Payment':
      return 'border-amber-300 bg-amber-50 text-amber-800';
    case 'Payment Verified':
      return 'border-emerald-300 bg-emerald-50 text-emerald-800';
    case 'In Progress':
      return 'border-blue-300 bg-blue-50 text-blue-800';
    case 'Completed':
      return 'border-teal-300 bg-teal-50 text-teal-800';
    case 'Cancelled':
      return 'border-rose-300 bg-rose-50 text-rose-700';
  }
}

export const OrdersView: React.FC<Props> = ({ dataset, actor, onRefresh, onOpenWorkroom }) => {
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [inspectOrder, setInspectOrder] = useState<ServiceOrder | null>(null);
  const [editForm, setEditForm] = useState({
    status: 'Pending Payment' as OrderStatus,
    txHash: '',
    totalAmount: '0',
    adminNotes: '',
  });

  const [convertOrder, setConvertOrder] = useState<ServiceOrder | null>(null);
  const [convertForm, setConvertForm] = useState({
    projectTitle: '',
    projectCategory: 'Website Development' as ProjectCategory,
    agreedPrice: '0',
    advancePaid: '0',
    deliveryDate: todayKarachiDate(),
    accountId: dataset.accounts[0]?.id || '',
    createInvoiceRecord: true,
  });

  const showToast = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4500);
  };

  const filteredOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dataset.orders.filter((o) => {
      if (statusFilter !== 'All' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.phone.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q) ||
        o.serviceTitle.toLowerCase().includes(q) ||
        (o.txHash || '').toLowerCase().includes(q)
      );
    });
  }, [dataset.orders, statusFilter, searchQuery]);

  const totalOrderVolume = useMemo(
    () =>
      dataset.orders
        .filter((o) => o.status !== 'Cancelled')
        .reduce((acc, o) => acc + (Number(o.totalAmount) || 0), 0),
    [dataset.orders],
  );

  const openInspect = (order: ServiceOrder) => {
    setInspectOrder(order);
    setEditForm({
      status: order.status,
      txHash: order.txHash || '',
      totalAmount: String(order.totalAmount || 0),
      adminNotes: order.adminNotes || '',
    });
  };

  const openConvert = (order: ServiceOrder) => {
    setConvertOrder(order);
    const modeLabel = order.pricingModel === 'Hourly' ? `Hourly · ${order.quantity} hrs` : order.packageTier;
    setConvertForm({
      projectTitle: `${order.serviceTitle} (${modeLabel}) — ${order.customerName}`,
      projectCategory: mapServiceCategoryToProjectCategory(order.serviceCategory),
      agreedPrice: String(order.totalAmount || 0),
      advancePaid: order.txHash || order.status === 'Payment Verified' ? String(order.totalAmount || 0) : '0',
      deliveryDate: todayKarachiDate(),
      accountId: dataset.accounts[0]?.id || '',
      createInvoiceRecord: true,
    });
  };

  const handleSaveInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectOrder) return;
    setBusy(true);
    setError(null);
    try {
      await updateServiceOrder(actor, inspectOrder.id, {
        status: editForm.status,
        txHash: editForm.txHash,
        totalAmount: Number(editForm.totalAmount) || 0,
        adminNotes: editForm.adminNotes,
      });
      setInspectOrder(null);
      await onRefresh();
      showToast(`Updated order ${inspectOrder.orderCode}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update order.');
    } finally {
      setBusy(false);
    }
  };

  const handleConvertOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertOrder) return;
    setBusy(true);
    setError(null);
    try {
      const selectedAcc = dataset.accounts.find((a) => a.id === convertForm.accountId) || dataset.accounts[0];
      await convertOrderToErpRecords({
        actor,
        order: convertOrder,
        dataset,
        projectTitle: convertForm.projectTitle,
        projectCategory: convertForm.projectCategory,
        agreedPrice: Number(convertForm.agreedPrice) || 0,
        advancePaid: Number(convertForm.advancePaid) || 0,
        deliveryDate: convertForm.deliveryDate,
        advanceAccount: selectedAcc,
        createInvoiceRecord: convertForm.createInvoiceRecord,
      });
      setConvertOrder(null);
      await onRefresh();
      showToast(`Converted ${convertOrder.orderCode} into CRM Customer, Active Project & Invoice.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Order conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Website Service Orders</h1>
          <p className="text-xs text-slate-500 mt-1">
            Review live customer service bookings from the website, verify Crypto TXIDs, and convert orders into Projects & Invoices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs">
            <span className="text-slate-500 mr-1.5">Active Order Volume:</span>
            <span className="font-mono font-bold text-[#6A102E]">{formatUSD(totalOrderVolume)}</span>
          </div>
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ORD-, client, service, TXID..."
              className="rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-slate-900 w-64 focus:border-[#6A102E] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(['All', ...ORDER_STATUSES] as const).map((st) => {
          const count =
            st === 'All'
              ? dataset.orders.length
              : dataset.orders.filter((o) => o.status === st).length;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#6A102E] text-white font-semibold'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {st} ({count})
            </button>
          );
        })}
      </div>

      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}
      {notice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700">{notice}</div>}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3">Order Code</th>
              <th className="px-4 py-3">Service & Package</th>
              <th className="px-4 py-3">Customer</th>
              <th className="px-4 py-3">Crypto & TXID</th>
              <th className="px-4 py-3">Total (USD)</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredOrders.map((ord) => (
              <tr key={ord.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <div className="font-mono font-bold text-[#6A102E]">{ord.orderCode}</div>
                  {ord.convertedProjectId && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 mt-0.5">
                      <CheckCircle2 className="w-3 h-3" /> Linked to Project
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900">{ord.serviceTitle}</div>
                  <div className="text-[11px] text-slate-500">
                    {ord.pricingModel === 'Hourly'
                      ? `Hourly (${ord.packageTier}) · ${ord.quantity} hrs`
                      : `Contract (${ord.packageTier}) × ${ord.quantity}`}{' '}
                    · {ord.serviceCategory}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{ord.customerName}</div>
                  <div className="text-[11px] text-slate-500">
                    {ord.phone} · {ord.email}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="inline-flex items-center gap-1 font-medium text-slate-800">
                    <Coins className="w-3.5 h-3.5 text-[#C89B3C]" />
                    {ord.cryptoNetwork}
                  </div>
                  <div className="font-mono text-[10px] text-slate-500 truncate max-w-[160px]">
                    {ord.txHash ? `TX: ${ord.txHash}` : 'Awaiting TXID'}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="font-mono font-bold text-slate-900">{formatUSD(ord.totalAmount)}</div>
                  {ord.discountAmount > 0 && (
                    <div className="text-[10px] font-semibold text-emerald-700">
                      -{ord.discountPercent}% ({ord.promoCode || 'PROMO'})
                    </div>
                  )}
                </td>
                <td className="px-4 py-3">
                  <select
                    disabled={busy}
                    value={ord.status}
                    onChange={async (e) => {
                      const next = e.target.value as OrderStatus;
                      setBusy(true);
                      setError(null);
                      try {
                        await updateServiceOrder(actor, ord.id, { status: next });
                        await onRefresh();
                        showToast(`${ord.orderCode} status updated to ${next}.`);
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Status update failed.');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className={`rounded-md border px-2 py-1 text-[11px] font-semibold ${getStatusBadgeClasses(ord.status)}`}
                  >
                    {ORDER_STATUSES.map((s) => (
                      <option key={s} value={s} className="bg-white text-slate-900">
                        {s}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    {onOpenWorkroom && ord.status !== 'Cancelled' && (
                      <button
                        type="button"
                        onClick={() => onOpenWorkroom(ord.id)}
                        className="inline-flex items-center gap-1 rounded border border-[#C89B3C] bg-[#240612] px-2.5 py-1 text-[11px] font-semibold text-[#F2B94B] hover:bg-[#3A0A22] cursor-pointer"
                      >
                        <MessageSquare className="h-3 w-3" /> Workroom
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openInspect(ord)}
                      className="rounded border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Inspect
                    </button>
                    {!ord.convertedProjectId && ord.status !== 'Cancelled' && (
                      <button
                        type="button"
                        onClick={() => openConvert(ord)}
                        className="inline-flex items-center gap-1 rounded bg-[#6A102E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#82153A] cursor-pointer"
                      >
                        <ArrowRightLeft className="h-3 w-3" /> Convert
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {!filteredOrders.length && (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                  <ShoppingBag className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                  No website orders found matching your filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Inspect / Edit Order Modal */}
      {inspectOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveInspect}
            className="w-full max-w-xl rounded-2xl border border-slate-300 bg-white p-6 space-y-4 text-xs my-8"
          >
            <div className="flex items-start justify-between">
              <div>
                <div className="font-mono font-bold text-[#6A102E]">
                  {inspectOrder.orderCode} · {inspectOrder.pricingModel === 'Hourly' ? 'Hourly' : 'Project Contract'}
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {inspectOrder.serviceTitle} ({inspectOrder.packageTier})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectOrder(null)}
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div>
                <div className="text-slate-500">
                  {inspectOrder.pricingModel === 'Hourly' ? 'Hourly Rate' : 'Contract Unit'}
                </div>
                <div className="font-mono font-bold text-slate-900">
                  {formatUSD(inspectOrder.unitPrice)}
                  {inspectOrder.pricingModel === 'Hourly' ? '/hr' : ''}
                </div>
              </div>
              <div>
                <div className="text-slate-500">
                  {inspectOrder.pricingModel === 'Hourly' ? 'Hours Booked' : 'Quantity'}
                </div>
                <div className="font-mono font-bold text-slate-900">
                  {inspectOrder.pricingModel === 'Hourly'
                    ? `${inspectOrder.quantity} hrs`
                    : `× ${inspectOrder.quantity}`}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Discount</div>
                <div className="font-mono font-bold text-emerald-700">
                  -{formatUSD(inspectOrder.discountAmount)} ({inspectOrder.discountPercent}%)
                </div>
              </div>
              <div>
                <div className="text-slate-500">Payable Total</div>
                <div className="font-mono font-bold text-[#6A102E]">{formatUSD(inspectOrder.totalAmount)}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div>
                <span className="text-slate-500 block">Customer</span>
                <span className="font-semibold text-slate-900">{inspectOrder.customerName}</span>
                <div className="text-[11px] text-slate-600">{inspectOrder.phone} · {inspectOrder.email}</div>
              </div>
              <div>
                <span className="text-slate-500 block">Crypto Payment Target</span>
                <span className="font-semibold text-slate-900">{inspectOrder.cryptoNetwork}</span>
                <div className="font-mono text-[10px] text-slate-600 break-all">{inspectOrder.walletAddress}</div>
              </div>
            </div>

            <div>
              <div className="font-semibold text-slate-700 mb-1">Customer Project Requirements</div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-700 whitespace-pre-wrap max-h-36 overflow-y-auto">
                {inspectOrder.requirements}
              </div>
            </div>

            {inspectOrder.attachmentDataUrl && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">
                    Deposit Receipt / Brief: {inspectOrder.attachmentName || 'Uploaded Proof'}
                  </span>
                  <a
                    href={inspectOrder.attachmentDataUrl}
                    download={inspectOrder.attachmentName || `${inspectOrder.orderCode}-attachment`}
                    className="inline-flex items-center gap-1 font-semibold text-[#6A102E] hover:underline"
                  >
                    Download <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                {inspectOrder.attachmentDataUrl.startsWith('data:image/') && (
                  <img
                    src={inspectOrder.attachmentDataUrl}
                    alt={`Deposit proof for ${inspectOrder.orderCode}`}
                    className="max-h-48 w-auto rounded-lg border border-slate-200 bg-white object-contain"
                  />
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
              <div>
                <label className="block text-slate-500 mb-1">Order Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value as OrderStatus }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                >
                  {ORDER_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Agreed Total (USD)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={editForm.totalAmount}
                  onChange={(e) => setEditForm((f) => ({ ...f, totalAmount: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-500 mb-1">Verified Crypto TXID / Hash</label>
                <input
                  value={editForm.txHash}
                  onChange={(e) => setEditForm((f) => ({ ...f, txHash: e.target.value }))}
                  placeholder="Paste blockchain transaction hash..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-500 mb-1">Internal Admin Notes</label>
                <textarea
                  rows={2}
                  value={editForm.adminNotes}
                  onChange={(e) => setEditForm((f) => ({ ...f, adminNotes: e.target.value }))}
                  placeholder="Payment confirmation notes, scope adjustments..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-between gap-2 pt-2">
              <div className="flex flex-wrap gap-2">
                {onOpenWorkroom && inspectOrder.status !== 'Cancelled' && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = inspectOrder.id;
                      setInspectOrder(null);
                      onOpenWorkroom(targetId);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#240612] px-3.5 py-2 font-semibold text-[#F2B94B] hover:bg-[#3A0A22] cursor-pointer"
                  >
                    <MessageSquare className="h-3.5 w-3.5" /> Open Workroom & Chat
                  </button>
                )}
                {!inspectOrder.convertedProjectId && inspectOrder.status !== 'Cancelled' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = inspectOrder;
                      setInspectOrder(null);
                      openConvert(target);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#6A102E] px-3.5 py-2 font-semibold text-[#6A102E] hover:bg-[#6A102E]/5 cursor-pointer"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" /> Convert to Project & Invoice
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setInspectOrder(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#6A102E] px-4 py-2 font-semibold text-white hover:bg-[#82153A] cursor-pointer"
                >
                  {busy ? 'Saving...' : 'Save Order Changes'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Convert Order to Customer + Project + Invoice Modal */}
      {convertOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={handleConvertOrder}
            className="w-full max-w-md rounded-2xl border border-slate-300 bg-white p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Convert {convertOrder.orderCode} to ERP Project
              </h3>
              <button type="button" onClick={() => setConvertOrder(null)}>
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <p className="text-slate-600">
              Customer: <strong className="text-slate-900">{convertOrder.customerName}</strong> ·{' '}
              <span className="font-mono">{convertOrder.cryptoNetwork}</span>
            </p>
            <div className="space-y-3">
              <div>
                <label className="block text-slate-500 mb-1">Project Title *</label>
                <input
                  required
                  value={convertForm.projectTitle}
                  onChange={(e) => setConvertForm((f) => ({ ...f, projectTitle: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Project Category</label>
                  <select
                    value={convertForm.projectCategory}
                    onChange={(e) =>
                      setConvertForm((f) => ({ ...f, projectCategory: e.target.value as ProjectCategory }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                  >
                    <option value="Website Development">Website Development</option>
                    <option value="Software Development">Software Development</option>
                    <option value="Graphic Design">Graphic Design</option>
                    <option value="Digital Marketing & SEO">Digital Marketing & SEO</option>
                    <option value="Mobile App Development">Mobile App Development</option>
                    <option value="Other Services">Other Services</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Delivery Date</label>
                  <input
                    type="date"
                    required
                    value={convertForm.deliveryDate}
                    onChange={(e) => setConvertForm((f) => ({ ...f, deliveryDate: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Agreed Price (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    required
                    value={convertForm.agreedPrice}
                    onChange={(e) => setConvertForm((f) => ({ ...f, agreedPrice: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Crypto Advance Paid (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={convertForm.advancePaid}
                    onChange={(e) => setConvertForm((f) => ({ ...f, advancePaid: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 font-mono"
                  />
                </div>
              </div>
              {Number(convertForm.advancePaid) > 0 && (
                <div>
                  <label className="block text-slate-500 mb-1">Receive into Crypto Wallet Account</label>
                  <select
                    value={convertForm.accountId}
                    onChange={(e) => setConvertForm((f) => ({ ...f, accountId: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900"
                  >
                    {dataset.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.accountType})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <label className="flex items-center gap-2 text-slate-700 pt-1">
                <input
                  type="checkbox"
                  checked={convertForm.createInvoiceRecord}
                  onChange={(e) =>
                    setConvertForm((f) => ({ ...f, createInvoiceRecord: e.target.checked }))
                  }
                />
                Generate Commercial Invoice automatically
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConvertOrder(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#6A102E] px-4 py-2 font-semibold text-white hover:bg-[#82153A] cursor-pointer"
              >
                {busy ? 'Creating...' : 'Create Customer, Project & Invoice'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
