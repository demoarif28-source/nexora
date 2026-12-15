import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Globe, LogIn, Menu, UserCheck, UserPlus, X } from 'lucide-react';
import type { Language, SiteSettings } from '../types/nexora';
import { getLanguageOption, LANGUAGES, t, type TranslationKey } from '../utils/i18n';
import { PWAInstallButton } from './PWAControls';

export const NexoraEmblem: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="nexoraGoldGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FDE68A" />
        <stop offset="50%" stopColor="#F2B94B" />
        <stop offset="100%" stopColor="#B87A14" />
      </linearGradient>
    </defs>
    <path
      d="M7 33V7L15 11.5V23.5L26 7H33V33L25 28.5V16.5L14 33H7Z"
      fill="url(#nexoraGoldGrad)"
    />
  </svg>
);

const PATH_TO_NAV_KEY: Record<string, TranslationKey> = {
  '/': 'navHome',
  '/about': 'navAbout',
  '/services': 'navServices',
  '/jobs': 'navJobs',
  '/order': 'navOrder',
  '/portfolio': 'navPortfolio',
  '/blog': 'navBlog',
  '/contact': 'navContact',
};

export interface AuthHeaderSummary {
  signedIn: boolean;
  displayName: string;
  isStaff: boolean;
}

interface HeaderProps {
  settings: SiteSettings;
  currentPath: string;
  onNavigate: (path: string) => void;
  lang: Language;
  onSelectLang: (lang: Language) => void;
  authSummary?: AuthHeaderSummary;
}

export const PublicHeader: React.FC<HeaderProps> = ({
  settings,
  currentPath,
  onNavigate,
  lang,
  onSelectLang,
  authSummary,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setLangOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const rawNav = settings.navMenus || [];
  const jobsExplicitlyHidden = rawNav.some((m) => m.path === '/jobs' && m.visible === false);
  const configuredMenus = rawNav.filter((m) => m.visible !== false);
  const baseLinks = configuredMenus.length
    ? configuredMenus.some((m) => m.path === '/jobs') || jobsExplicitlyHidden
      ? configuredMenus
      : [
          ...configuredMenus.slice(0, 3),
          { label: 'Remote Jobs', path: '/jobs', visible: true },
          ...configuredMenus.slice(3),
        ]
    : [
        { label: 'Home', path: '/', visible: true },
        { label: 'About Us', path: '/about', visible: true },
        { label: 'Services', path: '/services', visible: true },
        { label: 'Remote Jobs', path: '/jobs', visible: true },
        { label: 'Book Order', path: '/order', visible: true },
        { label: 'Portfolio', path: '/portfolio', visible: true },
        { label: 'Blog', path: '/blog', visible: true },
        { label: 'Contact', path: '/contact', visible: true },
      ];
  const topLinks = baseLinks.map((item) => {
    const navKey = PATH_TO_NAV_KEY[item.path];
    return {
      path: item.path,
      label: lang === 'en' ? item.label : navKey ? t(lang, navKey) : item.label,
    };
  });

  const activeLangOption = getLanguageOption(lang);

  const handleLink = (e: React.MouseEvent, path: string) => {
    e.preventDefault();
    setMobileOpen(false);
    if (/^https?:\/\//i.test(path)) {
      window.open(path, '_blank', 'noopener,noreferrer');
      return;
    }
    onNavigate(path);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#1B050F]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 sm:gap-3 px-3 py-3 sm:px-6 lg:px-8">
        {/* Left: Emblem + Wordmark + Tagline */}
        <a
          href="/"
          onClick={(e) => handleLink(e, '/')}
          className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink-0 group"
        >
          {settings.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={settings.companyName}
              referrerPolicy="no-referrer"
              className="h-8 sm:h-9 w-auto object-contain"
            />
          ) : (
            <NexoraEmblem className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" />
          )}
          <div className="leading-tight min-w-0">
            <div className="font-display text-base sm:text-xl font-extrabold tracking-wider text-white">
              {settings.companyName || 'NEXORA'}
            </div>
            <div className="text-[9px] sm:text-[10px] font-medium tracking-wide text-[#FDE68A]/90 truncate">
              {settings.tagline || 'Innovate. Create. Grow.'}
            </div>
          </div>
        </a>

        {/* Center Navigation */}
        <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-3 xl:gap-5">
          {topLinks.map((item) => {
            const active = currentPath === item.path;
            return (
              <a
                key={`${item.path}-${item.label}`}
                href={item.path}
                onClick={(e) => handleLink(e, item.path)}
                className={`text-xs xl:text-sm font-medium transition-colors whitespace-nowrap shrink-0 pb-1 border-b-2 ${
                  active
                    ? 'text-[#F2B94B] border-[#F2B94B]'
                    : 'text-slate-200 border-transparent hover:text-white hover:border-white/30'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Right Actions: Language Dropdown + Quote CTA + Sign In & Sign Up */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Global Language Switcher */}
          <div className="relative" ref={langRef}>
            <button
              type="button"
              onClick={() => setLangOpen((o) => !o)}
              aria-haspopup="listbox"
              aria-expanded={langOpen}
              aria-label="Select global language"
              className="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-[#F2B94B]" />
              <span className="hidden sm:inline">{activeLangOption.name}</span>
              <span className="sm:hidden uppercase">{activeLangOption.code}</span>
              <ChevronDown className="w-3 h-3 text-slate-300" />
            </button>

            {langOpen && (
              <div
                role="listbox"
                aria-label="Available languages"
                className="absolute end-0 mt-2 w-64 max-w-[calc(100vw-2rem)] max-h-80 overflow-y-auto rounded-xl border border-white/15 bg-[#220612] shadow-2xl z-50 p-1.5"
              >
                <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#F2B94B]">
                  Global Languages
                </div>
                {LANGUAGES.map((opt) => {
                  const selected = opt.code === lang;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onSelectLang(opt.code);
                        setLangOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#F2B94B] text-[#1A050D] font-semibold'
                          : 'text-slate-100 hover:bg-white/10'
                      }`}
                    >
                      <div>
                        <div className="leading-tight">
                          {opt.name} <span className="opacity-80">({opt.nativeName})</span>
                        </div>
                        <div
                          className={`text-[10px] ${
                            selected ? 'text-[#1A050D]/80' : 'text-slate-400'
                          }`}
                        >
                          {opt.countryLabel}
                        </div>
                      </div>
                      <span className="font-mono text-[10px] uppercase">{opt.code}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {settings.orderBookingEnabled !== false && (
            <button
              type="button"
              onClick={() => onNavigate('/order')}
              className="hidden md:inline-flex rounded-md border border-[#F2B94B]/70 bg-[#6A102E] px-3 py-1.5 text-xs font-semibold text-[#FDE68A] hover:bg-[#82153A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(lang, 'bookOrderBtn')}
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('/quote')}
            className="hidden md:inline-flex rounded-md bg-[#F2B94B] px-3 py-1.5 text-xs font-semibold text-[#1A050D] hover:bg-[#F7CA6E] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
          >
            {t(lang, 'getFreeQuote')}
          </button>

          {authSummary?.signedIn ? (
            <button
              type="button"
              onClick={() => onNavigate(authSummary.isStaff ? '/admin' : '/portal')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-[#F2B94B]/50 bg-[#F2B94B]/15 px-3 py-1.5 text-xs font-semibold text-[#FDE68A] hover:bg-[#F2B94B]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5 text-[#F2B94B]" />
              <span>{authSummary.isStaff ? t(lang, 'adminPortal') : t(lang, 'clientPortal')}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-[#F2B94B]" />
                {t(lang, 'loginBtn')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/signup')}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-[#F2B94B]/60 bg-[#6A102E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#86183D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5 text-[#F2B94B]" />
                {t(lang, 'signUpBtn')}
              </button>
            </>
          )}

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-md border border-white/20 text-white hover:bg-white/10 shrink-0"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/10 bg-[#1B050F] px-4 py-4 space-y-2">
          {topLinks.map((item) => (
            <a
              key={`${item.path}-${item.label}`}
              href={item.path}
              onClick={(e) => handleLink(e, item.path)}
              className={`block rounded-lg px-3 py-2.5 text-sm font-medium ${
                currentPath === item.path
                  ? 'bg-[#F2B94B]/15 text-[#F2B94B]'
                  : 'text-slate-200 hover:bg-white/5 hover:text-white'
              }`}
            >
              {item.label}
            </a>
          ))}
          <div className="pt-3 border-t border-white/10 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {settings.orderBookingEnabled !== false && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onNavigate('/order');
                  }}
                  className="rounded-md border border-[#F2B94B]/70 bg-[#6A102E] px-3 py-1.5 text-xs font-semibold text-[#FDE68A]"
                >
                  {t(lang, 'bookOrderBtn')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onNavigate('/quote');
                }}
                className="rounded-md bg-[#F2B94B] px-3 py-1.5 text-xs font-semibold text-[#1A050D]"
              >
                {t(lang, 'getFreeQuote')}
              </button>
              <a
                href="/faq"
                onClick={(e) => handleLink(e, '/faq')}
                className="text-xs text-slate-300 hover:text-white px-2 py-1"
              >
                FAQ
              </a>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {authSummary?.signedIn ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onNavigate(authSummary.isStaff ? '/admin' : '/portal');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-3 py-1.5 text-xs font-semibold text-[#F2B94B]"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  {authSummary.isStaff ? t(lang, 'adminPortal') : t(lang, 'clientPortal')}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      onNavigate('/login');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <LogIn className="w-3.5 h-3.5 text-[#F2B94B]" />
                    {t(lang, 'loginBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      onNavigate('/signup');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#6A102E] border border-[#F2B94B]/50 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-[#F2B94B]" />
                    {t(lang, 'signUpBtn')}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

interface FooterProps {
  settings: SiteSettings;
  onNavigate: (path: string) => void;
  lang: Language;
  onSelectLang: (lang: Language) => void;
}

export const PublicFooter: React.FC<FooterProps> = ({
  settings,
  onNavigate,
  lang,
  onSelectLang,
}) => {
  const go = (e: React.MouseEvent, path: string) => {
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <footer className="border-t border-white/10 bg-[#17040C] text-slate-300">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <NexoraEmblem className="w-7 h-7" />
              <span className="font-display text-xl font-bold tracking-wider text-white">
                {settings.companyName || 'NEXORA'}
              </span>
            </div>
            <p className="text-sm text-[#FDE68A]">{settings.tagline || 'Innovate. Create. Grow.'}</p>
            <p className="text-xs text-slate-300 leading-relaxed">
              {settings.location} · Proprietor: {settings.proprietor}
              <br />
              Tel: {settings.phone}
              {settings.email ? (
                <>
                  <br />
                  {settings.email}
                </>
              ) : null}
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-white mb-3">Company</h3>
            <ul className="space-y-2 text-sm text-slate-300">
              <li>
                <a href="/about" onClick={(e) => go(e, '/about')} className="hover:text-[#F2B94B]">
                  {t(lang, 'navAbout')}
                </a>
              </li>
              <li>
                <a href="/services" onClick={(e) => go(e, '/services')} className="hover:text-[#F2B94B]">
                  {t(lang, 'navServices')}
                </a>
              </li>
              <li>
                <a href="/jobs" onClick={(e) => go(e, '/jobs')} className="hover:text-[#F2B94B]">
                  {t(lang, 'navJobs')}
                </a>
              </li>
              <li>
                <a href="/portfolio" onClick={(e) => go(e, '/portfolio')} className="hover:text-[#F2B94B]">
                  {t(lang, 'navPortfolio')}
                </a>
              </li>
              <li>
                <a href="/blog" onClick={(e) => go(e, '/blog')} className="hover:text-[#F2B94B]">
                  {t(lang, 'navBlog')}
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-white mb-3">Governance & Legal</h3>
            <ul className="space-y-2 text-sm text-slate-300">
              <li>
                <a href="/faq" onClick={(e) => go(e, '/faq')} className="hover:text-[#F2B94B]">
                  FAQ
                </a>
              </li>
              <li>
                <a href="/privacy" onClick={(e) => go(e, '/privacy')} className="hover:text-[#F2B94B]">
                  {t(lang, 'privacyTitle')}
                </a>
              </li>
              <li>
                <a href="/terms" onClick={(e) => go(e, '/terms')} className="hover:text-[#F2B94B]">
                  {t(lang, 'termsTitle')}
                </a>
              </li>
              <li>
                <a href="/refund" onClick={(e) => go(e, '/refund')} className="hover:text-[#F2B94B]">
                  {t(lang, 'refundTitle')}
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-white">Client & Language Access</h3>
            <div className="flex flex-wrap gap-2">
              {settings.orderBookingEnabled !== false && (
                <button
                  type="button"
                  onClick={() => onNavigate('/order')}
                  className="rounded-md border border-[#F2B94B]/60 bg-[#6A102E] px-3.5 py-2 text-xs font-semibold text-[#FDE68A] hover:bg-[#82153A] transition-colors cursor-pointer"
                >
                  {t(lang, 'bookOrderBtn')}
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('/quote')}
                className="rounded-md bg-[#F2B94B] px-3.5 py-2 text-xs font-semibold text-[#1A050D] hover:bg-[#F7CA6E] transition-colors cursor-pointer"
              >
                {t(lang, 'getFreeQuote')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="rounded-md border border-white/20 bg-white/5 px-3 py-2 text-xs font-medium text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                {t(lang, 'loginBtn')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/signup')}
                className="rounded-md border border-[#F2B94B]/45 bg-[#6A102E] px-3 py-2 text-xs font-semibold text-white hover:bg-[#82153A] transition-colors cursor-pointer"
              >
                {t(lang, 'signUpBtn')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/portal')}
                className="rounded-md border border-[#F2B94B]/40 bg-white/5 px-3 py-2 text-xs font-medium text-[#FDE68A] hover:bg-white/10 transition-colors cursor-pointer"
              >
                {t(lang, 'clientPortal')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/admin/login')}
                className="rounded-md border border-white/20 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
              >
                {t(lang, 'adminPortal')}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <label htmlFor="footer-lang-select" className="sr-only">
                Language
              </label>
              <select
                id="footer-lang-select"
                value={lang}
                onChange={(e) => onSelectLang(e.target.value as Language)}
                className="rounded-md border border-white/20 bg-[#2A0716] px-2.5 py-1.5 text-xs font-medium text-white focus:border-[#F2B94B] focus:outline-none cursor-pointer"
              >
                {LANGUAGES.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.name} ({opt.nativeName})
                  </option>
                ))}
              </select>
              <PWAInstallButton variant="compact" />
            </div>
            {settings.socialLinks && (
              <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-300">
                {settings.socialLinks.linkedin && (
                  <a
                    href={settings.socialLinks.linkedin}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="LinkedIn"
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2.5 py-1.5 hover:border-[#F2B94B] hover:text-[#F2B94B] transition-colors"
                  >
                    <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current text-[#F2B94B]" aria-hidden="true">
                      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                    </svg>
                    <span>LinkedIn</span>
                  </a>
                )}
                {settings.socialLinks.facebook && (
                  <a
                    href={settings.socialLinks.facebook}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Facebook"
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2.5 py-1.5 hover:border-[#F2B94B] hover:text-[#F2B94B] transition-colors"
                  >
                    <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current text-[#F2B94B]" aria-hidden="true">
                      <path d="M12 2.04c-5.5 0-10 4.49-10 10.02 0 5 3.66 9.15 8.44 9.9v-7H7.9v-2.9h2.54V9.85c0-2.51 1.49-3.89 3.78-3.89 1.09 0 2.23.19 2.23.19v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.9h-2.33v7a10 10 0 0 0 8.44-9.9c0-5.53-4.5-10.02-10-10.02z" />
                    </svg>
                    <span>Facebook</span>
                  </a>
                )}
                {settings.socialLinks.instagram && (
                  <a
                    href={settings.socialLinks.instagram}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Instagram"
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2.5 py-1.5 hover:border-[#F2B94B] hover:text-[#F2B94B] transition-colors"
                  >
                    <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current text-[#F2B94B]" aria-hidden="true">
                      <path d="M7.8 2h8.4C19.4 2 22 4.6 22 7.8v8.4a5.8 5.8 0 0 1-5.8 5.8H7.8C4.6 22 2 19.4 2 16.2V7.8A5.8 5.8 0 0 1 7.8 2m-.2 2A3.6 3.6 0 0 0 4 7.6v8.8C4 18.39 5.61 20 7.6 20h8.8a3.6 3.6 0 0 0 3.6-3.6V7.6C20 5.61 18.39 4 16.4 4H7.6m9.65 1.5a1.25 1.25 0 0 1 1.25 1.25A1.25 1.25 0 0 1 17.25 8 1.25 1.25 0 0 1 16 6.75a1.25 1.25 0 0 1 1.25-1.25M12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5m0 2a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3z" />
                    </svg>
                    <span>Instagram</span>
                  </a>
                )}
                {settings.socialLinks.github && (
                  <a
                    href={settings.socialLinks.github}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="GitHub"
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2.5 py-1.5 hover:border-[#F2B94B] hover:text-[#F2B94B] transition-colors"
                  >
                    <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current text-[#F2B94B]" aria-hidden="true">
                      <path d="M12 2A10 10 0 0 0 2 12c0 4.42 2.87 8.17 6.84 9.5.5.08.66-.23.66-.5v-1.69c-2.77.6-3.36-1.34-3.36-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.87 1.52 2.34 1.07 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.92 0-1.11.38-2 1.03-2.71-.1-.25-.45-1.29.1-2.64 0 0 .84-.27 2.75 1.02.79-.22 1.65-.33 2.5-.33.85 0 1.71.11 2.5.33 1.91-1.29 2.75-1.02 2.75-1.02.55 1.35.2 2.39.1 2.64.65.71 1.03 1.6 1.03 2.71 0 3.82-2.34 4.66-4.57 4.91.36.31.69.92.69 1.85V21c0 .27.16.59.67.5C19.14 20.16 22 16.42 22 12A10 10 0 0 0 12 2z" />
                    </svg>
                    <span>GitHub</span>
                  </a>
                )}
                {settings.socialLinks.youtube && (
                  <a
                    href={settings.socialLinks.youtube}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="YouTube"
                    className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2.5 py-1.5 hover:border-[#F2B94B] hover:text-[#F2B94B] transition-colors"
                  >
                    <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 fill-current text-[#F2B94B]" aria-hidden="true">
                      <path d="M10 15l5.19-3L10 9v6m11.56-7.83c.13.47.22 1.1.28 1.9.07.8.1 1.49.1 2.09L22 12c0 2.19-.16 3.8-.44 4.83-.25.9-.83 1.48-1.73 1.73-.47.13-1.33.22-2.65.28-1.3.07-2.49.1-3.59.1L12 19c-4.19 0-6.8-.16-7.83-.44-.9-.25-1.48-.83-1.73-1.73-.13-.47-.22-1.1-.28-1.9-.07-.8-.1-1.49-.1-2.09L2 12c0-2.19.16-3.8.44-4.83.25-.9.83-1.48 1.73-1.73.47-.13 1.33-.22 2.65-.28 1.3-.07 2.49-.1 3.59-.1L12 5c4.19 0 6.8.16 7.83.44.9.25 1.48.83 1.73 1.73z" />
                    </svg>
                    <span>YouTube</span>
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="mt-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-t border-white/10 pt-6 text-xs text-slate-400">
          <p>{settings.footerText || '© 2026 NEXORA. Islamabad, Pakistan. All rights reserved.'}</p>
          <p>PKT (Asia/Karachi) · USD ($) Standard Billing · Global Service Delivery</p>
        </div>
      </div>
    </footer>
  );
};
