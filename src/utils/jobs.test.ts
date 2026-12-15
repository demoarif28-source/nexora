import assert from 'node:assert/strict';
import test from 'node:test';
import type { FreelancerPass, JobProposal, RemoteJob } from '../types/nexora';
import {
  calculateProposalTotal,
  canParticipantMessageProposal,
  canSubmitProposalToJob,
  filterRemoteJobs,
  formatJobBudgetLabel,
  getProposalWorkflowActions,
  hasActiveUnlimitedPass,
  REGISTRATION_FEE_USD,
  validateRegistrationDepositProof,
  validateRegistrationTxHash,
} from './jobs';

const SAMPLE_JOB: RemoteJob = {
  id: 'job_1',
  jobCode: 'JOB-1001',
  posterUid: 'client_owner_1',
  posterName: 'Vance Advisory',
  companyName: 'Vance Advisory Group',
  title: 'React SaaS Dashboard Developer',
  category: 'Web Development',
  pricingModel: 'Hourly',
  budgetUsd: 720,
  hourlyRate: 18,
  estimatedHours: 40,
  timeline: '40 hrs / month',
  experienceLevel: 'Expert',
  skills: ['React', 'TypeScript', 'Tailwind CSS'],
  description: 'Build interactive analytics modules.',
  status: 'Open',
  featured: true,
  published: true,
  proposalCount: 2,
  createdAtMs: 2000,
};

const CONTRACT_JOB: RemoteJob = {
  ...SAMPLE_JOB,
  id: 'job_2',
  jobCode: 'JOB-1002',
  title: 'Brand Identity & Logo Suite',
  category: 'Graphic Design',
  pricingModel: 'Project Contract',
  budgetUsd: 280,
  hourlyRate: 14,
  estimatedHours: 20,
  skills: ['Figma', 'Branding'],
  featured: false,
  createdAtMs: 1000,
};

const ACTIVE_PASS: FreelancerPass = {
  id: 'freelancer_1',
  uid: 'freelancer_1',
  email: 'dev@example.com',
  displayName: 'Alex Dev',
  feeUsd: 1,
  paymentMethod: 'Crypto',
  cryptoNetwork: 'USDT (TRC20)',
  walletAddress: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
  txHash: '0xabc123456789',
  status: 'Active',
  unlimitedProposals: true,
  createdAtMs: 500,
};

test('one-time registration fee is $1 USD and validates crypto TXID or deposit screenshot proof', () => {
  assert.equal(REGISTRATION_FEE_USD, 1);
  assert.ok(validateRegistrationTxHash('short'));
  assert.equal(validateRegistrationTxHash('0x9f23ab12cd34ef56'), null);

  assert.ok(validateRegistrationDepositProof({ txHash: '', proofImageDataUrl: '' }));
  assert.ok(validateRegistrationDepositProof({ txHash: 'bad tx', proofImageDataUrl: 'data:image/png;base64,AAA' }));
  assert.ok(validateRegistrationDepositProof({ txHash: '', proofImageDataUrl: 'https://example.com/img.png' }));
  assert.equal(validateRegistrationDepositProof({ txHash: '', proofImageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' }), null);
  assert.equal(validateRegistrationDepositProof({ txHash: '0x9f23ab12cd34ef56', proofImageDataUrl: '' }), null);
});

test('proposal totals compute hourly vs fixed contract bids accurately', () => {
  const hourly = calculateProposalTotal('Hourly', 15, 30);
  assert.equal(hourly.rateUsd, 15);
  assert.equal(hourly.hours, 30);
  assert.equal(hourly.totalUsd, 450);

  const contract = calculateProposalTotal('Project Contract', 320, 1);
  assert.equal(contract.totalUsd, 320);
  assert.equal(contract.pricingModel, 'Project Contract');
});

test('strict $1 pass gate blocks everyone until Active pass is verified and prevents duplicates', () => {
  assert.equal(hasActiveUnlimitedPass(null), false);
  assert.equal(hasActiveUnlimitedPass({ ...ACTIVE_PASS, status: 'Pending Verification', unlimitedProposals: false }), false);
  assert.equal(hasActiveUnlimitedPass(ACTIVE_PASS), true);

  const blockedNoPass = canSubmitProposalToJob({
    signedIn: true,
    emailVerified: true,
    pass: null,
    isStaff: true,
    job: SAMPLE_JOB,
    currentUid: 'freelancer_1',
    existingProposals: [],
  });
  assert.equal(blockedNoPass.allowed, false);

  const blockedPendingPass = canSubmitProposalToJob({
    signedIn: true,
    emailVerified: true,
    pass: { ...ACTIVE_PASS, status: 'Pending Verification', unlimitedProposals: false },
    job: SAMPLE_JOB,
    currentUid: 'freelancer_1',
    existingProposals: [],
  });
  assert.equal(blockedPendingPass.allowed, false);

  const allowedWithPass = canSubmitProposalToJob({
    signedIn: true,
    emailVerified: true,
    pass: ACTIVE_PASS,
    job: SAMPLE_JOB,
    currentUid: 'freelancer_1',
    existingProposals: [],
  });
  assert.equal(allowedWithPass.allowed, true);

  const existing: JobProposal[] = [
    {
      id: 'prop_1',
      proposalCode: 'PROP-1001',
      jobId: 'job_1',
      jobCode: 'JOB-1001',
      jobTitle: SAMPLE_JOB.title,
      jobOwnerUid: SAMPLE_JOB.posterUid,
      freelancerUid: 'freelancer_1',
      freelancerName: 'Alex Dev',
      freelancerEmail: 'dev@example.com',
      pricingModel: 'Hourly',
      proposedRateUsd: 16,
      estimatedHours: 40,
      totalBidUsd: 640,
      deliveryDays: 14,
      coverLetter: 'Ready to deliver.',
      status: 'Submitted',
      createdAtMs: 3000,
    },
  ];
  const blockedDuplicate = canSubmitProposalToJob({
    signedIn: true,
    emailVerified: true,
    pass: ACTIVE_PASS,
    job: SAMPLE_JOB,
    currentUid: 'freelancer_1',
    existingProposals: existing,
  });
  assert.equal(blockedDuplicate.allowed, false);
});

test('Upwork interview-before-hire workflow and Inbox chat permissions work per role', () => {
  assert.equal(canParticipantMessageProposal('Submitted', 'freelancer'), false);
  assert.equal(canParticipantMessageProposal('Interviewing', 'freelancer'), true);
  assert.equal(canParticipantMessageProposal('Submitted', 'client'), true);

  const clientSubmitted = getProposalWorkflowActions({
    status: 'Submitted',
    viewer: 'client',
    requireInterviewBeforeHire: true,
  });
  assert.equal(clientSubmitted.canStartInterview, true);
  assert.equal(clientSubmitted.canHire, false);
  assert.ok(clientSubmitted.hireBlockedReason);

  const clientInterviewing = getProposalWorkflowActions({
    status: 'Interviewing',
    viewer: 'client',
    requireInterviewBeforeHire: true,
  });
  assert.equal(clientInterviewing.canHire, true);
  assert.equal(clientInterviewing.canChat, true);

  const adminOverride = getProposalWorkflowActions({
    status: 'Submitted',
    viewer: 'admin',
    requireInterviewBeforeHire: true,
  });
  assert.equal(adminOverride.canHire, true);
});

test('filterRemoteJobs filters by pricing model, category, search query, and formats budget labels', () => {
  const jobs = [CONTRACT_JOB, SAMPLE_JOB];
  assert.equal(filterRemoteJobs(jobs, { pricingModel: 'Hourly' }).length, 1);
  assert.equal(filterRemoteJobs(jobs, { pricingModel: 'Project Contract' }).length, 1);
  assert.equal(filterRemoteJobs(jobs, { search: 'figma' }).length, 1);
  assert.equal(filterRemoteJobs(jobs, { category: 'Web Development' })[0].id, 'job_1');

  assert.equal(formatJobBudgetLabel(SAMPLE_JOB), '$18/hr · ~40 hrs');
  assert.equal(formatJobBudgetLabel(CONTRACT_JOB), '$280 Fixed Contract');
});
