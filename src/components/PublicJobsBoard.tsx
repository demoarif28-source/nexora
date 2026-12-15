import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  DollarSign,
  ExternalLink,
  Filter,
  Image as ImageIcon,
  Inbox,
  Lock,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  createRemoteJob,
  fetchFreelancerPass,
  fetchPublicRemoteJobs,
  fetchUserRelatedProposals,
  hireProposalAndCreateWorkroom,
  startProposalInterview,
  submitJobProposal,
  submitOneDollarRegistration,
  updateJobProposalStatus,
} from '../services/erpService';
import { ProposalInbox } from './ProposalInbox';
import type {
  ClientProfile,
  FreelancerPass,
  JobExperienceLevel,
  JobProposal,
  OrderPricingModel,
  RemoteJob,
  SiteSettings,
  UserAccount,
} from '../types/nexora';
import { formatUSD } from '../utils/accounting';
import { compressImageToDataUrl } from '../utils/exporters';
import {
  calculateProposalTotal,
  canSubmitProposalToJob,
  filterRemoteJobs,
  formatJobBudgetLabel,
  hasActiveUnlimitedPass,
  JOB_CATEGORIES,
  REGISTRATION_FEE_USD,
  validateRegistrationDepositProof,
} from '../utils/jobs';

interface PublicJobsBoardProps {
  settings: SiteSettings;
  clientProfile?: ClientProfile | null;
  staffProfile?: UserAccount | null;
  currentUid: string;
  currentEmail: string;
  currentName: string;
  onNavigate: (path: string) => void;
}

export const PublicJobsBoard: React.FC<PublicJobsBoardProps> = ({
  settings,
  clientProfile,
  staffProfile,
  currentUid,
  currentEmail,
  currentName,
  onNavigate,
}) => {
  const isStaff = Boolean(staffProfile?.active);
  const signedIn = Boolean(currentUid);

  const [jobs, setJobs] = useState<RemoteJob[]>([]);
  const [pass, setPass] = useState<FreelancerPass | null>(null);
  const [proposals, setProposals] = useState<JobProposal[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<'browse' | 'inbox' | 'my_proposals' | 'applicants'>('browse');
  const [inboxFocusProposalId, setInboxFocusProposalId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [pricingFilter, setPricingFilter] = useState<'All' | OrderPricingModel>('All');
  const [categoryFilter, setCategoryFilter] = useState('All');

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedWallet, setCopiedWallet] = useState(false);

  // Modals
  const [showPassModal, setShowPassModal] = useState(false);
  const [showPostJobModal, setShowPostJobModal] = useState(false);
  const [applyTargetJob, setApplyTargetJob] = useState<RemoteJob | null>(null);

  // $1 Pass Checkout Form
  const availableNetworks = useMemo(
    () =>
      settings.cryptoNetworks?.length
        ? settings.cryptoNetworks
        : ['USDT (TRC20)', 'USDT (ERC20)', 'BTC', 'ETH', 'USDC'],
    [settings.cryptoNetworks],
  );
  const walletAddress =
    settings.cryptoWalletAddress || 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE';
  const [passNetwork, setPassNetwork] = useState(availableNetworks[0]);
  const [passTxHash, setPassTxHash] = useState('');
  const [passProofName, setPassProofName] = useState('');
  const [passProofDataUrl, setPassProofDataUrl] = useState('');
  const [passProofError, setPassProofError] = useState<string | null>(null);
  const [submittingPass, setSubmittingPass] = useState(false);

  // Post Job Form
  const [jobTitle, setJobTitle] = useState('');
  const [jobCompany, setJobCompany] = useState(clientProfile?.company || '');
  const [jobCategory, setJobCategory] = useState<string>(JOB_CATEGORIES[0]);
  const [jobModel, setJobModel] = useState<OrderPricingModel>('Hourly');
  const [jobHourlyRate, setJobHourlyRate] = useState('15');
  const [jobEstHours, setJobEstHours] = useState('30');
  const [jobFixedBudget, setJobFixedBudget] = useState('250');
  const [jobTimeline, setJobTimeline] = useState('30 hrs / month · Remote');
  const [jobExp, setJobExp] = useState<JobExperienceLevel>('Intermediate');
  const [jobSkillsText, setJobSkillsText] = useState('React, TypeScript, Figma');
  const [jobDesc, setJobDesc] = useState('');
  const [postingJob, setPostingJob] = useState(false);

  // Submit Proposal Form
  const [propModel, setPropModel] = useState<OrderPricingModel>('Hourly');
  const [propRate, setPropRate] = useState('15');
  const [propHours, setPropHours] = useState('25');
  const [propDeliveryDays, setPropDeliveryDays] = useState('10');
  const [propCover, setPropCover] = useState('');
  const [propPortfolio, setPropPortfolio] = useState('');
  const [submittingProp, setSubmittingProp] = useState(false);
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);

  const loadMarketplace = useCallback(async () => {
    setLoading(true);
    try {
      const [loadedJobs, loadedPass, loadedProps] = await Promise.all([
        fetchPublicRemoteJobs(),
        currentUid ? fetchFreelancerPass(currentUid) : Promise.resolve(null),
        currentUid ? fetchUserRelatedProposals(currentUid) : Promise.resolve([]),
      ]);
      setJobs(loadedJobs);
      setPass(loadedPass);
      setProposals(loadedProps);
    } finally {
      setLoading(false);
    }
  }, [currentUid]);

  useEffect(() => {
    void loadMarketplace();
  }, [loadMarketplace]);

  useEffect(() => {
    setPassNetwork(availableNetworks[0]);
  }, [availableNetworks]);

  const unlimitedActive = hasActiveUnlimitedPass(pass);
  const requireInterviewFirst = settings.requireInterviewBeforeHire !== false;

  const mySentProposals = useMemo(
    () => proposals.filter((p) => p.freelancerUid === currentUid),
    [proposals, currentUid],
  );

  const applicantsOnMyJobs = useMemo(
    () => proposals.filter((p) => p.jobOwnerUid === currentUid && p.freelancerUid !== currentUid),
    [proposals, currentUid],
  );

  const appliedJobIds = useMemo(
    () => new Set(mySentProposals.map((p) => p.jobId)),
    [mySentProposals],
  );

  const filteredJobs = useMemo(
    () =>
      filterRemoteJobs(jobs, {
        search: searchQuery,
        pricingModel: pricingFilter,
        category: categoryFilter,
      }),
    [jobs, searchQuery, pricingFilter, categoryFilter],
  );

  const proposalPreviewTotal = useMemo(
    () =>
      calculateProposalTotal(
        propModel,
        Number(propRate) || 0,
        Number(propHours) || 1,
      ).totalUsd,
    [propModel, propRate, propHours],
  );

  const handleOpenPostJob = () => {
    setFeedback(null);
    if (!signedIn) {
      onNavigate('/login');
      return;
    }
    setShowPostJobModal(true);
  };

  const handleOpenApply = (job: RemoteJob) => {
    setFeedback(null);
    if (!signedIn) {
      onNavigate('/login');
      return;
    }
    if (pass?.status === 'Pending Verification') {
      setFeedback({
        type: 'err',
        text: 'Your $1.00 Crypto registration fee is still Pending Verification. Job applications stay locked until an Admin approves your TXID.',
      });
      return;
    }
    if (!unlimitedActive) {
      setShowPassModal(true);
      return;
    }
    setPropModel(job.pricingModel);
    setPropRate(
      String(
        job.pricingModel === 'Hourly'
          ? Math.max(5, job.hourlyRate || 15)
          : Math.max(25, job.budgetUsd || 150),
      ),
    );
    setPropHours(String(Math.max(1, job.estimatedHours || 20)));
    setPropDeliveryDays('10');
    setPropCover('');
    setPropPortfolio('');
    setApplyTargetJob(job);
  };

  const handleCopyWallet = () => {
    if (navigator.clipboard) {
      void navigator.clipboard.writeText(walletAddress);
      setCopiedWallet(true);
      window.setTimeout(() => setCopiedWallet(false), 2000);
    }
  };

  const handlePassProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPassProofError(null);
    if (!file.type.startsWith('image/')) {
      setPassProofError('Please upload an image file (PNG, JPG, or WEBP screenshot).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPassProofError('Image must be under 5 MB.');
      return;
    }
    try {
      let compressed = await compressImageToDataUrl(file, 960, 0.72);
      if (compressed.dataUrl.length > 440000) {
        compressed = await compressImageToDataUrl(file, 680, 0.52);
      }
      if (compressed.dataUrl.length > 445000) {
        setPassProofError('Screenshot is too large after compression. Please crop or pick a smaller image.');
        return;
      }
      setPassProofName(file.name);
      setPassProofDataUrl(compressed.dataUrl);
    } catch {
      setPassProofError('Could not process selected screenshot image.');
    }
  };

  const handleSubmitOneDollarPass = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setPassProofError(null);
    if (!signedIn) {
      onNavigate('/login');
      return;
    }
    const proofErr = validateRegistrationDepositProof({
      txHash: passTxHash,
      proofImageDataUrl: passProofDataUrl,
    });
    if (proofErr) {
      setPassProofError(proofErr);
      return;
    }
    setSubmittingPass(true);
    try {
      const saved = await submitOneDollarRegistration({
        uid: currentUid,
        email: currentEmail,
        displayName: currentName || 'Freelancer',
        cryptoNetwork: passNetwork,
        walletAddress,
        txHash: passTxHash,
        proofImageName: passProofName,
        proofImageDataUrl: passProofDataUrl,
      });
      setPass(saved);
      setPassTxHash('');
      setPassProofName('');
      setPassProofDataUrl('');
      setShowPassModal(false);
      setFeedback({
        type: 'ok',
        text: '$1.00 Crypto deposit proof submitted! Once an Admin verifies it, unlimited remote job proposals unlock automatically.',
      });
    } catch (err) {
      setPassProofError(
        err instanceof Error ? err.message : 'Could not submit $1 registration deposit.',
      );
    } finally {
      setSubmittingPass(false);
    }
  };

  const handleSubmitNewJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!jobTitle.trim() || !jobDesc.trim()) {
      setFeedback({ type: 'err', text: 'Job title and description are required.' });
      return;
    }
    setPostingJob(true);
    try {
      const hourly = Number(jobHourlyRate) || 15;
      const hours = Math.max(1, Math.round(Number(jobEstHours) || 20));
      const budget = jobModel === 'Hourly' ? hourly * hours : Number(jobFixedBudget) || 200;
      const skills = jobSkillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const created = await createRemoteJob({
        posterUid: currentUid,
        posterName: currentName || 'Client',
        companyName: jobCompany,
        title: jobTitle,
        category: jobCategory,
        pricingModel: jobModel,
        budgetUsd: budget,
        hourlyRate: hourly,
        estimatedHours: hours,
        timeline: jobTimeline,
        experienceLevel: jobExp,
        skills,
        description: jobDesc,
        isStaffActor: isStaff,
      });
      setJobs((prev) => [created, ...prev]);
      setShowPostJobModal(false);
      setJobTitle('');
      setJobDesc('');
      setFeedback({
        type: 'ok',
        text: `Remote job ${created.jobCode} published live! Verified freelancers with a $1 pass can now send proposals.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to post remote job.',
      });
    } finally {
      setPostingJob(false);
    }
  };

  const handleSubmitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyTargetJob) return;
    setFeedback(null);

    const check = canSubmitProposalToJob({
      signedIn,
      emailVerified: Boolean(currentUid),
      pass,
      isStaff: false,
      job: applyTargetJob,
      currentUid,
      existingProposals: mySentProposals,
    });
    if (!check.allowed) {
      setFeedback({ type: 'err', text: check.reason || 'Cannot submit proposal.' });
      return;
    }
    if (!propCover.trim()) {
      setFeedback({ type: 'err', text: 'Please write a short cover letter explaining your approach.' });
      return;
    }

    setSubmittingProp(true);
    try {
      const created = await submitJobProposal({
        job: applyTargetJob,
        freelancerUid: currentUid,
        freelancerName: currentName || 'Freelancer',
        freelancerEmail: currentEmail,
        pricingModel: propModel,
        proposedRateUsd: Number(propRate) || 15,
        estimatedHours: propModel === 'Hourly' ? Math.max(1, Number(propHours) || 10) : 1,
        totalBidUsd: proposalPreviewTotal,
        deliveryDays: Math.max(1, Number(propDeliveryDays) || 7),
        coverLetter: propCover,
        portfolioUrl: propPortfolio,
      });
      setProposals((prev) => [created, ...prev]);
      setJobs((prev) =>
        prev.map((j) =>
          j.id === applyTargetJob.id
            ? { ...j, proposalCount: Number(j.proposalCount || 0) + 1 }
            : j,
        ),
      );
      setApplyTargetJob(null);
      setActiveTab('my_proposals');
      setFeedback({
        type: 'ok',
        text: `Proposal ${created.proposalCode} sent! If hired, your Hourly / Contract Workroom with live screenshot tracking opens automatically in your Portal.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to submit proposal.',
      });
    } finally {
      setSubmittingProp(false);
    }
  };

  const handleHireApplicant = async (proposal: JobProposal) => {
    const job = jobs.find((j) => j.id === proposal.jobId);
    if (!job) return;
    setBusyProposalId(proposal.id);
    setFeedback(null);
    try {
      const res = await hireProposalAndCreateWorkroom({
        actor: {
          uid: currentUid,
          email: currentEmail,
          displayName: currentName || 'Client',
        },
        job,
        proposal,
        settings,
        isStaffActor: isStaff,
      });
      setProposals((prev) =>
        prev.map((p) =>
          p.id === proposal.id ? { ...p, status: 'Hired', hiredOrderId: res.orderId } : p,
        ),
      );
      setJobs((prev) =>
        prev.map((j) =>
          j.id === job.id ? { ...j, status: 'In Progress', hiredOrderId: res.orderId } : j,
        ),
      );
      setFeedback({
        type: 'ok',
        text: `Hired ${proposal.freelancerName}! Workroom ${res.orderCode} is now live with hourly tracking, auto-screenshots, and chat.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not hire proposal.',
      });
    } finally {
      setBusyProposalId(null);
    }
  };

  return (
    <div className="bg-[#F4F6FA] min-h-screen">
      {/* Executive Marketplace Hero Banner */}
      <section className="bg-gradient-to-br from-[#1B050F] via-[#3A0A22] to-[#0D1B38] text-white border-b border-white/10">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#F2B94B]/40 bg-[#F2B94B]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#F2B94B]">
                <Briefcase className="w-3.5 h-3.5" />
                Remote Talent Marketplace · Hourly & Project Contract
              </div>
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold leading-tight">
                Post Remote Jobs &amp; Apply Unlimited for Just{' '}
                <span className="text-[#F2B94B]">$1 One-Time</span>
              </h1>
              <p className="text-sm sm:text-base text-slate-200 max-w-2xl leading-relaxed">
                Clients post Hourly ($/hr) or Project Contract jobs directly. Freelancers pay a
                single $1.00 USD Crypto registration fee once—no connects or per-proposal charges—and
                work remotely inside NEXORA&apos;s live Workroom with auto-screenshots and chat.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleOpenPostJob}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#F2B94B] px-5 py-2.5 text-xs sm:text-sm font-bold text-[#1A050D] hover:bg-[#F7CA6E] transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Post a Remote Job
                </button>
                {!unlimitedActive && (
                  <button
                    type="button"
                    onClick={() => (signedIn ? setShowPassModal(true) : onNavigate('/signup'))}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#F2B94B]/60 bg-white/10 px-5 py-2.5 text-xs sm:text-sm font-semibold text-[#FDE68A] hover:bg-white/20 transition-colors cursor-pointer"
                  >
                    <Wallet className="w-4 h-4 text-[#F2B94B]" />
                    {signedIn
                      ? pass?.status === 'Pending Verification'
                        ? '$1 Pass Pending Verification'
                        : 'Unlock Unlimited Pass ($1 Crypto)'
                      : 'Sign Up & Get $1 Pass'}
                  </button>
                )}
              </div>
            </div>

            {/* $1 Registration Pass Live Status Card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-[#F2B94B]/35 bg-black/35 backdrop-blur-md p-6 space-y-4 shadow-2xl">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#FDE68A]">
                    Freelancer Unlimited Pass
                  </span>
                  <span className="rounded-md bg-[#F2B94B] px-2.5 py-0.5 font-mono text-xs font-extrabold text-[#1A050D] whitespace-nowrap shrink-0">
                    $1.00 USD Once
                  </span>
                </div>

                {!signedIn ? (
                  <div className="space-y-3 text-xs text-slate-200">
                    <p className="leading-relaxed">
                      Create a free account and pay a one-time $1.00 USD Crypto fee to submit
                      unlimited hourly and contract job proposals forever.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate('/login')}
                        className="rounded-lg bg-white/15 px-3.5 py-2 font-semibold text-white hover:bg-white/25 cursor-pointer"
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('/signup')}
                        className="rounded-lg bg-[#6A102E] border border-[#F2B94B]/50 px-3.5 py-2 font-semibold text-white hover:bg-[#82153A] cursor-pointer"
                      >
                        Create Account →
                      </button>
                    </div>
                  </div>
                ) : unlimitedActive ? (
                  <div className="space-y-2.5 text-xs">
                    <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-3 py-2 font-bold text-emerald-200">
                      <ShieldCheck className="w-4 h-4 text-emerald-300" />
                      $1 Pass Verified — Unlimited Proposals Active
                    </div>
                    <p className="text-slate-300 leading-relaxed">
                      Apply to any open Hourly or Contract remote job below with $0 extra fees.
                      Clients review &amp; interview in your Inbox before opening your live Workroom.
                    </p>
                  </div>
                ) : pass?.status === 'Pending Verification' ? (
                  <div className="space-y-2.5 text-xs">
                    <div className="inline-flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-500/20 px-3 py-2 font-bold text-amber-200">
                      <Clock className="w-4 h-4" />
                      $1 Crypto Deposit Under Review
                    </div>
                    <p className="text-slate-300">
                      Network: <strong className="text-white">{pass.cryptoNetwork}</strong>
                      {pass.txHash && (
                        <>
                          {' '}· TXID:{' '}
                          <span className="font-mono text-[#F2B94B] break-all">{pass.txHash}</span>
                        </>
                      )}
                    </p>
                    {pass.proofImageDataUrl && (
                      <div className="flex items-center gap-2.5 rounded-lg border border-white/15 bg-black/30 p-2">
                        <img
                          src={pass.proofImageDataUrl}
                          alt="Uploaded $1 deposit proof"
                          className="h-10 w-14 rounded object-cover border border-white/20 shrink-0"
                        />
                        <span className="text-[11px] text-slate-200 truncate">
                          {pass.proofImageName || 'Deposit screenshot uploaded'}
                        </span>
                      </div>
                    )}
                    <p className="text-slate-400 text-[11px]">
                      Unlimited proposals unlock immediately after Admin confirmation.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3 text-xs">
                    {pass?.status === 'Rejected' && (
                      <div className="rounded-lg border border-rose-400/40 bg-rose-500/20 p-2.5 text-rose-100">
                        Previous TXID could not be verified
                        {pass.adminNote ? `: ${pass.adminNote}` : '.'} Resubmit a valid TXID below.
                      </div>
                    )}
                    <ul className="space-y-1.5 text-slate-200">
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#F2B94B] shrink-0" />
                        One-time $1.00 USD Crypto fee (USDT, BTC, ETH, USDC)
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#F2B94B] shrink-0" />
                        Unlimited remote proposals — both Hourly &amp; Contract
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#F2B94B] shrink-0" />
                        Live Workroom timer, auto-screenshots &amp; client chat
                      </li>
                    </ul>
                    <button
                      type="button"
                      onClick={() => setShowPassModal(true)}
                      className="w-full rounded-lg bg-[#F2B94B] px-4 py-2.5 text-xs font-extrabold text-[#1A050D] hover:bg-[#F7CA6E] transition-colors cursor-pointer"
                    >
                      {pass?.status === 'Rejected'
                        ? 'Resubmit $1 Crypto TXID →'
                        : 'Pay $1.00 Crypto Fee & Unlock Unlimited Apply →'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
        {feedback && (
          <div
            role={feedback.type === 'err' ? 'alert' : 'status'}
            className={`rounded-xl border px-4 py-3 text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
              feedback.type === 'err'
                ? 'border-rose-300 bg-rose-50 text-rose-800'
                : 'border-emerald-300 bg-emerald-50 text-emerald-800'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-current opacity-70 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('browse')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
                activeTab === 'browse'
                  ? 'bg-[#6A102E] text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Briefcase className="w-3.5 h-3.5 text-[#F2B94B]" />
              Browse Open Jobs ({filteredJobs.length})
            </button>
            {signedIn && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('inbox')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
                    activeTab === 'inbox'
                      ? 'bg-[#6A102E] text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Inbox className="w-3.5 h-3.5 text-[#F2B94B]" />
                  Inbox &amp; Interviews ({proposals.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('my_proposals')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
                    activeTab === 'my_proposals'
                      ? 'bg-[#6A102E] text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Send className="w-3.5 h-3.5 text-[#F2B94B]" />
                  My Proposals ({mySentProposals.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('applicants')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
                    activeTab === 'applicants'
                      ? 'bg-[#6A102E] text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Users className="w-3.5 h-3.5 text-[#F2B94B]" />
                  Applicants on My Posted Jobs ({applicantsOnMyJobs.length})
                </button>
              </>
            )}
          </div>

          {signedIn && (
            <button
              type="button"
              onClick={() => onNavigate('/portal')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6A102E] hover:underline cursor-pointer"
            >
              Open Portal Inbox &amp; Live Workroom <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* TAB 1: BROWSE OPEN JOBS */}
        {activeTab === 'browse' && (
          <div className="space-y-6">
            {/* Search & Filters */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search remote jobs by role, skill (React, Figma, SEO, Kotlin), or company..."
                  aria-label="Search remote jobs"
                  className="w-full rounded-lg border border-slate-200 bg-[#F8FAFC] pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-[#6A102E] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-[#F8FAFC] p-0.5 text-xs">
                  {(['All', 'Hourly', 'Project Contract'] as const).map((model) => (
                    <button
                      key={model}
                      type="button"
                      onClick={() => setPricingFilter(model)}
                      className={`rounded-md px-3 py-1.5 font-semibold transition-colors cursor-pointer ${
                        pricingFilter === model
                          ? 'bg-[#6A102E] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {model === 'All' ? 'All Types' : model === 'Hourly' ? 'Hourly ($/hr)' : 'Contract'}
                    </button>
                  ))}
                </div>

                <div className="inline-flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  <select
                    aria-label="Filter jobs by category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-slate-800"
                  >
                    <option value="All">All Categories</option>
                    {JOB_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {loading ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-xs text-slate-500">
                Loading live remote jobs marketplace...
              </div>
            ) : filteredJobs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
                <Briefcase className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-bold text-slate-800">No matching remote jobs found</div>
                <p className="text-xs text-slate-500">
                  Clear your search filters or post the first remote job in this category.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {filteredJobs.map((job) => {
                  const alreadyApplied = appliedJobIds.has(job.id);
                  const isOwnJob = signedIn && job.posterUid === currentUid && !isStaff;
                  const isOpen = job.status === 'Open';

                  return (
                    <article
                      key={job.id}
                      className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm hover:border-[#6A102E]/45 hover:shadow-md transition-all flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-[#240612] px-2 py-0.5 font-mono font-bold text-[#F2B94B]">
                              {job.jobCode}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 font-bold ${
                                job.pricingModel === 'Hourly'
                                  ? 'bg-[#6A102E]/10 text-[#6A102E]'
                                  : 'bg-indigo-50 text-indigo-800'
                              }`}
                            >
                              {job.pricingModel}
                            </span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                              {job.experienceLevel}
                            </span>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 font-bold ${
                              isOpen
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {job.status}
                          </span>
                        </div>

                        <div>
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6A102E]">
                            {job.category} · {job.companyName || job.posterName}
                          </div>
                          <h2 className="font-display text-lg font-extrabold text-slate-900 mt-1">
                            {job.title}
                          </h2>
                        </div>

                        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-3">
                          {job.description}
                        </p>

                        {job.skills?.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {job.skills.slice(0, 5).map((skill) => (
                              <span
                                key={skill}
                                className="rounded-md border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-slate-700"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="border-t border-slate-100 pt-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 font-mono font-extrabold text-[#6A102E]">
                            <DollarSign className="w-4 h-4 text-[#C89B3C]" />
                            <span>{formatJobBudgetLabel(job)}</span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {job.timeline} ·{' '}
                            <strong className="text-slate-700">{job.proposalCount || 0}</strong>{' '}
                            proposals
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {isOwnJob ? (
                            <button
                              type="button"
                              onClick={() => setActiveTab('applicants')}
                              className="w-full rounded-lg border border-[#6A102E] bg-white px-4 py-2 text-xs font-bold text-[#6A102E] hover:bg-[#6A102E]/5 cursor-pointer"
                            >
                              View Applicants on Your Job →
                            </button>
                          ) : alreadyApplied ? (
                            <button
                              type="button"
                              onClick={() => setActiveTab('my_proposals')}
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 cursor-pointer"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              Proposal Sent — Track Status
                            </button>
                          ) : !isOpen ? (
                            <div className="w-full rounded-lg bg-slate-100 px-4 py-2 text-center text-xs font-semibold text-slate-500">
                              Hiring In Progress
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenApply(job)}
                              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#6A102E] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#82153A] transition-colors cursor-pointer"
                            >
                              {!signedIn ? (
                                <>
                                  <Lock className="w-3.5 h-3.5 text-[#F2B94B]" />
                                  Sign In &amp; Pay $1 Fee to Apply
                                </>
                              ) : pass?.status === 'Pending Verification' ? (
                                <>
                                  <Clock className="w-3.5 h-3.5 text-[#F2B94B]" />
                                  $1 Fee Pending Verification (Apply Locked)
                                </>
                              ) : !unlimitedActive ? (
                                <>
                                  <Lock className="w-3.5 h-3.5 text-[#F2B94B]" />
                                  Pay $1 Fee to Unlock Apply
                                </>
                              ) : (
                                <>
                                  <Send className="w-3.5 h-3.5 text-[#F2B94B]" />
                                  Submit Proposal ({job.pricingModel})
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: INBOX & INTERVIEWS */}
        {activeTab === 'inbox' && signedIn && (
          <ProposalInbox
            proposals={proposals}
            jobs={jobs}
            settings={settings}
            currentUid={currentUid}
            currentName={currentName}
            currentEmail={currentEmail}
            viewerMode="portal"
            initialProposalId={inboxFocusProposalId}
            onProposalUpdated={(updated) => {
              setProposals((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
              if (updated.status === 'Hired' && updated.hiredOrderId) {
                setJobs((prev) =>
                  prev.map((j) =>
                    j.id === updated.jobId ? { ...j, status: 'In Progress', hiredOrderId: updated.hiredOrderId } : j,
                  ),
                );
              }
            }}
            onHiredWorkroom={(_orderId, orderCode) => {
              setFeedback({
                type: 'ok',
                text: `Workroom ${orderCode} is live! Opening your Client Portal Workroom...`,
              });
              onNavigate('/portal');
            }}
            onNavigate={onNavigate}
          />
        )}

        {/* TAB 2: MY SUBMITTED PROPOSALS */}
        {activeTab === 'my_proposals' && signedIn && (
          <div className="space-y-4">
            {mySentProposals.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
                <Send className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-bold text-slate-800">No proposals submitted yet</div>
                <p className="text-xs text-slate-500">
                  Browse open Hourly or Contract remote jobs and send unlimited proposals once your
                  $1 Crypto pass is active.
                </p>
              </div>
            ) : (
              mySentProposals.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-mono font-bold text-[#6A102E]">{p.proposalCode}</span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                        {p.jobCode}
                      </span>
                      <span className="rounded bg-[#6A102E]/10 px-2 py-0.5 font-bold text-[#6A102E]">
                        {p.pricingModel === 'Hourly'
                          ? `${formatUSD(p.proposedRateUsd)}/hr · ${p.estimatedHours} hrs`
                          : `${formatUSD(p.totalBidUsd)} Fixed Contract`}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-bold ${
                          p.status === 'Hired'
                            ? 'bg-emerald-100 text-emerald-800'
                            : p.status === 'Shortlisted'
                              ? 'bg-amber-100 text-amber-800'
                              : p.status === 'Rejected'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {p.status}
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900">{p.jobTitle}</h3>
                    <p className="text-xs text-slate-600 line-clamp-2">{p.coverLetter}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setInboxFocusProposalId(p.id);
                        setActiveTab('inbox');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#6A102E]/30 bg-[#6A102E]/5 px-3 py-2 text-xs font-bold text-[#6A102E] hover:bg-[#6A102E]/10 cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      {p.status === 'Interviewing' ? 'Open Live Interview Chat →' : 'View in Inbox'}
                    </button>
                    {p.status === 'Hired' && (
                      <button
                        type="button"
                        onClick={() => onNavigate('/portal')}
                        className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                      >
                        Open Workroom &amp; Tracker →
                      </button>
                    )}
                    {(p.status === 'Submitted' || p.status === 'Shortlisted' || p.status === 'Interviewing') && (
                      <button
                        type="button"
                        disabled={busyProposalId === p.id}
                        onClick={async () => {
                          setBusyProposalId(p.id);
                          try {
                            await updateJobProposalStatus(p.id, 'Withdrawn');
                            setProposals((prev) =>
                              prev.map((item) =>
                                item.id === p.id ? { ...item, status: 'Withdrawn' } : item,
                              ),
                            );
                          } finally {
                            setBusyProposalId(null);
                          }
                        }}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Withdraw
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 3: APPLICANTS ON MY POSTED JOBS */}
        {activeTab === 'applicants' && signedIn && (
          <div className="space-y-4">
            {applicantsOnMyJobs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
                <Users className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-bold text-slate-800">No applicants yet</div>
                <p className="text-xs text-slate-500">
                  Post a remote job using the button above. Proposals from $1-verified freelancers
                  appear here so you can shortlist or hire directly into a Workroom.
                </p>
              </div>
            ) : (
              applicantsOnMyJobs.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-mono font-bold text-[#6A102E]">{p.proposalCode}</span>
                        <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                          {p.jobCode} · {p.jobTitle}
                        </span>
                        <span className="rounded-full bg-[#F2B94B]/20 px-2.5 py-0.5 font-bold text-[#6A102E]">
                          {p.status}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-900 mt-1">
                        {p.freelancerName}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          ({p.freelancerEmail})
                        </span>
                      </h3>
                    </div>

                    <div className="text-right font-mono text-xs font-extrabold text-[#6A102E]">
                      {p.pricingModel === 'Hourly'
                        ? `${formatUSD(p.proposedRateUsd)}/hr × ${p.estimatedHours} hrs`
                        : `${formatUSD(p.totalBidUsd)} Contract · ${p.deliveryDays}d`}
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 bg-[#F8FAFC] rounded-xl border border-slate-200 p-3 leading-relaxed">
                    {p.coverLetter}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {p.portfolioUrl ? (
                      <a
                        href={p.portfolioUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#6A102E] hover:underline"
                      >
                        View Portfolio <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    ) : (
                      <span />
                    )}

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setInboxFocusProposalId(p.id);
                          setActiveTab('inbox');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#6A102E] bg-white px-3 py-1.5 text-xs font-bold text-[#6A102E] hover:bg-[#6A102E]/5 cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Open Interview Inbox
                      </button>
                      {p.status === 'Hired' ? (
                        <button
                          type="button"
                          onClick={() => onNavigate('/portal')}
                          className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          Open Live Workroom →
                        </button>
                      ) : (
                        <>
                          {p.status === 'Submitted' && (
                            <button
                              type="button"
                              disabled={busyProposalId === p.id}
                              onClick={async () => {
                                setBusyProposalId(p.id);
                                try {
                                  await updateJobProposalStatus(p.id, 'Shortlisted');
                                  setProposals((prev) =>
                                    prev.map((item) =>
                                      item.id === p.id ? { ...item, status: 'Shortlisted' } : item,
                                    ),
                                  );
                                } finally {
                                  setBusyProposalId(null);
                                }
                              }}
                              className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
                            >
                              Shortlist
                            </button>
                          )}
                          {(p.status === 'Submitted' || p.status === 'Shortlisted') && (
                            <button
                              type="button"
                              disabled={busyProposalId === p.id}
                              onClick={async () => {
                                setBusyProposalId(p.id);
                                try {
                                  const res = await startProposalInterview({
                                    proposal: p,
                                    actorUid: currentUid,
                                    actorName: currentName || 'Client',
                                    actorRole: 'client',
                                  });
                                  setProposals((prev) =>
                                    prev.map((item) =>
                                      item.id === p.id
                                        ? {
                                            ...item,
                                            status: 'Interviewing',
                                            interviewStartedAtMs: res.interviewStartedAtMs,
                                            lastMessageText: res.lastMessageText,
                                            lastMessageAtMs: res.lastMessageAtMs,
                                          }
                                        : item,
                                    ),
                                  );
                                  setInboxFocusProposalId(p.id);
                                  setActiveTab('inbox');
                                } finally {
                                  setBusyProposalId(null);
                                }
                              }}
                              className="rounded-lg bg-[#6A102E] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#82153A] cursor-pointer"
                            >
                              Invite to Interview
                            </button>
                          )}
                          {(!requireInterviewFirst || p.status === 'Interviewing') &&
                            (p.status === 'Submitted' || p.status === 'Shortlisted' || p.status === 'Interviewing') && (
                              <button
                                type="button"
                                disabled={busyProposalId === p.id}
                                onClick={() => void handleHireApplicant(p)}
                                className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                              >
                                {busyProposalId === p.id
                                  ? 'Opening Workroom...'
                                  : 'Hire & Open Workroom'}
                              </button>
                            )}
                          {(p.status === 'Submitted' || p.status === 'Shortlisted' || p.status === 'Interviewing') && (
                            <button
                              type="button"
                              disabled={busyProposalId === p.id}
                              onClick={async () => {
                                setBusyProposalId(p.id);
                                try {
                                  await updateJobProposalStatus(p.id, 'Rejected');
                                  setProposals((prev) =>
                                    prev.map((item) =>
                                      item.id === p.id ? { ...item, status: 'Rejected' } : item,
                                    ),
                                  );
                                } finally {
                                  setBusyProposalId(null);
                                }
                              }}
                              className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              Decline
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* MODAL 1: $1.00 ONE-TIME REGISTRATION PASS (CRYPTO ONLY) */}
      {showPassModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-[#240612] px-6 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#F2B94B]" />
                <div>
                  <h2 className="font-display text-base font-bold">
                    Activate $1 One-Time Unlimited Pass
                  </h2>
                  <p className="text-[11px] text-[#FDE68A]/85">
                    Pay ${REGISTRATION_FEE_USD}.00 USD once via Crypto · Unlimited Hourly &amp; Contract Applies
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPassModal(false)}
                className="text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close pass checkout modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitOneDollarPass} className="p-6 space-y-4 text-xs">
              <div className="rounded-xl border border-[#F2B94B]/60 bg-[#FFFBEB] p-3.5 space-y-2">
                <div className="flex items-center justify-between font-bold text-slate-900">
                  <span>One-Time Registration Fee (Crypto Only)</span>
                  <span className="font-mono text-base text-[#6A102E]">
                    {formatUSD(REGISTRATION_FEE_USD)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <span className="font-mono text-[11px] text-slate-800 break-all">
                    {walletAddress}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyWallet}
                    className="inline-flex items-center gap-1 rounded bg-[#6A102E] px-2.5 py-1 text-[10px] font-bold text-white shrink-0 cursor-pointer"
                  >
                    {copiedWallet ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedWallet ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="pass-network" className="block font-semibold text-slate-700 mb-1">
                  Crypto Network *
                </label>
                <select
                  id="pass-network"
                  value={passNetwork}
                  onChange={(e) => setPassNetwork(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                >
                  {availableNetworks.map((net) => (
                    <option key={net} value={net}>
                      {net}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pass-txid" className="block font-semibold text-slate-700 mb-1">
                  $1.00 Transfer Transaction Hash / TXID{' '}
                  <span className="text-slate-400 font-normal">(or upload screenshot below)</span>
                </label>
                <input
                  id="pass-txid"
                  value={passTxHash}
                  onChange={(e) => setPassTxHash(e.target.value)}
                  placeholder="Paste your Crypto TXID after sending $1.00 USD..."
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="pass-proof-file" className="block font-semibold text-slate-700 mb-1">
                  Upload Deposit Screenshot / Payment Proof Image
                </label>
                <label
                  htmlFor="pass-proof-file"
                  className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 hover:border-[#6A102E] hover:bg-white transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <ImageIcon className="w-4 h-4 text-[#6A102E] shrink-0" />
                    <span className="truncate">
                      {passProofName || 'Choose screenshot image (PNG, JPG, WEBP)...'}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#6A102E]/10 px-2.5 py-1 text-[11px] font-bold text-[#6A102E] shrink-0">
                    <Upload className="w-3.5 h-3.5" /> Upload
                  </span>
                  <input
                    id="pass-proof-file"
                    type="file"
                    accept="image/*"
                    onChange={handlePassProofUpload}
                    className="sr-only"
                  />
                </label>

                {passProofDataUrl && (
                  <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={passProofDataUrl}
                        alt="Deposit proof preview"
                        className="h-14 w-20 rounded-lg object-cover border border-emerald-300 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-emerald-900 truncate">
                          {passProofName || 'Deposit Proof Ready'}
                        </div>
                        <div className="text-[10px] text-emerald-700">
                          Screenshot attached for Admin verification
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPassProofName('');
                        setPassProofDataUrl('');
                      }}
                      className="rounded-md border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-50 shrink-0 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>

              {passProofError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
                >
                  {passProofError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowPassModal(false);
                    setPassProofError(null);
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPass}
                  className="rounded-lg bg-[#6A102E] px-5 py-2 font-bold text-white hover:bg-[#82153A] disabled:opacity-50 cursor-pointer"
                >
                  {submittingPass ? 'Submitting Proof...' : 'Submit $1 Deposit Proof'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: POST A REMOTE JOB */}
      {showPostJobModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl">
            <div className="bg-[#240612] px-6 py-4 text-white flex items-center justify-between sticky top-0">
              <div>
                <h2 className="font-display text-base font-bold">Post a Remote Job</h2>
                <p className="text-[11px] text-[#FDE68A]/85">
                  Choose Hourly ($/hr) or Fixed Project Contract · Hire verified global talent
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPostJobModal(false)}
                className="text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close post job modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitNewJob} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="job-title" className="block font-semibold text-slate-700 mb-1">
                    Job Title *
                  </label>
                  <input
                    id="job-title"
                    required
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="e.g., Full-Stack React & Firebase Developer"
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="job-company" className="block font-semibold text-slate-700 mb-1">
                    Company / Brand (Optional)
                  </label>
                  <input
                    id="job-company"
                    value={jobCompany}
                    onChange={(e) => setJobCompany(e.target.value)}
                    placeholder="Your Company Ltd."
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="job-cat" className="block font-semibold text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    id="job-cat"
                    value={jobCategory}
                    onChange={(e) => setJobCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  >
                    {JOB_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="job-model" className="block font-semibold text-slate-700 mb-1">
                    Engagement Model *
                  </label>
                  <select
                    id="job-model"
                    value={jobModel}
                    onChange={(e) => setJobModel(e.target.value as OrderPricingModel)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-semibold"
                  >
                    <option value="Hourly">Hourly ($/hr + Auto-Screenshots)</option>
                    <option value="Project Contract">Project Contract (Fixed USD)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="job-exp" className="block font-semibold text-slate-700 mb-1">
                    Experience Level
                  </label>
                  <select
                    id="job-exp"
                    value={jobExp}
                    onChange={(e) => setJobExp(e.target.value as JobExperienceLevel)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  >
                    <option value="Entry">Entry</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Expert">Expert</option>
                  </select>
                </div>
              </div>

              {jobModel === 'Hourly' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="job-hr" className="block font-semibold text-slate-700 mb-1">
                      Target Hourly Rate (USD) *
                    </label>
                    <input
                      id="job-hr"
                      type="number"
                      min="1"
                      step="0.5"
                      value={jobHourlyRate}
                      onChange={(e) => setJobHourlyRate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="job-hrs" className="block font-semibold text-slate-700 mb-1">
                      Estimated Hours *
                    </label>
                    <input
                      id="job-hrs"
                      type="number"
                      min="1"
                      max="2000"
                      value={jobEstHours}
                      onChange={(e) => setJobEstHours(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="job-time" className="block font-semibold text-slate-700 mb-1">
                      Schedule / Timeline
                    </label>
                    <input
                      id="job-time"
                      value={jobTimeline}
                      onChange={(e) => setJobTimeline(e.target.value)}
                      placeholder="30 hrs / month · Remote"
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="job-budget" className="block font-semibold text-slate-700 mb-1">
                      Fixed Contract Budget (USD) *
                    </label>
                    <input
                      id="job-budget"
                      type="number"
                      min="10"
                      step="1"
                      value={jobFixedBudget}
                      onChange={(e) => setJobFixedBudget(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label htmlFor="job-time2" className="block font-semibold text-slate-700 mb-1">
                      Target Delivery Timeline
                    </label>
                    <input
                      id="job-time2"
                      value={jobTimeline}
                      onChange={(e) => setJobTimeline(e.target.value)}
                      placeholder="10 Days Delivery"
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="job-skills" className="block font-semibold text-slate-700 mb-1">
                  Required Skills (Comma-Separated)
                </label>
                <input
                  id="job-skills"
                  value={jobSkillsText}
                  onChange={(e) => setJobSkillsText(e.target.value)}
                  placeholder="React, TypeScript, Tailwind CSS, Firebase"
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="job-desc" className="block font-semibold text-slate-700 mb-1">
                  Scope &amp; Deliverables *
                </label>
                <textarea
                  id="job-desc"
                  required
                  rows={4}
                  value={jobDesc}
                  onChange={(e) => setJobDesc(e.target.value)}
                  placeholder="Describe project deliverables, daily/weekly remote expectations, and tech stack..."
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPostJobModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={postingJob}
                  className="rounded-lg bg-[#6A102E] px-5 py-2 font-bold text-white hover:bg-[#82153A] disabled:opacity-50 cursor-pointer"
                >
                  {postingJob ? 'Publishing Job...' : 'Publish Remote Job'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: SUBMIT PROPOSAL */}
      {applyTargetJob && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl">
            <div className="bg-[#240612] px-6 py-4 text-white flex items-center justify-between sticky top-0">
              <div>
                <div className="text-[11px] font-mono text-[#F2B94B]">{applyTargetJob.jobCode}</div>
                <h2 className="font-display text-base font-bold line-clamp-1">
                  Submit Proposal: {applyTargetJob.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setApplyTargetJob(null)}
                className="text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close proposal modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitProposal} className="p-6 space-y-4 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-emerald-800 font-semibold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Unlimited $1 Pass Active — $0 proposal fee on this application.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="prop-model" className="block font-semibold text-slate-700 mb-1">
                    Work Basis
                  </label>
                  <select
                    id="prop-model"
                    value={propModel}
                    onChange={(e) => setPropModel(e.target.value as OrderPricingModel)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900 font-semibold"
                  >
                    <option value="Hourly">Hourly ($/hr)</option>
                    <option value="Project Contract">Project Contract</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="prop-rate" className="block font-semibold text-slate-700 mb-1">
                    {propModel === 'Hourly' ? 'Your Hourly Rate ($/hr) *' : 'Fixed Bid Amount ($) *'}
                  </label>
                  <input
                    id="prop-rate"
                    type="number"
                    min="1"
                    step="0.5"
                    required
                    value={propRate}
                    onChange={(e) => setPropRate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold text-slate-900"
                  />
                </div>
                {propModel === 'Hourly' ? (
                  <div>
                    <label htmlFor="prop-hrs" className="block font-semibold text-slate-700 mb-1">
                      Estimated Hours *
                    </label>
                    <input
                      id="prop-hrs"
                      type="number"
                      min="1"
                      max="2000"
                      required
                      value={propHours}
                      onChange={(e) => setPropHours(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold text-slate-900"
                    />
                  </div>
                ) : (
                  <div>
                    <label htmlFor="prop-days" className="block font-semibold text-slate-700 mb-1">
                      Delivery (Days) *
                    </label>
                    <input
                      id="prop-days"
                      type="number"
                      min="1"
                      max="365"
                      required
                      value={propDeliveryDays}
                      onChange={(e) => setPropDeliveryDays(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold text-slate-900"
                    />
                  </div>
                )}
              </div>

              {propModel === 'Hourly' && (
                <div>
                  <label htmlFor="prop-days2" className="block font-semibold text-slate-700 mb-1">
                    Estimated Duration (Days)
                  </label>
                  <input
                    id="prop-days2"
                    type="number"
                    min="1"
                    max="365"
                    value={propDeliveryDays}
                    onChange={(e) => setPropDeliveryDays(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-slate-900"
                  />
                </div>
              )}

              <div>
                <label htmlFor="prop-cover" className="block font-semibold text-slate-700 mb-1">
                  Cover Letter &amp; Execution Plan *
                </label>
                <textarea
                  id="prop-cover"
                  required
                  rows={4}
                  value={propCover}
                  onChange={(e) => setPropCover(e.target.value)}
                  placeholder="Share relevant experience, how you will deliver this remote job, and weekly availability..."
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="prop-portfolio" className="block font-semibold text-slate-700 mb-1">
                  Portfolio / GitHub Link (Optional)
                </label>
                <input
                  id="prop-portfolio"
                  type="url"
                  value={propPortfolio}
                  onChange={(e) => setPropPortfolio(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 flex items-center justify-between">
                <span className="font-semibold text-slate-700">Estimated Total Engagement</span>
                <span className="font-mono text-base font-extrabold text-[#6A102E]">
                  {formatUSD(proposalPreviewTotal)}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setApplyTargetJob(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingProp}
                  className="rounded-lg bg-[#6A102E] px-5 py-2 font-bold text-white hover:bg-[#82153A] disabled:opacity-50 cursor-pointer"
                >
                  {submittingProp ? 'Sending Proposal...' : 'Send Proposal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
