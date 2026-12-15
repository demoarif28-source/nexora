import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, sendEmailVerification, signOut, type User } from 'firebase/auth';
import { AlertCircle, ArrowLeft, LogOut, MailCheck, ShieldAlert } from 'lucide-react';
import { AdminLogin } from './components/AdminLogin';
import { AdminShell } from './components/AdminShell';
import { OfflineIndicator } from './components/PWAControls';
import { PublicWebsite } from './components/PublicWebsite';
import {
  DEFAULT_BLOG_POSTS,
  DEFAULT_PORTFOLIO,
  DEFAULT_SERVICES,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_TESTIMONIALS,
} from './data/defaults';
import { auth, testConnection } from './lib/firebase';
import {
  ensureClientProfile,
  ensureStaffProfile,
  fetchAllErpData,
  fetchPublicWebsiteData,
  seedInitialCmsAndAccountsIfEmpty,
  updateClientProfile,
  type ErpDataset,
} from './services/erpService';
import type {
  BlogPost,
  ClientProfile,
  Language,
  PortfolioProject,
  ServiceItem,
  SiteSettings,
  Testimonial,
  UserAccount,
} from './types/nexora';
import { isRtlLanguage, VALID_LANGUAGE_CODES } from './utils/i18n';

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Unexpected rendering error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#15040E] text-white flex items-center justify-center p-6">
          <div className="max-w-md rounded-2xl border border-rose-500/30 bg-[#240614] p-6 space-y-4 text-center">
            <AlertCircle className="h-10 w-10 text-rose-400 mx-auto" />
            <h1 className="font-display text-xl font-bold">Application Recovery</h1>
            <p className="text-xs text-rose-100/80">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-[#F2B94B] px-4 py-2 text-xs font-semibold text-[#1A040D]"
            >
              Reload NEXORA
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const EMPTY_DATASET: ErpDataset = {
  settings: DEFAULT_SITE_SETTINGS,
  services: DEFAULT_SERVICES,
  portfolio: DEFAULT_PORTFOLIO,
  testimonials: DEFAULT_TESTIMONIALS,
  blogPosts: DEFAULT_BLOG_POSTS,
  mediaFiles: [],
  leads: [],
  orders: [],
  jobs: [],
  jobProposals: [],
  freelancerPasses: [],
  customers: [],
  projects: [],
  projectPayments: [],
  invoices: [],
  quotations: [],
  income: [],
  expenses: [],
  accounts: [],
  accountTransactions: [],
  ledgerEntries: [],
  notifications: [],
  activityLogs: [],
  backups: [],
  users: [],
};

function normalizePath(p: string): string {
  const clean = p.split('?')[0].split('#')[0];
  if (clean.length > 1 && clean.endsWith('/')) return clean.slice(0, -1);
  return clean || '/';
}

export default function App() {
  const [currentPath, setCurrentPath] = useState<string>(() =>
    normalizePath(window.location.pathname),
  );
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('nexora_lang') as Language | null;
    return saved && VALID_LANGUAGE_CODES.includes(saved) ? saved : 'en';
  });

  // Public Website State
  const [publicData, setPublicData] = useState<{
    settings: SiteSettings;
    services: ServiceItem[];
    portfolio: PortfolioProject[];
    testimonials: Testimonial[];
    blogPosts: BlogPost[];
  }>({
    settings: DEFAULT_SITE_SETTINGS,
    services: DEFAULT_SERVICES,
    portfolio: DEFAULT_PORTFOLIO,
    testimonials: DEFAULT_TESTIMONIALS,
    blogPosts: DEFAULT_BLOG_POSTS,
  });

  // Auth & ERP State
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [staffProfile, setStaffProfile] = useState<UserAccount | null>(null);
  const [clientProfile, setClientProfile] = useState<ClientProfile | null>(null);
  const [authCheckingProfile, setAuthCheckingProfile] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [dataset, setDataset] = useState<ErpDataset>(EMPTY_DATASET);
  const [loadingErp, setLoadingErp] = useState(false);

  const navigate = useCallback((path: string) => {
    const target = normalizePath(path);
    if (window.location.pathname !== target) {
      window.history.pushState({}, '', target);
    }
    setCurrentPath(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPop = () => setCurrentPath(normalizePath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Load Public Website CMS Data & verify Firestore connectivity once
  const loadPublicSite = useCallback(async () => {
    const data = await fetchPublicWebsiteData();
    setPublicData({
      settings: data.settings,
      services: data.services,
      portfolio: data.portfolio,
      testimonials: data.testimonials,
      blogPosts: data.blogPosts,
    });
  }, []);

  useEffect(() => {
    void testConnection();
    void loadPublicSite();
  }, [loadPublicSite]);

  // Sync document SEO title, description, favicon, and RTL direction
  useEffect(() => {
    document.documentElement.dir = isRtlLanguage(lang) ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    localStorage.setItem('nexora_lang', lang);

    const s = publicData.settings;
    if (s.seoTitle) document.title = s.seoTitle;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl && s.seoDescription) descEl.setAttribute('content', s.seoDescription);
    if (s.faviconUrl) {
      let link = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = s.faviconUrl;
    }
  }, [lang, publicData.settings]);

  const loadErpForProfile = useCallback(
    async (profile: UserAccount) => {
      setLoadingErp(true);
      try {
        if (profile.role === 'super_admin') {
          await seedInitialCmsAndAccountsIfEmpty({
            uid: profile.uid,
            email: profile.email,
            displayName: profile.displayName,
          });
        }
        const full = await fetchAllErpData(
          profile.permissions || {},
          profile.role === 'super_admin',
        );
        setDataset(full);
        const availableServices = full.services.filter((s) => s.available);
        const publishedPortfolio = full.portfolio.filter((p) => p.published);
        const publishedTestimonials = full.testimonials.filter((tItem) => tItem.published);
        const publishedBlogPosts = full.blogPosts.filter((b) => b.published);
        setPublicData({
          settings: full.settings,
          services: availableServices.length > 0 ? availableServices : DEFAULT_SERVICES,
          portfolio: publishedPortfolio.length > 0 ? publishedPortfolio : DEFAULT_PORTFOLIO,
          testimonials:
            publishedTestimonials.length > 0 ? publishedTestimonials : DEFAULT_TESTIMONIALS,
          blogPosts: publishedBlogPosts.length > 0 ? publishedBlogPosts : DEFAULT_BLOG_POSTS,
        });
      } finally {
        setLoadingErp(false);
      }
    },
    [],
  );

  // Firebase Authentication Listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      setAuthReady(true);
      setAuthNotice(null);

      if (!user) {
        setStaffProfile(null);
        setClientProfile(null);
        setDataset(EMPTY_DATASET);
        return;
      }

      if (!user.emailVerified) {
        setStaffProfile(null);
        setClientProfile(null);
        setAuthNotice('Please verify your email address before accessing your account.');
        return;
      }

      setAuthCheckingProfile(true);
      try {
        const prof = await ensureStaffProfile(
          user.uid,
          user.email || '',
          user.displayName || user.email?.split('@')[0] || 'Staff',
          false,
        );
        setStaffProfile(prof);
        if (prof && prof.active) {
          await loadErpForProfile(prof);
        } else {
          let pendingPhone = '';
          let pendingCompany = '';
          let pendingName = '';
          try {
            const raw = sessionStorage.getItem(`nexora_pending_client_${user.uid}`);
            if (raw) {
              const parsed = JSON.parse(raw) as { displayName?: string; phone?: string; company?: string };
              pendingPhone = parsed.phone || '';
              pendingCompany = parsed.company || '';
              pendingName = parsed.displayName || '';
              sessionStorage.removeItem(`nexora_pending_client_${user.uid}`);
            }
          } catch {
            // Ignore storage errors
          }
          const cProf = await ensureClientProfile({
            uid: user.uid,
            email: user.email || '',
            displayName: pendingName || user.displayName || user.email?.split('@')[0] || 'Client',
            phone: pendingPhone,
            company: pendingCompany,
          });
          setClientProfile(cProf);
        }
      } catch (err) {
        setAuthNotice(err instanceof Error ? err.message : 'Unable to verify account permissions.');
      } finally {
        setAuthCheckingProfile(false);
      }
    });
    return () => unsub();
  }, [loadErpForProfile]);

  const isAdminRoute = currentPath === '/admin' || currentPath.startsWith('/admin/');
  const isAdminLoginRoute = currentPath === '/admin/login';
  const isPublicAuthRoute = currentPath === '/login' || currentPath === '/signup';

  useEffect(() => {
    if (!fbUser?.emailVerified) return;
    if (isAdminLoginRoute && staffProfile?.active) {
      navigate('/admin');
    } else if (isPublicAuthRoute) {
      navigate(staffProfile?.active ? '/admin' : '/portal');
    }
  }, [isAdminLoginRoute, isPublicAuthRoute, fbUser, staffProfile, navigate]);

  const authSummary = {
    signedIn: Boolean(fbUser?.emailVerified),
    displayName:
      staffProfile?.displayName ||
      clientProfile?.displayName ||
      fbUser?.displayName ||
      fbUser?.email?.split('@')[0] ||
      'Member',
    isStaff: Boolean(staffProfile?.active),
  };

  const handleSaveClientProfile = async (updates: { displayName: string; phone: string; company: string }) => {
    if (!fbUser) return;
    await updateClientProfile(fbUser.uid, updates);
    setClientProfile((prev) =>
      prev
        ? { ...prev, ...updates }
        : {
            id: fbUser.uid,
            uid: fbUser.uid,
            email: fbUser.email || '',
            role: 'client',
            ...updates,
          },
    );
  };

  const renderContent = () => {
    // Public Sign In / Sign Up Routes
    if (isPublicAuthRoute && !fbUser?.emailVerified) {
      return (
        <AdminLogin
          initialMode={currentPath === '/signup' ? 'signup' : 'login'}
          onNavigate={navigate}
          authNotice={authNotice}
          onAuthenticated={(target) => navigate(target || '/portal')}
        />
      );
    }

    // Public routes & Client Account Portal (/portal)
    if (!isAdminRoute) {
      return (
        <PublicWebsite
          currentPath={currentPath}
          onNavigate={navigate}
          settings={publicData.settings}
          services={publicData.services}
          portfolio={publicData.portfolio}
          testimonials={publicData.testimonials}
          blogPosts={publicData.blogPosts}
          lang={lang}
          onSelectLang={setLang}
          authSummary={authSummary}
          clientProfile={clientProfile}
          staffProfile={staffProfile}
          onUpdateClientProfile={handleSaveClientProfile}
          onSignOut={() => signOut(auth).then(() => navigate('/'))}
        />
      );
    }

    // Auth initializing
    if (!authReady || authCheckingProfile) {
      return (
        <div className="min-h-screen bg-[#15040E] text-white flex items-center justify-center">
          <div className="text-center space-y-3">
            <div className="h-10 w-10 rounded-full border-2 border-[#F2B94B] border-t-transparent animate-spin mx-auto" />
            <div className="text-xs text-rose-100/75">Verifying secure NEXORA ERP session...</div>
          </div>
        </div>
      );
    }

    // Unauthenticated or explicitly on /admin/login without active verified session
    if (!fbUser) {
      return (
        <AdminLogin
          initialMode="login"
          isAdminAuth
          onNavigate={navigate}
          authNotice={authNotice}
          onAuthenticated={(target) => navigate(target || '/admin')}
        />
      );
    }

    // Signed in but Email not verified
    if (!fbUser.emailVerified) {
      return (
        <div className="min-h-screen bg-[#15040E] text-white flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-[#F2B94B]/30 bg-[#240614] p-6 space-y-4">
            <MailCheck className="h-10 w-10 text-[#F2B94B]" />
            <h1 className="font-display text-xl font-bold">Verify Your Email</h1>
            <p className="text-xs text-rose-100/80 leading-relaxed">
              We sent a verification link to <strong>{fbUser.email}</strong>. Open your inbox, verify your email, and reload this page to unlock NEXORA ERP.
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={async () => {
                  await sendEmailVerification(fbUser);
                  setAuthNotice('Verification email resent.');
                }}
                className="rounded-lg bg-[#F2B94B] px-4 py-2 text-xs font-semibold text-[#1A040D]"
              >
                Resend Verification Link
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs text-white"
              >
                I Verified, Continue
              </button>
              <button
                type="button"
                onClick={() => void signOut(auth)}
                className="rounded-lg border border-rose-500/30 px-4 py-2 text-xs text-rose-200"
              >
                Sign Out
              </button>
            </div>
            {authNotice && <p className="text-xs text-emerald-300">{authNotice}</p>}
          </div>
        </div>
      );
    }

    // Signed in & verified, but not yet provisioned as active staff
    if (!staffProfile || !staffProfile.active) {
      return (
        <div className="min-h-screen bg-[#15040E] text-white flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#240614] p-6 space-y-4">
            <ShieldAlert className="h-10 w-10 text-[#F2B94B]" />
            <h1 className="font-display text-xl font-bold">
              {staffProfile && !staffProfile.active ? 'Account Suspended' : 'Staff Authorization Required'}
            </h1>
            <p className="text-xs text-rose-100/80 leading-relaxed">
              {staffProfile && !staffProfile.active
                ? 'Your staff account has been suspended by a NEXORA Super Admin.'
                : 'Your authenticated account is not authorized for private ERP records yet. Share your Firebase UID with the NEXORA Super Admin to enable your role.'}
            </p>
            <div className="rounded-xl border border-white/10 bg-[#15040E] p-3 text-xs space-y-1">
              <div className="text-rose-100/70">Email: <span className="text-white">{fbUser.email}</span></div>
              <div className="text-rose-100/70">
                UID: <span className="font-mono text-[#F2B94B] select-all">{fbUser.uid}</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => navigate('/')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-4 py-2 text-xs text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Public Website
              </button>
              <button
                type="button"
                onClick={() => void signOut(auth)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-4 py-2 text-xs text-rose-200"
              >
                <LogOut className="h-3.5 w-3.5" /> Sign Out
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <AdminShell
        currentUser={staffProfile}
        dataset={dataset}
        loadingData={loadingErp}
        onRefresh={() => loadErpForProfile(staffProfile)}
        onNavigatePublic={navigate}
      />
    );
  };

  return (
    <ErrorBoundary>
      {renderContent()}
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
