import React, { useMemo, useState } from 'react';
import { Briefcase, Camera, Clock, MessageSquare, Search } from 'lucide-react';
import type { ActorInfo, ErpDataset } from '../../services/erpService';
import { formatUSD } from '../../utils/accounting';
import { WorkroomWorkspace } from '../WorkroomWorkspace';

interface WorkroomsViewProps {
  dataset: ErpDataset;
  actor: ActorInfo;
  initialOrderId?: string;
}

export const WorkroomsView: React.FC<WorkroomsViewProps> = ({
  dataset,
  actor,
  initialOrderId,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'hourly'>('all');
  const [search, setSearch] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(initialOrderId || '');

  const visibleOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dataset.orders.filter((ord) => {
      if (ord.status === 'Cancelled') return false;
      if (filterMode === 'hourly' && ord.pricingModel !== 'Hourly') return false;
      if (!q) return true;
      return (
        ord.orderCode.toLowerCase().includes(q) ||
        ord.customerName.toLowerCase().includes(q) ||
        ord.serviceTitle.toLowerCase().includes(q) ||
        ord.email.toLowerCase().includes(q)
      );
    });
  }, [dataset.orders, filterMode, search]);

  const activeOrder = useMemo(() => {
    if (selectedOrderId) {
      const exact = dataset.orders.find((o) => o.id === selectedOrderId);
      if (exact) return exact;
    }
    if (initialOrderId) {
      const initMatch = dataset.orders.find((o) => o.id === initialOrderId);
      if (initMatch) return initMatch;
    }
    return visibleOrders.find((o) => o.pricingModel === 'Hourly') || visibleOrders[0] || null;
  }, [dataset.orders, selectedOrderId, initialOrderId, visibleOrders]);

  const hourlyCount = useMemo(
    () => dataset.orders.filter((o) => o.pricingModel === 'Hourly' && o.status !== 'Cancelled').length,
    [dataset.orders],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Hourly Workrooms, Screenshots & Client Chat
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Track live work hours, capture/upload Upwork-style screenshot proofs, and chat with clients in real time.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              filterMode === 'all'
                ? 'bg-[#6A102E] text-white'
                : 'border border-slate-200 bg-white text-slate-600'
            }`}
          >
            All Active ({dataset.orders.filter((o) => o.status !== 'Cancelled').length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('hourly')}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              filterMode === 'hourly'
                ? 'bg-[#6A102E] text-white'
                : 'border border-slate-200 bg-white text-slate-600'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Hourly Only ({hourlyCount})
          </button>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find order or client..."
              className="rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 w-52 focus:border-[#6A102E] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Horizontal Order Selector Strip */}
      {visibleOrders.length > 0 ? (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {visibleOrders.map((ord) => {
            const selected = activeOrder?.id === ord.id;
            return (
              <button
                key={ord.id}
                type="button"
                onClick={() => setSelectedOrderId(ord.id)}
                className={`min-w-[230px] max-w-[260px] shrink-0 rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  selected
                    ? 'border-[#6A102E] bg-[#240612] text-white shadow-md'
                    : 'border-slate-200 bg-white text-slate-900 hover:border-[#6A102E]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-mono text-[11px] font-bold ${
                      selected ? 'text-[#F2B94B]' : 'text-[#6A102E]'
                    }`}
                  >
                    {ord.orderCode}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      ord.pricingModel === 'Hourly'
                        ? selected
                          ? 'bg-[#F2B94B] text-[#1A050D]'
                          : 'bg-[#6A102E]/10 text-[#6A102E]'
                        : selected
                          ? 'bg-white/15 text-slate-200'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {ord.pricingModel === 'Hourly' ? `${ord.quantity} hrs` : 'Contract'}
                  </span>
                </div>
                <div className="font-semibold text-xs mt-1 truncate">{ord.serviceTitle}</div>
                <div className={`text-[11px] mt-0.5 truncate ${selected ? 'text-slate-300' : 'text-slate-500'}`}>
                  {ord.customerName} · {formatUSD(ord.totalAmount)}
                </div>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
          <Briefcase className="w-8 h-8 text-slate-300 mx-auto" />
          <div className="text-sm font-semibold text-slate-700">No active orders found</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Once a customer books an Hourly or Project Contract service on the website, their Workroom, Work Diary screenshot proofs, and Live Chat appear here automatically.
          </p>
        </div>
      )}

      {activeOrder && (
        <WorkroomWorkspace
          order={activeOrder}
          viewerRole="admin"
          currentUid={actor.uid}
          currentName={actor.displayName}
          currentEmail={actor.email}
        />
      )}
    </div>
  );
};
