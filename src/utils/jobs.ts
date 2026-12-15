import type {
  FreelancerPass,
  JobProposal,
  OrderPricingModel,
  RemoteJob,
} from '../types/nexora';
import { formatUSD, roundCurrency } from './accounting';

export const REGISTRATION_FEE_USD = 1;

export const JOB_CATEGORIES = [
  'Web Development',
  'Software Development',
  'Graphic Design',
  'UI/UX',
  'Mobile App Development',
  'SEO & Digital Marketing',
  'AI & Automation',
  'Cloud & DevOps',
] as const;

export function validateRegistrationTxHash(txHash: string): string | null {
  const clean = txHash.trim();
  if (clean.length < 8) {
    return 'Please enter a valid crypto transaction hash (TXID, at least 8 characters).';
  }
  if (clean.length > 200) {
    return 'Transaction hash cannot exceed 200 characters.';
  }
  return null;
}

export function validateRegistrationDepositProof(input: {
  txHash: string;
  proofImageDataUrl?: string;
}): string | null {
  const cleanTx = input.txHash.trim();
  const cleanImg = (input.proofImageDataUrl || '').trim();

  if (!cleanTx && !cleanImg) {
    return 'Please enter your Crypto TXID or upload your deposit proof screenshot.';
  }
  if (cleanTx) {
    if (/\s/.test(cleanTx)) {
      return 'Transaction hash (TXID) cannot contain spaces.';
    }
    if (cleanTx.length < 8) {
      return 'Transaction hash (TXID) must be at least 8 characters (or clear it and upload a screenshot).';
    }
    if (cleanTx.length > 200) {
      return 'Transaction hash cannot exceed 200 characters.';
    }
  }
  if (cleanImg) {
    if (!cleanImg.startsWith('data:image/')) {
      return 'Deposit proof must be a valid image file (PNG, JPG, or WEBP).';
    }
    if (cleanImg.length > 450000) {
      return 'Deposit proof image is too large. Please choose a smaller screenshot.';
    }
  }
  return null;
}

export function calculateProposalTotal(
  pricingModel: OrderPricingModel,
  proposedRateUsd: number,
  estimatedHours: number,
): {
  pricingModel: OrderPricingModel;
  rateUsd: number;
  hours: number;
  totalUsd: number;
} {
  const safeRate = roundCurrency(Math.max(1, Number(proposedRateUsd) || 1));
  if (pricingModel === 'Hourly') {
    const safeHours = roundCurrency(Math.max(1, Math.min(500, Number(estimatedHours) || 1)));
    return {
      pricingModel: 'Hourly',
      rateUsd: safeRate,
      hours: safeHours,
      totalUsd: roundCurrency(safeRate * safeHours),
    };
  }
  return {
    pricingModel: 'Project Contract',
    rateUsd: safeRate,
    hours: Math.max(1, Math.round(Number(estimatedHours) || 1)),
    totalUsd: safeRate,
  };
}

export function hasActiveUnlimitedPass(
  pass: FreelancerPass | null | undefined,
): boolean {
  if (!pass) return false;
  return pass.status === 'Active' && pass.unlimitedProposals === true;
}

export function canSubmitProposalToJob(params: {
  signedIn: boolean;
  emailVerified: boolean;
  pass: FreelancerPass | null | undefined;
  isStaff?: boolean;
  job: RemoteJob;
  currentUid: string;
  existingProposals: JobProposal[];
}): { allowed: boolean; reason?: string } {
  if (!params.signedIn || !params.emailVerified) {
    return {
      allowed: false,
      reason: 'Please sign in with a verified email and pay the $1.00 Crypto registration fee to apply.',
    };
  }
  if (!hasActiveUnlimitedPass(params.pass)) {
    if (params.pass?.status === 'Pending Verification') {
      return {
        allowed: false,
        reason: 'Your $1.00 Crypto registration fee is pending verification. Proposals remain locked until Admin approval.',
      };
    }
    return {
      allowed: false,
      reason: 'Registration fee required: Pay the one-time $1.00 USD Crypto fee before applying to any remote job.',
    };
  }
  if (params.job.status !== 'Open') {
    return { allowed: false, reason: 'This job is no longer accepting proposals.' };
  }
  if (params.job.posterUid === params.currentUid && !params.isStaff) {
    return { allowed: false, reason: 'You cannot submit a proposal to your own job post.' };
  }
  const alreadyApplied = params.existingProposals.some(
    (p) =>
      p.jobId === params.job.id &&
      p.freelancerUid === params.currentUid &&
      p.status !== 'Withdrawn',
  );
  if (alreadyApplied) {
    return { allowed: false, reason: 'You have already submitted a proposal for this job.' };
  }
  return { allowed: true };
}

export function canParticipantMessageProposal(
  status: JobProposal['status'],
  senderRole: 'client' | 'freelancer' | 'admin',
): boolean {
  if (senderRole === 'admin') {
    return status !== 'Withdrawn';
  }
  if (senderRole === 'client') {
    return status === 'Submitted' || status === 'Shortlisted' || status === 'Interviewing' || status === 'Hired';
  }
  return status === 'Interviewing' || status === 'Hired';
}

export function getProposalWorkflowActions(params: {
  status: JobProposal['status'];
  viewer: 'client' | 'freelancer' | 'admin';
  requireInterviewBeforeHire?: boolean;
}): {
  canShortlist: boolean;
  canStartInterview: boolean;
  canChat: boolean;
  canHire: boolean;
  canReject: boolean;
  canWithdraw: boolean;
  hireBlockedReason?: string;
} {
  const { status, viewer } = params;
  const requireInterview = params.requireInterviewBeforeHire !== false;

  if (viewer === 'freelancer') {
    return {
      canShortlist: false,
      canStartInterview: false,
      canChat: canParticipantMessageProposal(status, 'freelancer'),
      canHire: false,
      canReject: false,
      canWithdraw: status === 'Submitted' || status === 'Shortlisted' || status === 'Interviewing',
    };
  }

  const activeStage = status === 'Submitted' || status === 'Shortlisted' || status === 'Interviewing';
  const canStartInterview = status === 'Submitted' || status === 'Shortlisted';
  const canShortlist = status === 'Submitted';
  const canReject = activeStage;

  let canHire = false;
  let hireBlockedReason: string | undefined;

  if (activeStage) {
    if (viewer === 'admin') {
      canHire = true;
    } else if (requireInterview && status !== 'Interviewing') {
      canHire = false;
      hireBlockedReason = 'Invite the freelancer to an interview in Inbox before hiring.';
    } else {
      canHire = true;
    }
  }

  return {
    canShortlist,
    canStartInterview,
    canChat: canParticipantMessageProposal(status, viewer),
    canHire,
    canReject,
    canWithdraw: false,
    hireBlockedReason,
  };
}

export function filterRemoteJobs(
  jobs: RemoteJob[],
  filters: {
    search?: string;
    pricingModel?: 'All' | OrderPricingModel;
    category?: string;
    includeClosed?: boolean;
  },
): RemoteJob[] {
  const q = (filters.search || '').trim().toLowerCase();
  const model = filters.pricingModel || 'All';
  const cat = filters.category || 'All';

  return jobs
    .filter((job) => {
      if (!job.published) return false;
      if (!filters.includeClosed && job.status !== 'Open') return false;
      if (model !== 'All' && job.pricingModel !== model) return false;
      if (cat !== 'All' && job.category !== cat) return false;
      if (!q) return true;
      return (
        job.title.toLowerCase().includes(q) ||
        job.category.toLowerCase().includes(q) ||
        job.description.toLowerCase().includes(q) ||
        (job.companyName || '').toLowerCase().includes(q) ||
        job.skills.some((s) => s.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return (b.createdAtMs || 0) - (a.createdAtMs || 0);
    });
}

export function formatJobBudgetLabel(job: Pick<RemoteJob, 'pricingModel' | 'hourlyRate' | 'estimatedHours' | 'budgetUsd'>): string {
  if (job.pricingModel === 'Hourly') {
    return `${formatUSD(job.hourlyRate)}/hr · ~${job.estimatedHours} hrs`;
  }
  return `${formatUSD(job.budgetUsd)} Fixed Contract`;
}
