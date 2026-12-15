export type Language =
  | 'en'
  | 'ar'
  | 'es'
  | 'fr'
  | 'de'
  | 'zh'
  | 'ja'
  | 'pt'
  | 'tr'
  | 'ru'
  | 'it'
  | 'ko'
  | 'hi'
  | 'nl';

export type UserRole = 'super_admin' | 'accountant' | 'project_manager' | 'staff';

export type ModuleKey =
  | 'dashboard'
  | 'orders'
  | 'workrooms'
  | 'jobs'
  | 'leads'
  | 'customers'
  | 'projects'
  | 'income'
  | 'expenses'
  | 'ledger'
  | 'invoices'
  | 'quotations'
  | 'profit_loss'
  | 'accounts'
  | 'cms'
  | 'reports'
  | 'users'
  | 'backups';

export type OrderStatus =
  | 'Pending Payment'
  | 'Payment Verified'
  | 'In Progress'
  | 'Completed'
  | 'Cancelled';

export type OrderPackageTier = 'Standard' | 'Priority' | 'Enterprise';
export type OrderPricingModel = 'Project Contract' | 'Hourly';

export type PaymentMethod = 'Crypto';
export const PAYMENT_METHODS: readonly PaymentMethod[] = ['Crypto'] as const;

export type ProjectCategory =
  | 'Graphic Design'
  | 'Website Development'
  | 'Software Development'
  | 'Digital Marketing & SEO'
  | 'Mobile App Development'
  | 'Other Services';

export type ProjectStatus =
  | 'New'
  | 'Pending'
  | 'In Progress'
  | 'Waiting for Client'
  | 'Completed'
  | 'Delivered'
  | 'Cancelled';

export type InvoiceStatus = 'Draft' | 'Unpaid' | 'Partially Paid' | 'Paid' | 'Overdue' | 'Cancelled';
export type QuotationStatus = 'Draft' | 'Sent' | 'Accepted' | 'Rejected' | 'Expired';
export type LeadStatus = 'New' | 'Contacted' | 'Negotiating' | 'Converted' | 'Rejected';
export type AccountType = 'Crypto Wallet' | 'Crypto Exchange' | 'Cold Storage' | 'Other';
export const ACCOUNT_TYPES: readonly AccountType[] = [
  'Crypto Wallet',
  'Crypto Exchange',
  'Cold Storage',
  'Other',
] as const;

export const BUSINESS_EXPENSE_CATEGORIES = [
  'Internet',
  'Electricity',
  'Office Rent',
  'Software Subscriptions',
  'Hosting',
  'Domains',
  'Advertising',
  'Marketing',
  'Equipment',
  'Transportation',
  'Office Supplies',
  'Employee Payments',
  'Other Business Expenses',
] as const;

export const PERSONAL_EXPENSE_CATEGORIES = [
  'Food',
  'Groceries',
  'Household',
  'Fuel',
  'Shopping',
  'Medical',
  'Mobile Recharge',
  'Family Expenses',
  'Other Personal Expenses',
] as const;

export const INCOME_CATEGORIES = [
  'Project Advance',
  'Project Payment',
  'Invoice Settlement',
  'Retainer Fee',
  'Consulting',
  'Maintenance & Hosting',
  'Other Business Income',
] as const;

export interface UserAccount {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  permissions: Record<ModuleKey, boolean>;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClientProfile {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  company?: string;
  role: 'client';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NavMenuItem {
  label: string;
  path: string;
  visible: boolean;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export interface PromoBannerSettings {
  enabled: boolean;
  badge: string;
  title: string;
  subtitle: string;
  discountPercent: number;
  discountCode: string;
  ctaText: string;
  imageUrl?: string;
}

export interface SiteSettings {
  companyName: string;
  tagline: string;
  proprietor: string;
  location: string;
  phone: string;
  whatsapp?: string;
  email?: string;
  mapsUrl?: string;
  logoUrl?: string;
  faviconUrl?: string;
  proprietorPhotoUrl?: string;
  companyPhotoUrl?: string;
  heroTitle?: string;
  heroSubtitle?: string;
  aboutIntro?: string;
  vision?: string;
  mission?: string;
  expertise?: string;
  approach?: string;
  seoTitle?: string;
  seoDescription?: string;
  footerText?: string;
  privacyPolicy?: string;
  termsConditions?: string;
  refundPolicy?: string;
  socialLinks?: {
    linkedin?: string;
    facebook?: string;
    instagram?: string;
    github?: string;
    youtube?: string;
  };
  navMenus?: NavMenuItem[];
  faqItems?: FaqItem[];
  promoBanner?: PromoBannerSettings;
  orderBookingEnabled?: boolean;
  cryptoWalletAddress?: string;
  cryptoNetworks?: string[];
  orderInstructions?: string;
  requireInterviewBeforeHire?: boolean;
  updatedAt?: unknown;
}

export interface ServiceItem {
  id: string;
  title: string;
  category: string;
  description: string;
  subServices: string[];
  pricePkr: number;
  hourlyRate?: number;
  available: boolean;
  imageUrl?: string;
  showcaseUrl?: string;
  sortOrder?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PortfolioProject {
  id: string;
  title: string;
  description: string;
  category:
    | 'Graphic Design'
    | 'Web Development'
    | 'Software Development'
    | 'Branding'
    | 'UI/UX'
    | 'SEO & Digital Marketing'
    | 'Mobile App Development';
  imageUrl?: string;
  projectUrl?: string;
  completionDate?: string;
  metrics?: string;
  featured: boolean;
  published: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Testimonial {
  id: string;
  clientName: string;
  role: string;
  company: string;
  quote: string;
  outcome?: string;
  published: boolean;
  createdAt?: unknown;
}

export interface BlogPost {
  id: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  content: string;
  imageUrl?: string;
  published: boolean;
  publishedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MediaFile {
  id: string;
  name: string;
  slot: 'logo' | 'favicon' | 'proprietor' | 'company' | 'portfolio' | 'service' | 'general';
  url: string;
  mimeType?: string;
  sizeBytes?: number;
  published: boolean;
  createdAt?: unknown;
}

export interface Lead {
  id: string;
  leadCode: string;
  type: 'contact' | 'quote';
  customerName: string;
  phone: string;
  email: string;
  requiredService?: string;
  budget?: string;
  message: string;
  attachmentName?: string;
  attachmentDataUrl?: string;
  status: LeadStatus;
  convertedCustomerId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ServiceOrder {
  id: string;
  orderCode: string;
  serviceId: string;
  serviceTitle: string;
  serviceCategory: string;
  pricingModel?: OrderPricingModel;
  packageTier: OrderPackageTier;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  promoCode?: string;
  discountPercent: number;
  discountAmount: number;
  totalAmount: number;
  customerName: string;
  phone: string;
  email: string;
  clientUid?: string;
  customerEmail?: string;
  requirements: string;
  paymentMethod: PaymentMethod;
  cryptoNetwork: string;
  walletAddress: string;
  txHash?: string;
  attachmentName?: string;
  attachmentDataUrl?: string;
  status: OrderStatus;
  adminNotes?: string;
  convertedCustomerId?: string;
  convertedProjectId?: string;
  convertedInvoiceId?: string;
  jobId?: string;
  proposalId?: string;
  freelancerUid?: string;
  freelancerName?: string;
  freelancerEmail?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type WorkLogStatus = 'Logged' | 'Approved' | 'Disputed';

export interface WorkLogEntry {
  id: string;
  orderId: string;
  orderCode: string;
  workerUid?: string;
  workerName: string;
  workerRole: string;
  workDate: string;
  timeSlot: string;
  hoursWorked: number;
  hourlyRate: number;
  billableAmount: number;
  activityPercent: number;
  taskMemo: string;
  screenshotUrl?: string;
  screenshotName?: string;
  status: WorkLogStatus;
  clientNote?: string;
  createdAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkroomMessage {
  id: string;
  orderId: string;
  senderUid: string;
  senderName: string;
  senderRole: 'admin' | 'client' | 'freelancer';
  messageType: 'text' | 'worklog' | 'attachment';
  text: string;
  attachmentUrl?: string;
  attachmentName?: string;
  workLogId?: string;
  hoursLogged?: number;
  hourlyRate?: number;
  billableAmount?: number;
  activityPercent?: number;
  createdAtMs: number;
  createdAt?: unknown;
}

export type JobStatus = 'Open' | 'In Progress' | 'Closed';
export type JobExperienceLevel = 'Entry' | 'Intermediate' | 'Expert';

export interface RemoteJob {
  id: string;
  jobCode: string;
  posterUid: string;
  posterName: string;
  posterEmail?: string;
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
  status: JobStatus;
  featured: boolean;
  published: boolean;
  proposalCount: number;
  hiredProposalId?: string;
  hiredFreelancerUid?: string;
  hiredOrderId?: string;
  createdAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type FreelancerPassStatus = 'Pending Verification' | 'Active' | 'Rejected';

export interface FreelancerPass {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  feeUsd: number;
  paymentMethod: PaymentMethod;
  cryptoNetwork: string;
  walletAddress: string;
  txHash: string;
  proofImageName?: string;
  proofImageDataUrl?: string;
  status: FreelancerPassStatus;
  unlimitedProposals: boolean;
  adminNote?: string;
  createdAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ProposalStatus =
  | 'Submitted'
  | 'Shortlisted'
  | 'Interviewing'
  | 'Hired'
  | 'Rejected'
  | 'Withdrawn';

export interface JobProposal {
  id: string;
  proposalCode: string;
  jobId: string;
  jobCode: string;
  jobTitle: string;
  jobOwnerUid: string;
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
  status: ProposalStatus;
  hiredOrderId?: string;
  clientNote?: string;
  interviewStartedAtMs?: number;
  lastMessageText?: string;
  lastMessageAtMs?: number;
  createdAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProposalMessage {
  id: string;
  proposalId: string;
  jobId: string;
  senderUid: string;
  senderName: string;
  senderRole: 'client' | 'freelancer' | 'admin';
  messageType: 'text' | 'system' | 'interview_invite';
  text: string;
  createdAtMs: number;
  createdAt?: unknown;
}

export interface Customer {
  id: string;
  customerCode: string;
  fullName: string;
  businessName?: string;
  phone: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  category: string;
  registrationDate: string;
  notes?: string;
  openingBalance: number;
  deleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectAttachment {
  name: string;
  url: string;
}

export interface Project {
  id: string;
  projectCode: string;
  customerId: string;
  customerName: string;
  title: string;
  category: ProjectCategory;
  description?: string;
  price: number;
  advancePayment: number;
  startDate: string;
  deliveryDate: string;
  status: ProjectStatus;
  attachments?: ProjectAttachment[];
  internalNotes?: string;
  deleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectPayment {
  id: string;
  paymentCode: string;
  projectId: string;
  customerId: string;
  invoiceId?: string;
  accountId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNumber?: string;
  date: string;
  notes?: string;
  isReversal: boolean;
  reversedEntryId?: string;
  createdAt?: unknown;
}

export interface LineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  projectId?: string;
  projectTitle?: string;
  invoiceDate: string;
  dueDate: string;
  items: LineItem[];
  subtotal: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
  advanceReceived: number;
  remainingBalance: number;
  status: InvoiceStatus;
  terms?: string;
  deleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Quotation {
  id: string;
  quotationNumber: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  items: LineItem[];
  subtotal: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  totalValue: number;
  validityDate: string;
  status: QuotationStatus;
  terms?: string;
  convertedProjectId?: string;
  convertedInvoiceId?: string;
  deleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface IncomeEntry {
  id: string;
  incomeCode: string;
  date: string;
  category: string;
  customerId?: string;
  customerName?: string;
  projectId?: string;
  projectTitle?: string;
  invoiceId?: string;
  accountId: string;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  referenceNumber?: string;
  isReversal: boolean;
  reversedId?: string;
  createdAt?: unknown;
}

export interface ExpenseEntry {
  id: string;
  expenseCode: string;
  date: string;
  expenseType: 'Business' | 'Personal';
  category: string;
  description: string;
  amount: number;
  paymentMethod: PaymentMethod;
  accountId: string;
  receiptName?: string;
  receiptDataUrl?: string;
  notes?: string;
  isReversal: boolean;
  reversedId?: string;
  createdAt?: unknown;
}

export interface Account {
  id: string;
  name: string;
  accountType: AccountType;
  accountNumber?: string;
  openingBalance: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AccountTransaction {
  id: string;
  txCode: string;
  date: string;
  accountId: string;
  accountName: string;
  txType: 'Deposit' | 'Withdrawal' | 'Transfer Out' | 'Transfer In' | 'Income' | 'Expense';
  amount: number;
  relatedAccountId?: string;
  relatedReference?: string;
  description: string;
  createdAt?: unknown;
}

export interface LedgerEntry {
  id: string;
  entryCode: string;
  customerId: string;
  date: string;
  entryType:
    | 'Opening Balance'
    | 'Invoice'
    | 'Advance Payment'
    | 'Partial Payment'
    | 'Manual Adjustment'
    | 'Reversal';
  debit: number;
  credit: number;
  reference: string;
  reason?: string;
  projectId?: string;
  invoiceId?: string;
  createdAt?: unknown;
}

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  relatedModule?: string;
  relatedId?: string;
  createdAt?: unknown;
}

export interface ActivityLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorName?: string;
  action: 'create' | 'update' | 'delete' | 'reversal' | 'restore' | 'auth';
  module: string;
  recordId?: string;
  summary: string;
  createdAt?: unknown;
}

export interface BackupRecord {
  id: string;
  label: string;
  backupType: 'manual' | 'auto';
  createdByEmail: string;
  recordCounts: Record<string, number>;
  snapshotData: Record<string, unknown[]>;
  createdAt?: unknown;
}
