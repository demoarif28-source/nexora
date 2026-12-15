import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  Building2,
  Calculator,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  Cloud,
  Code2,
  Cpu,
  ExternalLink,
  Gift,
  Globe,
  Headphones,
  Image as ImageIcon,
  Inbox,
  Layers,
  LayoutTemplate,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Monitor,
  PenTool,
  Phone,
  Search,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Upload,
  User,
  Users,
} from 'lucide-react';
import { DEFAULT_SITE_SETTINGS } from '../data/defaults';
import type {
  BlogPost,
  ClientProfile,
  JobProposal,
  Language,
  OrderPricingModel,
  PortfolioProject,
  RemoteJob,
  ServiceItem,
  ServiceOrder,
  SiteSettings,
  Testimonial,
  UserAccount,
} from '../types/nexora';
import { formatUSD, getEffectiveHourlyRate } from '../utils/accounting';
import { compressImageToDataUrl } from '../utils/exporters';
import { isRtlLanguage, t } from '../utils/i18n';
import { DEFAULT_SERVICES } from '../data/defaults';
import {
  fetchClientOrders,
  fetchPublicRemoteJobs,
  fetchUserRelatedProposals,
  submitPublicLead,
} from '../services/erpService';
import { Hero3DCanvas } from './Hero3DCanvas';
import { ProposalInbox } from './ProposalInbox';
import { NexoraEmblem, PublicFooter, PublicHeader, type AuthHeaderSummary } from './PublicHeaderFooter';
import { PublicJobsBoard } from './PublicJobsBoard';
import { PublicOrderSection } from './PublicOrderSection';
import { WorkroomWorkspace } from './WorkroomWorkspace';

interface PublicWebsiteProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  settings: SiteSettings;
  services: ServiceItem[];
  portfolio: PortfolioProject[];
  testimonials: Testimonial[];
  blogPosts: BlogPost[];
  lang: Language;
  onSelectLang: (lang: Language) => void;
  authSummary?: AuthHeaderSummary;
  clientProfile?: ClientProfile | null;
  staffProfile?: UserAccount | null;
  onUpdateClientProfile?: (updates: { displayName: string; phone: string; company: string }) => Promise<void>;
  onSignOut?: () => Promise<void> | void;
}

const AnimatedStat: React.FC<{ target: number; suffix: string; label: string }> = ({
  target,
  suffix,
  label,
}) => {
  const [val, setVal] = useState(target);
  const ref = React.useRef<HTMLDivElement | null>(null);
  const animatedOnce = React.useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVal(target);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !animatedOnce.current) {
          animatedOnce.current = true;
          const startVal = Math.max(1, Math.round(target * 0.65));
          const start = performance.now();
          const duration = 500;
          const step = (now: number) => {
            const p = Math.min(1, (now - start) / duration);
            setVal(Math.round(startVal + (target - startVal) * (1 - Math.pow(1 - p, 3))));
            if (p < 1) requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
          obs.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [target]);

  return (
    <div ref={ref} className="rounded-xl border border-white/15 bg-white/5 p-5 backdrop-blur-sm">
      <div className="font-mono text-3xl sm:text-4xl font-bold text-[#F2B94B] tabular-nums">
        {val}
        {suffix}
      </div>
      <p className="mt-1.5 text-xs sm:text-sm text-slate-200">{label}</p>
    </div>
  );
};

function getServiceIcon(category: string) {
  const c = category.toLowerCase();
  if (c.includes('graphic')) return <PenTool className="w-5 h-5 text-white" />;
  if (c.includes('e-commerce') || c.includes('commerce')) return <ShoppingBag className="w-5 h-5 text-white" />;
  if (c.includes('web')) return <Monitor className="w-5 h-5 text-white" />;
  if (c.includes('software') || c.includes('erp')) return <Code2 className="w-5 h-5 text-white" />;
  if (c.includes('seo')) return <Search className="w-5 h-5 text-white" />;
  if (c.includes('social')) return <Share2 className="w-5 h-5 text-white" />;
  if (c.includes('google')) return <Target className="w-5 h-5 text-white" />;
  if (c.includes('facebook') || c.includes('meta') || c.includes('ads')) return <Megaphone className="w-5 h-5 text-white" />;
  if (c.includes('android') || c.includes('mobile')) return <Smartphone className="w-5 h-5 text-white" />;
  if (c.includes('cloud') || c.includes('devops')) return <Cloud className="w-5 h-5 text-white" />;
  if (c.includes('cyber')) return <ShieldCheck className="w-5 h-5 text-white" />;
  if (c.includes('ai') || c.includes('automation')) return <Cpu className="w-5 h-5 text-white" />;
  if (c.includes('consult') || c.includes('support')) return <Headphones className="w-5 h-5 text-white" />;
  return <LayoutTemplate className="w-5 h-5 text-white" />;
}

export const PublicWebsite: React.FC<PublicWebsiteProps> = ({
  currentPath,
  onNavigate,
  settings,
  services,
  portfolio,
  testimonials,
  blogPosts,
  lang,
  onSelectLang,
  authSummary,
  clientProfile,
  staffProfile,
  onUpdateClientProfile,
  onSignOut,
}) => {
  const [portfolioFilter, setPortfolioFilter] = useState<string>('All');
  const [preselectedService, setPreselectedService] = useState<string>('Software Development');
  const [preselectedOrderServiceId, setPreselectedOrderServiceId] = useState<string>(
    () => (services.find((s) => s.available) || DEFAULT_SERVICES[0])?.id || '',
  );
  const [preselectedPricingModel, setPreselectedPricingModel] =
    useState<OrderPricingModel>('Project Contract');
  const [appliedPromoCode, setAppliedPromoCode] = useState<string | null>(null);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [selectedBlogSlug, setSelectedBlogSlug] = useState<string | null>(null);

  // Client portal & Workroom state
  const [portalName, setPortalName] = useState('');
  const [portalPhone, setPortalPhone] = useState('');
  const [portalCompany, setPortalCompany] = useState('');
  const [portalSaving, setPortalSaving] = useState(false);
  const [portalNotice, setPortalNotice] = useState<string | null>(null);
  const [portalTab, setPortalTab] = useState<'workroom' | 'inbox' | 'profile'>('workroom');
  const [clientOrders, setClientOrders] = useState<ServiceOrder[]>([]);
  const [loadingClientOrders, setLoadingClientOrders] = useState(false);
  const [selectedClientOrderId, setSelectedClientOrderId] = useState<string>('');
  const [portalProposals, setPortalProposals] = useState<JobProposal[]>([]);
  const [portalJobs, setPortalJobs] = useState<RemoteJob[]>([]);
  const [loadingPortalInbox, setLoadingPortalInbox] = useState(false);

  useEffect(() => {
    if (clientProfile) {
      setPortalName(clientProfile.displayName || '');
      setPortalPhone(clientProfile.phone || '');
      setPortalCompany(clientProfile.company || '');
    }
  }, [clientProfile]);

  useEffect(() => {
    if (currentPath === '/inbox') {
      setPortalTab('inbox');
    }
  }, [currentPath]);

  useEffect(() => {
    if ((currentPath !== '/portal' && currentPath !== '/inbox') || !authSummary?.signedIn) return;
    const uid = clientProfile?.uid || staffProfile?.uid || '';
    const email = clientProfile?.email || staffProfile?.email || '';
    if (!uid && !email) return;

    let cancelled = false;
    setLoadingClientOrders(true);
    setLoadingPortalInbox(true);
    void Promise.all([
      fetchClientOrders(uid, email),
      uid ? fetchUserRelatedProposals(uid) : Promise.resolve([]),
      fetchPublicRemoteJobs(),
    ])
      .then(([orders, props, jobs]) => {
        if (cancelled) return;
        setClientOrders(orders);
        setPortalProposals(props);
        setPortalJobs(jobs);
        if (orders.length > 0 && !orders.some((o) => o.id === selectedClientOrderId)) {
          const hourly = orders.find((o) => o.pricingModel === 'Hourly');
          setSelectedClientOrderId((hourly || orders[0]).id);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingClientOrders(false);
          setLoadingPortalInbox(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentPath, authSummary?.signedIn, clientProfile?.uid, clientProfile?.email, staffProfile?.uid, staffProfile?.email]);

  // Contact / Quote Form state
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadService, setLeadService] = useState('Software Development');
  const [leadBudget, setLeadBudget] = useState('$200 – $500');
  const [leadMessage, setLeadMessage] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadSuccessCode, setLeadSuccessCode] = useState<string | null>(null);
  const [leadError, setLeadError] = useState<string | null>(null);

  useEffect(() => {
    if (clientProfile) {
      setLeadName((prev) => prev || clientProfile.displayName || '');
      setLeadPhone((prev) => prev || clientProfile.phone || '');
      setLeadEmail((prev) => prev || clientProfile.email || '');
    }
  }, [clientProfile]);

  useEffect(() => {
    setLeadService(preselectedService);
  }, [preselectedService]);

  useEffect(() => {
    const active = services.filter((s) => s.available);
    if (active.length > 0 && !active.some((s) => s.id === preselectedOrderServiceId)) {
      setPreselectedOrderServiceId(active[0].id);
    }
  }, [services, preselectedOrderServiceId]);

  const promoConfig = settings.promoBanner || DEFAULT_SITE_SETTINGS.promoBanner!;

  const bookServiceOrder = (
    srv: ServiceItem,
    targetSectionId?: string,
    mode: OrderPricingModel = 'Project Contract',
  ) => {
    setPreselectedOrderServiceId(srv.id);
    setPreselectedPricingModel(mode);
    setPreselectedService(srv.title);
    if (targetSectionId && typeof document !== 'undefined') {
      const el = document.getElementById(targetSectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    onNavigate('/order');
  };

  const handleOpenExternalOrRoute = (url: string) => {
    const trimmed = url.trim();
    if (!trimmed) return;
    if (/^https?:\/\//i.test(trimmed)) {
      window.open(trimmed, '_blank', 'noopener,noreferrer');
    } else {
      onNavigate(trimmed.startsWith('/') ? trimmed : `/${trimmed}`);
    }
  };

  const handleAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setLeadError('Attachment must be under 3 MB.');
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file, 1000, 0.72);
      setAttachmentName(file.name);
      setAttachmentDataUrl(compressed.dataUrl);
      setLeadError(null);
    } catch {
      setLeadError('Could not process the selected attachment.');
    }
  };

  const handleSubmitLead = async (e: React.FormEvent, type: 'contact' | 'quote') => {
    e.preventDefault();
    setLeadError(null);
    setLeadSuccessCode(null);
    if (!leadName.trim() || !leadPhone.trim() || !leadEmail.trim() || !leadMessage.trim()) {
      setLeadError('Please complete your name, phone number, email, and project details.');
      return;
    }
    setLeadSubmitting(true);
    try {
      const finalMessage =
        type === 'quote' && appliedPromoCode
          ? `[Applied Promo: ${appliedPromoCode} (${promoConfig.discountPercent}% Christmas Discount)]\n${leadMessage}`
          : leadMessage;
      const code = await submitPublicLead({
        type,
        customerName: leadName,
        phone: leadPhone,
        email: leadEmail,
        requiredService: type === 'quote' ? leadService : 'General Inquiry',
        budget: type === 'quote' ? leadBudget : '',
        message: finalMessage,
        attachmentName,
        attachmentDataUrl,
      });
      setLeadSuccessCode(code);
      setLeadName('');
      setLeadPhone('');
      setLeadEmail('');
      setLeadMessage('');
      setAttachmentName('');
      setAttachmentDataUrl('');
    } catch (err) {
      setLeadError(err instanceof Error ? err.message : 'Submission failed. Please try again.');
    } finally {
      setLeadSubmitting(false);
    }
  };

  const filteredPortfolio =
    portfolioFilter === 'All'
      ? portfolio
      : portfolio.filter((p) => p.category === portfolioFilter);

  const whatsappHref = `https://wa.me/${(settings.whatsapp || '923098712812').replace(/\D/g, '')}`;
  const isRtl = isRtlLanguage(lang);

  const renderLeadForm = (type: 'contact' | 'quote') => (
    <form
      onSubmit={(e) => handleSubmitLead(e, type)}
      className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-5 text-slate-900"
    >
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <h3 className="font-display text-xl font-bold text-[#1A050D]">
          {type === 'quote' ? t(lang, 'quoteFormTitle') : t(lang, 'contactFormTitle')}
        </h3>
        <span className="text-xs font-medium text-[#6A102E]">PKT Response · {settings.phone}</span>
      </div>

      {leadSuccessCode && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 flex items-start gap-3"
        >
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Request received ({leadSuccessCode})</p>
            <p className="text-xs text-emerald-800 mt-1">
              Our Islamabad engineering desk has logged your inquiry and will respond shortly.
            </p>
          </div>
        </div>
      )}

      {leadError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
          {leadError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${type}-name`} className="block text-xs font-semibold text-slate-700 mb-1.5">
            Full Name *
          </label>
          <input
            id={`${type}-name`}
            type="text"
            required
            value={leadName}
            onChange={(e) => setLeadName(e.target.value)}
            placeholder="e.g., Tariq Mahmood"
            className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-[#6A102E] focus:bg-white focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor={`${type}-phone`} className="block text-xs font-semibold text-slate-700 mb-1.5">
            Phone / WhatsApp *
          </label>
          <input
            id={`${type}-phone`}
            type="tel"
            required
            value={leadPhone}
            onChange={(e) => setLeadPhone(e.target.value)}
            placeholder="0309 8712812"
            className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-[#6A102E] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${type}-email`} className="block text-xs font-semibold text-slate-700 mb-1.5">
            Work Email *
          </label>
          <input
            id={`${type}-email`}
            type="email"
            required
            value={leadEmail}
            onChange={(e) => setLeadEmail(e.target.value)}
            placeholder="name@company.com"
            className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-[#6A102E] focus:bg-white focus:outline-none"
          />
        </div>

        {type === 'quote' && (
          <div>
            <label htmlFor="quote-service" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Required Service *
            </label>
            <select
              id="quote-service"
              value={leadService}
              onChange={(e) => setLeadService(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#6A102E] focus:bg-white focus:outline-none"
            >
              {services.map((s) => (
                <option key={s.id} value={s.title}>
                  {s.title} — {formatUSD(s.pricePkr)} · {formatUSD(getEffectiveHourlyRate(s))}/hr
                </option>
              ))}
              <option value="Custom Enterprise ERP">Custom Enterprise ERP</option>
            </select>
          </div>
        )}
      </div>

      {type === 'quote' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="quote-budget" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Estimated Budget (USD)
            </label>
            <select
              id="quote-budget"
              value={leadBudget}
              onChange={(e) => setLeadBudget(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#6A102E] focus:bg-white focus:outline-none"
            >
              <option value="$75 – $200">$75 – $200</option>
              <option value="$200 – $500">$200 – $500</option>
              <option value="$500 – $1,500">$500 – $1,500</option>
              <option value="$1,500 – $5,000+">$1,500 – $5,000+</option>
            </select>
          </div>
          <div>
            <label htmlFor="quote-file" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Project Brief / Reference Attachment (Optional)
            </label>
            <label
              htmlFor="quote-file"
              className="flex items-center justify-between rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 hover:border-[#6A102E] cursor-pointer"
            >
              <span className="truncate">{attachmentName || 'Upload brief image or specification'}</span>
              <Upload className="w-4 h-4 text-[#6A102E] shrink-0" />
              <input id="quote-file" type="file" onChange={handleAttachment} className="sr-only" />
            </label>
          </div>
        </div>
      )}

      <div>
        <label htmlFor={`${type}-message`} className="block text-xs font-semibold text-slate-700 mb-1.5">
          {type === 'quote' ? 'Project Scope & Timeline *' : 'How can we help your business? *'}
        </label>
        <textarea
          id={`${type}-message`}
          rows={4}
          required
          value={leadMessage}
          onChange={(e) => setLeadMessage(e.target.value)}
          placeholder="Describe your objectives, key workflows, or target launch window..."
          className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-[#6A102E] focus:bg-white focus:outline-none"
        />
      </div>

      <button
        type="submit"
        disabled={leadSubmitting}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-[#6A102E] px-6 py-3 text-sm font-semibold text-white hover:bg-[#82153A] disabled:opacity-60 transition-colors cursor-pointer"
      >
        <span>{leadSubmitting ? 'Submitting...' : type === 'quote' ? t(lang, 'sendQuoteRequest') : t(lang, 'submitRequest')}</span>
        <ArrowRight className="w-4 h-4" />
      </button>
    </form>
  );

  // Dedicated Uploadable Placeholder Frames for Proprietor & Company Images
  const CompanyStudioSlot = () =>
    settings.companyPhotoUrl ? (
      <img
        src={settings.companyPhotoUrl}
        alt={`${settings.companyName} Office Islamabad`}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover rounded-xl"
      />
    ) : (
      <div className="relative h-full min-h-[260px] overflow-hidden rounded-xl border border-slate-200 bg-[#1B050F]">
        <img
          src="/src/assets/images/nexora_hero_architecture_1797230579286.jpg"
          alt={`${settings.companyName} Headquarters`}
          className="h-full w-full object-cover opacity-90"
        />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1A050D] via-[#1A050D]/80 to-transparent p-5">
          <p className="text-xs font-semibold text-[#F2B94B]">
            {settings.location} · Executive Engineering Studio
          </p>
          <p className="text-[11px] text-slate-200 mt-0.5">
            Replace anytime from Admin CMS → Media & Brand Assets.
          </p>
        </div>
      </div>
    );

  const ProprietorPortraitSlot = () =>
    settings.proprietorPhotoUrl ? (
      <img
        src={settings.proprietorPhotoUrl}
        alt={`Proprietor ${settings.proprietor}`}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover rounded-xl"
      />
    ) : (
      <div className="flex h-full min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-[#6A102E]/30 bg-gradient-to-br from-[#2B0816] to-[#17040C] p-8 text-center text-white">
        <User className="w-10 h-10 text-[#F2B94B] mb-3" />
        <p className="text-sm font-semibold">
          {settings.proprietor} — Proprietor Portrait Slot
        </p>
        <p className="mt-1 text-xs text-slate-300 max-w-xs">
          Dedicated placeholder for the proprietor photograph. Upload directly from the Admin CMS.
        </p>
      </div>
    );

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F4F6FA] text-slate-900 flex flex-col">
      <PublicHeader
        settings={settings}
        currentPath={currentPath}
        onNavigate={onNavigate}
        lang={lang}
        onSelectLang={onSelectLang}
        authSummary={authSummary}
      />

      <main className="flex-1">
        {/* HOME PAGE */}
        {(currentPath === '/' || currentPath === '') && (
          <>
            {/* HERO SECTION MATCHING MOCKUP THEME */}
            <section className="relative overflow-hidden bg-gradient-to-br from-[#16040C] via-[#3A0A22] to-[#120822] text-white">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_72%_38%,rgba(190,24,93,0.38),transparent_48%),radial-gradient(circle_at_85%_58%,rgba(29,78,216,0.32),transparent_44%),radial-gradient(circle_at_15%_85%,rgba(242,185,75,0.16),transparent_45%)]"
              />

              <div className="relative mx-auto max-w-7xl px-4 pt-12 pb-8 sm:px-6 sm:pt-16 lg:px-8">
                <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
                  {/* Hero Left Copy */}
                  <div className="lg:col-span-6 space-y-6">
                    <p className="text-xs sm:text-sm font-semibold tracking-[0.22em] text-[#F2B94B] uppercase">
                      {t(lang, 'heroBadge')}
                    </p>
                    <h1
                      className="font-display font-extrabold tracking-tight text-white leading-[1.06]"
                      style={{ fontSize: 'clamp(2.25rem, 4.3vw, 3.85rem)', textWrap: 'balance' }}
                    >
                      {lang === 'en' && settings.heroTitle ? settings.heroTitle : t(lang, 'heroHeading')}
                    </h1>
                    <p className="max-w-xl text-sm sm:text-base text-slate-200 leading-relaxed">
                      {lang === 'en' && settings.heroSubtitle ? settings.heroSubtitle : t(lang, 'heroSub')}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => onNavigate('/quote')}
                        className="inline-flex items-center gap-2 rounded-md bg-[#F2B94B] px-5 py-3.5 text-sm font-semibold text-[#1A050D] hover:bg-[#F7CA6E] transition-colors cursor-pointer whitespace-nowrap shadow-lg"
                      >
                        {t(lang, 'getFreeQuote')}
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      {settings.orderBookingEnabled !== false && (
                        <button
                          type="button"
                          onClick={() => {
                            const el = document.getElementById('home-order-section');
                            if (el) {
                              el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            } else {
                              onNavigate('/order');
                            }
                          }}
                          className="inline-flex items-center gap-2 rounded-md border border-[#F2B94B]/70 bg-[#6A102E] px-5 py-3.5 text-sm font-semibold text-[#FDE68A] hover:bg-[#82153A] transition-colors cursor-pointer whitespace-nowrap shadow-lg"
                        >
                          <ShoppingBag className="w-4 h-4 text-[#F2B94B]" />
                          {t(lang, 'bookOrderBtn')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onNavigate('/contact')}
                        className="inline-flex items-center gap-2 rounded-md border border-white/30 bg-white/10 px-5 py-3.5 text-sm font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {t(lang, 'contactUs')}
                      </button>
                    </div>
                  </div>

                  {/* Hero Right Interactive Visual Showcase Matching Mockup */}
                  <div className="lg:col-span-6 relative">
                    <div className="relative rounded-2xl border border-white/15 bg-gradient-to-br from-[#2B081A]/85 via-[#1C0B2E]/85 to-[#0F1B3B]/85 p-4 sm:p-6 shadow-2xl overflow-hidden">
                      {/* Ambient WebGL 3D Engine behind central display */}
                      <div className="absolute inset-0 opacity-70 pointer-events-none">
                        <Hero3DCanvas />
                      </div>

                      <div className="relative z-10 grid grid-cols-1 sm:grid-cols-12 items-center gap-4 min-h-[300px]">
                        {/* Left floating cards */}
                        <div className="sm:col-span-3 flex sm:flex-col gap-3 justify-center">
                          <button
                            type="button"
                            onClick={() => onNavigate('/services')}
                            className="flex-1 rounded-xl border border-white/20 bg-[#2A0B1C]/80 backdrop-blur-md p-3 text-center hover:border-[#F2B94B] transition-colors cursor-pointer"
                          >
                            <div className="mx-auto mb-1.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#6A102E] text-white">
                              <Code2 className="w-4 h-4" />
                            </div>
                            <div className="text-[11px] font-semibold text-white leading-tight">
                              Web Development
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => onNavigate('/services')}
                            className="flex-1 rounded-xl border border-white/20 bg-[#2A0B1C]/80 backdrop-blur-md p-3 text-center hover:border-[#F2B94B] transition-colors cursor-pointer"
                          >
                            <div className="mx-auto mb-1.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#8C1D53] text-white">
                              <PenTool className="w-4 h-4" />
                            </div>
                            <div className="text-[11px] font-semibold text-white leading-tight">
                              Graphic Designing
                            </div>
                          </button>
                        </div>

                        {/* Center Laptop Display */}
                        <div className="sm:col-span-6 flex flex-col items-center justify-center py-2">
                          <div className="w-full max-w-[260px] rounded-xl border-2 border-slate-300/35 bg-gradient-to-br from-[#2E091A] via-[#1B0924] to-[#0C1C3D] p-6 shadow-2xl text-center">
                            <NexoraEmblem className="w-14 h-14 mx-auto drop-shadow-[0_0_16px_rgba(242,185,75,0.6)]" />
                            <div className="mt-2 font-display text-lg font-extrabold tracking-[0.2em] text-white">
                              {settings.companyName || 'NEXORA'}
                            </div>
                            <div className="mt-1 text-[10px] tracking-wider text-[#F2B94B]">
                              {settings.tagline || 'Innovate. Create. Grow.'}
                            </div>
                          </div>
                          <div className="h-2.5 w-3/4 rounded-b-lg bg-gradient-to-r from-slate-400 via-white to-slate-400 opacity-85" />
                        </div>

                        {/* Right floating cards */}
                        <div className="sm:col-span-3 flex sm:flex-col gap-3 justify-center">
                          <button
                            type="button"
                            onClick={() => onNavigate('/admin/login')}
                            className="flex-1 rounded-xl border border-white/20 bg-[#142042]/80 backdrop-blur-md p-3 text-center hover:border-[#F2B94B] transition-colors cursor-pointer"
                          >
                            <div className="mx-auto mb-1.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#11428F] text-white">
                              <Calculator className="w-4 h-4" />
                            </div>
                            <div className="text-[11px] font-semibold text-white leading-tight">
                              Accounting Software
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => onNavigate('/portfolio')}
                            className="flex-1 rounded-xl border border-white/20 bg-[#142042]/80 backdrop-blur-md p-3 text-center hover:border-[#F2B94B] transition-colors cursor-pointer"
                          >
                            <div className="mx-auto mb-1.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#1D6AD6] text-white">
                              <BarChart3 className="w-4 h-4" />
                            </div>
                            <div className="text-[11px] font-semibold text-white leading-tight">
                              Business Solutions
                            </div>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom Hero 4 Metrics Strip Matching Mockup */}
                <div className="mt-10 grid grid-cols-2 gap-4 border-t border-white/15 pt-7 lg:grid-cols-4">
                  <div className="flex items-center gap-3.5">
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-lg bg-[#F2B94B]/15 text-[#F2B94B] shrink-0">
                      <Users className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="font-display text-2xl font-bold text-white leading-none">10K+</div>
                      <div className="text-xs text-slate-300 mt-1">{t(lang, 'statsClients')}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3.5">
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-lg bg-[#F2B94B]/15 text-[#F2B94B] shrink-0">
                      <Trophy className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="font-display text-2xl font-bold text-white leading-none">500+</div>
                      <div className="text-xs text-slate-300 mt-1">{t(lang, 'statsProjects')}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3.5">
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-lg bg-[#F2B94B]/15 text-[#F2B94B] shrink-0">
                      <Globe className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="font-display text-2xl font-bold text-white leading-none">14+</div>
                      <div className="text-xs text-slate-300 mt-1">{t(lang, 'statsCountries')}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3.5">
                    <div className="inline-flex h-11 w-11 items-center justify-center rounded-lg bg-[#F2B94B]/15 text-[#F2B94B] shrink-0">
                      <Headphones className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="font-display text-2xl font-bold text-white leading-none">24/7</div>
                      <div className="text-xs text-slate-300 mt-1">{t(lang, 'statsSupport')}</div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* LARGE INTERNATIONAL-LEVEL TECH COMPANY BANNER */}
            <section
              aria-label="Global Enterprise Recognition Banner"
              className="relative overflow-hidden border-y border-[#F2B94B]/35 bg-gradient-to-r from-[#240612] via-[#5A1132] to-[#111E46] text-white"
            >
              <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
                  <div className="lg:col-span-8 space-y-3">
                    <div className="inline-flex items-center gap-2 text-xs font-bold tracking-[0.2em] text-[#F2B94B] uppercase">
                      <Award className="w-4 h-4" />
                      <span>{t(lang, 'globalBannerEyebrow')}</span>
                    </div>
                    <h2
                      className="font-display font-extrabold text-white leading-tight"
                      style={{ fontSize: 'clamp(1.5rem, 2.7vw, 2.35rem)', textWrap: 'balance' }}
                    >
                      {t(lang, 'globalBannerTitle')}
                    </h2>
                    <p className="text-sm sm:text-base text-slate-200 max-w-3xl leading-relaxed">
                      {t(lang, 'globalBannerSub')}
                    </p>
                    <div className="pt-2 grid grid-cols-2 sm:grid-cols-6 gap-2 text-[11px] font-semibold">
                      {['USA', 'United Kingdom', 'Canada', 'European Union', 'UAE & Gulf', 'Pakistan'].map((region) => (
                        <div
                          key={region}
                          className="rounded-md border border-white/20 bg-white/10 px-2.5 py-1.5 text-center text-white"
                        >
                          {region}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col items-stretch gap-3 rounded-xl border border-[#F2B94B]/30 bg-black/25 p-5">
                    <div className="flex items-center justify-between text-xs border-b border-white/15 pb-3">
                      <span className="text-slate-300">Global SLA Uptime</span>
                      <span className="font-mono font-bold text-[#F2B94B]">99.98%</span>
                    </div>
                    <div className="flex items-center justify-between text-xs border-b border-white/15 pb-3">
                      <span className="text-slate-300">Enterprise Standards</span>
                      <span className="font-semibold text-white">ISO-Aligned Delivery</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('/quote')}
                      className="mt-1 inline-flex items-center justify-center gap-2 rounded-md bg-[#F2B94B] px-5 py-3 text-xs sm:text-sm font-bold text-[#1A050D] hover:bg-[#F7CA6E] transition-colors cursor-pointer"
                    >
                      <span>{t(lang, 'globalBannerCta')}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* LARGE CHRISTMAS 10% DISCOUNT OFFER BANNER WITH HERO PICTURE */}
            {promoConfig.enabled !== false && (
              <section
                aria-label="10% Discount Christmas Offer Banner"
                className="relative overflow-hidden bg-gradient-to-br from-[#1C040D] via-[#4A0B24] to-[#121636] text-white border-b border-[#F2B94B]/40"
              >
                <div className="mx-auto max-w-7xl px-4 py-10 sm:py-12 sm:px-6 lg:px-8">
                  <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 rounded-2xl border border-[#F2B94B]/40 bg-gradient-to-r from-[#280614]/95 via-[#3B0A1F]/90 to-[#141738]/95 p-5 sm:p-8 shadow-2xl">
                    {/* Left Copy + 10% OFF Highlight */}
                    <div className="lg:col-span-6 space-y-5">
                      <div className="inline-flex items-center gap-2 rounded-md border border-[#F2B94B]/40 bg-[#F2B94B]/15 px-3 py-1 text-[11px] font-bold tracking-[0.16em] text-[#FDE68A] uppercase">
                        <Gift className="w-4 h-4 text-[#F2B94B]" />
                        <span>{lang === 'en' ? promoConfig.badge : t(lang, 'promoBadge')}</span>
                      </div>

                      <div className="flex items-baseline gap-3">
                        <span className="font-display text-4xl sm:text-5xl font-black tracking-tight text-[#F2B94B]">
                          {promoConfig.discountPercent || 10}% OFF
                        </span>
                        <span className="text-xs sm:text-sm font-semibold uppercase tracking-widest text-rose-100/90">
                          Christmas Season Offer
                        </span>
                      </div>

                      <h2
                        className="font-display font-extrabold text-white leading-tight"
                        style={{ fontSize: 'clamp(1.4rem, 2.5vw, 2.1rem)', textWrap: 'balance' }}
                      >
                        {lang === 'en' ? promoConfig.title : t(lang, 'promoTitle')}
                      </h2>

                      <p className="text-sm text-slate-200 leading-relaxed">
                        {lang === 'en' ? promoConfig.subtitle : t(lang, 'promoSubtitle')}
                      </p>

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedPromoCode(promoConfig.discountCode || 'XMAS10');
                            const el = document.getElementById('home-order-section');
                            if (el) {
                              el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            } else {
                              onNavigate('/order');
                            }
                          }}
                          className="inline-flex items-center gap-2 rounded-md bg-[#F2B94B] px-6 py-3 text-sm font-bold text-[#1A050D] hover:bg-[#F7CA6E] transition-colors cursor-pointer shadow-lg"
                        >
                          <Sparkles className="w-4 h-4" />
                          <span>{lang === 'en' ? promoConfig.ctaText : t(lang, 'promoCta')}</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                        <div className="rounded-md border border-dashed border-[#F2B94B]/60 bg-black/30 px-4 py-2.5 text-xs">
                          <span className="text-slate-300 mr-2">{t(lang, 'promoCodeLabel')}:</span>
                          <span className="font-mono font-bold text-[#F2B94B] tracking-wider">
                            {promoConfig.discountCode || 'XMAS10'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right Hero Picture */}
                    <div className="lg:col-span-6">
                      <div className="relative overflow-hidden rounded-xl border border-[#F2B94B]/40 shadow-2xl aspect-[16/9] bg-[#16040C]">
                        <img
                          src={
                            promoConfig.imageUrl ||
                            '/src/assets/images/christmas_offer_hero_1797234303277.jpg'
                          }
                          alt="NEXORA 10% Discount Christmas Offer"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#16040C]/85 via-transparent to-transparent flex items-end justify-between p-4">
                          <div className="text-xs font-semibold text-white">
                            Valid on SEO, Google & Meta Ads, Android Apps, Web & ERP
                          </div>
                          <span className="rounded bg-[#F2B94B] px-2.5 py-1 font-mono text-xs font-black text-[#1A050D]">
                            -{promoConfig.discountPercent || 10}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* MOCKUP SPLIT SECTION: WHAT WE OFFER (LIGHT) + WHY CHOOSE NEXORA (DARK CRIMSON + HQ BUILDING) */}
            <section className="bg-[#F4F6FA] py-14 sm:py-16">
              <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-14">
                <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-stretch">
                  {/* Left: OUR SERVICES — What We Offer */}
                  <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
                    <div className="text-center lg:text-left">
                      <div className="inline-flex items-center gap-3 text-xs font-bold tracking-[0.18em] text-[#6A102E] uppercase">
                        <span className="h-px w-8 bg-[#C89B3C]" />
                        <span>{t(lang, 'servicesEyebrow')}</span>
                        <span className="h-px w-8 bg-[#C89B3C]" />
                      </div>
                      <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                        {t(lang, 'servicesTitle')}
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      {services
                        .filter((s) => s.available)
                        .slice(0, 4)
                        .map((srv) => (
                          <div
                            key={srv.id}
                            className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm hover:border-[#6A102E]/40 hover:shadow-md transition-all flex flex-col justify-between"
                          >
                            <div>
                              <div className="aspect-[16/10] w-full overflow-hidden bg-gradient-to-br from-[#2B0816] to-[#0D1B38] relative">
                                {srv.imageUrl ? (
                                  <img
                                    src={srv.imageUrl}
                                    alt={srv.title}
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                  />
                                ) : (
                                  <div className="h-full w-full flex items-center justify-center">
                                    {getServiceIcon(srv.category)}
                                  </div>
                                )}
                                <div className="absolute top-2.5 left-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#6A102E]/90 shadow-sm backdrop-blur-sm">
                                  {getServiceIcon(srv.category)}
                                </div>
                                <span className="absolute top-2.5 right-2.5 rounded bg-[#14050E]/90 px-2 py-0.5 font-mono text-[11px] font-bold text-[#F2B94B] tabular-nums backdrop-blur-sm">
                                  {formatUSD(srv.pricePkr)} · {formatUSD(getEffectiveHourlyRate(srv))}/hr
                                </span>
                              </div>
                              <div className="p-4 space-y-2.5">
                                <h3 className="font-display text-base font-bold text-slate-900">
                                  {srv.title}
                                </h3>
                                <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                                  {srv.description}
                                </p>
                                <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#F4F6FA] border border-slate-200 p-2 text-[11px]">
                                  <div>
                                    <span className="text-slate-500 block text-[10px] uppercase font-semibold">
                                      {t(lang, 'contractPriceLabel')}
                                    </span>
                                    <span className="font-mono font-extrabold text-[#6A102E] tabular-nums">
                                      {formatUSD(srv.pricePkr)}
                                    </span>
                                  </div>
                                  <div className="border-l border-slate-200 pl-2">
                                    <span className="text-slate-500 block text-[10px] uppercase font-semibold">
                                      {t(lang, 'hourlyRateLabel')}
                                    </span>
                                    <span className="font-mono font-extrabold text-slate-900 tabular-nums">
                                      {formatUSD(getEffectiveHourlyRate(srv))}/hr
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </div>

                            <div className="px-4 pb-4 space-y-2">
                              <div className="grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-3">
                                <button
                                  type="button"
                                  onClick={() => bookServiceOrder(srv, 'home-order-section', 'Project Contract')}
                                  className="inline-flex items-center justify-center gap-1 rounded-md bg-[#6A102E] px-2 py-1.5 text-[11px] font-bold text-white hover:bg-[#82153A] transition-colors cursor-pointer"
                                >
                                  <ShoppingBag className="w-3 h-3 text-[#F2B94B] shrink-0" />
                                  <span>{t(lang, 'bookContractBtn')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => bookServiceOrder(srv, 'home-order-section', 'Hourly')}
                                  className="inline-flex items-center justify-center gap-1 rounded-md border border-[#6A102E] bg-white px-2 py-1.5 text-[11px] font-bold text-[#6A102E] hover:bg-[#6A102E]/5 transition-colors cursor-pointer"
                                >
                                  <Clock className="w-3 h-3 shrink-0" />
                                  <span>{t(lang, 'bookHourlyBtn')}</span>
                                </button>
                              </div>
                              <div className="flex items-center justify-between text-[11px]">
                                {srv.showcaseUrl ? (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenExternalOrRoute(srv.showcaseUrl!)}
                                    className="inline-flex items-center gap-1 font-semibold text-[#6A102E] hover:underline cursor-pointer"
                                  >
                                    <span>Showcase</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </button>
                                ) : (
                                  <span />
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreselectedService(srv.title);
                                    onNavigate('/quote');
                                  }}
                                  className="font-semibold text-slate-700 hover:text-[#6A102E] cursor-pointer"
                                >
                                  Quote →
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>

                  {/* Right: Why Choose NEXORA? Dark Crimson + Illuminated Building Card */}
                  <div className="lg:col-span-5 rounded-2xl overflow-hidden bg-gradient-to-br from-[#2B0816] via-[#21071A] to-[#0D1B38] text-white shadow-xl grid grid-cols-1 sm:grid-cols-12">
                    <div className="sm:col-span-7 p-6 sm:p-7 flex flex-col justify-between space-y-6">
                      <div className="space-y-4">
                        <h2 className="font-display text-2xl font-extrabold text-white">
                          {t(lang, 'whyChooseTitle')}
                        </h2>
                        <ul className="space-y-3 text-sm text-slate-100">
                          {[
                            'Professional & Reliable',
                            'Advanced Technology',
                            'Dedicated Support',
                            'Competitive Pricing',
                          ].map((point) => (
                            <li key={point} className="flex items-center gap-2.5">
                              <CheckCircle2 className="w-4 h-4 text-[#F2B94B] shrink-0" />
                              <span>{point}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={() => onNavigate('/about')}
                          className="inline-flex items-center gap-2 rounded-md bg-[#F2B94B] px-5 py-2.5 text-xs sm:text-sm font-bold text-[#1A050D] hover:bg-[#F7CA6E] transition-colors cursor-pointer"
                        >
                          {t(lang, 'learnMore')}
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="sm:col-span-5 relative min-h-[220px]">
                      <img
                        src={
                          settings.companyPhotoUrl ||
                          '/src/assets/images/nexora_hero_architecture_1797230579286.jpg'
                        }
                        alt={`${settings.companyName} Corporate Building`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#1A050D]/80 via-transparent to-transparent flex items-end p-4">
                        <span className="font-display text-sm font-extrabold tracking-widest text-white">
                          {settings.companyName} HQ
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* FULL ADMIN-MANAGED IT, MARKETING, ADS & ANDROID DIVISIONS DIRECTORY */}
                {services.filter((s) => s.available).length > 4 && (
                  <div className="space-y-6 pt-4 border-t border-slate-200">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                      <div>
                        <div className="text-xs font-bold tracking-[0.18em] text-[#6A102E] uppercase">
                          {t(lang, 'allServicesEyebrow')}
                        </div>
                        <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                          {t(lang, 'allServicesTitle')}
                        </h2>
                        <p className="mt-1 text-sm text-slate-600">
                          Every IT division—SEO, Social Media Marketing, Google Ads, Facebook Ads, Meta Ads, Android Apps, Cloud, Cybersecurity, AI, and Support—controlled live via Admin CMS.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('/services')}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#82153A] cursor-pointer"
                      >
                        Explore All {services.filter((s) => s.available).length} Services <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                      {services
                        .filter((s) => s.available)
                        .slice(4)
                        .map((srv) => (
                          <div
                            key={srv.id}
                            className="group overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm hover:border-[#6A102E]/40 hover:shadow-md transition-all flex flex-col justify-between"
                          >
                            <div>
                              <div className="aspect-[16/10] w-full overflow-hidden bg-gradient-to-br from-[#2B0816] to-[#0D1B38] relative">
                                {srv.imageUrl ? (
                                  <img
                                    src={srv.imageUrl}
                                    alt={srv.title}
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                                  />
                                ) : (
                                  <div className="h-full w-full flex items-center justify-center">
                                    {getServiceIcon(srv.category)}
                                  </div>
                                )}
                                <div className="absolute top-2.5 left-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#6A102E]/90 shadow-sm backdrop-blur-sm">
                                  {getServiceIcon(srv.category)}
                                </div>
                                <span className="absolute top-2.5 right-2.5 rounded bg-[#14050E]/90 px-2 py-0.5 font-mono text-[11px] font-bold text-[#F2B94B] tabular-nums backdrop-blur-sm">
                                  {formatUSD(srv.pricePkr)} · {formatUSD(getEffectiveHourlyRate(srv))}/hr
                                </span>
                              </div>

                              <div className="p-4 space-y-2.5">
                                <div>
                                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#6A102E]">
                                    {srv.category}
                                  </div>
                                  <h3 className="font-display text-base font-bold text-slate-900 mt-0.5">
                                    {srv.title}
                                  </h3>
                                </div>
                                <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                                  {srv.description}
                                </p>
                                <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#F4F6FA] border border-slate-200 p-2 text-[11px]">
                                  <div>
                                    <span className="text-slate-500 block text-[10px] uppercase font-semibold">
                                      {t(lang, 'contractPriceLabel')}
                                    </span>
                                    <span className="font-mono font-extrabold text-[#6A102E] tabular-nums">
                                      {formatUSD(srv.pricePkr)}
                                    </span>
                                  </div>
                                  <div className="border-l border-slate-200 pl-2">
                                    <span className="text-slate-500 block text-[10px] uppercase font-semibold">
                                      {t(lang, 'hourlyRateLabel')}
                                    </span>
                                    <span className="font-mono font-extrabold text-slate-900 tabular-nums">
                                      {formatUSD(getEffectiveHourlyRate(srv))}/hr
                                    </span>
                                  </div>
                                </div>
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {srv.subServices.slice(0, 3).map((sub) => (
                                    <span
                                      key={sub}
                                      className="rounded bg-[#F4F6FA] border border-slate-200 px-2 py-0.5 text-[10px] text-slate-600"
                                    >
                                      {sub}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            </div>

                            <div className="px-4 pb-4 space-y-2">
                              <div className="grid grid-cols-2 gap-1.5 border-t border-slate-100 pt-3">
                                <button
                                  type="button"
                                  onClick={() => bookServiceOrder(srv, 'home-order-section', 'Project Contract')}
                                  className="inline-flex items-center justify-center gap-1 rounded-md bg-[#6A102E] px-2 py-1.5 text-[11px] font-bold text-white hover:bg-[#82153A] transition-colors cursor-pointer"
                                >
                                  <ShoppingBag className="w-3 h-3 text-[#F2B94B] shrink-0" />
                                  <span>{t(lang, 'bookContractBtn')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => bookServiceOrder(srv, 'home-order-section', 'Hourly')}
                                  className="inline-flex items-center justify-center gap-1 rounded-md border border-[#6A102E] bg-white px-2 py-1.5 text-[11px] font-bold text-[#6A102E] hover:bg-[#6A102E]/5 transition-colors cursor-pointer"
                                >
                                  <Clock className="w-3 h-3 shrink-0" />
                                  <span>{t(lang, 'bookHourlyBtn')}</span>
                                </button>
                              </div>
                              <div className="flex items-center justify-between text-[11px]">
                                {srv.showcaseUrl ? (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenExternalOrRoute(srv.showcaseUrl!)}
                                    className="inline-flex items-center gap-1 font-semibold text-[#6A102E] hover:underline cursor-pointer"
                                  >
                                    <span>Showcase</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </button>
                                ) : (
                                  <span />
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreselectedService(srv.title);
                                    onNavigate('/quote');
                                  }}
                                  className="font-semibold text-slate-700 hover:text-[#6A102E] cursor-pointer"
                                >
                                  Quote →
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* DIRECT WEBSITE ORDER BOOKING & CRYPTO CHECKOUT SECTION */}
            <PublicOrderSection
              id="home-order-section"
              settings={settings}
              services={services}
              selectedServiceId={preselectedOrderServiceId}
              onSelectServiceId={setPreselectedOrderServiceId}
              pricingModel={preselectedPricingModel}
              onSelectPricingModel={setPreselectedPricingModel}
              appliedPromoCode={appliedPromoCode}
              onApplyPromoCode={setAppliedPromoCode}
              clientProfile={clientProfile}
              lang={lang}
              onNavigate={onNavigate}
            />

            {/* COMPANY INTRODUCTION & LEADERSHIP */}
            <section className="bg-white py-16 border-y border-slate-200">
              <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
                  <div className="lg:col-span-5 h-[300px]">
                    <CompanyStudioSlot />
                  </div>
                  <div className="lg:col-span-7 space-y-5">
                    <div className="text-xs font-bold tracking-[0.18em] text-[#6A102E] uppercase">
                      {settings.location} · Executive Engineering House
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                      {t(lang, 'aboutTitle')}
                    </h2>
                    <p className="text-slate-600 leading-relaxed">{settings.aboutIntro}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                      <div className="rounded-xl border border-slate-200 bg-[#F4F6FA] p-4">
                        <p className="text-xs font-semibold text-[#6A102E]">{t(lang, 'locationLabel')}</p>
                        <p className="mt-1 text-sm font-bold text-slate-900">{settings.location}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-[#F4F6FA] p-4">
                        <p className="text-xs font-semibold text-[#6A102E]">{t(lang, 'proprietorLabel')}</p>
                        <p className="mt-1 text-sm font-bold text-slate-900">{settings.proprietor}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('/about')}
                      className="inline-flex items-center gap-2 text-sm font-bold text-[#6A102E] hover:underline cursor-pointer"
                    >
                      Explore company profile & leadership
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* FEATURED PORTFOLIO WITH ADMIN-MANAGED LINKS */}
            <section className="bg-[#F4F6FA] py-16">
              <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
                  <div>
                    <div className="text-xs font-bold tracking-[0.18em] text-[#6A102E] uppercase">
                      GLOBAL CASE STUDIES
                    </div>
                    <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                      {t(lang, 'portfolioTitle')}
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Live portfolio projects, Graphic Design suites, Websites, and ERP software managed via Admin CMS.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('/portfolio')}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#6A102E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#82153A] cursor-pointer"
                  >
                    Open Full Portfolio <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                  {portfolio
                    .filter((p) => p.featured)
                    .slice(0, 3)
                    .map((proj) => (
                      <article
                        key={proj.id}
                        className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col"
                      >
                        <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden">
                          {proj.imageUrl ? (
                            <img
                              src={proj.imageUrl}
                              alt={proj.title}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="h-full w-full flex flex-col items-center justify-center text-slate-400 p-4 text-center">
                              <ImageIcon className="w-8 h-8 mb-2 text-[#6A102E]/50" />
                              <span className="text-xs">Upload project image in CMS</span>
                            </div>
                          )}
                        </div>
                        <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                          <div>
                            <div className="text-xs font-semibold text-[#6A102E] mb-1.5">
                              {proj.category} {proj.completionDate ? `· ${proj.completionDate}` : ''}
                            </div>
                            <h3 className="font-display text-lg font-bold text-slate-900">{proj.title}</h3>
                            <p className="mt-2 text-sm text-slate-600 leading-relaxed">{proj.description}</p>
                          </div>
                          <div className="border-t border-slate-100 pt-3 flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-700 truncate">
                              {proj.metrics || 'Delivered by NEXORA'}
                            </span>
                            {proj.projectUrl && (
                              <a
                                href={proj.projectUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-[#6A102E] hover:underline shrink-0"
                              >
                                Visit Link <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      </article>
                    ))}
                </div>
              </div>
            </section>

            {/* TESTIMONIALS & PERFORMANCE METRICS (DARK CRIMSON BAND) */}
            <section className="bg-gradient-to-br from-[#240612] via-[#3A0A22] to-[#120822] text-white py-16">
              <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-12">
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <AnimatedStat target={500} suffix="+" label={t(lang, 'statsProjects')} />
                  <AnimatedStat target={99} suffix="%" label="Client Satisfaction" />
                  <AnimatedStat target={14} suffix="+" label={t(lang, 'statsCountries')} />
                  <AnimatedStat target={24} suffix="/7" label={t(lang, 'statsSupport')} />
                </div>

                <div>
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white mb-6">
                    {t(lang, 'testimonialsTitle')}
                  </h2>
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    {testimonials.map((item) => (
                      <blockquote
                        key={item.id}
                        className="rounded-xl border border-white/15 bg-white/5 p-6 backdrop-blur-sm space-y-4"
                      >
                        <p className="text-sm text-slate-100 leading-relaxed">“{item.quote}”</p>
                        {item.outcome && (
                          <p className="text-xs font-semibold text-[#F2B94B]">{item.outcome}</p>
                        )}
                        <footer className="border-t border-white/15 pt-3 text-xs text-slate-300">
                          <span className="font-bold text-white">{item.clientName}</span> · {item.role}, {item.company}
                        </footer>
                      </blockquote>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* HOME CONTACT & QUOTE CAPTURE */}
            <section className="bg-[#F4F6FA] py-16">
              <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
                  <div className="lg:col-span-5 space-y-5">
                    <div className="text-xs font-bold tracking-[0.18em] text-[#6A102E] uppercase">
                      DIRECT CONSULTATION DESK
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                      Ready to architect your next system?
                    </h2>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Connect directly with {settings.proprietor} and the NEXORA team in {settings.location} for custom software, websites, or brand identity design.
                    </p>
                    <div className="space-y-3 text-sm text-slate-700 pt-2">
                      <div className="flex items-center gap-3">
                        <MapPin className="w-4 h-4 text-[#6A102E]" />
                        <span>{settings.location}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <Phone className="w-4 h-4 text-[#6A102E]" />
                        <span>{settings.phone}</span>
                      </div>
                      {settings.email && (
                        <div className="flex items-center gap-3">
                          <Mail className="w-4 h-4 text-[#6A102E]" />
                          <span>{settings.email}</span>
                        </div>
                      )}
                    </div>
                    <div className="pt-3 flex flex-wrap gap-3">
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        {t(lang, 'whatsappChat')}
                      </a>
                    </div>
                  </div>
                  <div className="lg:col-span-7">{renderLeadForm('contact')}</div>
                </div>
              </div>
            </section>
          </>
        )}

        {/* ABOUT US PAGE */}
        {currentPath === '/about' && (
          <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 space-y-12">
            <div className="max-w-3xl space-y-4">
              <p className="text-xs font-bold tracking-widest uppercase text-[#6A102E]">
                {settings.companyName} · {settings.location}
              </p>
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-slate-900">
                {t(lang, 'aboutTitle')}
              </h1>
              <p className="text-base text-slate-600 leading-relaxed">{settings.aboutIntro}</p>
            </div>

            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-5">
                <ProprietorPortraitSlot />
              </div>
              <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="text-xs text-[#6A102E] font-bold uppercase tracking-wider">
                    {t(lang, 'proprietorLabel')}
                  </div>
                  <h2 className="font-display text-2xl font-bold text-slate-900">{settings.proprietor}</h2>
                  <p className="text-sm text-slate-600 leading-relaxed">{settings.expertise}</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-200 text-sm">
                  <div>
                    <span className="text-xs text-slate-500 block">{t(lang, 'locationLabel')}</span>
                    <span className="text-slate-900 font-semibold">{settings.location}</span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block">{t(lang, 'phoneLabel')}</span>
                    <span className="text-slate-900 font-semibold">{settings.phone}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-2 shadow-sm">
                <h3 className="font-display text-lg font-bold text-[#6A102E]">{t(lang, 'visionTitle')}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{settings.vision}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-2 shadow-sm">
                <h3 className="font-display text-lg font-bold text-[#6A102E]">{t(lang, 'missionTitle')}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{settings.mission}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-2 shadow-sm">
                <h3 className="font-display text-lg font-bold text-[#6A102E]">{t(lang, 'approachTitle')}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{settings.approach}</p>
              </div>
            </div>

            <div className="h-[340px]">
              <CompanyStudioSlot />
            </div>
          </section>
        )}

        {/* SERVICES PAGE */}
        {currentPath === '/services' && (
          <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-3xl space-y-3">
              <div className="text-xs font-bold tracking-widest uppercase text-[#6A102E]">
                {t(lang, 'servicesEyebrow')}
              </div>
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-slate-900">
                {t(lang, 'servicesTitle')}
              </h1>
              <p className="text-base text-slate-600">
                Every service division—including Graphic Designing, Web Development, Software, SEO, Social Media Marketing, Google Ads, Facebook Ads, Meta Ads, Android Development, Cloud, Cybersecurity, and AI—is managed directly through the NEXORA Admin CMS.
              </p>
            </div>

            <div className="space-y-8">
              {(services.length > 0 ? services : DEFAULT_SERVICES).map((srv, idx) => (
                <div
                  key={srv.id}
                  className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12"
                >
                  <div className="lg:col-span-4 bg-slate-100 min-h-[220px]">
                    {srv.imageUrl ? (
                      <img
                        src={srv.imageUrl}
                        alt={srv.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-slate-400">
                        <ImageIcon className="w-8 h-8" />
                      </div>
                    )}
                  </div>
                  <div className="lg:col-span-8 p-6 sm:p-8 flex flex-col justify-between space-y-6">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mb-2">
                        <span className="font-bold text-[#6A102E]">0{idx + 1}. {srv.category}</span>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#F2B94B]/50 bg-[#240612] px-3 py-1 font-mono text-xs font-extrabold text-[#F2B94B] tabular-nums">
                            {t(lang, 'contractPriceLabel')}: {formatUSD(srv.pricePkr)} USD
                          </span>
                          <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-[#F4F6FA] px-3 py-1 font-mono text-xs font-extrabold text-[#6A102E] tabular-nums">
                            {t(lang, 'hourlyRateLabel')}: {formatUSD(getEffectiveHourlyRate(srv))}/hr USD
                          </span>
                        </div>
                      </div>
                      <h2 className="font-display text-2xl font-bold text-slate-900">{srv.title}</h2>
                      <p className="mt-2 text-sm text-slate-600 leading-relaxed">{srv.description}</p>
                      <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                        {srv.subServices.map((sub) => (
                          <div
                            key={sub}
                            className="rounded-lg border border-slate-200 bg-[#F4F6FA] px-3 py-2 text-xs font-medium text-slate-700"
                          >
                            {sub}
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      {settings.orderBookingEnabled !== false && (
                        <>
                          <button
                            type="button"
                            onClick={() => bookServiceOrder(srv, 'services-order-section', 'Project Contract')}
                            className="inline-flex items-center gap-2 rounded-md bg-[#6A102E] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#82153A] transition-colors cursor-pointer"
                          >
                            <ShoppingBag className="w-4 h-4 text-[#F2B94B]" />
                            <span>
                              {t(lang, 'bookContractBtn')} — {formatUSD(srv.pricePkr)}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => bookServiceOrder(srv, 'services-order-section', 'Hourly')}
                            className="inline-flex items-center gap-2 rounded-md border border-[#6A102E] bg-white px-5 py-2.5 text-xs font-bold text-[#6A102E] hover:bg-[#6A102E]/5 transition-colors cursor-pointer"
                          >
                            <Clock className="w-4 h-4" />
                            <span>
                              {t(lang, 'bookHourlyBtn')} — {formatUSD(getEffectiveHourlyRate(srv))}/hr
                            </span>
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPreselectedService(srv.title);
                          onNavigate('/quote');
                        }}
                        className="inline-flex items-center gap-2 rounded-md bg-[#F2B94B] px-5 py-2.5 text-xs font-bold text-[#1A050D] hover:bg-[#F7CA6E] transition-colors cursor-pointer"
                      >
                        Get a Quote for {srv.category}
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      {srv.showcaseUrl && (
                        <button
                          type="button"
                          onClick={() => handleOpenExternalOrRoute(srv.showcaseUrl!)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-[#6A102E] hover:text-[#6A102E] transition-colors cursor-pointer"
                        >
                          <span>{t(lang, 'viewShowcase')}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <PublicOrderSection
              id="services-order-section"
              settings={settings}
              services={services}
              selectedServiceId={preselectedOrderServiceId}
              onSelectServiceId={setPreselectedOrderServiceId}
              pricingModel={preselectedPricingModel}
              onSelectPricingModel={setPreselectedPricingModel}
              appliedPromoCode={appliedPromoCode}
              onApplyPromoCode={setAppliedPromoCode}
              clientProfile={clientProfile}
              lang={lang}
              onNavigate={onNavigate}
            />
          </section>
        )}

        {/* DEDICATED BOOK ORDER PAGE */}
        {currentPath === '/order' && (
          <PublicOrderSection
            id="dedicated-order-section"
            settings={settings}
            services={services}
            selectedServiceId={preselectedOrderServiceId}
            onSelectServiceId={setPreselectedOrderServiceId}
            pricingModel={preselectedPricingModel}
            onSelectPricingModel={setPreselectedPricingModel}
            appliedPromoCode={appliedPromoCode}
            onApplyPromoCode={setAppliedPromoCode}
            clientProfile={clientProfile}
            lang={lang}
            onNavigate={onNavigate}
          />
        )}

        {/* PORTFOLIO PAGE */}
        {currentPath === '/portfolio' && (
          <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 space-y-10">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-slate-900">
                  {t(lang, 'portfolioTitle')}
                </h1>
                <p className="mt-2 text-sm text-slate-600">
                  Selected software systems, websites, graphic design, branding suites, and UI/UX engagements.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
                {[
                  'All',
                  'Graphic Design',
                  'Web Development',
                  'Software Development',
                  'SEO & Digital Marketing',
                  'Mobile App Development',
                  'Branding',
                  'UI/UX',
                ].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setPortfolioFilter(cat)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      portfolioFilter === cat
                        ? 'bg-[#6A102E] text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {filteredPortfolio.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
                No published projects match this category yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {filteredPortfolio.map((proj) => (
                  <article
                    key={proj.id}
                    className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-sm flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-slate-100">
                      {proj.imageUrl ? (
                        <img
                          src={proj.imageUrl}
                          alt={proj.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="h-full w-full flex flex-col items-center justify-center text-slate-400">
                          <ImageIcon className="w-8 h-8 mb-2 text-[#6A102E]/40" />
                          <span className="text-xs">Image slot</span>
                        </div>
                      )}
                    </div>
                    <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                      <div>
                        <div className="text-xs font-semibold text-[#6A102E] mb-1.5">
                          {proj.category} {proj.completionDate ? `· ${proj.completionDate}` : ''}
                        </div>
                        <h2 className="font-display text-lg font-bold text-slate-900">{proj.title}</h2>
                        <p className="mt-2 text-sm text-slate-600 leading-relaxed">{proj.description}</p>
                      </div>
                      <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
                        <span className="font-medium text-slate-700 truncate">
                          {proj.metrics || 'Delivered by NEXORA'}
                        </span>
                        {proj.projectUrl && (
                          <a
                            href={proj.projectUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-bold text-[#6A102E] hover:underline shrink-0"
                          >
                            Visit <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* CONTACT US PAGE */}
        {currentPath === '/contact' && (
          <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
              <div className="lg:col-span-5 space-y-6">
                <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-slate-900">
                  {t(lang, 'contactUs')}
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Reach {settings.companyName} directly in {settings.location}. Inquiries route straight to our executive CRM lead pipeline.
                </p>

                <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4 text-sm shadow-sm">
                  <div>
                    <span className="text-xs text-slate-500 block">Company</span>
                    <span className="font-bold text-slate-900">{settings.companyName}</span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block">{t(lang, 'proprietorLabel')}</span>
                    <span className="font-bold text-slate-900">{settings.proprietor}</span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block">{t(lang, 'locationLabel')}</span>
                    <span className="font-bold text-slate-900">{settings.location}</span>
                  </div>
                  <div>
                    <span className="text-xs text-slate-500 block">{t(lang, 'phoneLabel')}</span>
                    <span className="font-mono font-bold text-[#6A102E]">{settings.phone}</span>
                  </div>
                  {settings.email && (
                    <div>
                      <span className="text-xs text-slate-500 block">Email</span>
                      <span className="text-slate-900">{settings.email}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-3">
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    {t(lang, 'whatsappChat')}
                  </a>
                  {settings.mapsUrl && (
                    <a
                      href={settings.mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors"
                    >
                      <MapPin className="w-4 h-4 text-[#6A102E]" />
                      Open Google Maps
                    </a>
                  )}
                </div>
              </div>
              <div className="lg:col-span-7">{renderLeadForm('contact')}</div>
            </div>
          </section>
        )}

        {/* GET A QUOTE PAGE */}
        {currentPath === '/quote' && (
          <section className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8 space-y-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[#6A102E]">
                {settings.companyName} · Commercial Proposal Desk
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900 mt-2">
                {t(lang, 'getFreeQuote')}
              </h1>
              <p className="mt-2 text-sm text-slate-600">
                Provide your project requirements below. We prepare itemized USD ($) quotations convertible directly into milestone contracts. All project payments are settled via Crypto only (USDT, BTC, ETH, USDC).
              </p>
            </div>
            {promoConfig.enabled !== false && (
              <div className="rounded-xl border border-[#F2B94B]/60 bg-gradient-to-r from-[#280614] to-[#4A0B24] p-4 text-white flex flex-wrap items-center justify-between gap-3 shadow-md">
                <div className="flex items-center gap-3">
                  <Gift className="w-5 h-5 text-[#F2B94B] shrink-0" />
                  <div className="text-xs sm:text-sm">
                    <span className="font-bold text-[#F2B94B] mr-1.5">
                      {promoConfig.discountPercent || 10}% Christmas Discount
                    </span>
                    {appliedPromoCode ? (
                      <span>
                        Promo code <strong className="font-mono">{appliedPromoCode}</strong> is applied to your quotation!
                      </span>
                    ) : (
                      <span>
                        Use code <strong className="font-mono">{promoConfig.discountCode || 'XMAS10'}</strong> on your project quote.
                      </span>
                    )}
                  </div>
                </div>
                {!appliedPromoCode && (
                  <button
                    type="button"
                    onClick={() => setAppliedPromoCode(promoConfig.discountCode || 'XMAS10')}
                    className="rounded-md bg-[#F2B94B] px-3.5 py-1.5 text-xs font-bold text-[#1A050D] hover:bg-[#F7CA6E] cursor-pointer"
                  >
                    Apply {promoConfig.discountPercent || 10}% Code
                  </button>
                )}
              </div>
            )}
            {renderLeadForm('quote')}
          </section>
        )}

        {/* REMOTE JOBS MARKETPLACE & $1 PASS PAGE */}
        {currentPath === '/jobs' && (
          <PublicJobsBoard
            settings={settings}
            clientProfile={clientProfile}
            staffProfile={staffProfile}
            currentUid={clientProfile?.uid || staffProfile?.uid || ''}
            currentEmail={clientProfile?.email || staffProfile?.email || ''}
            currentName={authSummary?.displayName || ''}
            onNavigate={onNavigate}
          />
        )}

        {/* CLIENT ACCOUNT PORTAL, INBOX & WORKROOM PAGE */}
        {(currentPath === '/portal' || currentPath === '/inbox') && (
          <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-6">
            {!authSummary?.signedIn ? (
              <div className="mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-8 sm:p-10 shadow-sm space-y-6">
                <div className="text-center space-y-3">
                  <div className="inline-flex items-center gap-2 rounded-full border border-[#6A102E]/20 bg-[#6A102E]/5 px-3 py-1 text-xs font-bold text-[#6A102E]">
                    <Camera className="w-3.5 h-3.5" />
                    Upwork-Style Hourly Workroom & Client Portal
                  </div>
                  <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                    NEXORA Client Workroom & Account Portal
                  </h1>
                  <p className="text-sm text-slate-600 max-w-xl mx-auto">
                    Sign in or create an account to view live Hourly Work Diary screenshots, track hours worked vs remaining, review billable totals, and chat directly with your designer or developer.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-left text-xs">
                  <div className="rounded-xl border border-slate-200 bg-[#F4F6FA] p-4 space-y-1.5">
                    <Camera className="w-5 h-5 text-[#6A102E]" />
                    <div className="font-bold text-slate-900">Work Diary Screenshots</div>
                    <p className="text-slate-600">
                      See timestamped work proofs, activity focus levels, and task memos from your assigned specialist.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-[#F4F6FA] p-4 space-y-1.5">
                    <Clock className="w-5 h-5 text-[#6A102E]" />
                    <div className="font-bold text-slate-900">Live Hours Accounting</div>
                    <p className="text-slate-600">
                      Monitor booked hours, worked hours, remaining hours, and real-time USD billable balances.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-[#F4F6FA] p-4 space-y-1.5">
                    <MessageSquare className="w-5 h-5 text-[#6A102E]" />
                    <div className="font-bold text-slate-900">Integrated Workroom Chat</div>
                    <p className="text-slate-600">
                      Message your engineer or designer directly with instant screenshot cards right inside the chat stream.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('/login')}
                    className="rounded-md bg-[#6A102E] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#82153A] cursor-pointer"
                  >
                    {t(lang, 'loginBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/signup')}
                    className="rounded-md bg-[#F2B94B] px-5 py-2.5 text-xs font-bold text-[#1A050D] hover:bg-[#F7CA6E] cursor-pointer"
                  >
                    {t(lang, 'signUpBtn')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="rounded-2xl bg-gradient-to-r from-[#240612] via-[#4A0B24] to-[#121636] p-6 sm:p-7 text-white shadow-xl flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-widest text-[#F2B94B]">
                      {staffProfile?.active ? 'Authorized Staff Account' : 'Verified Client Workroom'}
                    </div>
                    <h1 className="font-display text-2xl sm:text-3xl font-extrabold mt-1">
                      Welcome, {authSummary.displayName}
                    </h1>
                    <p className="text-xs text-slate-200 mt-1">
                      {clientProfile?.email || staffProfile?.email}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {staffProfile?.active && (
                      <button
                        type="button"
                        onClick={() => onNavigate('/admin')}
                        className="rounded-md bg-[#F2B94B] px-4 py-2 text-xs font-bold text-[#1A050D] hover:bg-[#F7CA6E] cursor-pointer"
                      >
                        Open Admin Workrooms & ERP →
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigate('/jobs')}
                      className="rounded-md border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                    >
                      Remote Jobs ($1 Pass)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedPromoCode(promoConfig.discountCode || 'XMAS10');
                        onNavigate('/order');
                      }}
                      className="rounded-md border border-[#F2B94B]/60 bg-white/10 px-4 py-2 text-xs font-semibold text-[#FDE68A] hover:bg-white/20 cursor-pointer"
                    >
                      Book New Order ({promoConfig.discountPercent || 10}% Off)
                    </button>
                    {onSignOut && (
                      <button
                        type="button"
                        onClick={() => void onSignOut()}
                        className="inline-flex items-center gap-1.5 rounded-md border border-rose-300/40 bg-rose-950/50 px-3.5 py-2 text-xs font-medium text-rose-100 hover:bg-rose-900/70 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Sign Out
                      </button>
                    )}
                  </div>
                </div>

                {/* Portal Tabs: Workroom & Screenshots vs Inbox & Interviews vs Account Profile */}
                <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
                  <button
                    type="button"
                    onClick={() => setPortalTab('workroom')}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
                      portalTab === 'workroom'
                        ? 'bg-[#6A102E] text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5 text-[#F2B94B]" />
                    Workroom, Hours & Chat ({clientOrders.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPortalTab('inbox')}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
                      portalTab === 'inbox'
                        ? 'bg-[#6A102E] text-white'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Inbox className="w-3.5 h-3.5 text-[#F2B94B]" />
                    Inbox &amp; Interviews ({portalProposals.length})
                    {portalProposals.some((p) => p.status === 'Interviewing') && (
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    )}
                  </button>
                  {clientProfile && onUpdateClientProfile && (
                    <button
                      type="button"
                      onClick={() => setPortalTab('profile')}
                      className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
                        portalTab === 'profile'
                          ? 'bg-[#6A102E] text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <User className="w-3.5 h-3.5" />
                      Account Profile
                    </button>
                  )}
                </div>

                {portalTab === 'inbox' && (
                  <div className="space-y-4">
                    {loadingPortalInbox ? (
                      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
                        Loading proposal &amp; interview inbox...
                      </div>
                    ) : (
                      <ProposalInbox
                        proposals={portalProposals}
                        jobs={portalJobs}
                        settings={settings}
                        currentUid={clientProfile?.uid || staffProfile?.uid || ''}
                        currentName={authSummary.displayName || clientProfile?.displayName || 'Client'}
                        currentEmail={clientProfile?.email || staffProfile?.email || ''}
                        viewerMode="portal"
                        onProposalUpdated={(updated) => {
                          setPortalProposals((prev) =>
                            prev.map((item) => (item.id === updated.id ? updated : item)),
                          );
                        }}
                        onHiredWorkroom={(orderId, orderCode) => {
                          const uid = clientProfile?.uid || staffProfile?.uid || '';
                          const email = clientProfile?.email || staffProfile?.email || '';
                          setPortalNotice(`Hired! Workroom ${orderCode} is now active.`);
                          void fetchClientOrders(uid, email).then((orders) => {
                            setClientOrders(orders);
                            setSelectedClientOrderId(orderId);
                            setPortalTab('workroom');
                          });
                        }}
                        onNavigate={onNavigate}
                      />
                    )}
                  </div>
                )}

                {portalTab === 'workroom' && (
                  <div className="space-y-5">
                    {loadingClientOrders ? (
                      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
                        Loading your active orders & live workrooms...
                      </div>
                    ) : clientOrders.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
                        <ShoppingBag className="w-9 h-9 text-[#6A102E]/60 mx-auto" />
                        <h2 className="font-display text-lg font-bold text-slate-900">
                          No Orders Linked to This Email Yet
                        </h2>
                        <p className="text-xs text-slate-600 max-w-md mx-auto">
                          Book an Hourly or Project Contract service using <strong>{clientProfile?.email || staffProfile?.email}</strong> to unlock your live Work Diary screenshots, hourly accounting dashboard, and team chat box.
                        </p>
                        <div className="flex flex-wrap justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => onNavigate('/order')}
                            className="rounded-lg bg-[#6A102E] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#82153A] cursor-pointer"
                          >
                            Book Hourly or Contract Service →
                          </button>
                          {staffProfile?.active && (
                            <button
                              type="button"
                              onClick={() => onNavigate('/admin')}
                              className="rounded-lg bg-[#F2B94B] px-5 py-2.5 text-xs font-bold text-[#1A050D] hover:bg-[#F7CA6E] cursor-pointer"
                            >
                              Manage All Client Workrooms in Admin ERP
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* Order Switcher */}
                        <div className="flex gap-3 overflow-x-auto pb-1">
                          {clientOrders.map((ord) => {
                            const active = selectedClientOrderId === ord.id;
                            return (
                              <button
                                key={ord.id}
                                type="button"
                                onClick={() => setSelectedClientOrderId(ord.id)}
                                className={`min-w-[230px] shrink-0 rounded-xl border p-3.5 text-left transition cursor-pointer ${
                                  active
                                    ? 'border-[#6A102E] bg-[#240612] text-white shadow-md'
                                    : 'border-slate-200 bg-white text-slate-900 hover:border-[#6A102E]/40'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className={`font-mono text-[11px] font-bold ${
                                      active ? 'text-[#F2B94B]' : 'text-[#6A102E]'
                                    }`}
                                  >
                                    {ord.orderCode}
                                  </span>
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                      ord.pricingModel === 'Hourly'
                                        ? active
                                          ? 'bg-[#F2B94B] text-[#1A050D]'
                                          : 'bg-[#6A102E]/10 text-[#6A102E]'
                                        : active
                                          ? 'bg-white/15 text-slate-200'
                                          : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {ord.pricingModel === 'Hourly' ? `${ord.quantity} hrs` : 'Contract'}
                                  </span>
                                </div>
                                <div className="font-semibold text-xs mt-1 truncate">
                                  {ord.serviceTitle}
                                </div>
                                <div
                                  className={`text-[11px] mt-0.5 ${
                                    active ? 'text-slate-300' : 'text-slate-500'
                                  }`}
                                >
                                  {ord.status} · {formatUSD(ord.totalAmount)}
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {(() => {
                          const activeOrder =
                            clientOrders.find((o) => o.id === selectedClientOrderId) || clientOrders[0];
                          if (!activeOrder) return null;
                          const uid = clientProfile?.uid || staffProfile?.uid || '';
                          const isAssignedFreelancer =
                            Boolean(uid) &&
                            activeOrder.freelancerUid === uid &&
                            activeOrder.clientUid !== uid;
                          return (
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
                                <span className="font-semibold text-slate-700">
                                  Active Role:{' '}
                                  <strong className="text-[#6A102E]">
                                    {isAssignedFreelancer
                                      ? 'Hired Remote Freelancer (Timer, Auto-Screenshots & Chat Enabled)'
                                      : 'Client Workroom (Review Screenshots, Approve Hours & Chat)'}
                                  </strong>
                                </span>
                                {activeOrder.jobId && (
                                  <span className="rounded bg-[#F2B94B]/20 px-2 py-0.5 font-mono text-[11px] font-bold text-[#6A102E]">
                                    Remote Job Contract
                                  </span>
                                )}
                              </div>
                              <WorkroomWorkspace
                                order={activeOrder}
                                viewerRole={isAssignedFreelancer ? 'freelancer' : 'client'}
                                currentUid={uid}
                                currentName={authSummary.displayName || activeOrder.customerName}
                                currentEmail={clientProfile?.email || staffProfile?.email || ''}
                              />
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>
                )}

                {portalTab === 'profile' && clientProfile && onUpdateClientProfile && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setPortalSaving(true);
                      setPortalNotice(null);
                      try {
                        await onUpdateClientProfile({
                          displayName: portalName,
                          phone: portalPhone,
                          company: portalCompany,
                        });
                        setPortalNotice('Client profile saved successfully.');
                      } finally {
                        setPortalSaving(false);
                      }
                    }}
                    className="max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
                  >
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Your Account Profile
                    </h2>
                    {portalNotice && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                        {portalNotice}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                      <div>
                        <label htmlFor="portal-name" className="block font-semibold text-slate-700 mb-1">
                          Full Name
                        </label>
                        <input
                          id="portal-name"
                          required
                          value={portalName}
                          onChange={(e) => setPortalName(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                        />
                      </div>
                      <div>
                        <label htmlFor="portal-phone" className="block font-semibold text-slate-700 mb-1">
                          Phone / WhatsApp
                        </label>
                        <input
                          id="portal-phone"
                          value={portalPhone}
                          onChange={(e) => setPortalPhone(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                        />
                      </div>
                      <div>
                        <label htmlFor="portal-company" className="block font-semibold text-slate-700 mb-1">
                          Company
                        </label>
                        <input
                          id="portal-company"
                          value={portalCompany}
                          onChange={(e) => setPortalCompany(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={portalSaving}
                      className="rounded-lg bg-[#6A102E] px-5 py-2 text-xs font-semibold text-white hover:bg-[#82153A] cursor-pointer"
                    >
                      {portalSaving ? 'Saving...' : 'Save Account Profile'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </section>
        )}

        {/* BLOG / ARTICLES PAGE */}
        {currentPath === '/blog' && (
          <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-3xl space-y-2">
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900">
                {t(lang, 'blogTitle')}
              </h1>
              <p className="text-sm text-slate-600">
                Engineering briefs, ERP accounting guides, and corporate digital architecture insights.
              </p>
            </div>

            {selectedBlogSlug ? (
              (() => {
                const post = blogPosts.find((b) => b.slug === selectedBlogSlug);
                if (!post) return null;
                return (
                  <article className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 shadow-sm space-y-6 max-w-4xl">
                    <button
                      type="button"
                      onClick={() => setSelectedBlogSlug(null)}
                      className="text-xs font-bold text-[#6A102E] hover:underline cursor-pointer"
                    >
                      ← Back to all articles
                    </button>
                    <div className="text-xs text-slate-500">
                      {post.category} · {post.publishedAt}
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">{post.title}</h2>
                    {post.imageUrl && (
                      <img
                        src={post.imageUrl}
                        alt={post.title}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-[380px] object-cover rounded-xl"
                      />
                    )}
                    <div className="text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line">
                      {post.content}
                    </div>
                  </article>
                );
              })()
            ) : (
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {blogPosts.map((post) => (
                  <article
                    key={post.id}
                    className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col"
                  >
                    {post.imageUrl && (
                      <div className="aspect-[16/9] bg-slate-100">
                        <img
                          src={post.imageUrl}
                          alt={post.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}
                    <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                      <div>
                        <div className="text-xs font-semibold text-[#6A102E] mb-2">
                          {post.category} · {post.publishedAt}
                        </div>
                        <h2 className="font-display text-xl font-bold text-slate-900">{post.title}</h2>
                        <p className="mt-2 text-sm text-slate-600 leading-relaxed">{post.excerpt}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedBlogSlug(post.slug)}
                        className="self-start text-xs font-bold text-[#6A102E] hover:underline cursor-pointer"
                      >
                        Read full article →
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* FAQ PAGE */}
        {currentPath === '/faq' && (
          <section className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8 space-y-8">
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900">
              {t(lang, 'faqTitle')}
            </h1>
            <div className="space-y-3">
              {(settings.faqItems || []).map((faq, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={idx} className="rounded-xl border border-slate-200 bg-white shadow-sm">
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-4 p-5 text-left text-sm font-bold text-slate-900 cursor-pointer"
                    >
                      <span>{faq.question}</span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#6A102E] transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <div className="border-t border-slate-100 px-5 py-4 text-sm text-slate-600 leading-relaxed">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* LEGAL PAGES */}
        {(currentPath === '/privacy' || currentPath === '/terms' || currentPath === '/refund') && (
          <section className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8 space-y-6">
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900">
              {currentPath === '/privacy'
                ? t(lang, 'privacyTitle')
                : currentPath === '/terms'
                  ? t(lang, 'termsTitle')
                  : t(lang, 'refundTitle')}
            </h1>
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {currentPath === '/privacy'
                ? settings.privacyPolicy
                : currentPath === '/terms'
                  ? settings.termsConditions
                  : settings.refundPolicy}
            </div>
          </section>
        )}
      </main>

      <PublicFooter
        settings={settings}
        onNavigate={onNavigate}
        lang={lang}
        onSelectLang={onSelectLang}
      />
    </div>
  );
};
