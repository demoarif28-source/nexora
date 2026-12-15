import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  FileCheck2,
  Gift,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Upload,
} from 'lucide-react';
import { DEFAULT_SERVICES, DEFAULT_SITE_SETTINGS } from '../data/defaults';
import { auth } from '../lib/firebase';
import { submitPublicOrder } from '../services/erpService';
import type {
  ClientProfile,
  Language,
  OrderPackageTier,
  OrderPricingModel,
  ServiceItem,
  SiteSettings,
} from '../types/nexora';
import {
  calculateOrderTotals,
  formatUSD,
  getEffectiveHourlyRate,
  ORDER_PACKAGE_MULTIPLIERS,
} from '../utils/accounting';
import { compressImageToDataUrl } from '../utils/exporters';
import { t } from '../utils/i18n';

interface PublicOrderSectionProps {
  id?: string;
  settings: SiteSettings;
  services: ServiceItem[];
  selectedServiceId: string;
  onSelectServiceId: (id: string) => void;
  pricingModel?: OrderPricingModel;
  onSelectPricingModel?: (model: OrderPricingModel) => void;
  appliedPromoCode: string | null;
  onApplyPromoCode: (code: string | null) => void;
  clientProfile?: ClientProfile | null;
  lang: Language;
  onNavigate?: (path: string) => void;
}

const PACKAGE_TIERS: Array<{
  tier: OrderPackageTier;
  badge: string;
  desc: string;
}> = [
  { tier: 'Standard', badge: '1× Base', desc: 'Core deliverables & standard timeline' },
  { tier: 'Priority', badge: '1.25× Fast', desc: 'Priority engineering queue & express review' },
  { tier: 'Enterprise', badge: '2× Scale', desc: 'Full-scale architecture, integrations & SLA' },
];

export const PublicOrderSection: React.FC<PublicOrderSectionProps> = ({
  id = 'website-order-section',
  settings,
  services,
  selectedServiceId,
  onSelectServiceId,
  pricingModel,
  onSelectPricingModel,
  appliedPromoCode,
  onApplyPromoCode,
  clientProfile,
  lang,
  onNavigate,
}) => {
  const availableServices = useMemo(() => {
    const active = services.filter((s) => s.available);
    return active.length > 0 ? active : DEFAULT_SERVICES;
  }, [services]);

  const selectedService = useMemo(
    () => availableServices.find((s) => s.id === selectedServiceId) || availableServices[0],
    [availableServices, selectedServiceId],
  );

  const promoConfig = settings.promoBanner || DEFAULT_SITE_SETTINGS.promoBanner!;
  const networks = useMemo(() => {
    const list = (settings.cryptoNetworks || []).filter(Boolean);
    return list.length > 0
      ? list
      : DEFAULT_SITE_SETTINGS.cryptoNetworks || ['USDT (TRC20)', 'USDT (ERC20)', 'BTC', 'ETH', 'USDC'];
  }, [settings.cryptoNetworks]);

  const walletAddress =
    (settings.cryptoWalletAddress || '').trim() ||
    DEFAULT_SITE_SETTINGS.cryptoWalletAddress ||
    'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE';

  const checkoutInstructions =
    (settings.orderInstructions || '').trim() ||
    DEFAULT_SITE_SETTINGS.orderInstructions ||
    'Send the exact USD equivalent in Crypto to the verified NEXORA wallet above and paste your TXID/Hash below or upload payment proof.';

  const [localPricingModel, setLocalPricingModel] = useState<OrderPricingModel>(pricingModel || 'Project Contract');
  const activePricingModel = pricingModel ?? localPricingModel;
  const setPricingModel = (nextModel: OrderPricingModel) => {
    setLocalPricingModel(nextModel);
    onSelectPricingModel?.(nextModel);
    if (nextModel === 'Project Contract' && quantity > 50) {
      setQuantity(50);
    }
  };

  useEffect(() => {
    if (pricingModel) {
      setLocalPricingModel(pricingModel);
    }
  }, [pricingModel]);

  const [packageTier, setPackageTier] = useState<OrderPackageTier>('Standard');
  const [quantity, setQuantity] = useState(1);
  const [promoInput, setPromoInput] = useState(appliedPromoCode || '');
  const [promoFeedback, setPromoFeedback] = useState<string | null>(null);

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [cryptoNetwork, setCryptoNetwork] = useState(networks[0]);
  const [txHash, setTxHash] = useState('');
  const [requirements, setRequirements] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState('');

  const [copiedWallet, setCopiedWallet] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedReceipt, setConfirmedReceipt] = useState<{
    orderCode: string;
    serviceTitle: string;
    pricingModel: OrderPricingModel;
    packageTier: OrderPackageTier;
    quantity: number;
    totalAmount: number;
    cryptoNetwork: string;
    walletAddress: string;
  } | null>(null);

  useEffect(() => {
    if (clientProfile) {
      setCustomerName((prev) => prev || clientProfile.displayName || '');
      setPhone((prev) => prev || clientProfile.phone || '');
      setEmail((prev) => prev || clientProfile.email || '');
    }
  }, [clientProfile]);

  useEffect(() => {
    if (appliedPromoCode) {
      setPromoInput(appliedPromoCode);
      setPromoFeedback(null);
    }
  }, [appliedPromoCode]);

  useEffect(() => {
    if (!networks.includes(cryptoNetwork)) {
      setCryptoNetwork(networks[0]);
    }
  }, [networks, cryptoNetwork]);

  const activeDiscountPercent = useMemo(() => {
    if (promoConfig.enabled === false || !appliedPromoCode) return 0;
    const expectedCode = (promoConfig.discountCode || 'XMAS10').trim().toUpperCase();
    if (appliedPromoCode.trim().toUpperCase() === expectedCode) {
      return Number(promoConfig.discountPercent) || 10;
    }
    return 0;
  }, [appliedPromoCode, promoConfig]);

  const contractBasePrice = Number(selectedService?.pricePkr) || 0;
  const hourlyBaseRate = selectedService ? getEffectiveHourlyRate(selectedService) : 0;
  const effectiveBasePrice = activePricingModel === 'Hourly' ? hourlyBaseRate : contractBasePrice;
  const maxUnits = activePricingModel === 'Hourly' ? 500 : 50;

  const totals = useMemo(
    () =>
      calculateOrderTotals({
        basePrice: effectiveBasePrice,
        quantity,
        packageTier,
        discountPercent: activeDiscountPercent,
        pricingModel: activePricingModel,
      }),
    [effectiveBasePrice, quantity, packageTier, activeDiscountPercent, activePricingModel],
  );

  const handleApplyPromoInput = () => {
    const clean = promoInput.trim().toUpperCase();
    const expectedCode = (promoConfig.discountCode || 'XMAS10').trim().toUpperCase();
    if (!clean) {
      onApplyPromoCode(null);
      setPromoFeedback(null);
      return;
    }
    if (promoConfig.enabled !== false && clean === expectedCode) {
      onApplyPromoCode(clean);
      setPromoFeedback(`${promoConfig.discountPercent || 10}% discount (${clean}) applied!`);
    } else {
      onApplyPromoCode(null);
      setPromoFeedback(`Invalid or expired promo code. Active offer code: ${expectedCode}`);
    }
  };

  const handleCopyWallet = () => {
    navigator.clipboard?.writeText(walletAddress);
    setCopiedWallet(true);
    setTimeout(() => setCopiedWallet(false), 2000);
  };

  const handleAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Uploaded image or receipt must be under 5 MB.');
      return;
    }
    try {
      let compressed = await compressImageToDataUrl(file, 960, 0.72);
      if (compressed.dataUrl.length > 440000 && file.type.startsWith('image/')) {
        compressed = await compressImageToDataUrl(file, 680, 0.52);
      }
      if (compressed.dataUrl.length > 445000) {
        setError('Uploaded file is too large. Please pick a smaller image.');
        return;
      }
      setAttachmentName(file.name);
      setAttachmentDataUrl(compressed.dataUrl);
      setError(null);
    } catch {
      setError('Could not process selected file.');
    }
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedService) return;
    setError(null);

    if (!customerName.trim() || !phone.trim() || !email.trim() || !requirements.trim()) {
      setError('Please enter your Full Name, Phone / WhatsApp, Email, and Project Requirements.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitPublicOrder({
        serviceId: selectedService.id,
        serviceTitle: selectedService.title,
        serviceCategory: selectedService.category,
        basePrice: effectiveBasePrice,
        pricingModel: activePricingModel,
        packageTier,
        quantity: totals.quantity,
        promoCode: activeDiscountPercent > 0 ? appliedPromoCode || '' : '',
        discountPercent: activeDiscountPercent,
        customerName,
        phone,
        email,
        clientUid: auth.currentUser?.emailVerified ? auth.currentUser.uid : undefined,
        requirements,
        cryptoNetwork,
        walletAddress,
        txHash,
        attachmentName,
        attachmentDataUrl,
      });

      setConfirmedReceipt({
        orderCode: res.orderCode,
        serviceTitle: selectedService.title,
        pricingModel: activePricingModel,
        packageTier,
        quantity: totals.quantity,
        totalAmount: res.totals.totalAmount,
        cryptoNetwork,
        walletAddress,
      });

      setTxHash('');
      setRequirements('');
      setAttachmentName('');
      setAttachmentDataUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to book order right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (settings.orderBookingEnabled === false) {
    return (
      <section id={id} className="bg-white py-14 border-y border-slate-200">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 text-center space-y-4">
          <ShoppingBag className="w-10 h-10 text-[#6A102E] mx-auto" />
          <h2 className="font-display text-2xl font-bold text-slate-900">
            Online Order Booking is Temporarily Paused
          </h2>
          <p className="text-sm text-slate-600">
            Please request a custom proposal or contact our Islamabad desk directly for immediate onboarding.
          </p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('/quote')}
              className="rounded-md bg-[#6A102E] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#82153A] cursor-pointer"
            >
              {t(lang, 'getFreeQuote')}
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      id={id}
      aria-label="Service Order Booking and Crypto Checkout"
      className="bg-white py-14 sm:py-16 border-y border-slate-200"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold tracking-[0.18em] text-[#6A102E] uppercase">
              <ShoppingBag className="w-4 h-4" />
              <span>{t(lang, 'orderEyebrow')}</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
              {t(lang, 'orderSectionTitle')}
            </h2>
            <p className="text-sm text-slate-600">{t(lang, 'orderSectionSub')}</p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-lg border border-[#F2B94B]/60 bg-[#240612] px-4 py-2 text-xs font-semibold text-[#FDE68A]">
            <Coins className="w-4 h-4 text-[#F2B94B]" />
            <span>Crypto-Only Settlement ({networks.slice(0, 4).join(' · ')})</span>
          </div>
        </div>

        {confirmedReceipt ? (
          <div
            role="status"
            className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 p-6 sm:p-8 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-mono text-xs font-bold text-emerald-700">
                    ORDER CONFIRMED · {confirmedReceipt.orderCode}
                  </div>
                  <h3 className="font-display text-2xl font-extrabold text-slate-900 mt-0.5">
                    Thank you! Your order has been received.
                  </h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Our engineering & accounting desk can now see your order inside the NEXORA ERP and verify your Crypto transaction.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate('/portal')}
                    className="rounded-lg bg-[#240612] px-4 py-2 text-xs font-semibold text-[#F2B94B] hover:bg-[#3A0A22] cursor-pointer"
                  >
                    Open Workroom, Screenshots & Chat →
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setConfirmedReceipt(null)}
                  className="rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#82153A] cursor-pointer"
                >
                  Book Another Service
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 rounded-xl border border-emerald-200 bg-white p-4 text-xs">
              <div>
                <span className="text-slate-500 block">Service & Package</span>
                <span className="font-bold text-slate-900">
                  {confirmedReceipt.serviceTitle} (
                  {confirmedReceipt.pricingModel === 'Hourly'
                    ? `${confirmedReceipt.packageTier} Hourly · ${confirmedReceipt.quantity} hrs`
                    : `${confirmedReceipt.packageTier} Contract × ${confirmedReceipt.quantity}`}
                  )
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Total Payable (USD)</span>
                <span className="font-mono font-bold text-[#6A102E] text-sm">
                  {formatUSD(confirmedReceipt.totalAmount)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Selected Crypto Network</span>
                <span className="font-semibold text-slate-900">{confirmedReceipt.cryptoNetwork}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Receiving Wallet</span>
                <span className="font-mono text-[11px] text-slate-700 break-all">
                  {confirmedReceipt.walletAddress}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-start">
            {/* Left 7 Columns: Service Configuration + Customer Details */}
            <div className="lg:col-span-7 space-y-6 rounded-2xl border border-slate-200 bg-[#F4F6FA] p-5 sm:p-7">
              {error && (
                <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
                  {error}
                </div>
              )}

              {/* Step 1: Select Engagement Model, Service, Tier & Units */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    1. Choose Engagement Model, Service & Tier
                  </h3>
                  {selectedService && (
                    <span className="font-mono text-xs font-bold text-[#6A102E]">
                      {t(lang, 'contractPriceLabel')}: {formatUSD(contractBasePrice)} · {t(lang, 'hourlyRateLabel')}:{' '}
                      {formatUSD(hourlyBaseRate)}/hr
                    </span>
                  )}
                </div>

                {/* Engagement Model Switcher: Full Project Contract vs Per-Hour */}
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700">{t(lang, 'pricingModelTitle')} *</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      data-pricing-model="Project Contract"
                      onClick={() => setPricingModel('Project Contract')}
                      className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                        activePricingModel === 'Project Contract'
                          ? 'border-[#6A102E] bg-white ring-2 ring-[#6A102E]/20 shadow-sm'
                          : 'border-slate-200 bg-white/70 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-slate-900">
                          <FileCheck2 className="w-4 h-4 text-[#6A102E]" />
                          {t(lang, 'projectContract')}
                        </span>
                        <span className="font-mono text-sm font-extrabold text-[#6A102E] tabular-nums">
                          {formatUSD(contractBasePrice)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Fixed full-project price with complete milestone delivery.
                      </p>
                    </button>

                    <button
                      type="button"
                      data-pricing-model="Hourly"
                      onClick={() => setPricingModel('Hourly')}
                      className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                        activePricingModel === 'Hourly'
                          ? 'border-[#6A102E] bg-white ring-2 ring-[#6A102E]/20 shadow-sm'
                          : 'border-slate-200 bg-white/70 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-slate-900">
                          <Clock className="w-4 h-4 text-[#6A102E]" />
                          {t(lang, 'perHour')}
                        </span>
                        <span className="font-mono text-sm font-extrabold text-[#6A102E] tabular-nums">
                          {formatUSD(hourlyBaseRate)}/hr
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Flexible hourly engagement (book 1–500 dedicated hours).
                      </p>
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor={`${id}-service`} className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Service *
                  </label>
                  <select
                    id={`${id}-service`}
                    value={selectedService?.id || ''}
                    onChange={(e) => onSelectServiceId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-[#6A102E] focus:outline-none"
                  >
                    {availableServices.map((srv) => (
                      <option key={srv.id} value={srv.id}>
                        {srv.title} — {formatUSD(srv.pricePkr)} Contract · {formatUSD(getEffectiveHourlyRate(srv))}/hr ({srv.category})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Package Tier Cards */}
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-700">Package Tier *</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {PACKAGE_TIERS.map(({ tier, badge, desc }) => {
                      const active = packageTier === tier;
                      const tierPrice = effectiveBasePrice * ORDER_PACKAGE_MULTIPLIERS[tier];
                      return (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setPackageTier(tier)}
                          className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                            active
                              ? 'border-[#6A102E] bg-white ring-2 ring-[#6A102E]/20 shadow-sm'
                              : 'border-slate-200 bg-white/70 hover:bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display text-xs font-bold text-slate-900">{tier}</span>
                            <span className="rounded bg-[#6A102E]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#6A102E]">
                              {badge}
                            </span>
                          </div>
                          <div className="font-mono text-sm font-extrabold text-[#6A102E] mt-1 tabular-nums">
                            {formatUSD(tierPrice)}
                            {activePricingModel === 'Hourly' ? '/hr' : ''}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quantity / Hours & Promo */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
                  <div className="sm:col-span-5 space-y-2">
                    <label htmlFor={`${id}-qty`} className="block text-xs font-semibold text-slate-700">
                      {activePricingModel === 'Hourly' ? `${t(lang, 'hoursLabel')} (1–500 hrs)` : 'Quantity'}
                    </label>
                    <div className="flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        aria-label={activePricingModel === 'Hourly' ? 'Decrease hours' : 'Decrease quantity'}
                        className="px-3 py-2.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        id={`${id}-qty`}
                        type="number"
                        min={1}
                        max={maxUnits}
                        value={quantity}
                        onChange={(e) =>
                          setQuantity(Math.max(1, Math.min(maxUnits, Number(e.target.value) || 1)))
                        }
                        className="w-full text-center font-mono text-sm font-bold text-slate-900 focus:outline-none py-2"
                      />
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.min(maxUnits, q + 1))}
                        aria-label={activePricingModel === 'Hourly' ? 'Increase hours' : 'Increase quantity'}
                        className="px-3 py-2.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {activePricingModel === 'Hourly' && (
                      <div className="flex flex-wrap gap-1.5">
                        {[5, 10, 25, 40].map((hrs) => (
                          <button
                            key={hrs}
                            type="button"
                            onClick={() => setQuantity(hrs)}
                            className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold cursor-pointer ${
                              quantity === hrs
                                ? 'border-[#6A102E] bg-[#6A102E] text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:border-[#6A102E]'
                            }`}
                          >
                            {hrs} hrs
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="sm:col-span-7">
                    <label htmlFor={`${id}-promo`} className="block text-xs font-semibold text-slate-700 mb-2">
                      Promo Code (Optional)
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <input
                        id={`${id}-promo`}
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                        placeholder={`e.g. ${promoConfig.discountCode || 'XMAS10'}`}
                        className="min-w-[140px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-[#6A102E] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleApplyPromoInput}
                        className="rounded-lg border border-[#6A102E] bg-white px-3.5 py-2 text-xs font-semibold text-[#6A102E] hover:bg-[#6A102E] hover:text-white transition-colors cursor-pointer shrink-0"
                      >
                        Apply
                      </button>
                      {promoConfig.enabled !== false && !activeDiscountPercent && (
                        <button
                          type="button"
                          onClick={() => {
                            const code = (promoConfig.discountCode || 'XMAS10').trim().toUpperCase();
                            setPromoInput(code);
                            onApplyPromoCode(code);
                            setPromoFeedback(`${promoConfig.discountPercent || 10}% discount (${code}) applied!`);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#F2B94B] px-3 py-2 text-xs font-bold text-[#1A050D] hover:bg-[#F7CA6E] cursor-pointer whitespace-nowrap"
                        >
                          <Gift className="w-3.5 h-3.5" />
                          Use {promoConfig.discountCode || 'XMAS10'}
                        </button>
                      )}
                    </div>
                    {promoFeedback && (
                      <p className={`text-[11px] mt-1 font-medium ${activeDiscountPercent > 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {promoFeedback}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Step 2: Customer Contact & Requirements */}
              <div className="space-y-4 pt-4 border-t border-slate-200">
                <h3 className="font-display text-base font-bold text-slate-900">
                  2. Your Details & Crypto Transaction Info
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor={`${id}-name`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name *
                    </label>
                    <input
                      id={`${id}-name`}
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#6A102E] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${id}-phone`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Phone / WhatsApp *
                    </label>
                    <input
                      id={`${id}-phone`}
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="0309 8712812"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#6A102E] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${id}-email`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Work Email *
                    </label>
                    <input
                      id={`${id}-email`}
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#6A102E] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${id}-network`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Crypto Payment Network *
                    </label>
                    <select
                      id={`${id}-network`}
                      value={cryptoNetwork}
                      onChange={(e) => setCryptoNetwork(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#6A102E] focus:outline-none"
                    >
                      {networks.map((net) => (
                        <option key={net} value={net}>
                          {net}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor={`${id}-txid`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Crypto TXID / Transaction Hash (Optional now)
                    </label>
                    <input
                      id={`${id}-txid`}
                      type="text"
                      value={txHash}
                      onChange={(e) => setTxHash(e.target.value)}
                      placeholder="Paste TXID if already transferred..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-mono text-slate-900 focus:border-[#6A102E] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor={`${id}-file`} className="block text-xs font-semibold text-slate-700 mb-1">
                      Upload Deposit Screenshot / Payment Proof Image (Optional)
                    </label>
                    <label
                      htmlFor={`${id}-file`}
                      className="flex items-center justify-between rounded-lg border border-dashed border-slate-300 bg-white px-3.5 py-2.5 text-xs text-slate-600 hover:border-[#6A102E] cursor-pointer"
                    >
                      <span className="truncate">
                        {attachmentName || 'Upload deposit image or receipt screenshot'}
                      </span>
                      <Upload className="w-4 h-4 text-[#6A102E] shrink-0" />
                      <input
                        id={`${id}-file`}
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={handleAttachment}
                        className="sr-only"
                      />
                    </label>
                    {attachmentDataUrl && (
                      <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          {attachmentDataUrl.startsWith('data:image/') ? (
                            <img
                              src={attachmentDataUrl}
                              alt="Deposit proof preview"
                              className="h-10 w-14 rounded object-cover border border-emerald-300 shrink-0"
                            />
                          ) : (
                            <FileCheck2 className="w-5 h-5 text-emerald-700 shrink-0" />
                          )}
                          <span className="font-semibold text-emerald-900 truncate">
                            {attachmentName || 'Deposit proof attached'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachmentName('');
                            setAttachmentDataUrl('');
                          }}
                          className="rounded border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-bold text-rose-700 hover:bg-rose-50 shrink-0 cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor={`${id}-req`} className="block text-xs font-semibold text-slate-700 mb-1">
                    Project Requirements & Instructions *
                  </label>
                  <textarea
                    id={`${id}-req`}
                    rows={3}
                    required
                    value={requirements}
                    onChange={(e) => setRequirements(e.target.value)}
                    placeholder="Share your brand name, pages/features needed, target ad audience, or launch goals..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#6A102E] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Right 5 Columns: Live Checkout Summary + Admin Crypto Wallet */}
            <div className="lg:col-span-5 rounded-2xl bg-gradient-to-br from-[#240612] via-[#3A0A22] to-[#121636] p-6 sm:p-7 text-white shadow-2xl space-y-5 border border-[#F2B94B]/35">
              <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-4">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-widest text-[#F2B94B]">
                    Live Order Summary
                  </div>
                  <h3 className="font-display text-lg font-bold text-white mt-0.5">
                    {selectedService?.title}
                  </h3>
                </div>
                <span className="rounded bg-[#F2B94B]/20 px-2.5 py-1 text-[11px] font-bold text-[#FDE68A] shrink-0">
                  {activePricingModel === 'Hourly' ? `${packageTier} · Hourly` : `${packageTier} · Contract`}
                </span>
              </div>

              <div className="space-y-2.5 text-xs border-b border-white/15 pb-4">
                <div className="flex items-center justify-between text-slate-200">
                  <span>
                    {activePricingModel === 'Hourly'
                      ? `Hourly Rate (${packageTier})`
                      : `Contract Price (${packageTier})`}
                  </span>
                  <span className="font-mono font-semibold">
                    {formatUSD(totals.unitPrice)}
                    {activePricingModel === 'Hourly' ? '/hr' : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-200">
                  <span>{activePricingModel === 'Hourly' ? t(lang, 'hoursLabel') : 'Quantity'}</span>
                  <span className="font-mono font-semibold">
                    {activePricingModel === 'Hourly' ? `${totals.quantity} hrs` : `× ${totals.quantity}`}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-200">
                  <span>Subtotal</span>
                  <span className="font-mono font-semibold">{formatUSD(totals.subtotal)}</span>
                </div>
                {totals.discountAmount > 0 && (
                  <div className="flex items-center justify-between text-emerald-300 font-semibold">
                    <span>
                      Promo Discount ({appliedPromoCode} · -{totals.discountPercent}%)
                    </span>
                    <span className="font-mono">-{formatUSD(totals.discountAmount)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between pt-2 border-t border-white/15 text-base font-extrabold">
                  <span className="text-white">Total Payable (USD)</span>
                  <span className="font-mono text-2xl text-[#F2B94B] tabular-nums">
                    {formatUSD(totals.totalAmount)}
                  </span>
                </div>
              </div>

              {/* Admin-Controlled Crypto Payment Instructions Box */}
              <div className="rounded-xl border border-white/15 bg-black/30 p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#F2B94B] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" /> Official Crypto Receiving Wallet
                  </span>
                  <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] text-white">
                    {cryptoNetwork}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2">
                  <span className="font-mono text-[11px] text-slate-100 break-all">{walletAddress}</span>
                  <button
                    type="button"
                    onClick={handleCopyWallet}
                    className="inline-flex items-center gap-1 rounded bg-[#F2B94B] px-2.5 py-1 text-[10px] font-bold text-[#1A050D] hover:bg-[#F7CA6E] shrink-0 cursor-pointer"
                  >
                    {copiedWallet ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedWallet ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">{checkoutInstructions}</p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#F2B94B] px-6 py-3.5 text-sm font-extrabold text-[#1A050D] hover:bg-[#F7CA6E] disabled:opacity-60 transition-colors cursor-pointer shadow-lg"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Confirming Order...'
                    : `Place Order via Crypto — ${formatUSD(totals.totalAmount)}`}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
};
