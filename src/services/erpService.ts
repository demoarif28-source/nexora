import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  DEFAULT_BLOG_POSTS,
  DEFAULT_PORTFOLIO,
  DEFAULT_REMOTE_JOBS,
  DEFAULT_ROLE_PERMISSIONS,
  DEFAULT_SERVICES,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_TESTIMONIALS,
} from '../data/defaults';
import type {
  Account,
  AccountTransaction,
  ActivityLog,
  BackupRecord,
  BlogPost,
  ClientProfile,
  Customer,
  ExpenseEntry,
  FreelancerPass,
  FreelancerPassStatus,
  IncomeEntry,
  Invoice,
  JobExperienceLevel,
  JobProposal,
  Lead,
  LeadStatus,
  LedgerEntry,
  MediaFile,
  NotificationItem,
  OrderPackageTier,
  OrderPricingModel,
  OrderStatus,
  PaymentMethod,
  PortfolioProject,
  Project,
  ProjectCategory,
  ProjectPayment,
  ProposalMessage,
  ProposalStatus,
  Quotation,
  RemoteJob,
  ServiceItem,
  ServiceOrder,
  SiteSettings,
  Testimonial,
  UserAccount,
  UserRole,
  WorkLogEntry,
  WorkLogStatus,
  WorkroomMessage,
} from '../types/nexora';
import {
  calculateOrderTotals,
  deriveInvoiceStatus,
  formatUSD,
  generateSequentialCode,
  getEffectiveHourlyRate,
  roundCurrency,
  todayKarachiDate,
} from '../utils/accounting';
import { clampActivityPercent } from '../utils/workroom';

function makeId(prefix: string): string {
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rnd}`;
}

export interface ActorInfo {
  uid: string;
  email: string;
  displayName: string;
}

export async function logActivity(
  actor: ActorInfo,
  action: ActivityLog['action'],
  module: string,
  summary: string,
  recordId: string = '',
): Promise<void> {
  const id = makeId('log');
  try {
    await setDoc(doc(db, 'activity_logs', id), {
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorName: actor.displayName,
      action,
      module,
      recordId,
      summary: summary.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `activity_logs/${id}`);
  }
}

// ============================================================================
// PUBLIC WEBSITE DATA & LEAD SUBMISSION
// ============================================================================

export async function fetchPublicWebsiteData(): Promise<{
  settings: SiteSettings;
  services: ServiceItem[];
  portfolio: PortfolioProject[];
  testimonials: Testimonial[];
  blogPosts: BlogPost[];
  mediaFiles: MediaFile[];
}> {
  let settings: SiteSettings = { ...DEFAULT_SITE_SETTINGS };
  try {
    const snap = await getDoc(doc(db, 'site_settings', 'main'));
    if (snap.exists()) {
      settings = { ...DEFAULT_SITE_SETTINGS, ...(snap.data() as SiteSettings) };
    }
  } catch {
    // Use defaults if not yet seeded
  }

  let services: ServiceItem[] = DEFAULT_SERVICES.map((s) => ({ ...s }));
  try {
    const q = query(collection(db, 'services'), where('available', '==', true), limit(40));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const defaultMap = new Map(DEFAULT_SERVICES.map((s) => [s.id, s]));
      const loaded: ServiceItem[] = snap.docs.map((d) => {
        const data = d.data() as Omit<ServiceItem, 'id'>;
        const def = defaultMap.get(d.id);
        // Auto-upgrade untouched legacy seeds (PKR >= 5000 or pre-hourly pricing) to reduced USD + hourly rate
        if (def && (data.hourlyRate === undefined || Number(data.pricePkr) >= 5000)) {
          return {
            id: d.id,
            ...data,
            pricePkr: def.pricePkr,
            hourlyRate: def.hourlyRate,
            imageUrl: data.imageUrl || def.imageUrl,
          };
        }
        return {
          id: d.id,
          ...data,
          hourlyRate: data.hourlyRate ?? def?.hourlyRate ?? getEffectiveHourlyRate(data),
          imageUrl: data.imageUrl || def?.imageUrl || '',
        };
      });
      const loadedIds = new Set(loaded.map((s) => s.id));
      for (const def of DEFAULT_SERVICES) {
        if (!loadedIds.has(def.id)) {
          loaded.push({ ...def });
        }
      }
      services = loaded.sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
    }
  } catch {
    // Fallback to defaults
  }

  let portfolio: PortfolioProject[] = DEFAULT_PORTFOLIO.map((p) => ({ ...p }));
  try {
    const q = query(collection(db, 'portfolio_projects'), where('published', '==', true), limit(50));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const loadedPortfolio = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<PortfolioProject, 'id'>),
      }));
      const legacyOnlyIds = new Set(['pf-erp-suite', 'pf-obsidian-brand', 'pf-meridian-web']);
      const isLegacySubset = loadedPortfolio.every((p) => legacyOnlyIds.has(p.id));
      if (isLegacySubset) {
        const existingIds = new Set(loadedPortfolio.map((p) => p.id));
        for (const def of DEFAULT_PORTFOLIO) {
          if (!existingIds.has(def.id)) {
            loadedPortfolio.push({ ...def });
          }
        }
      }
      portfolio = loadedPortfolio;
    }
  } catch {
    // Fallback to defaults
  }

  let testimonials: Testimonial[] = DEFAULT_TESTIMONIALS.map((t) => ({ ...t }));
  try {
    const q = query(collection(db, 'testimonials'), where('published', '==', true), limit(30));
    const snap = await getDocs(q);
    if (!snap.empty) {
      testimonials = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<Testimonial, 'id'>),
      }));
    }
  } catch {
    // Fallback to defaults
  }

  let blogPosts: BlogPost[] = DEFAULT_BLOG_POSTS.map((b) => ({ ...b }));
  try {
    const q = query(collection(db, 'blog_posts'), where('published', '==', true), limit(30));
    const snap = await getDocs(q);
    if (!snap.empty) {
      blogPosts = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<BlogPost, 'id'>),
      }));
    }
  } catch {
    // Fallback to defaults
  }

  let mediaFiles: MediaFile[] = [];
  try {
    const q = query(collection(db, 'media_files'), where('published', '==', true), limit(50));
    const snap = await getDocs(q);
    mediaFiles = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<MediaFile, 'id'>),
    }));
  } catch {
    mediaFiles = [];
  }

  return { settings, services, portfolio, testimonials, blogPosts, mediaFiles };
}

export async function submitPublicLead(payload: {
  type: 'contact' | 'quote';
  customerName: string;
  phone: string;
  email: string;
  requiredService?: string;
  budget?: string;
  message: string;
  attachmentName?: string;
  attachmentDataUrl?: string;
}): Promise<string> {
  const leadId = makeId('lead');
  const notifId = makeId('notif');
  const leadCode = `LEAD-${String(Date.now()).slice(-6)}`;
  const batch = writeBatch(db);

  batch.set(doc(db, 'leads', leadId), {
    leadCode,
    type: payload.type,
    customerName: payload.customerName.trim().slice(0, 140),
    phone: payload.phone.trim().slice(0, 40),
    email: payload.email.trim().slice(0, 160),
    requiredService: (payload.requiredService || '').trim().slice(0, 140),
    budget: (payload.budget || '').trim().slice(0, 80),
    message: payload.message.trim().slice(0, 4000),
    attachmentName: (payload.attachmentName || '').slice(0, 160),
    attachmentDataUrl: (payload.attachmentDataUrl || '').slice(0, 450000),
    status: 'New',
    convertedCustomerId: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', notifId), {
    type: 'lead_received',
    title: payload.type === 'quote' ? 'New Quote Request' : 'New Contact Inquiry',
    message: `${payload.customerName.trim()} (${payload.phone.trim()}) submitted a ${payload.type} request${payload.requiredService ? ` for ${payload.requiredService}` : ''}.`,
    read: false,
    relatedModule: 'leads',
    relatedId: leadId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return leadCode;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `leads/${leadId}`);
  }
}

export async function submitPublicOrder(payload: {
  serviceId: string;
  serviceTitle: string;
  serviceCategory: string;
  basePrice: number;
  pricingModel?: OrderPricingModel;
  packageTier: OrderPackageTier;
  quantity: number;
  promoCode?: string;
  discountPercent?: number;
  customerName: string;
  phone: string;
  email: string;
  clientUid?: string;
  requirements: string;
  cryptoNetwork: string;
  walletAddress: string;
  txHash?: string;
  attachmentName?: string;
  attachmentDataUrl?: string;
}): Promise<{ orderCode: string; orderId: string; totals: ReturnType<typeof calculateOrderTotals> }> {
  const orderId = makeId('ord');
  const notifId = makeId('notif');
  const orderCode = `ORD-${String(Date.now()).slice(-6)}`;
  const totals = calculateOrderTotals({
    basePrice: payload.basePrice,
    quantity: payload.quantity,
    packageTier: payload.packageTier,
    discountPercent: payload.discountPercent || 0,
    pricingModel: payload.pricingModel,
  });

  const batch = writeBatch(db);
  batch.set(doc(db, 'orders', orderId), {
    orderCode,
    serviceId: payload.serviceId.trim().slice(0, 128),
    serviceTitle: payload.serviceTitle.trim().slice(0, 160),
    serviceCategory: payload.serviceCategory.trim().slice(0, 80),
    pricingModel: totals.pricingModel,
    packageTier: payload.packageTier,
    quantity: totals.quantity,
    unitPrice: totals.unitPrice,
    subtotal: totals.subtotal,
    promoCode: (payload.promoCode || '').trim().slice(0, 40),
    discountPercent: totals.discountPercent,
    discountAmount: totals.discountAmount,
    totalAmount: totals.totalAmount,
    customerName: payload.customerName.trim().slice(0, 140),
    phone: payload.phone.trim().slice(0, 40),
    email: payload.email.trim().slice(0, 160),
    clientUid: (payload.clientUid || '').trim().slice(0, 128),
    customerEmail: payload.email.trim().toLowerCase().slice(0, 160),
    requirements: payload.requirements.trim().slice(0, 4000),
    paymentMethod: 'Crypto',
    cryptoNetwork: payload.cryptoNetwork.trim().slice(0, 60),
    walletAddress: payload.walletAddress.trim().slice(0, 200),
    txHash: (payload.txHash || '').trim().slice(0, 200),
    attachmentName: (payload.attachmentName || '').slice(0, 160),
    attachmentDataUrl: (payload.attachmentDataUrl || '').slice(0, 450000),
    status: 'Pending Payment',
    adminNotes: '',
    convertedCustomerId: '',
    convertedProjectId: '',
    convertedInvoiceId: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const unitSummary =
    totals.pricingModel === 'Hourly'
      ? `Hourly · ${totals.quantity} hrs`
      : `${payload.packageTier} × ${totals.quantity}`;
  batch.set(doc(db, 'notifications', notifId), {
    type: 'order_received',
    title: `New Website Order ${orderCode}`,
    message: `${payload.customerName.trim()} booked ${payload.serviceTitle.trim()} (${unitSummary}) for ${formatUSD(totals.totalAmount)} via ${payload.cryptoNetwork}.`,
    read: false,
    relatedModule: 'orders',
    relatedId: orderId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { orderCode, orderId, totals };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `orders/${orderId}`);
  }
}

// ============================================================================
// ADMIN BOOTSTRAP & AUTHENTICATED PROFILE
// ============================================================================

export async function checkBootstrapInitialized(): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'system_meta', 'bootstrap'));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function ensureStaffProfile(
  uid: string,
  email: string,
  displayName: string,
  isFirstAdminClaim: boolean = false,
): Promise<UserAccount | null> {
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as Omit<UserAccount, 'id'>) };
    }

    const isBootstrapped = email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const bootExists = await checkBootstrapInitialized();

    if (isBootstrapped || (isFirstAdminClaim && !bootExists)) {
      const batch = writeBatch(db);
      const profile: Omit<UserAccount, 'id'> = {
        uid,
        email,
        displayName: displayName || email.split('@')[0],
        role: 'super_admin',
        permissions: DEFAULT_ROLE_PERMISSIONS.super_admin,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(userRef, profile);
      if (!bootExists) {
        batch.set(doc(db, 'system_meta', 'bootstrap'), {
          initialized: true,
          superAdminUid: uid,
          superAdminEmail: email,
          createdAt: serverTimestamp(),
        });
      }
      batch.set(doc(db, 'admins', uid), {
        email,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      return { id: uid, ...profile };
    }

    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }
}

export async function seedInitialCmsAndAccountsIfEmpty(actor: ActorInfo): Promise<void> {
  try {
    const settingsSnap = await getDoc(doc(db, 'site_settings', 'main'));
    const batch = writeBatch(db);
    let hasWrites = false;

    if (!settingsSnap.exists()) {
      batch.set(doc(db, 'site_settings', 'main'), {
        ...DEFAULT_SITE_SETTINGS,
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    const srvSnap = await getDocs(query(collection(db, 'services'), limit(30)));
    const existingSrvIds = new Set(srvSnap.docs.map((d) => d.id));
    if (srvSnap.empty || srvSnap.size <= 4) {
      for (const s of DEFAULT_SERVICES) {
        if (!existingSrvIds.has(s.id)) {
          const { id: srvId, ...srvFields } = s;
          batch.set(doc(db, 'services', srvId), {
            ...srvFields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          hasWrites = true;
        }
      }
    }

    const pfSnap = await getDocs(query(collection(db, 'portfolio_projects'), limit(50)));
    const existingPfIds = new Set(pfSnap.docs.map((d) => d.id));
    if (pfSnap.empty || pfSnap.size <= 3) {
      for (const p of DEFAULT_PORTFOLIO) {
        if (!existingPfIds.has(p.id)) {
          const { id: pfId, ...pfFields } = p;
          batch.set(doc(db, 'portfolio_projects', pfId), {
            ...pfFields,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          hasWrites = true;
        }
      }
    }

    const testSnap = await getDocs(query(collection(db, 'testimonials'), limit(1)));
    if (testSnap.empty) {
      for (const tItem of DEFAULT_TESTIMONIALS) {
        const { id: testId, ...tFields } = tItem;
        batch.set(doc(db, 'testimonials', testId), {
          ...tFields,
          createdAt: serverTimestamp(),
        });
      }
      hasWrites = true;
    }

    const blogSnap = await getDocs(query(collection(db, 'blog_posts'), limit(1)));
    if (blogSnap.empty) {
      for (const b of DEFAULT_BLOG_POSTS) {
        const { id: blogId, ...bFields } = b;
        batch.set(doc(db, 'blog_posts', blogId), {
          ...bFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      hasWrites = true;
    }

    const accSnap = await getDocs(query(collection(db, 'accounts'), limit(1)));
    if (accSnap.empty) {
      batch.set(doc(db, 'accounts', 'acc_usdt'), {
        name: 'Primary Crypto Wallet (USDT)',
        accountType: 'Crypto Wallet',
        accountNumber: 'USDT-TRC20-NEXORA',
        openingBalance: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'accounts', 'acc_vault'), {
        name: 'NEXORA Cold Storage (BTC / ETH)',
        accountType: 'Cold Storage',
        accountNumber: 'COLD-VAULT-NEXORA',
        openingBalance: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    const jobsSnap = await getDocs(query(collection(db, 'jobs'), limit(1)));
    if (jobsSnap.empty) {
      for (const j of DEFAULT_REMOTE_JOBS) {
        const { id: jobId, ...jobFields } = j;
        batch.set(doc(db, 'jobs', jobId), {
          ...jobFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      hasWrites = true;
    }

    if (hasWrites) {
      await batch.commit();
      await logActivity(actor, 'create', 'system', 'Initialized default CMS settings, remote jobs, and primary crypto wallets');
    }
  } catch (err) {
    console.warn('Initial seed check skipped:', err);
  }
}

// ============================================================================
// LOAD COMPLETE ERP SNAPSHOT FOR AUTHENTICATED STAFF
// ============================================================================

export interface ErpDataset {
  settings: SiteSettings;
  services: ServiceItem[];
  portfolio: PortfolioProject[];
  testimonials: Testimonial[];
  blogPosts: BlogPost[];
  mediaFiles: MediaFile[];
  leads: Lead[];
  orders: ServiceOrder[];
  jobs: RemoteJob[];
  jobProposals: JobProposal[];
  freelancerPasses: FreelancerPass[];
  customers: Customer[];
  projects: Project[];
  projectPayments: ProjectPayment[];
  invoices: Invoice[];
  quotations: Quotation[];
  income: IncomeEntry[];
  expenses: ExpenseEntry[];
  accounts: Account[];
  accountTransactions: AccountTransaction[];
  ledgerEntries: LedgerEntry[];
  notifications: NotificationItem[];
  activityLogs: ActivityLog[];
  backups: BackupRecord[];
  users: UserAccount[];
}

async function safeList<T>(
  colName: string,
  orderField: string = 'createdAt',
  maxRows: number = 250,
): Promise<T[]> {
  try {
    const q = query(collection(db, colName), orderBy(orderField, 'desc'), limit(maxRows));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as T[];
  } catch (err) {
    // Permission denied is valid for restricted roles (e.g. non-admin querying backups/users)
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
      return [];
    }
    try {
      const snap = await getDocs(query(collection(db, colName), limit(maxRows)));
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as T[];
    } catch {
      return [];
    }
  }
}

export async function fetchAllErpData(permissions: Record<string, boolean>, isSuperAdmin: boolean): Promise<ErpDataset> {
  const hasAccountingPerm =
    isSuperAdmin ||
    Boolean(
      permissions.income ||
        permissions.expenses ||
        permissions.ledger ||
        permissions.profit_loss ||
        permissions.accounts ||
        permissions.accounting,
    );

  const hasJobsPerm =
    isSuperAdmin || Boolean(permissions.jobs || permissions.orders || permissions.projects);

  const [
    settingsSnap,
    rawServices,
    rawPortfolio,
    rawTestimonials,
    rawBlogPosts,
    mediaFiles,
    leads,
    orders,
    rawJobs,
    jobProposals,
    freelancerPasses,
    customers,
    projects,
    projectPayments,
    invoices,
    quotations,
    income,
    expenses,
    accounts,
    accountTransactions,
    ledgerEntries,
    notifications,
    activityLogs,
    backups,
    users,
  ] = await Promise.all([
    getDoc(doc(db, 'site_settings', 'main')).catch(() => null),
    safeList<ServiceItem>('services', 'createdAt', 100),
    safeList<PortfolioProject>('portfolio_projects', 'createdAt', 100),
    safeList<Testimonial>('testimonials', 'createdAt', 100),
    safeList<BlogPost>('blog_posts', 'createdAt', 100),
    safeList<MediaFile>('media_files', 'createdAt', 100),
    isSuperAdmin || permissions.leads ? safeList<Lead>('leads', 'createdAt', 250) : Promise.resolve([]),
    isSuperAdmin || permissions.orders || permissions.leads || permissions.projects
      ? safeList<ServiceOrder>('orders', 'createdAt', 250)
      : Promise.resolve([]),
    hasJobsPerm ? safeList<RemoteJob>('jobs', 'createdAtMs', 200) : Promise.resolve([]),
    hasJobsPerm ? safeList<JobProposal>('job_proposals', 'createdAtMs', 300) : Promise.resolve([]),
    hasJobsPerm ? safeList<FreelancerPass>('freelancer_passes', 'createdAtMs', 250) : Promise.resolve([]),
    safeList<Customer>('customers', 'createdAt', 300),
    safeList<Project>('projects', 'createdAt', 300),
    safeList<ProjectPayment>('project_payments', 'createdAt', 400),
    safeList<Invoice>('invoices', 'createdAt', 300),
    safeList<Quotation>('quotations', 'createdAt', 300),
    hasAccountingPerm ? safeList<IncomeEntry>('income', 'createdAt', 400) : Promise.resolve([]),
    hasAccountingPerm ? safeList<ExpenseEntry>('expenses', 'createdAt', 400) : Promise.resolve([]),
    hasAccountingPerm ? safeList<Account>('accounts', 'createdAt', 50) : Promise.resolve([]),
    hasAccountingPerm ? safeList<AccountTransaction>('account_transactions', 'createdAt', 500) : Promise.resolve([]),
    hasAccountingPerm ? safeList<LedgerEntry>('ledger_entries', 'createdAt', 500) : Promise.resolve([]),
    safeList<NotificationItem>('notifications', 'createdAt', 100),
    safeList<ActivityLog>('activity_logs', 'createdAt', 150),
    isSuperAdmin ? safeList<BackupRecord>('backups', 'createdAt', 40) : Promise.resolve([]),
    isSuperAdmin ? safeList<UserAccount>('users', 'createdAt', 100) : Promise.resolve([]),
  ]);

  const settings =
    settingsSnap && settingsSnap.exists()
      ? { ...DEFAULT_SITE_SETTINGS, ...(settingsSnap.data() as SiteSettings) }
      : { ...DEFAULT_SITE_SETTINGS };

  let services: ServiceItem[];
  if (rawServices.length === 0) {
    services = DEFAULT_SERVICES.map((s) => ({ ...s }));
  } else {
    const defaultServiceMap = new Map(DEFAULT_SERVICES.map((s) => [s.id, s]));
    const normalized: ServiceItem[] = rawServices.map((item) => {
      const def = defaultServiceMap.get(item.id);
      if (def && (item.hourlyRate === undefined || Number(item.pricePkr) >= 5000)) {
        return {
          ...item,
          pricePkr: def.pricePkr,
          hourlyRate: def.hourlyRate,
          imageUrl: item.imageUrl || def.imageUrl,
        };
      }
      return {
        ...item,
        hourlyRate: item.hourlyRate ?? def?.hourlyRate ?? getEffectiveHourlyRate(item),
        imageUrl: item.imageUrl || def?.imageUrl || '',
      };
    });
    const loadedIds = new Set(normalized.map((s) => s.id));
    for (const def of DEFAULT_SERVICES) {
      if (!loadedIds.has(def.id)) {
        normalized.push({ ...def });
      }
    }
    services = normalized.sort((a, b) => (a.sortOrder ?? 99) - (b.sortOrder ?? 99));
  }

  let portfolio: PortfolioProject[];
  if (rawPortfolio.length === 0) {
    portfolio = DEFAULT_PORTFOLIO.map((p) => ({ ...p }));
  } else {
    const legacyOnlyIds = new Set(['pf-erp-suite', 'pf-obsidian-brand', 'pf-meridian-web']);
    const isLegacySubset = rawPortfolio.every((p) => legacyOnlyIds.has(p.id));
    portfolio = [...rawPortfolio];
    if (isLegacySubset) {
      const existingIds = new Set(portfolio.map((p) => p.id));
      for (const def of DEFAULT_PORTFOLIO) {
        if (!existingIds.has(def.id)) {
          portfolio.push({ ...def });
        }
      }
    }
  }

  const testimonials =
    rawTestimonials.length > 0 ? rawTestimonials : DEFAULT_TESTIMONIALS.map((t) => ({ ...t }));
  const blogPosts =
    rawBlogPosts.length > 0 ? rawBlogPosts : DEFAULT_BLOG_POSTS.map((b) => ({ ...b }));
  const jobs =
    rawJobs.length > 0 ? rawJobs : DEFAULT_REMOTE_JOBS.map((j) => ({ ...j }));

  return {
    settings,
    services,
    portfolio,
    testimonials,
    blogPosts,
    mediaFiles,
    leads,
    orders,
    jobs,
    jobProposals,
    freelancerPasses,
    customers,
    projects,
    projectPayments,
    invoices,
    quotations,
    income,
    expenses,
    accounts,
    accountTransactions,
    ledgerEntries,
    notifications,
    activityLogs,
    backups,
    users,
  };
}

// ============================================================================
// CRM: CUSTOMERS
// ============================================================================

export async function createCustomer(
  actor: ActorInfo,
  existingCustomers: Customer[],
  input: Omit<Customer, 'id' | 'customerCode' | 'deleted' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = makeId('cust');
  const customerCode = generateSequentialCode(
    'CUST',
    existingCustomers.map((c) => c.customerCode),
  );
  const batch = writeBatch(db);
  batch.set(doc(db, 'customers', id), {
    customerCode,
    fullName: input.fullName.trim(),
    businessName: (input.businessName || '').trim(),
    phone: input.phone.trim(),
    whatsapp: (input.whatsapp || '').trim(),
    email: (input.email || '').trim(),
    address: (input.address || '').trim(),
    category: input.category,
    registrationDate: input.registrationDate || todayKarachiDate(),
    notes: (input.notes || '').trim(),
    openingBalance: roundCurrency(Number(input.openingBalance) || 0),
    deleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', makeId('notif')), {
    type: 'customer_added',
    title: 'New Customer Registered',
    message: `${input.fullName.trim()} (${customerCode}) added to CRM.`,
    read: false,
    relatedModule: 'customers',
    relatedId: id,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'activity_logs', makeId('log')), {
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.displayName,
    action: 'create',
    module: 'customers',
    recordId: id,
    summary: `Created customer ${customerCode} — ${input.fullName.trim()}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `customers/${id}`);
  }
}

export async function updateCustomer(
  actor: ActorInfo,
  id: string,
  updates: Partial<Customer>,
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.fullName !== undefined) payload.fullName = updates.fullName.trim();
  if (updates.businessName !== undefined) payload.businessName = updates.businessName.trim();
  if (updates.phone !== undefined) payload.phone = updates.phone.trim();
  if (updates.whatsapp !== undefined) payload.whatsapp = updates.whatsapp.trim();
  if (updates.email !== undefined) payload.email = updates.email.trim();
  if (updates.address !== undefined) payload.address = updates.address.trim();
  if (updates.category !== undefined) payload.category = updates.category;
  if (updates.notes !== undefined) payload.notes = updates.notes.trim();
  if (updates.openingBalance !== undefined) {
    payload.openingBalance = roundCurrency(Number(updates.openingBalance) || 0);
  }
  try {
    await updateDoc(doc(db, 'customers', id), payload);
    await logActivity(actor, 'update', 'customers', `Updated customer ${updates.fullName || id}`, id);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `customers/${id}`);
  }
}

export async function softDeleteCustomer(actor: ActorInfo, customer: Customer): Promise<void> {
  try {
    await updateDoc(doc(db, 'customers', customer.id), {
      deleted: true,
      updatedAt: serverTimestamp(),
    });
    await logActivity(actor, 'delete', 'customers', `Archived customer ${customer.customerCode} (${customer.fullName})`, customer.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `customers/${customer.id}`);
  }
}

// ============================================================================
// PROJECTS & PAYMENTS (ATOMIC TRANSACTIONAL ACCOUNTING)
// ============================================================================

export async function createProject(
  actor: ActorInfo,
  existingProjects: Project[],
  existingPayments: ProjectPayment[],
  existingIncome: IncomeEntry[],
  existingLedger: LedgerEntry[],
  existingTxs: AccountTransaction[],
  input: Omit<Project, 'id' | 'projectCode' | 'deleted' | 'createdAt' | 'updatedAt'>,
  advanceAccount?: Account,
  advanceMethod: PaymentMethod = 'Crypto',
  advanceReference: string = '',
): Promise<string> {
  const id = makeId('prj');
  const projectCode = generateSequentialCode(
    'PRJ',
    existingProjects.map((p) => p.projectCode),
  );
  const price = roundCurrency(Number(input.price) || 0);
  const advance = roundCurrency(Number(input.advancePayment) || 0);

  const batch = writeBatch(db);
  batch.set(doc(db, 'projects', id), {
    projectCode,
    customerId: input.customerId,
    customerName: input.customerName,
    title: input.title.trim(),
    category: input.category,
    description: (input.description || '').trim(),
    price,
    advancePayment: advance,
    startDate: input.startDate || todayKarachiDate(),
    deliveryDate: input.deliveryDate || todayKarachiDate(),
    status: input.status,
    attachments: input.attachments || [],
    internalNotes: (input.internalNotes || '').trim(),
    deleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (advance > 0 && advanceAccount) {
    const payCode = generateSequentialCode('PAY', existingPayments.map((p) => p.paymentCode));
    const incCode = generateSequentialCode('INC', existingIncome.map((i) => i.incomeCode));
    const txCode = generateSequentialCode('TX', existingTxs.map((t) => t.txCode));
    const ldgCode = generateSequentialCode('LDG', existingLedger.map((l) => l.entryCode));
    const dateStr = input.startDate || todayKarachiDate();

    batch.set(doc(db, 'project_payments', makeId('pay')), {
      paymentCode: payCode,
      projectId: id,
      customerId: input.customerId,
      invoiceId: '',
      accountId: advanceAccount.id,
      amount: advance,
      paymentMethod: advanceMethod,
      referenceNumber: advanceReference || projectCode,
      date: dateStr,
      notes: `Initial advance for ${input.title.trim()}`,
      isReversal: false,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'income', makeId('inc')), {
      incomeCode: incCode,
      date: dateStr,
      category: 'Project Advance',
      customerId: input.customerId,
      customerName: input.customerName,
      projectId: id,
      projectTitle: input.title.trim(),
      invoiceId: '',
      accountId: advanceAccount.id,
      description: `Advance payment for ${projectCode} — ${input.title.trim()}`,
      amount: advance,
      paymentMethod: advanceMethod,
      referenceNumber: advanceReference || payCode,
      isReversal: false,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'account_transactions', makeId('tx')), {
      txCode,
      date: dateStr,
      accountId: advanceAccount.id,
      accountName: advanceAccount.name,
      txType: 'Income',
      amount: advance,
      relatedReference: payCode,
      description: `Project advance: ${input.title.trim()} (${input.customerName})`,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'ledger_entries', makeId('ldg')), {
      entryCode: ldgCode,
      customerId: input.customerId,
      date: dateStr,
      entryType: 'Advance Payment',
      debit: 0,
      credit: advance,
      reference: payCode,
      reason: `Advance received for ${projectCode}`,
      projectId: id,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'activity_logs', makeId('log')), {
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.displayName,
    action: 'create',
    module: 'projects',
    recordId: id,
    summary: `Created project ${projectCode} (${input.title.trim()}) for ${input.customerName}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `projects/${id}`);
  }
}

export async function updateProject(
  actor: ActorInfo,
  id: string,
  updates: Partial<Project>,
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.title !== undefined) payload.title = updates.title.trim();
  if (updates.category !== undefined) payload.category = updates.category;
  if (updates.description !== undefined) payload.description = updates.description.trim();
  if (updates.price !== undefined) payload.price = roundCurrency(Number(updates.price) || 0);
  if (updates.advancePayment !== undefined) {
    payload.advancePayment = roundCurrency(Number(updates.advancePayment) || 0);
  }
  if (updates.startDate !== undefined) payload.startDate = updates.startDate;
  if (updates.deliveryDate !== undefined) payload.deliveryDate = updates.deliveryDate;
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.attachments !== undefined) payload.attachments = updates.attachments;
  if (updates.internalNotes !== undefined) payload.internalNotes = updates.internalNotes.trim();
  try {
    await updateDoc(doc(db, 'projects', id), payload);
    await logActivity(actor, 'update', 'projects', `Updated project ${updates.title || id}`, id);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${id}`);
  }
}

export async function recordCustomerPayment(params: {
  actor: ActorInfo;
  customer: Customer;
  project?: Project;
  invoice?: Invoice;
  account: Account;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNumber: string;
  date: string;
  notes?: string;
  existingPayments: ProjectPayment[];
  existingIncome: IncomeEntry[];
  existingTxs: AccountTransaction[];
  existingLedger: LedgerEntry[];
}): Promise<void> {
  const amount = roundCurrency(params.amount);
  if (amount <= 0) throw new Error('Payment amount must be greater than zero.');

  // Duplicate reference guard
  if (params.referenceNumber.trim()) {
    const dup = params.existingIncome.find(
      (i) =>
        !i.isReversal &&
        i.referenceNumber &&
        i.referenceNumber.toLowerCase() === params.referenceNumber.trim().toLowerCase() &&
        i.amount === amount &&
        i.date === params.date,
    );
    if (dup) {
      throw new Error(`Duplicate payment prevented: Reference ${params.referenceNumber} already recorded on ${params.date}.`);
    }
  }

  const payCode = generateSequentialCode('PAY', params.existingPayments.map((p) => p.paymentCode));
  const incCode = generateSequentialCode('INC', params.existingIncome.map((i) => i.incomeCode));
  const txCode = generateSequentialCode('TX', params.existingTxs.map((t) => t.txCode));
  const ldgCode = generateSequentialCode('LDG', params.existingLedger.map((l) => l.entryCode));
  const refLabel = params.referenceNumber.trim() || payCode;

  const batch = writeBatch(db);

  if (params.project) {
    batch.set(doc(db, 'project_payments', makeId('pay')), {
      paymentCode: payCode,
      projectId: params.project.id,
      customerId: params.customer.id,
      invoiceId: params.invoice?.id || '',
      accountId: params.account.id,
      amount,
      paymentMethod: params.paymentMethod,
      referenceNumber: refLabel,
      date: params.date,
      notes: (params.notes || '').trim(),
      isReversal: false,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'income', makeId('inc')), {
    incomeCode: incCode,
    date: params.date,
    category: params.invoice ? 'Invoice Settlement' : 'Project Payment',
    customerId: params.customer.id,
    customerName: params.customer.fullName,
    projectId: params.project?.id || params.invoice?.projectId || '',
    projectTitle: params.project?.title || params.invoice?.projectTitle || '',
    invoiceId: params.invoice?.id || '',
    accountId: params.account.id,
    description:
      params.notes?.trim() ||
      `Payment from ${params.customer.fullName}${params.invoice ? ` for ${params.invoice.invoiceNumber}` : params.project ? ` for ${params.project.projectCode}` : ''}`,
    amount,
    paymentMethod: params.paymentMethod,
    referenceNumber: refLabel,
    isReversal: false,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'account_transactions', makeId('tx')), {
    txCode,
    date: params.date,
    accountId: params.account.id,
    accountName: params.account.name,
    txType: 'Income',
    amount,
    relatedReference: refLabel,
    description: `Received ${formatUSD(amount)} from ${params.customer.fullName}`,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'ledger_entries', makeId('ldg')), {
    entryCode: ldgCode,
    customerId: params.customer.id,
    date: params.date,
    entryType: 'Partial Payment',
    debit: 0,
    credit: amount,
    reference: refLabel,
    reason: params.notes?.trim() || 'Customer payment received',
    projectId: params.project?.id || params.invoice?.projectId || '',
    invoiceId: params.invoice?.id || '',
    createdAt: serverTimestamp(),
  });

  if (params.invoice) {
    const newPaid = roundCurrency(params.invoice.advanceReceived + amount);
    const newRemaining = roundCurrency(Math.max(0, params.invoice.totalAmount - newPaid));
    const newStatus = deriveInvoiceStatus(
      params.invoice.totalAmount,
      newPaid,
      params.invoice.dueDate,
      params.invoice.status,
    );
    batch.update(doc(db, 'invoices', params.invoice.id), {
      advanceReceived: newPaid,
      remainingBalance: newRemaining,
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'notifications', makeId('notif')), {
    type: 'payment_received',
    title: 'Payment Recorded',
    message: `${formatUSD(amount)} received from ${params.customer.fullName} via ${params.paymentMethod}.`,
    read: false,
    relatedModule: params.invoice ? 'invoices' : 'income',
    relatedId: params.invoice?.id || params.project?.id || params.customer.id,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'activity_logs', makeId('log')), {
    actorUid: params.actor.uid,
    actorEmail: params.actor.email,
    actorName: params.actor.displayName,
    action: 'create',
    module: 'income',
    recordId: params.invoice?.id || params.project?.id || params.customer.id,
    summary: `Recorded payment ${formatUSD(amount)} from ${params.customer.fullName} (${refLabel})`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'recordCustomerPayment');
  }
}

// ============================================================================
// INVOICES & QUOTATIONS
// ============================================================================

export async function createInvoice(
  actor: ActorInfo,
  existingInvoices: Invoice[],
  existingLedger: LedgerEntry[],
  input: Omit<Invoice, 'id' | 'invoiceNumber' | 'deleted' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = makeId('inv');
  const invoiceNumber = generateSequentialCode(
    'INV',
    existingInvoices.map((i) => i.invoiceNumber),
  );
  const batch = writeBatch(db);
  batch.set(doc(db, 'invoices', id), {
    invoiceNumber,
    customerId: input.customerId,
    customerName: input.customerName,
    projectId: input.projectId || '',
    projectTitle: input.projectTitle || '',
    invoiceDate: input.invoiceDate,
    dueDate: input.dueDate,
    items: input.items,
    subtotal: input.subtotal,
    discount: input.discount,
    taxRate: input.taxRate,
    taxAmount: input.taxAmount,
    totalAmount: input.totalAmount,
    advanceReceived: input.advanceReceived,
    remainingBalance: input.remainingBalance,
    status: input.status,
    terms: (input.terms || '').trim(),
    deleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Post Invoice debit to Customer Ledger (unless Draft)
  if (input.status !== 'Draft' && input.totalAmount > 0) {
    const ldgCode = generateSequentialCode('LDG', existingLedger.map((l) => l.entryCode));
    batch.set(doc(db, 'ledger_entries', makeId('ldg')), {
      entryCode: ldgCode,
      customerId: input.customerId,
      date: input.invoiceDate,
      entryType: 'Invoice',
      debit: input.totalAmount,
      credit: 0,
      reference: invoiceNumber,
      reason: `Invoice ${invoiceNumber} issued`,
      projectId: input.projectId || '',
      invoiceId: id,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'activity_logs', makeId('log')), {
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.displayName,
    action: 'create',
    module: 'invoices',
    recordId: id,
    summary: `Generated invoice ${invoiceNumber} for ${input.customerName} (${formatUSD(input.totalAmount)})`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `invoices/${id}`);
  }
}

export async function updateInvoice(
  actor: ActorInfo,
  id: string,
  updates: Partial<Invoice>,
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const allowedKeys = [
    'projectId',
    'projectTitle',
    'invoiceDate',
    'dueDate',
    'items',
    'subtotal',
    'discount',
    'taxRate',
    'taxAmount',
    'totalAmount',
    'advanceReceived',
    'remainingBalance',
    'status',
    'terms',
    'deleted',
  ] as const;
  for (const key of allowedKeys) {
    if (updates[key] !== undefined) {
      payload[key] = updates[key];
    }
  }
  try {
    await updateDoc(doc(db, 'invoices', id), payload);
    await logActivity(actor, 'update', 'invoices', `Updated invoice ${updates.invoiceNumber || id}`, id);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `invoices/${id}`);
  }
}

export async function createQuotation(
  actor: ActorInfo,
  existingQuotations: Quotation[],
  input: Omit<Quotation, 'id' | 'quotationNumber' | 'deleted' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = makeId('qtn');
  const quotationNumber = generateSequentialCode(
    'QTN',
    existingQuotations.map((q) => q.quotationNumber),
  );
  try {
    await setDoc(doc(db, 'quotations', id), {
      quotationNumber,
      customerId: input.customerId || '',
      customerName: input.customerName.trim(),
      customerPhone: (input.customerPhone || '').trim(),
      customerEmail: (input.customerEmail || '').trim(),
      items: input.items,
      subtotal: input.subtotal,
      discount: input.discount,
      taxRate: input.taxRate,
      taxAmount: input.taxAmount,
      totalValue: input.totalValue,
      validityDate: input.validityDate,
      status: input.status,
      terms: (input.terms || '').trim(),
      convertedProjectId: '',
      convertedInvoiceId: '',
      deleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(actor, 'create', 'quotations', `Created quotation ${quotationNumber} for ${input.customerName}`, id);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `quotations/${id}`);
  }
}

export async function updateQuotation(
  actor: ActorInfo,
  id: string,
  updates: Partial<Quotation>,
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const allowedKeys = [
    'customerId',
    'customerName',
    'customerPhone',
    'customerEmail',
    'items',
    'subtotal',
    'discount',
    'taxRate',
    'taxAmount',
    'totalValue',
    'validityDate',
    'status',
    'terms',
    'convertedProjectId',
    'convertedInvoiceId',
    'deleted',
  ] as const;
  for (const key of allowedKeys) {
    if (updates[key] !== undefined) {
      payload[key] = updates[key];
    }
  }
  try {
    await updateDoc(doc(db, 'quotations', id), payload);
    await logActivity(actor, 'update', 'quotations', `Updated quotation ${updates.quotationNumber || id}`, id);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quotations/${id}`);
  }
}

// ============================================================================
// INCOME, EXPENSES & REVERSALS
// ============================================================================

export async function createDirectIncome(
  actor: ActorInfo,
  existingIncome: IncomeEntry[],
  existingTxs: AccountTransaction[],
  input: {
    date: string;
    category: string;
    customerId?: string;
    customerName?: string;
    account: Account;
    description: string;
    amount: number;
    paymentMethod: PaymentMethod;
    referenceNumber?: string;
  },
): Promise<string> {
  const id = makeId('inc');
  const incomeCode = generateSequentialCode('INC', existingIncome.map((i) => i.incomeCode));
  const txCode = generateSequentialCode('TX', existingTxs.map((t) => t.txCode));
  const amount = roundCurrency(input.amount);

  if (input.referenceNumber?.trim()) {
    const dup = existingIncome.find(
      (i) =>
        !i.isReversal &&
        i.referenceNumber?.toLowerCase() === input.referenceNumber!.trim().toLowerCase() &&
        i.amount === amount &&
        i.date === input.date,
    );
    if (dup) throw new Error('Duplicate income entry detected for the same reference, date, and amount.');
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'income', id), {
    incomeCode,
    date: input.date,
    category: input.category,
    customerId: input.customerId || '',
    customerName: input.customerName || '',
    projectId: '',
    projectTitle: '',
    invoiceId: '',
    accountId: input.account.id,
    description: input.description.trim(),
    amount,
    paymentMethod: input.paymentMethod,
    referenceNumber: (input.referenceNumber || '').trim(),
    isReversal: false,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'account_transactions', makeId('tx')), {
    txCode,
    date: input.date,
    accountId: input.account.id,
    accountName: input.account.name,
    txType: 'Income',
    amount,
    relatedReference: incomeCode,
    description: input.description.trim(),
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'activity_logs', makeId('log')), {
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.displayName,
    action: 'create',
    module: 'income',
    recordId: id,
    summary: `Recorded income ${incomeCode}: ${formatUSD(amount)} (${input.category})`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `income/${id}`);
  }
}

export async function reverseIncomeEntry(
  actor: ActorInfo,
  entry: IncomeEntry,
  account: Account | undefined,
  existingIncome: IncomeEntry[],
  existingTxs: AccountTransaction[],
): Promise<void> {
  const id = makeId('inc_rev');
  const incomeCode = generateSequentialCode('INC', existingIncome.map((i) => i.incomeCode));
  const txCode = generateSequentialCode('TX', existingTxs.map((t) => t.txCode));
  const revAmount = -Math.abs(roundCurrency(entry.amount));

  const batch = writeBatch(db);
  batch.set(doc(db, 'income', id), {
    incomeCode,
    date: todayKarachiDate(),
    category: entry.category,
    customerId: entry.customerId || '',
    customerName: entry.customerName || '',
    projectId: entry.projectId || '',
    projectTitle: entry.projectTitle || '',
    invoiceId: entry.invoiceId || '',
    accountId: entry.accountId,
    description: `REVERSAL of ${entry.incomeCode}: ${entry.description}`,
    amount: revAmount,
    paymentMethod: entry.paymentMethod,
    referenceNumber: entry.incomeCode,
    isReversal: true,
    reversedId: entry.id,
    createdAt: serverTimestamp(),
  });

  if (account) {
    batch.set(doc(db, 'account_transactions', makeId('tx')), {
      txCode,
      date: todayKarachiDate(),
      accountId: account.id,
      accountName: account.name,
      txType: 'Withdrawal',
      amount: Math.abs(revAmount),
      relatedReference: incomeCode,
      description: `Reversal of income ${entry.incomeCode}`,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'activity_logs', makeId('log')), {
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.displayName,
    action: 'reversal',
    module: 'income',
    recordId: entry.id,
    summary: `Reversed income ${entry.incomeCode} (${formatUSD(entry.amount)})`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `income/${id}`);
  }
}

export async function createExpense(
  actor: ActorInfo,
  existingExpenses: ExpenseEntry[],
  existingTxs: AccountTransaction[],
  input: {
    date: string;
    expenseType: 'Business' | 'Personal';
    category: string;
    description: string;
    amount: number;
    paymentMethod: PaymentMethod;
    account: Account;
    receiptName?: string;
    receiptDataUrl?: string;
    notes?: string;
  },
): Promise<string> {
  const id = makeId('exp');
  const expenseCode = generateSequentialCode('EXP', existingExpenses.map((e) => e.expenseCode));
  const txCode = generateSequentialCode('TX', existingTxs.map((t) => t.txCode));
  const amount = roundCurrency(input.amount);

  const batch = writeBatch(db);
  batch.set(doc(db, 'expenses', id), {
    expenseCode,
    date: input.date,
    expenseType: input.expenseType,
    category: input.category,
    description: input.description.trim(),
    amount,
    paymentMethod: input.paymentMethod,
    accountId: input.account.id,
    receiptName: (input.receiptName || '').slice(0, 160),
    receiptDataUrl: (input.receiptDataUrl || '').slice(0, 450000),
    notes: (input.notes || '').trim(),
    isReversal: false,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'account_transactions', makeId('tx')), {
    txCode,
    date: input.date,
    accountId: input.account.id,
    accountName: input.account.name,
    txType: 'Expense',
    amount,
    relatedReference: expenseCode,
    description: `${input.expenseType} Expense (${input.category}): ${input.description.trim()}`,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'notifications', makeId('notif')), {
    type: 'expense_added',
    title: `${input.expenseType} Expense Logged`,
    message: `${expenseCode}: ${formatUSD(amount)} spent on ${input.category}.`,
    read: false,
    relatedModule: 'expenses',
    relatedId: id,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'activity_logs', makeId('log')), {
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.displayName,
    action: 'create',
    module: 'expenses',
    recordId: id,
    summary: `Recorded ${input.expenseType} expense ${expenseCode}: ${formatUSD(amount)} (${input.category})`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `expenses/${id}`);
  }
}

export async function reverseExpenseEntry(
  actor: ActorInfo,
  entry: ExpenseEntry,
  account: Account | undefined,
  existingExpenses: ExpenseEntry[],
  existingTxs: AccountTransaction[],
): Promise<void> {
  const id = makeId('exp_rev');
  const expenseCode = generateSequentialCode('EXP', existingExpenses.map((e) => e.expenseCode));
  const txCode = generateSequentialCode('TX', existingTxs.map((t) => t.txCode));
  const revAmount = -Math.abs(roundCurrency(entry.amount));

  const batch = writeBatch(db);
  batch.set(doc(db, 'expenses', id), {
    expenseCode,
    date: todayKarachiDate(),
    expenseType: entry.expenseType,
    category: entry.category,
    description: `REVERSAL of ${entry.expenseCode}: ${entry.description}`,
    amount: revAmount,
    paymentMethod: entry.paymentMethod,
    accountId: entry.accountId,
    notes: `Reversal entry for ${entry.expenseCode}`,
    isReversal: true,
    reversedId: entry.id,
    createdAt: serverTimestamp(),
  });

  if (account) {
    batch.set(doc(db, 'account_transactions', makeId('tx')), {
      txCode,
      date: todayKarachiDate(),
      accountId: account.id,
      accountName: account.name,
      txType: 'Deposit',
      amount: Math.abs(revAmount),
      relatedReference: expenseCode,
      description: `Reversal credit for expense ${entry.expenseCode}`,
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'activity_logs', makeId('log')), {
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.displayName,
    action: 'reversal',
    module: 'expenses',
    recordId: entry.id,
    summary: `Reversed expense ${entry.expenseCode} (${formatUSD(entry.amount)})`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `expenses/${id}`);
  }
}

// ============================================================================
// CUSTOMER LEDGER ADJUSTMENTS & CASH/BANK TRANSFERS
// ============================================================================

export async function addManualLedgerAdjustment(
  actor: ActorInfo,
  customer: Customer,
  existingLedger: LedgerEntry[],
  input: {
    date: string;
    side: 'debit' | 'credit';
    amount: number;
    reference: string;
    reason: string;
  },
): Promise<void> {
  const id = makeId('ldg');
  const entryCode = generateSequentialCode('LDG', existingLedger.map((l) => l.entryCode));
  const amt = roundCurrency(Math.abs(input.amount));

  const batch = writeBatch(db);
  batch.set(doc(db, 'ledger_entries', id), {
    entryCode,
    customerId: customer.id,
    date: input.date,
    entryType: 'Manual Adjustment',
    debit: input.side === 'debit' ? amt : 0,
    credit: input.side === 'credit' ? amt : 0,
    reference: input.reference.trim() || entryCode,
    reason: input.reason.trim(),
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'activity_logs', makeId('log')), {
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.displayName,
    action: 'create',
    module: 'ledger',
    recordId: id,
    summary: `Manual ledger ${input.side} ${formatUSD(amt)} for ${customer.fullName}: ${input.reason}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `ledger_entries/${id}`);
  }
}

export async function createAccount(
  actor: ActorInfo,
  input: Omit<Account, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = makeId('acc');
  try {
    await setDoc(doc(db, 'accounts', id), {
      name: input.name.trim(),
      accountType: input.accountType,
      accountNumber: (input.accountNumber || '').trim(),
      openingBalance: roundCurrency(Number(input.openingBalance) || 0),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(actor, 'create', 'accounts', `Created account ${input.name}`, id);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `accounts/${id}`);
  }
}

export async function recordAccountMovementOrTransfer(params: {
  actor: ActorInfo;
  mode: 'Deposit' | 'Withdrawal' | 'Transfer';
  fromAccount: Account;
  toAccount?: Account;
  amount: number;
  date: string;
  description: string;
  existingTxs: AccountTransaction[];
}): Promise<void> {
  const amt = roundCurrency(params.amount);
  if (amt <= 0) throw new Error('Amount must be greater than zero.');

  const batch = writeBatch(db);
  const txCode1 = generateSequentialCode('TX', params.existingTxs.map((t) => t.txCode));

  if (params.mode === 'Transfer') {
    if (!params.toAccount || params.toAccount.id === params.fromAccount.id) {
      throw new Error('Select a different destination account for transfer.');
    }
    const txCode2 = generateSequentialCode('TX', [...params.existingTxs.map((t) => t.txCode), txCode1]);
    batch.set(doc(db, 'account_transactions', makeId('tx')), {
      txCode: txCode1,
      date: params.date,
      accountId: params.fromAccount.id,
      accountName: params.fromAccount.name,
      txType: 'Transfer Out',
      amount: amt,
      relatedAccountId: params.toAccount.id,
      relatedReference: txCode2,
      description: `Transfer to ${params.toAccount.name}: ${params.description.trim()}`,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'account_transactions', makeId('tx')), {
      txCode: txCode2,
      date: params.date,
      accountId: params.toAccount.id,
      accountName: params.toAccount.name,
      txType: 'Transfer In',
      amount: amt,
      relatedAccountId: params.fromAccount.id,
      relatedReference: txCode1,
      description: `Transfer from ${params.fromAccount.name}: ${params.description.trim()}`,
      createdAt: serverTimestamp(),
    });
  } else {
    batch.set(doc(db, 'account_transactions', makeId('tx')), {
      txCode: txCode1,
      date: params.date,
      accountId: params.fromAccount.id,
      accountName: params.fromAccount.name,
      txType: params.mode,
      amount: amt,
      relatedReference: txCode1,
      description: params.description.trim(),
      createdAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'activity_logs', makeId('log')), {
    actorUid: params.actor.uid,
    actorEmail: params.actor.email,
    actorName: params.actor.displayName,
    action: 'create',
    module: 'accounts',
    summary:
      params.mode === 'Transfer'
        ? `Transferred ${formatUSD(amt)} from ${params.fromAccount.name} to ${params.toAccount?.name}`
        : `${params.mode} ${formatUSD(amt)} on ${params.fromAccount.name}`,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'account_transactions');
  }
}

// ============================================================================
// LEADS, NOTIFICATIONS, CMS, USERS & BACKUPS
// ============================================================================

export async function updateLeadStatus(
  actor: ActorInfo,
  leadId: string,
  status: LeadStatus,
  convertedCustomerId: string = '',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'leads', leadId), {
      status,
      convertedCustomerId,
      updatedAt: serverTimestamp(),
    });
    await logActivity(actor, 'update', 'leads', `Updated lead ${leadId} status to ${status}`, leadId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `leads/${leadId}`);
  }
}

export async function updateServiceOrder(
  actor: ActorInfo,
  orderId: string,
  updates: {
    status?: OrderStatus;
    txHash?: string;
    totalAmount?: number;
    adminNotes?: string;
    convertedCustomerId?: string;
    convertedProjectId?: string;
    convertedInvoiceId?: string;
  },
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.txHash !== undefined) payload.txHash = updates.txHash.trim().slice(0, 200);
  if (updates.totalAmount !== undefined) payload.totalAmount = roundCurrency(Math.max(0, updates.totalAmount));
  if (updates.adminNotes !== undefined) payload.adminNotes = updates.adminNotes.trim().slice(0, 2000);
  if (updates.convertedCustomerId !== undefined) payload.convertedCustomerId = updates.convertedCustomerId;
  if (updates.convertedProjectId !== undefined) payload.convertedProjectId = updates.convertedProjectId;
  if (updates.convertedInvoiceId !== undefined) payload.convertedInvoiceId = updates.convertedInvoiceId;

  try {
    await updateDoc(doc(db, 'orders', orderId), payload);
    await logActivity(
      actor,
      'update',
      'orders',
      `Updated order ${orderId}${updates.status ? ` (${updates.status})` : ''}`,
      orderId,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
  }
}

export async function convertOrderToErpRecords(params: {
  actor: ActorInfo;
  order: ServiceOrder;
  dataset: ErpDataset;
  projectTitle: string;
  projectCategory: ProjectCategory;
  agreedPrice: number;
  advancePaid: number;
  deliveryDate: string;
  advanceAccount?: Account;
  createInvoiceRecord: boolean;
}): Promise<{ customerId: string; projectId: string; invoiceId: string }> {
  const { order, dataset, actor } = params;

  const existingCust = dataset.customers.find(
    (c) =>
      !c.deleted &&
      ((order.email && (c.email || '').toLowerCase() === order.email.toLowerCase()) ||
        (order.phone && c.phone === order.phone)),
  );

  const customerId = existingCust
    ? existingCust.id
    : await createCustomer(actor, dataset.customers, {
        fullName: order.customerName,
        businessName: '',
        phone: order.phone,
        whatsapp: order.phone,
        email: order.email,
        address: '',
        category: order.serviceCategory || 'Corporate',
        registrationDate: todayKarachiDate(),
        notes: `Converted from Website Order ${order.orderCode} (${order.serviceTitle} — ${order.packageTier})`,
        openingBalance: 0,
      });

  const agreedPrice = roundCurrency(Math.max(0, params.agreedPrice));
  const advancePaid = roundCurrency(Math.max(0, Math.min(agreedPrice, params.advancePaid)));

  const projectId = await createProject(
    actor,
    dataset.projects,
    dataset.projectPayments,
    dataset.income,
    dataset.ledgerEntries,
    dataset.accountTransactions,
    {
      customerId,
      customerName: existingCust ? existingCust.fullName : order.customerName,
      title: params.projectTitle.trim() || `${order.serviceTitle} — ${order.customerName}`,
      category: params.projectCategory,
      description: `Website Order ${order.orderCode} (${order.pricingModel === 'Hourly' ? `Hourly · ${order.quantity} hrs` : `Contract · ${order.packageTier} x${order.quantity}`}, ${order.cryptoNetwork}).\n${order.requirements}`,
      price: agreedPrice,
      advancePayment: advancePaid,
      startDate: todayKarachiDate(),
      deliveryDate: params.deliveryDate || todayKarachiDate(),
      status: advancePaid > 0 ? 'In Progress' : 'Pending',
      attachments:
        order.attachmentDataUrl && order.attachmentName
          ? [{ name: order.attachmentName, url: order.attachmentDataUrl }]
          : [],
      internalNotes: `Crypto TXID: ${order.txHash || 'Pending'} | Network: ${order.cryptoNetwork}`,
    },
    advancePaid > 0 ? params.advanceAccount : undefined,
    'Crypto',
    order.txHash || order.orderCode,
  );

  let invoiceId = '';
  if (params.createInvoiceRecord) {
    const remaining = roundCurrency(Math.max(0, agreedPrice - advancePaid));
    const dueDate = params.deliveryDate || todayKarachiDate();
    invoiceId = await createInvoice(actor, dataset.invoices, dataset.ledgerEntries, {
      customerId,
      customerName: existingCust ? existingCust.fullName : order.customerName,
      projectId,
      projectTitle: params.projectTitle.trim(),
      invoiceDate: todayKarachiDate(),
      dueDate,
      items: [
        {
          description: `${order.serviceTitle} (${order.pricingModel === 'Hourly' ? `Hourly · ${order.packageTier}` : `Project Contract · ${order.packageTier}`}) — ${order.orderCode}`,
          quantity: order.quantity,
          unitPrice: order.unitPrice,
          total: order.subtotal,
        },
      ],
      subtotal: order.subtotal,
      discount: order.discountAmount,
      taxRate: 0,
      taxAmount: 0,
      totalAmount: agreedPrice,
      advanceReceived: advancePaid,
      remainingBalance: remaining,
      status: deriveInvoiceStatus(agreedPrice, advancePaid, dueDate, 'Unpaid'),
      terms: `Settled via Crypto only (${order.cryptoNetwork}). Order Ref: ${order.orderCode}.`,
    });
  }

  await updateServiceOrder(actor, order.id, {
    status: advancePaid > 0 ? 'In Progress' : 'Payment Verified',
    convertedCustomerId: customerId,
    convertedProjectId: projectId,
    convertedInvoiceId: invoiceId,
  });

  return { customerId, projectId, invoiceId };
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function markAllNotificationsRead(notifications: NotificationItem[]): Promise<void> {
  const unread = notifications.filter((n) => !n.read).slice(0, 100);
  if (!unread.length) return;
  const batch = writeBatch(db);
  for (const n of unread) {
    batch.update(doc(db, 'notifications', n.id), { read: true });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications/batch');
  }
}

export async function saveSiteSettings(actor: ActorInfo, settings: SiteSettings): Promise<void> {
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const allowedKeys: Array<keyof SiteSettings> = [
    'companyName',
    'tagline',
    'proprietor',
    'location',
    'phone',
    'whatsapp',
    'email',
    'mapsUrl',
    'logoUrl',
    'faviconUrl',
    'proprietorPhotoUrl',
    'companyPhotoUrl',
    'heroTitle',
    'heroSubtitle',
    'aboutIntro',
    'vision',
    'mission',
    'expertise',
    'approach',
    'seoTitle',
    'seoDescription',
    'footerText',
    'privacyPolicy',
    'termsConditions',
    'refundPolicy',
    'socialLinks',
    'navMenus',
    'faqItems',
    'promoBanner',
    'orderBookingEnabled',
    'requireInterviewBeforeHire',
    'cryptoWalletAddress',
    'cryptoNetworks',
    'orderInstructions',
  ];
  for (const key of allowedKeys) {
    const val = settings[key];
    if (val !== undefined) {
      clean[key] = val;
    }
  }
  try {
    await setDoc(doc(db, 'site_settings', 'main'), clean);
    await logActivity(actor, 'update', 'cms', 'Updated website corporate profile & CMS settings', 'main');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'site_settings/main');
  }
}

export async function updateMarketplaceJobSettings(
  actor: ActorInfo,
  updates: {
    requireInterviewBeforeHire: boolean;
    cryptoWalletAddress: string;
    cryptoNetworks: string[];
  },
): Promise<void> {
  const cleanNetworks = updates.cryptoNetworks
    .map((n) => n.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 12);
  try {
    await updateDoc(doc(db, 'site_settings', 'main'), {
      requireInterviewBeforeHire: Boolean(updates.requireInterviewBeforeHire),
      cryptoWalletAddress: updates.cryptoWalletAddress.trim().slice(0, 200),
      cryptoNetworks: cleanNetworks.length > 0 ? cleanNetworks : ['USDT (TRC20)'],
      updatedAt: serverTimestamp(),
    });
    await logActivity(
      actor,
      'update',
      'jobs',
      `Updated marketplace controls (Interview before hire: ${updates.requireInterviewBeforeHire ? 'ON' : 'OFF'})`,
      'main',
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'site_settings/main');
  }
}

export async function syncMissingDefaultServices(actor: ActorInfo, existingServices: ServiceItem[]): Promise<number> {
  const existingMap = new Map(existingServices.map((s) => [s.id, s]));
  const batch = writeBatch(db);
  let count = 0;

  for (const s of DEFAULT_SERVICES) {
    const existing = existingMap.get(s.id);
    if (!existing) {
      const { id: srvId, ...srvFields } = s;
      batch.set(doc(db, 'services', srvId), {
        ...srvFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      count++;
    } else if (existing.hourlyRate === undefined || Number(existing.pricePkr) >= 5000) {
      batch.update(doc(db, 'services', s.id), {
        pricePkr: s.pricePkr,
        hourlyRate: s.hourlyRate,
        imageUrl: existing.imageUrl || s.imageUrl,
        updatedAt: serverTimestamp(),
      });
      count++;
    }
  }
  if (!count) return 0;
  try {
    await batch.commit();
    await logActivity(actor, 'create', 'cms', `Synced ${count} default services with USD pricing & pictures`);
    return count;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'services/sync');
  }
}

export async function syncMissingDefaultPortfolio(
  actor: ActorInfo,
  existingPortfolio: PortfolioProject[],
): Promise<number> {
  const existingIds = new Set(existingPortfolio.map((p) => p.id));
  const missing = DEFAULT_PORTFOLIO.filter((p) => !existingIds.has(p.id));
  if (!missing.length) return 0;
  const batch = writeBatch(db);
  for (const p of missing) {
    const { id: pfId, ...pfFields } = p;
    batch.set(doc(db, 'portfolio_projects', pfId), {
      ...pfFields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    await logActivity(actor, 'create', 'cms', `Synced ${missing.length} category portfolio projects`);
    return missing.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'portfolio_projects/sync');
  }
}

export async function ensureClientProfile(input: {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  company?: string;
}): Promise<ClientProfile> {
  const ref = doc(db, 'client_profiles', input.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return { id: snap.id, ...(snap.data() as Omit<ClientProfile, 'id'>) };
    }
    const payload = {
      uid: input.uid,
      email: input.email.trim().slice(0, 200),
      displayName: (input.displayName || input.email.split('@')[0] || 'Client').trim().slice(0, 120),
      phone: (input.phone || '').trim().slice(0, 40),
      company: (input.company || '').trim().slice(0, 160),
      role: 'client' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return { id: input.uid, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `client_profiles/${input.uid}`);
  }
}

export async function updateClientProfile(
  uid: string,
  updates: { displayName: string; phone: string; company: string },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'client_profiles', uid), {
      displayName: updates.displayName.trim().slice(0, 120),
      phone: updates.phone.trim().slice(0, 40),
      company: updates.company.trim().slice(0, 160),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `client_profiles/${uid}`);
  }
}

export async function upsertCmsDocument(
  actor: ActorInfo,
  collectionName: 'services' | 'portfolio_projects' | 'testimonials' | 'blog_posts' | 'media_files',
  id: string | null,
  data: Record<string, unknown>,
  label: string,
): Promise<string> {
  const docId = id || makeId(collectionName.slice(0, 3));
  const hasUpdatedAt = collectionName !== 'testimonials' && collectionName !== 'media_files';
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    if (k === 'id' || k === 'createdAt' || k === 'updatedAt' || v === undefined) continue;
    clean[k] = v;
  }
  try {
    if (id) {
      if (collectionName === 'media_files') {
        delete clean.mimeType;
        delete clean.sizeBytes;
      }
      await updateDoc(doc(db, collectionName, docId), {
        ...clean,
        ...(hasUpdatedAt ? { updatedAt: serverTimestamp() } : {}),
      });
      await logActivity(actor, 'update', 'cms', `Updated ${collectionName}: ${label}`, docId);
    } else {
      await setDoc(doc(db, collectionName, docId), {
        ...clean,
        createdAt: serverTimestamp(),
        ...(hasUpdatedAt ? { updatedAt: serverTimestamp() } : {}),
      });
      await logActivity(actor, 'create', 'cms', `Created ${collectionName}: ${label}`, docId);
    }
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${collectionName}/${docId}`);
  }
}

export async function deleteCmsDocument(
  actor: ActorInfo,
  collectionName: 'services' | 'portfolio_projects' | 'testimonials' | 'blog_posts' | 'media_files',
  id: string,
  label: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, collectionName, id));
    await logActivity(actor, 'delete', 'cms', `Deleted ${collectionName}: ${label}`, id);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${collectionName}/${id}`);
  }
}

export async function saveUserRoleAndPermissions(
  actor: ActorInfo,
  user: UserAccount,
  role: UserRole,
  permissions: UserAccount['permissions'],
  active: boolean,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', user.id), {
      role,
      permissions,
      active,
      updatedAt: serverTimestamp(),
    });
    await logActivity(actor, 'update', 'users', `Updated permissions for ${user.email} (${role})`, user.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${user.id}`);
  }
}

export async function createStaffInviteProfile(
  actor: ActorInfo,
  input: { uid: string; email: string; displayName: string; role: UserRole },
): Promise<void> {
  const uid = input.uid.trim();
  try {
    await setDoc(doc(db, 'users', uid), {
      uid,
      email: input.email.trim(),
      displayName: input.displayName.trim(),
      role: input.role,
      permissions: DEFAULT_ROLE_PERMISSIONS[input.role],
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity(actor, 'create', 'users', `Provisioned staff access for ${input.email} (${input.role})`, uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
  }
}

export async function createDatabaseBackup(
  actor: ActorInfo,
  dataset: ErpDataset,
  label: string,
  backupType: 'manual' | 'auto' = 'manual',
): Promise<string> {
  const id = makeId('bkp');
  const sanitize = (arr: unknown[]) =>
    arr.slice(0, 120).map((item) => {
      const obj = { ...(item as Record<string, unknown>) };
      delete obj.createdAt;
      delete obj.updatedAt;
      delete obj.attachmentDataUrl;
      delete obj.receiptDataUrl;
      return obj;
    });

  const snapshotData = {
    customers: sanitize(dataset.customers),
    projects: sanitize(dataset.projects),
    invoices: sanitize(dataset.invoices),
    quotations: sanitize(dataset.quotations),
    income: sanitize(dataset.income),
    expenses: sanitize(dataset.expenses),
    accounts: sanitize(dataset.accounts),
    ledger_entries: sanitize(dataset.ledgerEntries),
    services: sanitize(dataset.services),
  };

  const recordCounts: Record<string, number> = {};
  for (const [k, v] of Object.entries(snapshotData)) {
    recordCounts[k] = v.length;
  }

  try {
    await setDoc(doc(db, 'backups', id), {
      label: label.trim() || `Backup ${todayKarachiDate()}`,
      backupType,
      createdByEmail: actor.email,
      recordCounts,
      snapshotData,
      createdAt: serverTimestamp(),
    });
    await logActivity(actor, 'create', 'backups', `Created ${backupType} database backup: ${label}`, id);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `backups/${id}`);
  }
}

export async function restoreDatabaseBackup(
  actor: ActorInfo,
  snapshotData: Record<string, unknown[]>,
  label: string,
): Promise<number> {
  const restorableCols = [
    'customers',
    'projects',
    'invoices',
    'quotations',
    'income',
    'expenses',
    'accounts',
    'ledger_entries',
    'services',
  ] as const;

  const hasUpdatedAtSet = new Set([
    'customers',
    'projects',
    'invoices',
    'quotations',
    'accounts',
    'services',
  ]);
  const appendOnlySet = new Set(['income', 'expenses', 'ledger_entries']);

  let restoredCount = 0;

  try {
    for (const colName of restorableCols) {
      const rows = Array.isArray(snapshotData[colName]) ? snapshotData[colName] : [];
      for (const raw of rows) {
        if (!raw || typeof raw !== 'object') continue;
        const record = { ...(raw as Record<string, unknown>) };
        const docId = typeof record.id === 'string' && record.id ? record.id : makeId(colName.slice(0, 3));
        delete record.id;
        delete record.createdAt;
        delete record.updatedAt;

        const clean: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(record)) {
          if (v !== undefined) clean[k] = v;
        }

        const ref = doc(db, colName, docId);
        const existing = await getDoc(ref);
        if (!existing.exists()) {
          await setDoc(ref, {
            ...clean,
            createdAt: serverTimestamp(),
            ...(hasUpdatedAtSet.has(colName) ? { updatedAt: serverTimestamp() } : {}),
          });
          restoredCount += 1;
        } else if (!appendOnlySet.has(colName)) {
          // Strip immutable keys before updating existing docs
          delete clean.customerCode;
          delete clean.projectCode;
          delete clean.customerId;
          delete clean.registrationDate;
          delete clean.invoiceNumber;
          delete clean.quotationNumber;
          if (colName === 'customers' || colName === 'projects' || colName === 'invoices' || colName === 'quotations') {
            delete clean.deleted;
          }
          await updateDoc(ref, {
            ...clean,
            ...(hasUpdatedAtSet.has(colName) ? { updatedAt: serverTimestamp() } : {}),
          });
          restoredCount += 1;
        }
      }
    }

    await logActivity(
      actor,
      'restore',
      'backups',
      `Restored ${restoredCount} records from backup snapshot "${label}"`,
    );
    return restoredCount;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'backups/restore');
  }
}

export async function deleteDatabaseBackup(
  actor: ActorInfo,
  backupId: string,
  label: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'backups', backupId));
    await logActivity(actor, 'delete', 'backups', `Deleted backup "${label}"`, backupId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `backups/${backupId}`);
  }
}

// ============================================================================
// UPWORK-STYLE WORKROOM: WORK DIARY SCREENSHOTS, HOURS TRACKING & CHAT
// ============================================================================

export async function fetchClientOrders(uid: string, email: string): Promise<ServiceOrder[]> {
  const results = new Map<string, ServiceOrder>();
  const cleanEmail = email.trim().toLowerCase();

  try {
    if (uid) {
      const snapUid = await getDocs(
        query(collection(db, 'orders'), where('clientUid', '==', uid), limit(100)),
      );
      for (const d of snapUid.docs) {
        results.set(d.id, { id: d.id, ...(d.data() as Omit<ServiceOrder, 'id'>) });
      }
    }
  } catch {
    // Ignore partial query failures
  }

  try {
    if (cleanEmail) {
      const snapEmail = await getDocs(
        query(collection(db, 'orders'), where('customerEmail', '==', cleanEmail), limit(100)),
      );
      for (const d of snapEmail.docs) {
        results.set(d.id, { id: d.id, ...(d.data() as Omit<ServiceOrder, 'id'>) });
      }
    }
  } catch {
    // Ignore partial query failures
  }

  try {
    if (email.trim() && email.trim() !== cleanEmail) {
      const snapRawEmail = await getDocs(
        query(collection(db, 'orders'), where('email', '==', email.trim()), limit(100)),
      );
      for (const d of snapRawEmail.docs) {
        results.set(d.id, { id: d.id, ...(d.data() as Omit<ServiceOrder, 'id'>) });
      }
    }
  } catch {
    // Ignore partial query failures
  }

  try {
    if (uid) {
      const snapFreelancer = await getDocs(
        query(collection(db, 'orders'), where('freelancerUid', '==', uid), limit(100)),
      );
      for (const d of snapFreelancer.docs) {
        results.set(d.id, { id: d.id, ...(d.data() as Omit<ServiceOrder, 'id'>) });
      }
    }
  } catch {
    // Ignore partial query failures
  }

  return Array.from(results.values()).sort((a, b) =>
    (b.orderCode || '').localeCompare(a.orderCode || ''),
  );
}

export function subscribeWorkroomData(
  orderId: string,
  onWorkLogs: (logs: WorkLogEntry[]) => void,
  onMessages: (msgs: WorkroomMessage[]) => void,
  onError?: (message: string) => void,
): () => void {
  const logsQuery = query(
    collection(db, 'orders', orderId, 'work_logs'),
    orderBy('createdAtMs', 'desc'),
    limit(200),
  );
  const msgsQuery = query(
    collection(db, 'orders', orderId, 'messages'),
    orderBy('createdAtMs', 'asc'),
    limit(300),
  );

  const unsubLogs = onSnapshot(
    logsQuery,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<WorkLogEntry, 'id'>),
      }));
      onWorkLogs(items);
    },
    (err) => {
      onError?.(err.message || 'Unable to stream work diary.');
    },
  );

  const unsubMsgs = onSnapshot(
    msgsQuery,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<WorkroomMessage, 'id'>),
      }));
      onMessages(items);
    },
    (err) => {
      onError?.(err.message || 'Unable to stream workroom chat.');
    },
  );

  return () => {
    unsubLogs();
    unsubMsgs();
  };
}

export async function logWorkDiarySession(params: {
  actor: ActorInfo;
  order: ServiceOrder;
  senderRole?: 'admin' | 'freelancer';
  workerName: string;
  workerRole: string;
  workDate: string;
  timeSlot: string;
  hoursWorked: number;
  hourlyRate: number;
  activityPercent: number;
  taskMemo: string;
  screenshotUrl?: string;
  screenshotName?: string;
  postToChat?: boolean;
}): Promise<string> {
  const logId = makeId('wlog');
  const nowMs = Date.now();
  const safeHours = roundCurrency(Math.max(0.01, Math.min(24, Number(params.hoursWorked) || 0.25)));
  const safeRate = roundCurrency(Math.max(0, Number(params.hourlyRate) || 0));
  const billableAmount = roundCurrency(safeHours * safeRate);
  const safeActivity = clampActivityPercent(params.activityPercent);
  const cleanMemo = params.taskMemo.trim().slice(0, 1000) || 'Work session logged';
  const cleanScreenshotUrl = (params.screenshotUrl || '').slice(0, 450000);
  const cleanScreenshotName = (params.screenshotName || '').slice(0, 160);
  const senderRole: 'admin' | 'freelancer' = params.senderRole || 'admin';

  const batch = writeBatch(db);
  batch.set(doc(db, 'orders', params.order.id, 'work_logs', logId), {
    orderId: params.order.id,
    orderCode: params.order.orderCode.slice(0, 40),
    workerUid: params.actor.uid.slice(0, 128),
    workerName: (params.workerName || params.actor.displayName || 'NEXORA Team').trim().slice(0, 120),
    workerRole: (params.workerRole || 'Specialist').trim().slice(0, 80),
    workDate: (params.workDate || todayKarachiDate()).slice(0, 40),
    timeSlot: (params.timeSlot || 'Active Session').trim().slice(0, 60),
    hoursWorked: safeHours,
    hourlyRate: safeRate,
    billableAmount,
    activityPercent: safeActivity,
    taskMemo: cleanMemo,
    screenshotUrl: cleanScreenshotUrl,
    screenshotName: cleanScreenshotName,
    status: 'Logged',
    clientNote: '',
    createdAtMs: nowMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (params.postToChat !== false) {
    const msgId = makeId('wmsg');
    batch.set(doc(db, 'orders', params.order.id, 'messages', msgId), {
      orderId: params.order.id,
      senderUid: params.actor.uid.slice(0, 128),
      senderName: (params.workerName || params.actor.displayName || 'NEXORA Team').trim().slice(0, 120),
      senderRole,
      messageType: 'worklog',
      text: cleanMemo,
      attachmentUrl: cleanScreenshotUrl,
      attachmentName: cleanScreenshotName || 'Work Diary Screenshot',
      workLogId: logId,
      hoursLogged: safeHours,
      hourlyRate: safeRate,
      billableAmount,
      activityPercent: safeActivity,
      createdAtMs: nowMs,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    if (senderRole === 'admin') {
      await logActivity(
        params.actor,
        'create',
        'orders',
        `Logged ${safeHours} hrs (${formatUSD(billableAmount)}) + screenshot proof on ${params.order.orderCode}`,
        params.order.id,
      );
    }
    return logId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `orders/${params.order.id}/work_logs/${logId}`);
  }
}

export async function reviewWorkLogEntry(params: {
  orderId: string;
  logId: string;
  status: WorkLogStatus;
  clientNote?: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'orders', params.orderId, 'work_logs', params.logId), {
      status: params.status,
      clientNote: (params.clientNote || '').trim().slice(0, 600),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `orders/${params.orderId}/work_logs/${params.logId}`,
    );
  }
}

export async function deleteWorkLogEntry(
  actor: ActorInfo,
  orderId: string,
  logId: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'orders', orderId, 'work_logs', logId));
    await logActivity(actor, 'delete', 'orders', `Deleted work log ${logId} on order ${orderId}`, orderId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `orders/${orderId}/work_logs/${logId}`);
  }
}

export async function sendWorkroomMessage(params: {
  orderId: string;
  senderUid: string;
  senderName: string;
  senderRole: 'admin' | 'client' | 'freelancer';
  text: string;
  attachmentUrl?: string;
  attachmentName?: string;
}): Promise<string> {
  const msgId = makeId('wmsg');
  const cleanUrl = (params.attachmentUrl || '').slice(0, 450000);
  const cleanText = params.text.trim().slice(0, 3000) || (cleanUrl ? 'Shared a file / screenshot' : '');
  if (!cleanText) {
    throw new Error('Please enter a message or attach a screenshot.');
  }

  try {
    await setDoc(doc(db, 'orders', params.orderId, 'messages', msgId), {
      orderId: params.orderId,
      senderUid: params.senderUid.slice(0, 128),
      senderName: params.senderName.trim().slice(0, 120) || 'Member',
      senderRole: params.senderRole,
      messageType: cleanUrl ? 'attachment' : 'text',
      text: cleanText,
      attachmentUrl: cleanUrl,
      attachmentName: (params.attachmentName || '').slice(0, 160),
      createdAtMs: Date.now(),
      createdAt: serverTimestamp(),
    });
    return msgId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `orders/${params.orderId}/messages/${msgId}`);
  }
}

// ============================================================================
// UPWORK-STYLE REMOTE JOBS MARKETPLACE, PROPOSALS & $1 ONE-TIME CRYPTO PASS
// ============================================================================

export async function fetchPublicRemoteJobs(): Promise<RemoteJob[]> {
  try {
    const q = query(collection(db, 'jobs'), where('published', '==', true), limit(80));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const loaded = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<RemoteJob, 'id'>),
      }));
      return loaded.sort((a, b) => {
        if (Boolean(b.featured) !== Boolean(a.featured)) return b.featured ? 1 : -1;
        return Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0);
      });
    }
  } catch {
    // Fall back to default showcase jobs if Firestore rules/network delay
  }
  return DEFAULT_REMOTE_JOBS.map((j) => ({ ...j }));
}

export async function syncMissingDefaultRemoteJobs(
  actor: ActorInfo,
  existingJobs: RemoteJob[],
): Promise<number> {
  const existingIds = new Set(existingJobs.map((j) => j.id));
  const missing = DEFAULT_REMOTE_JOBS.filter((j) => !existingIds.has(j.id));
  if (!missing.length) return 0;

  const batch = writeBatch(db);
  for (const job of missing) {
    const { id: jobId, ...jobFields } = job;
    batch.set(doc(db, 'jobs', jobId), {
      ...jobFields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    await logActivity(actor, 'create', 'jobs', `Seeded ${missing.length} default remote jobs`);
    return missing.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'jobs/sync');
  }
}

export async function fetchFreelancerPass(uid: string): Promise<FreelancerPass | null> {
  if (!uid) return null;
  try {
    const snap = await getDoc(doc(db, 'freelancer_passes', uid));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<FreelancerPass, 'id'>) };
  } catch {
    return null;
  }
}

export async function submitOneDollarRegistration(input: {
  uid: string;
  email: string;
  displayName: string;
  cryptoNetwork: string;
  walletAddress: string;
  txHash: string;
  proofImageName?: string;
  proofImageDataUrl?: string;
}): Promise<FreelancerPass> {
  const nowMs = Date.now();
  const ref = doc(db, 'freelancer_passes', input.uid);
  const existingSnap = await getDoc(ref).catch(() => null);
  const batch = writeBatch(db);
  const cleanTx = (input.txHash || '').trim().slice(0, 200);
  const cleanProofName = (input.proofImageName || '').trim().slice(0, 160);
  const cleanProofData = (input.proofImageDataUrl || '').trim().slice(0, 450000);

  if (existingSnap && existingSnap.exists()) {
    batch.update(ref, {
      cryptoNetwork: input.cryptoNetwork.trim().slice(0, 60),
      walletAddress: input.walletAddress.trim().slice(0, 200),
      txHash: cleanTx,
      proofImageName: cleanProofName,
      proofImageDataUrl: cleanProofData,
      status: 'Pending Verification',
      unlimitedProposals: false,
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(ref, {
      uid: input.uid.slice(0, 128),
      email: input.email.trim().slice(0, 200),
      displayName: (input.displayName || input.email.split('@')[0] || 'Freelancer').trim().slice(0, 120),
      feeUsd: 1,
      paymentMethod: 'Crypto',
      cryptoNetwork: input.cryptoNetwork.trim().slice(0, 60),
      walletAddress: input.walletAddress.trim().slice(0, 200),
      txHash: cleanTx,
      proofImageName: cleanProofName,
      proofImageDataUrl: cleanProofData,
      status: 'Pending Verification',
      unlimitedProposals: false,
      adminNote: '',
      createdAtMs: nowMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  const proofSummary = cleanTx
    ? `TXID: ${cleanTx.slice(0, 18)}${cleanTx.length > 18 ? '...' : ''}${cleanProofData ? ' + Deposit Screenshot' : ''}`
    : 'Deposit Screenshot Uploaded';

  batch.set(doc(db, 'notifications', makeId('notif')), {
    type: 'freelancer_pass_submitted',
    title: '$1 Unlimited Job Pass Deposit Submitted',
    message: `${input.displayName || input.email} submitted the $1.00 USD fee via ${input.cryptoNetwork} (${proofSummary}).`,
    read: false,
    relatedModule: 'jobs',
    relatedId: input.uid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      id: input.uid,
      uid: input.uid,
      email: input.email.trim(),
      displayName: (input.displayName || 'Freelancer').trim(),
      feeUsd: 1,
      paymentMethod: 'Crypto',
      cryptoNetwork: input.cryptoNetwork.trim(),
      walletAddress: input.walletAddress.trim(),
      txHash: cleanTx,
      proofImageName: cleanProofName,
      proofImageDataUrl: cleanProofData,
      status: 'Pending Verification',
      unlimitedProposals: false,
      adminNote: '',
      createdAtMs: nowMs,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `freelancer_passes/${input.uid}`);
  }
}

export async function reviewFreelancerPass(
  actor: ActorInfo,
  pass: FreelancerPass,
  status: Extract<FreelancerPassStatus, 'Active' | 'Rejected'>,
  adminNote: string = '',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'freelancer_passes', pass.id), {
      status,
      unlimitedProposals: status === 'Active',
      adminNote: adminNote.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
    await logActivity(
      actor,
      'update',
      'jobs',
      `${status === 'Active' ? 'Approved' : 'Rejected'} $1 Unlimited Pass for ${pass.displayName} (${pass.email})`,
      pass.id,
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `freelancer_passes/${pass.id}`);
  }
}

export async function createRemoteJob(input: {
  posterUid: string;
  posterName: string;
  companyName?: string;
  title: string;
  category: string;
  pricingModel: OrderPricingModel;
  budgetUsd: number;
  hourlyRate: number;
  estimatedHours: number;
  timeline: string;
  experienceLevel: JobExperienceLevel;
  skills: string[];
  description: string;
  featured?: boolean;
  published?: boolean;
  isStaffActor?: boolean;
}): Promise<RemoteJob> {
  const jobId = makeId('job');
  const jobCode = `JOB-${String(Date.now()).slice(-5)}`;
  const nowMs = Date.now();
  const safeHours = Math.max(1, Math.min(2000, Math.round(Number(input.estimatedHours) || 10)));
  const safeHourly = roundCurrency(Math.max(0, Number(input.hourlyRate) || 0));
  const safeBudget = roundCurrency(
    input.pricingModel === 'Hourly'
      ? Math.max(safeHourly * safeHours, Number(input.budgetUsd) || 0)
      : Math.max(1, Number(input.budgetUsd) || 50),
  );
  const cleanSkills = input.skills
    .map((s) => s.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 15);

  const payload = {
    jobCode,
    posterUid: input.posterUid.slice(0, 128),
    posterName: input.posterName.trim().slice(0, 140) || 'Client',
    companyName: (input.companyName || '').trim().slice(0, 160),
    title: input.title.trim().slice(0, 180),
    category: input.category.trim().slice(0, 80) || 'Web Development',
    pricingModel: input.pricingModel,
    budgetUsd: safeBudget,
    hourlyRate: safeHourly,
    estimatedHours: safeHours,
    timeline: input.timeline.trim().slice(0, 120) || 'Flexible Remote',
    experienceLevel: input.experienceLevel,
    skills: cleanSkills,
    description: input.description.trim().slice(0, 5000),
    status: 'Open' as const,
    featured: Boolean(input.isStaffActor && input.featured),
    published: input.published !== false,
    proposalCount: 0,
    createdAtMs: nowMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'jobs', jobId), payload);
  batch.set(doc(db, 'notifications', makeId('notif')), {
    type: 'job_posted',
    title: `New Remote Job ${jobCode}`,
    message: `${payload.posterName} posted "${payload.title}" (${payload.pricingModel === 'Hourly' ? `$${safeHourly}/hr` : formatUSD(safeBudget)}).`,
    read: false,
    relatedModule: 'jobs',
    relatedId: jobId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      id: jobId,
      ...payload,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `jobs/${jobId}`);
  }
}

export async function updateRemoteJob(
  actor: ActorInfo,
  jobId: string,
  updates: Partial<
    Pick<
      RemoteJob,
      | 'title'
      | 'category'
      | 'pricingModel'
      | 'budgetUsd'
      | 'hourlyRate'
      | 'estimatedHours'
      | 'timeline'
      | 'experienceLevel'
      | 'skills'
      | 'description'
      | 'status'
      | 'featured'
      | 'published'
    >
  >,
): Promise<void> {
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  for (const [k, v] of Object.entries(updates)) {
    if (v !== undefined) clean[k] = v;
  }
  try {
    await updateDoc(doc(db, 'jobs', jobId), clean);
    await logActivity(actor, 'update', 'jobs', `Updated remote job ${jobId}`, jobId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `jobs/${jobId}`);
  }
}

export async function deleteRemoteJob(actor: ActorInfo, jobId: string, title: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'jobs', jobId));
    await logActivity(actor, 'delete', 'jobs', `Deleted remote job "${title}"`, jobId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `jobs/${jobId}`);
  }
}

export async function fetchUserRelatedProposals(uid: string): Promise<JobProposal[]> {
  if (!uid) return [];
  const merged = new Map<string, JobProposal>();

  await Promise.all([
    getDocs(query(collection(db, 'job_proposals'), where('freelancerUid', '==', uid), limit(150)))
      .then((snap) => {
        for (const d of snap.docs) {
          merged.set(d.id, { id: d.id, ...(d.data() as Omit<JobProposal, 'id'>) });
        }
      })
      .catch(() => {}),
    getDocs(query(collection(db, 'job_proposals'), where('jobOwnerUid', '==', uid), limit(150)))
      .then((snap) => {
        for (const d of snap.docs) {
          merged.set(d.id, { id: d.id, ...(d.data() as Omit<JobProposal, 'id'>) });
        }
      })
      .catch(() => {}),
  ]);

  return Array.from(merged.values()).sort(
    (a, b) => Number(b.createdAtMs || 0) - Number(a.createdAtMs || 0),
  );
}

export async function submitJobProposal(input: {
  job: RemoteJob;
  freelancerUid: string;
  freelancerName: string;
  freelancerEmail: string;
  pricingModel: OrderPricingModel;
  proposedRateUsd: number;
  estimatedHours: number;
  totalBidUsd: number;
  deliveryDays: number;
  coverLetter: string;
  portfolioUrl?: string;
}): Promise<JobProposal> {
  const jobRef = doc(db, 'jobs', input.job.id);
  const jobSnap = await getDoc(jobRef);
  if (!jobSnap.exists()) {
    throw new Error(
      'This sample remote job is not synced to Firestore yet. Ask an Admin to click "Seed Default Jobs" in ERP → Jobs & $1 Passes, or apply to a newly posted job.',
    );
  }

  const propId = makeId('prop');
  const proposalCode = `PROP-${String(Date.now()).slice(-5)}`;
  const nowMs = Date.now();
  const safeHours = Math.max(1, Math.min(2000, Math.round(Number(input.estimatedHours) || 1)));
  const safeRate = roundCurrency(Math.max(1, Number(input.proposedRateUsd) || 1));
  const safeTotal = roundCurrency(Math.max(1, Number(input.totalBidUsd) || safeRate));
  const safeDays = Math.max(1, Math.min(365, Math.round(Number(input.deliveryDays) || 7)));
  const currentCount = Number((jobSnap.data() as Partial<RemoteJob>).proposalCount || 0);

  const proposalPayload = {
    proposalCode,
    jobId: input.job.id,
    jobCode: input.job.jobCode.slice(0, 40),
    jobTitle: input.job.title.slice(0, 180),
    jobOwnerUid: input.job.posterUid.slice(0, 128),
    freelancerUid: input.freelancerUid.slice(0, 128),
    freelancerName: input.freelancerName.trim().slice(0, 120) || 'Freelancer',
    freelancerEmail: input.freelancerEmail.trim().slice(0, 200),
    pricingModel: input.pricingModel,
    proposedRateUsd: safeRate,
    estimatedHours: safeHours,
    totalBidUsd: safeTotal,
    deliveryDays: safeDays,
    coverLetter: input.coverLetter.trim().slice(0, 4000),
    portfolioUrl: (input.portfolioUrl || '').trim().slice(0, 500),
    status: 'Submitted' as const,
    createdAtMs: nowMs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'job_proposals', propId), proposalPayload);
  batch.update(jobRef, {
    proposalCount: currentCount + 1,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { id: propId, ...proposalPayload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `job_proposals/${propId}`);
  }
}

export async function updateJobProposalStatus(
  proposalId: string,
  status: Extract<ProposalStatus, 'Shortlisted' | 'Interviewing' | 'Rejected' | 'Withdrawn'>,
  clientNote?: string,
): Promise<void> {
  const payload: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (status === 'Interviewing') {
    payload.interviewStartedAtMs = Date.now();
  }
  if (clientNote !== undefined) {
    payload.clientNote = clientNote.trim().slice(0, 600);
  }
  try {
    await updateDoc(doc(db, 'job_proposals', proposalId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `job_proposals/${proposalId}`);
  }
}

export function subscribeToProposalMessages(
  proposalId: string,
  onUpdate: (messages: ProposalMessage[]) => void,
  onError?: (error: Error) => void,
): () => void {
  if (!proposalId) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, 'job_proposals', proposalId, 'messages'),
    orderBy('createdAtMs', 'asc'),
    limit(150),
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ProposalMessage, 'id'>),
      }));
      onUpdate(items);
    },
    (err) => {
      if (onError) onError(err);
    },
  );
}

export async function startProposalInterview(params: {
  proposal: JobProposal;
  actorUid: string;
  actorName: string;
  actorRole: 'client' | 'admin';
  inviteNote?: string;
}): Promise<{ interviewStartedAtMs: number; lastMessageText: string; lastMessageAtMs: number }> {
  const nowMs = Date.now();
  const msgId = makeId('pmsg');
  const trimmedNote = (params.inviteNote || '').trim();
  const messageText = (
    trimmedNote ||
    `Interview started for ${params.proposal.jobCode} (${params.proposal.jobTitle}). You can now discuss scope, milestones, rate, and start schedule directly in this Inbox.`
  ).slice(0, 3000);
  const snippet = messageText.slice(0, 300);
  const interviewStartedAtMs = params.proposal.interviewStartedAtMs || nowMs;

  const batch = writeBatch(db);
  batch.update(doc(db, 'job_proposals', params.proposal.id), {
    status: 'Interviewing',
    interviewStartedAtMs,
    lastMessageText: snippet,
    lastMessageAtMs: nowMs,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'job_proposals', params.proposal.id, 'messages', msgId), {
    proposalId: params.proposal.id,
    jobId: params.proposal.jobId,
    senderUid: params.actorUid.slice(0, 128),
    senderName: (params.actorName || (params.actorRole === 'admin' ? 'NEXORA Admin' : 'Client')).trim().slice(0, 120),
    senderRole: params.actorRole,
    messageType: 'interview_invite',
    text: messageText,
    createdAtMs: nowMs,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return {
      interviewStartedAtMs,
      lastMessageText: snippet,
      lastMessageAtMs: nowMs,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `job_proposals/${params.proposal.id}/messages/${msgId}`);
  }
}

export async function sendProposalMessage(params: {
  proposal: JobProposal;
  senderUid: string;
  senderName: string;
  senderRole: 'client' | 'freelancer' | 'admin';
  text: string;
}): Promise<{ lastMessageText: string; lastMessageAtMs: number; nextStatus: ProposalStatus }> {
  const cleanText = params.text.trim().slice(0, 3000);
  if (!cleanText) {
    throw new Error('Message cannot be empty.');
  }

  const nowMs = Date.now();
  const msgId = makeId('pmsg');
  const snippet = cleanText.slice(0, 300);

  const shouldPromoteClientToInterview =
    params.senderRole === 'client' &&
    (params.proposal.status === 'Submitted' || params.proposal.status === 'Shortlisted');
  const nextStatus: ProposalStatus = shouldPromoteClientToInterview
    ? 'Interviewing'
    : params.proposal.status;

  const proposalUpdate: Record<string, unknown> = {
    lastMessageText: snippet,
    lastMessageAtMs: nowMs,
    updatedAt: serverTimestamp(),
  };
  if (shouldPromoteClientToInterview) {
    proposalUpdate.status = 'Interviewing';
    proposalUpdate.interviewStartedAtMs = params.proposal.interviewStartedAtMs || nowMs;
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'job_proposals', params.proposal.id, 'messages', msgId), {
    proposalId: params.proposal.id,
    jobId: params.proposal.jobId,
    senderUid: params.senderUid.slice(0, 128),
    senderName: (params.senderName || 'Participant').trim().slice(0, 120),
    senderRole: params.senderRole,
    messageType: 'text',
    text: cleanText,
    createdAtMs: nowMs,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'job_proposals', params.proposal.id), proposalUpdate);

  try {
    await batch.commit();
    return { lastMessageText: snippet, lastMessageAtMs: nowMs, nextStatus };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `job_proposals/${params.proposal.id}/messages/${msgId}`);
  }
}

export async function hireProposalAndCreateWorkroom(params: {
  actor: ActorInfo;
  job: RemoteJob;
  proposal: JobProposal;
  settings: SiteSettings;
  isStaffActor?: boolean;
}): Promise<{ orderId: string; orderCode: string }> {
  const orderId = makeId('ord');
  const orderCode = `WRK-${String(Date.now()).slice(-6)}`;
  const nowMs = Date.now();
  const hireMsgId = makeId('pmsg');
  const isHourly = params.proposal.pricingModel === 'Hourly';
  const qty = isHourly ? Math.max(1, Math.min(500, Math.round(params.proposal.estimatedHours || 10))) : 1;
  const unitPrice = roundCurrency(params.proposal.proposedRateUsd);
  const totalAmount = roundCurrency(
    isHourly ? unitPrice * qty : params.proposal.totalBidUsd || unitPrice,
  );
  const wallet = params.settings.cryptoWalletAddress || 'TRC20-NEXORA-ESCROW';
  const network = params.settings.cryptoNetworks?.[0] || 'USDT (TRC20)';
  const hireSummary = `Hired! Workroom ${orderCode} opened with live ${isHourly ? 'Hourly Screenshot & Time Tracker' : 'Contract Milestone Workspace'} and real-time chat.`;

  const batch = writeBatch(db);

  batch.set(doc(db, 'orders', orderId), {
    orderCode,
    serviceId: params.job.id.slice(0, 128),
    serviceTitle: params.job.title.slice(0, 160),
    serviceCategory: (params.job.category || 'Remote Job').slice(0, 80),
    pricingModel: params.proposal.pricingModel,
    packageTier: 'Standard',
    quantity: qty,
    unitPrice,
    subtotal: totalAmount,
    promoCode: '',
    discountPercent: 0,
    discountAmount: 0,
    totalAmount,
    customerName: params.job.posterName.slice(0, 140),
    phone: params.settings.phone || '+92-300-0000000',
    email: params.actor.email.slice(0, 160),
    clientUid: params.job.posterUid.slice(0, 128),
    customerEmail: params.actor.email.trim().toLowerCase().slice(0, 160),
    requirements: `Remote Job ${params.job.jobCode} · Hired Freelancer: ${params.proposal.freelancerName} (${params.proposal.freelancerEmail}).\nCover Proposal: ${params.proposal.coverLetter.slice(0, 1200)}`,
    paymentMethod: 'Crypto',
    cryptoNetwork: network.slice(0, 60),
    walletAddress: wallet.slice(0, 200),
    txHash: `HIRED-${params.proposal.proposalCode}`,
    attachmentName: '',
    attachmentDataUrl: '',
    status: 'In Progress',
    adminNotes: `Hired via Remote Jobs Marketplace (${params.job.jobCode} / ${params.proposal.proposalCode})`,
    convertedCustomerId: '',
    convertedProjectId: '',
    convertedInvoiceId: '',
    jobId: params.job.id,
    proposalId: params.proposal.id,
    freelancerUid: params.proposal.freelancerUid,
    freelancerName: params.proposal.freelancerName.slice(0, 120),
    freelancerEmail: params.proposal.freelancerEmail.slice(0, 200),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'job_proposals', params.proposal.id), {
    status: 'Hired',
    hiredOrderId: orderId,
    lastMessageText: hireSummary.slice(0, 300),
    lastMessageAtMs: nowMs,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'job_proposals', params.proposal.id, 'messages', hireMsgId), {
    proposalId: params.proposal.id,
    jobId: params.job.id,
    senderUid: params.actor.uid.slice(0, 128),
    senderName: (params.actor.displayName || (params.isStaffActor ? 'NEXORA Admin' : 'Client')).trim().slice(0, 120),
    senderRole: params.isStaffActor ? 'admin' : 'client',
    messageType: 'system',
    text: hireSummary,
    createdAtMs: nowMs,
    createdAt: serverTimestamp(),
  });

  batch.update(doc(db, 'jobs', params.job.id), {
    status: 'In Progress',
    hiredProposalId: params.proposal.id,
    hiredFreelancerUid: params.proposal.freelancerUid,
    hiredOrderId: orderId,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    if (params.isStaffActor) {
      await logActivity(
        params.actor,
        'create',
        'jobs',
        `Hired ${params.proposal.freelancerName} on ${params.job.jobCode} and opened Workroom ${orderCode}`,
        orderId,
      );
    }
    return { orderId, orderCode };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `orders/${orderId}`);
  }
}

