import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Clock,
  DollarSign,
  Inbox,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  createRemoteJob,
  deleteRemoteJob,
  reviewFreelancerPass,
  syncMissingDefaultRemoteJobs,
  updateMarketplaceJobSettings,
  updateRemoteJob,
  type ActorInfo,
  type ErpDataset,
} from '../../services/erpService';
import type {
  FreelancerPass,
  JobExperienceLevel,
  JobStatus,
  OrderPricingModel,
  RemoteJob,
} from '../../types/nexora';
import { formatUSD } from '../../utils/accounting';
import { formatJobBudgetLabel, JOB_CATEGORIES } from '../../utils/jobs';
import { ProposalInbox } from '../ProposalInbox';

interface JobsViewProps {
  dataset: ErpDataset;
  actor: ActorInfo;
  onRefresh: () => Promise<void>;
  onOpenWorkroom: (orderId: string) => void;
}

export const JobsView: React.FC<JobsViewProps> = ({
  dataset,
  actor,
  onRefresh,
  onOpenWorkroom,
}) => {
  const [subTab, setSubTab] = useState<'jobs' | 'proposals' | 'passes' | 'controls'>('jobs');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Proposal filter
  const [selectedJobFilterId, setSelectedJobFilterId] = useState<string>('All');
  const [focusedProposalId, setFocusedProposalId] = useState<string>('');

  // Marketplace Controls state
  const [ctrlRequireInterview, setCtrlRequireInterview] = useState<boolean>(
    dataset.settings.requireInterviewBeforeHire !== false,
  );
  const [ctrlWallet, setCtrlWallet] = useState<string>(
    dataset.settings.cryptoWalletAddress || '',
  );
  const [ctrlNetworksText, setCtrlNetworksText] = useState<string>(
    (dataset.settings.cryptoNetworks || ['USDT (TRC20)', 'USDT (ERC20)', 'BTC', 'ETH', 'USDC']).join(', '),
  );
  const [savingControls, setSavingControls] = useState(false);

  // Pass reject modal state
  const [rejectPassTarget, setRejectPassTarget] = useState<FreelancerPass | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  // Create / Edit Job modal
  const [showJobForm, setShowJobForm] = useState(false);
  const [editingJob, setEditingJob] = useState<RemoteJob | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(JOB_CATEGORIES[0]);
  const [companyName, setCompanyName] = useState('');
  const [pricingModel, setPricingModel] = useState<OrderPricingModel>('Hourly');
  const [hourlyRate, setHourlyRate] = useState('15');
  const [estimatedHours, setEstimatedHours] = useState('30');
  const [budgetUsd, setBudgetUsd] = useState('250');
  const [timeline, setTimeline] = useState('30 hrs / month · Remote');
  const [experienceLevel, setExperienceLevel] = useState<JobExperienceLevel>('Intermediate');
  const [skillsText, setSkillsText] = useState('React, TypeScript, Tailwind CSS');
  const [description, setDescription] = useState('');
  const [featured, setFeatured] = useState(false);
  const [published, setPublished] = useState(true);
  const [savingJob, setSavingJob] = useState(false);

  const pendingPassCount = useMemo(
    () => dataset.freelancerPasses.filter((p) => p.status === 'Pending Verification').length,
    [dataset.freelancerPasses],
  );

  const interviewingCount = useMemo(
    () => dataset.jobProposals.filter((p) => p.status === 'Interviewing').length,
    [dataset.jobProposals],
  );

  const filteredProposals = useMemo(() => {
    return dataset.jobProposals.filter((p) => {
      if (selectedJobFilterId !== 'All' && p.jobId !== selectedJobFilterId) return false;
      return true;
    });
  }, [dataset.jobProposals, selectedJobFilterId]);

  const openCreateJob = () => {
    setEditingJob(null);
    setTitle('');
    setCategory(JOB_CATEGORIES[0]);
    setCompanyName(dataset.settings.companyName || 'NEXORA');
    setPricingModel('Hourly');
    setHourlyRate('15');
    setEstimatedHours('30');
    setBudgetUsd('250');
    setTimeline('30 hrs / month · Remote');
    setExperienceLevel('Intermediate');
    setSkillsText('React, TypeScript, Figma');
    setDescription('');
    setFeatured(false);
    setPublished(true);
    setShowJobForm(true);
  };

  const openEditJob = (job: RemoteJob) => {
    setEditingJob(job);
    setTitle(job.title);
    setCategory(job.category);
    setCompanyName(job.companyName || '');
    setPricingModel(job.pricingModel);
    setHourlyRate(String(job.hourlyRate || 15));
    setEstimatedHours(String(job.estimatedHours || 20));
    setBudgetUsd(String(job.budgetUsd || 200));
    setTimeline(job.timeline || '');
    setExperienceLevel(job.experienceLevel);
    setSkillsText((job.skills || []).join(', '));
    setDescription(job.description);
    setFeatured(Boolean(job.featured));
    setPublished(job.published !== false);
    setShowJobForm(true);
  };

  const handleSaveJob = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!title.trim() || !description.trim()) {
      setNotice({ type: 'err', text: 'Title and description are required.' });
      return;
    }
    setSavingJob(true);
    try {
      const hr = Number(hourlyRate) || 15;
      const hrs = Math.max(1, Math.round(Number(estimatedHours) || 20));
      const budget = pricingModel === 'Hourly' ? hr * hrs : Number(budgetUsd) || 150;
      const skills = skillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      if (editingJob) {
        await updateRemoteJob(actor, editingJob.id, {
          title: title.trim(),
          category,
          pricingModel,
          hourlyRate: hr,
          estimatedHours: hrs,
          budgetUsd: budget,
          timeline: timeline.trim(),
          experienceLevel,
          skills,
          description: description.trim(),
          featured,
          published,
        });
        setNotice({ type: 'ok', text: `Updated remote job ${editingJob.jobCode}.` });
      } else {
        const created = await createRemoteJob({
          posterUid: actor.uid,
          posterName: actor.displayName || 'NEXORA Desk',
          companyName,
          title,
          category,
          pricingModel,
          budgetUsd: budget,
          hourlyRate: hr,
          estimatedHours: hrs,
          timeline,
          experienceLevel,
          skills,
          description,
          featured,
          published,
          isStaffActor: true,
        });
        setNotice({ type: 'ok', text: `Published remote job ${created.jobCode}.` });
      }
      setShowJobForm(false);
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save remote job.',
      });
    } finally {
      setSavingJob(false);
    }
  };

  const handleSeedDefaults = async () => {
    setBusyId('seed');
    setNotice(null);
    try {
      const added = await syncMissingDefaultRemoteJobs(actor, dataset.jobs);
      setNotice({
        type: 'ok',
        text:
          added > 0
            ? `Synced ${added} default remote jobs to Firestore.`
            : 'All default remote jobs are already synced.',
      });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to sync default jobs.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleApprovePass = async (pass: FreelancerPass) => {
    setBusyId(pass.id);
    setNotice(null);
    try {
      await reviewFreelancerPass(actor, pass, 'Active', '');
      setNotice({
        type: 'ok',
        text: `Approved $1 Unlimited Pass for ${pass.displayName} (${pass.email}).`,
      });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not approve pass.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRejectPass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectPassTarget) return;
    setBusyId(rejectPassTarget.id);
    setNotice(null);
    try {
      await reviewFreelancerPass(actor, rejectPassTarget, 'Rejected', rejectNote);
      setRejectPassTarget(null);
      setRejectNote('');
      setNotice({ type: 'ok', text: 'Marked registration pass as Rejected.' });
      await onRefresh();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not reject pass.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveControls = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!ctrlWallet.trim()) {
      setNotice({ type: 'err', text: 'Crypto receiving wallet address cannot be empty.' });
      return;
    }
    setSavingControls(true);
    try {
      await updateMarketplaceJobSettings(actor, {
        requireInterviewBeforeHire: ctrlRequireInterview,
        cryptoWalletAddress: ctrlWallet.trim(),
        cryptoNetworks: ctrlNetworksText
          .split(',')
          .map((n) => n.trim())
          .filter(Boolean),
      });
      await onRefresh();
      setNotice({
        type: 'ok',
        text: 'Marketplace rules, $1 Crypto pass wallet, and Interview-Before-Hire setting saved live.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save marketplace controls.',
      });
    } finally {
      setSavingControls(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Remote Jobs, Proposals &amp; $1 Registration Passes
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Post Hourly or Project Contract remote jobs, verify $1.00 Crypto registration TXIDs, and
            hire applicants directly into live screenshot-tracked Workrooms.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busyId === 'seed'}
            onClick={() => void handleSeedDefaults()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyId === 'seed' ? 'animate-spin' : ''}`} />
            Seed Default Jobs
          </button>
          <button
            type="button"
            onClick={openCreateJob}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6A102E] px-4 py-2 text-xs font-bold text-white hover:bg-[#82153A] cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#F2B94B]" />
            Post Remote Job
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">Remote Jobs</div>
          <div className="font-mono text-2xl font-extrabold text-slate-900 mt-1">
            {dataset.jobs.length}
          </div>
          <div className="text-[11px] text-emerald-700 mt-0.5">
            {dataset.jobs.filter((j) => j.status === 'Open').length} Open for proposals
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">Submitted Proposals</div>
          <div className="font-mono text-2xl font-extrabold text-[#6A102E] mt-1">
            {dataset.jobProposals.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {dataset.jobProposals.filter((p) => p.status === 'Hired').length} Hired into Workrooms
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">$1 Passes Pending</div>
          <div className="font-mono text-2xl font-extrabold text-amber-700 mt-1">
            {pendingPassCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Awaiting TXID verification</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">Active $1 Passes</div>
          <div className="font-mono text-2xl font-extrabold text-emerald-700 mt-1">
            {dataset.freelancerPasses.filter((p) => p.status === 'Active').length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {formatUSD(dataset.freelancerPasses.filter((p) => p.status === 'Active').length)} verified
            fees
          </div>
        </div>
      </div>

      {notice && (
        <div
          role={notice.type === 'err' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-center justify-between ${
            notice.type === 'err'
              ? 'border-rose-300 bg-rose-50 text-rose-800'
              : 'border-emerald-300 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setSubTab('jobs')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
            subTab === 'jobs'
              ? 'bg-[#6A102E] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5 text-[#F2B94B]" />
          Posted Jobs ({dataset.jobs.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('proposals')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
            subTab === 'proposals'
              ? 'bg-[#6A102E] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Inbox className="w-3.5 h-3.5 text-[#F2B94B]" />
          Proposals &amp; Interview Inbox ({dataset.jobProposals.length})
          {interviewingCount > 0 && (
            <span className="rounded-full bg-indigo-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
              {interviewingCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('passes')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
            subTab === 'passes'
              ? 'bg-[#6A102E] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Wallet className="w-3.5 h-3.5 text-[#F2B94B]" />
          $1 Crypto Passes ({dataset.freelancerPasses.length})
          {pendingPassCount > 0 && (
            <span className="rounded-full bg-[#F2B94B] px-1.5 py-0.5 text-[10px] font-extrabold text-[#1A050D]">
              {pendingPassCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('controls')}
          className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold cursor-pointer ${
            subTab === 'controls'
              ? 'bg-[#6A102E] text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Settings2 className="w-3.5 h-3.5 text-[#F2B94B]" />
          Marketplace Controls
        </button>
      </div>

      {/* SUB-TAB 1: POSTED JOBS */}
      {subTab === 'jobs' && (
        <div className="space-y-4">
          {dataset.jobs.map((job) => (
            <div
              key={job.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded bg-[#240612] px-2 py-0.5 font-mono font-bold text-[#F2B94B]">
                    {job.jobCode}
                  </span>
                  <span className="rounded bg-[#6A102E]/10 px-2 py-0.5 font-bold text-[#6A102E]">
                    {job.pricingModel}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                    {job.category}
                  </span>
                  {job.featured && (
                    <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 font-bold text-amber-800">
                      <Sparkles className="w-3 h-3" /> Featured
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2 py-0.5 font-bold ${
                      job.status === 'Open'
                        ? 'bg-emerald-100 text-emerald-800'
                        : job.status === 'In Progress'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {job.status}
                  </span>
                </div>
                <h3 className="font-display text-base font-bold text-slate-900">{job.title}</h3>
                <div className="text-xs text-slate-600 flex flex-wrap gap-3">
                  <span className="font-mono font-bold text-[#6A102E]">
                    <DollarSign className="w-3.5 h-3.5 inline -mt-0.5" />
                    {formatJobBudgetLabel(job)}
                  </span>
                  <span>Posted by: {job.companyName || job.posterName}</span>
                  <span>
                    Proposals: <strong>{job.proposalCount || 0}</strong>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedJobFilterId(job.id);
                    const firstForJob = dataset.jobProposals.find((p) => p.jobId === job.id);
                    setFocusedProposalId(firstForJob?.id || '');
                    setSubTab('proposals');
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Open Proposals &amp; Inbox
                </button>
                <button
                  type="button"
                  onClick={() => openEditJob(job)}
                  className="rounded-lg border border-[#6A102E] bg-white px-3 py-1.5 text-xs font-bold text-[#6A102E] hover:bg-[#6A102E]/5 cursor-pointer"
                >
                  Edit
                </button>
                <select
                  aria-label={`Change status for ${job.jobCode}`}
                  value={job.status}
                  onChange={async (e) => {
                    const nextStatus = e.target.value as JobStatus;
                    setBusyId(job.id);
                    try {
                      await updateRemoteJob(actor, job.id, { status: nextStatus });
                      await onRefresh();
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                >
                  <option value="Open">Open</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Closed">Closed</option>
                </select>
                {job.hiredOrderId && (
                  <button
                    type="button"
                    onClick={() => onOpenWorkroom(job.hiredOrderId!)}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    Open Workroom
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === job.id}
                  onClick={async () => {
                    setBusyId(job.id);
                    try {
                      await deleteRemoteJob(actor, job.id, job.title);
                      await onRefresh();
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  aria-label={`Delete ${job.title}`}
                  className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUB-TAB 2: PROPOSALS & INTERVIEW INBOX */}
      {subTab === 'proposals' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="admin-job-filter" className="font-bold text-slate-700">
                Filter by Job:
              </label>
              <select
                id="admin-job-filter"
                aria-label="Filter proposals by job"
                value={selectedJobFilterId}
                onChange={(e) => {
                  setSelectedJobFilterId(e.target.value);
                  setFocusedProposalId('');
                }}
                className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-semibold text-slate-800"
              >
                <option value="All">All Remote Jobs ({dataset.jobProposals.length})</option>
                {dataset.jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.jobCode} — {j.title}
                  </option>
                ))}
              </select>
            </div>
            <span className="text-[11px] text-slate-500">
              Admin can inspect every Customer/Freelancer proposal, participate in Interview chats, or Hire directly into Workrooms.
            </span>
          </div>

          <ProposalInbox
            proposals={filteredProposals}
            jobs={dataset.jobs}
            settings={dataset.settings}
            currentUid={actor.uid}
            currentName={actor.displayName || 'NEXORA Admin'}
            currentEmail={actor.email}
            viewerMode="admin"
            initialProposalId={focusedProposalId}
            onProposalUpdated={() => {
              void onRefresh();
            }}
            onHiredWorkroom={(orderId, orderCode) => {
              setNotice({
                type: 'ok',
                text: `Hired & created Workroom ${orderCode}.`,
              });
              void onRefresh().then(() => onOpenWorkroom(orderId));
            }}
          />
        </div>
      )}

      {/* SUB-TAB 3: $1 CRYPTO PASSES */}
      {subTab === 'passes' && (
        <div className="space-y-4">
          {dataset.freelancerPasses.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
              No $1.00 Crypto registration pass submissions yet.
            </div>
          ) : (
            dataset.freelancerPasses.map((pass) => (
              <div
                key={pass.id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold text-slate-900">
                      {pass.displayName}
                    </span>
                    <span className="text-slate-500">({pass.email})</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        pass.status === 'Active'
                          ? 'bg-emerald-100 text-emerald-800'
                          : pass.status === 'Pending Verification'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {pass.status === 'Active' ? (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      ) : pass.status === 'Pending Verification' ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" />
                      )}
                      {pass.status}
                    </span>
                  </div>

                  <div className="text-slate-700">
                    Fee: <strong className="font-mono text-[#6A102E]">$1.00 USD (Crypto)</strong> ·
                    Network: <strong>{pass.cryptoNetwork}</strong>
                  </div>
                  <div className="font-mono text-[11px] text-slate-600 break-all">
                    TXID:{' '}
                    <span className="font-bold text-slate-900">
                      {pass.txHash || 'Submitted via Deposit Screenshot'}
                    </span>
                  </div>
                  {pass.proofImageDataUrl && (
                    <div className="mt-2 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5 max-w-md">
                      <img
                        src={pass.proofImageDataUrl}
                        alt={`Deposit proof from ${pass.displayName}`}
                        className="h-16 w-24 rounded-lg object-cover border border-slate-300 bg-white shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-[11px] font-bold text-slate-800 truncate">
                          {pass.proofImageName || 'Deposit Screenshot'}
                        </div>
                        <a
                          href={pass.proofImageDataUrl}
                          download={pass.proofImageName || `deposit-proof-${pass.uid}.png`}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#6A102E] hover:underline"
                        >
                          Download Screenshot
                        </a>
                      </div>
                    </div>
                  )}
                  {pass.adminNote && (
                    <div className="text-[11px] text-rose-700">Admin Note: {pass.adminNote}</div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  {pass.status !== 'Active' && (
                    <button
                      type="button"
                      disabled={busyId === pass.id}
                      onClick={() => void handleApprovePass(pass)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve Unlimited Pass
                    </button>
                  )}
                  {pass.status !== 'Rejected' && (
                    <button
                      type="button"
                      disabled={busyId === pass.id}
                      onClick={() => {
                        setRejectPassTarget(pass);
                        setRejectNote('');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      {pass.status === 'Active' ? 'Revoke Pass' : 'Reject TXID'}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* SUB-TAB 4: MARKETPLACE CONTROLS */}
      {subTab === 'controls' && (
        <form
          onSubmit={handleSaveControls}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5 max-w-3xl text-xs"
        >
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Admin Marketplace &amp; Hiring Controls
            </h2>
            <p className="text-slate-600">
              Govern how the $1 Registration Fee gate, Customer Interview workflow, and Crypto receiving wallets operate across /jobs and Client Portals.
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-emerald-950">
                Strict $1.00 USD Crypto Registration Fee Gate Active
              </div>
              <p className="text-emerald-800 mt-0.5 leading-relaxed">
                Enforced in both UI and Firestore Security Rules: no freelancer (including staff test accounts) can submit a proposal until their $1.00 Crypto TXID is verified and marked Active under &ldquo;$1 Crypto Passes&rdquo;.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={ctrlRequireInterview}
                onChange={(e) => setCtrlRequireInterview(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#6A102E]"
              />
              <div>
                <div className="font-bold text-slate-900 text-sm">
                  Require Customer Interview Before Hiring (Upwork Flow)
                </div>
                <p className="text-slate-600 mt-0.5 leading-relaxed">
                  When enabled, Customers must first review the proposal in their Inbox and click &ldquo;Invite to Interview &amp; Open Chat&rdquo; before the &ldquo;Hire &amp; Open Workroom&rdquo; button unlocks. Admin can still override from ERP anytime.
                </p>
              </div>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4">
            <div>
              <label htmlFor="ctrl-wallet" className="block font-bold text-slate-700 mb-1">
                $1 Pass &amp; Order Crypto Receiving Wallet Address *
              </label>
              <input
                id="ctrl-wallet"
                required
                value={ctrlWallet}
                onChange={(e) => setCtrlWallet(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-slate-900"
              />
            </div>
            <div>
              <label htmlFor="ctrl-networks" className="block font-bold text-slate-700 mb-1">
                Accepted Crypto Networks (Comma-Separated)
              </label>
              <input
                id="ctrl-networks"
                value={ctrlNetworksText}
                onChange={(e) => setCtrlNetworksText(e.target.value)}
                placeholder="USDT (TRC20), USDT (ERC20), BTC, ETH, USDC"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingControls}
              className="rounded-lg bg-[#6A102E] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#82153A] disabled:opacity-60 cursor-pointer"
            >
              {savingControls ? 'Saving Controls...' : 'Save Marketplace Controls'}
            </button>
          </div>
        </form>
      )}

      {/* CREATE / EDIT JOB MODAL */}
      {showJobForm && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-2xl">
            <div className="bg-[#240612] px-6 py-4 text-white flex items-center justify-between sticky top-0">
              <h2 className="font-display text-base font-bold">
                {editingJob ? `Edit Job ${editingJob.jobCode}` : 'Post New Remote Job'}
              </h2>
              <button
                type="button"
                onClick={() => setShowJobForm(false)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveJob} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Job Title *</label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Client / Brand</label>
                  <input
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2"
                  >
                    {JOB_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Model</label>
                  <select
                    value={pricingModel}
                    onChange={(e) => setPricingModel(e.target.value as OrderPricingModel)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-semibold"
                  >
                    <option value="Hourly">Hourly ($/hr)</option>
                    <option value="Project Contract">Project Contract</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Experience</label>
                  <select
                    value={experienceLevel}
                    onChange={(e) => setExperienceLevel(e.target.value as JobExperienceLevel)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2"
                  >
                    <option value="Entry">Entry</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Expert">Expert</option>
                  </select>
                </div>
              </div>

              {pricingModel === 'Hourly' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Hourly ($/hr)</label>
                    <input
                      type="number"
                      min="1"
                      step="0.5"
                      value={hourlyRate}
                      onChange={(e) => setHourlyRate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Est. Hours</label>
                    <input
                      type="number"
                      min="1"
                      value={estimatedHours}
                      onChange={(e) => setEstimatedHours(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Timeline</label>
                    <input
                      value={timeline}
                      onChange={(e) => setTimeline(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Contract Budget (USD)
                    </label>
                    <input
                      type="number"
                      min="10"
                      value={budgetUsd}
                      onChange={(e) => setBudgetUsd(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Timeline</label>
                    <input
                      value={timeline}
                      onChange={(e) => setTimeline(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Skills (comma-separated)
                </label>
                <input
                  value={skillsText}
                  onChange={(e) => setSkillsText(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Description *</label>
                <textarea
                  required
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2"
                />
              </div>

              <div className="flex flex-wrap gap-5">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={featured}
                    onChange={(e) => setFeatured(e.target.checked)}
                    className="accent-[#6A102E]"
                  />
                  Featured on top of /jobs board
                </label>
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={published}
                    onChange={(e) => setPublished(e.target.checked)}
                    className="accent-[#6A102E]"
                  />
                  Published publicly
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowJobForm(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingJob}
                  className="rounded-lg bg-[#6A102E] px-5 py-2 font-bold text-white hover:bg-[#82153A] cursor-pointer"
                >
                  {savingJob ? 'Saving...' : editingJob ? 'Save Changes' : 'Publish Remote Job'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REJECT $1 PASS MODAL */}
      {rejectPassTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmRejectPass}
            className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4 shadow-2xl text-xs"
          >
            <h3 className="font-display text-base font-bold text-slate-900">
              Reject $1 Crypto TXID ({rejectPassTarget.displayName})
            </h3>
            <p className="text-slate-600">
              Add a short reason so the user can correct and resubmit their $1.00 Crypto TXID.
            </p>
            <input
              required
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="e.g., TXID not found on TRC20 explorer"
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectPassTarget(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === rejectPassTarget.id}
                className="rounded-lg bg-rose-600 px-4 py-1.5 font-bold text-white cursor-pointer"
              >
                Confirm Reject
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
