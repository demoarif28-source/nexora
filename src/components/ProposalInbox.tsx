import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clock,
  ExternalLink,
  Inbox,
  Lock,
  MessageSquare,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  hireProposalAndCreateWorkroom,
  sendProposalMessage,
  startProposalInterview,
  subscribeToProposalMessages,
  updateJobProposalStatus,
} from '../services/erpService';
import type {
  JobProposal,
  ProposalMessage,
  ProposalStatus,
  RemoteJob,
  SiteSettings,
} from '../types/nexora';
import { formatUSD } from '../utils/accounting';
import { getProposalWorkflowActions } from '../utils/jobs';

interface ProposalInboxProps {
  proposals: JobProposal[];
  jobs: RemoteJob[];
  settings: SiteSettings;
  currentUid: string;
  currentName: string;
  currentEmail: string;
  viewerMode: 'portal' | 'admin';
  initialProposalId?: string;
  onProposalUpdated: (updated: JobProposal) => void;
  onHiredWorkroom: (orderId: string, orderCode: string) => void;
  onNavigate?: (path: string) => void;
}

function getStatusBadgeClasses(status: ProposalStatus): string {
  switch (status) {
    case 'Interviewing':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    case 'Hired':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Shortlisted':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Rejected':
    case 'Withdrawn':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export const ProposalInbox: React.FC<ProposalInboxProps> = ({
  proposals,
  jobs,
  settings,
  currentUid,
  currentName,
  currentEmail,
  viewerMode,
  initialProposalId,
  onProposalUpdated,
  onHiredWorkroom,
  onNavigate,
}) => {
  const [selectedId, setSelectedId] = useState<string>(initialProposalId || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [portalFilter, setPortalFilter] = useState<'all' | 'hiring' | 'applied' | 'interviewing'>('all');
  const [adminFilter, setAdminFilter] = useState<'All' | ProposalStatus>('All');

  const [messages, setMessages] = useState<ProposalMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [msgError, setMsgError] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');
  const [inviteNote, setInviteNote] = useState('');
  const [showInviteBox, setShowInviteBox] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const jobMap = useMemo(() => new Map(jobs.map((j) => [j.id, j])), [jobs]);

  const filteredProposals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return proposals
      .filter((p) => {
        if (viewerMode === 'admin') {
          if (adminFilter !== 'All' && p.status !== adminFilter) return false;
        } else {
          if (portalFilter === 'hiring' && p.jobOwnerUid !== currentUid) return false;
          if (portalFilter === 'applied' && p.freelancerUid !== currentUid) return false;
          if (portalFilter === 'interviewing' && p.status !== 'Interviewing') return false;
        }
        if (!q) return true;
        return (
          p.jobTitle.toLowerCase().includes(q) ||
          p.jobCode.toLowerCase().includes(q) ||
          p.proposalCode.toLowerCase().includes(q) ||
          p.freelancerName.toLowerCase().includes(q) ||
          p.freelancerEmail.toLowerCase().includes(q) ||
          (p.lastMessageText || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const timeA = Number(a.lastMessageAtMs || a.createdAtMs || 0);
        const timeB = Number(b.lastMessageAtMs || b.createdAtMs || 0);
        return timeB - timeA;
      });
  }, [proposals, viewerMode, adminFilter, portalFilter, currentUid, searchQuery]);

  useEffect(() => {
    if (initialProposalId && proposals.some((p) => p.id === initialProposalId)) {
      setSelectedId(initialProposalId);
    }
  }, [initialProposalId, proposals]);

  useEffect(() => {
    if (filteredProposals.length === 0) {
      setSelectedId('');
      return;
    }
    if (!selectedId || !filteredProposals.some((p) => p.id === selectedId)) {
      setSelectedId(filteredProposals[0].id);
    }
  }, [filteredProposals, selectedId]);

  const activeProposal = useMemo(
    () => filteredProposals.find((p) => p.id === selectedId) || proposals.find((p) => p.id === selectedId) || null,
    [filteredProposals, proposals, selectedId],
  );

  useEffect(() => {
    if (!activeProposal) {
      setMessages([]);
      return;
    }
    setLoadingMsgs(true);
    setMsgError(null);
    const unsub = subscribeToProposalMessages(
      activeProposal.id,
      (items) => {
        setMessages(items);
        setLoadingMsgs(false);
      },
      (err) => {
        setMsgError(err.message || 'Unable to load interview conversation.');
        setLoadingMsgs(false);
      },
    );
    return () => unsub();
  }, [activeProposal?.id]);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length]);

  const viewerRole: 'client' | 'freelancer' | 'admin' = useMemo(() => {
    if (viewerMode === 'admin') return 'admin';
    if (activeProposal && activeProposal.jobOwnerUid === currentUid) return 'client';
    return 'freelancer';
  }, [viewerMode, activeProposal, currentUid]);

  const workflowActions = useMemo(() => {
    if (!activeProposal) return null;
    return getProposalWorkflowActions({
      status: activeProposal.status,
      viewer: viewerRole,
      requireInterviewBeforeHire: settings.requireInterviewBeforeHire,
    });
  }, [activeProposal, viewerRole, settings.requireInterviewBeforeHire]);

  const activeJob: RemoteJob | null = useMemo(() => {
    if (!activeProposal) return null;
    const found = jobMap.get(activeProposal.jobId);
    if (found) return found;
    return {
      id: activeProposal.jobId,
      jobCode: activeProposal.jobCode,
      posterUid: activeProposal.jobOwnerUid,
      posterName: currentName || 'Client',
      companyName: '',
      title: activeProposal.jobTitle,
      category: 'Remote Job',
      pricingModel: activeProposal.pricingModel,
      budgetUsd: activeProposal.totalBidUsd,
      hourlyRate: activeProposal.proposedRateUsd,
      estimatedHours: activeProposal.estimatedHours,
      timeline: `${activeProposal.deliveryDays} days`,
      experienceLevel: 'Intermediate',
      skills: [],
      description: activeProposal.coverLetter,
      status: activeProposal.status === 'Hired' ? 'In Progress' : 'Open',
      featured: false,
      published: true,
      proposalCount: 1,
      createdAtMs: activeProposal.createdAtMs,
    };
  }, [activeProposal, jobMap, currentName]);

  const handleStartInterview = async (customNote?: string) => {
    if (!activeProposal || (viewerRole !== 'client' && viewerRole !== 'admin')) return;
    setActionBanner(null);
    setBusyAction('interview');
    try {
      const res = await startProposalInterview({
        proposal: activeProposal,
        actorUid: currentUid,
        actorName: currentName || (viewerRole === 'admin' ? 'NEXORA Admin' : 'Client'),
        actorRole: viewerRole,
        inviteNote: customNote,
      });
      onProposalUpdated({
        ...activeProposal,
        status: 'Interviewing',
        interviewStartedAtMs: res.interviewStartedAtMs,
        lastMessageText: res.lastMessageText,
        lastMessageAtMs: res.lastMessageAtMs,
      });
      setInviteNote('');
      setShowInviteBox(false);
      setActionBanner({
        type: 'ok',
        text: `Interview started with ${activeProposal.freelancerName}. Live 1-on-1 Inbox chat is now unlocked for both parties.`,
      });
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not start interview.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleStatusChange = async (nextStatus: 'Shortlisted' | 'Rejected' | 'Withdrawn') => {
    if (!activeProposal) return;
    setActionBanner(null);
    setBusyAction(nextStatus);
    try {
      await updateJobProposalStatus(activeProposal.id, nextStatus);
      onProposalUpdated({ ...activeProposal, status: nextStatus });
      setActionBanner({
        type: 'ok',
        text: `Proposal ${activeProposal.proposalCode} updated to ${nextStatus}.`,
      });
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update proposal stage.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleHire = async () => {
    if (!activeProposal || !activeJob) return;
    setActionBanner(null);
    setBusyAction('hire');
    try {
      const { orderId, orderCode } = await hireProposalAndCreateWorkroom({
        actor: {
          uid: currentUid,
          email: currentEmail,
          displayName: currentName || 'Client',
        },
        job: activeJob,
        proposal: activeProposal,
        settings,
        isStaffActor: viewerMode === 'admin',
      });
      onProposalUpdated({
        ...activeProposal,
        status: 'Hired',
        hiredOrderId: orderId,
        lastMessageText: `Hired! Workroom ${orderCode} opened.`,
        lastMessageAtMs: Date.now(),
      });
      setActionBanner({
        type: 'ok',
        text: `${activeProposal.freelancerName} hired! Live Workroom ${orderCode} is now active.`,
      });
      onHiredWorkroom(orderId, orderCode);
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to hire freelancer into workroom.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProposal || !draftText.trim() || !workflowActions?.canChat) return;
    setActionBanner(null);
    setBusyAction('send');
    try {
      const res = await sendProposalMessage({
        proposal: activeProposal,
        senderUid: currentUid,
        senderName: currentName || (viewerRole === 'admin' ? 'NEXORA Admin' : currentEmail.split('@')[0] || 'User'),
        senderRole: viewerRole,
        text: draftText,
      });
      setDraftText('');
      onProposalUpdated({
        ...activeProposal,
        status: res.nextStatus,
        lastMessageText: res.lastMessageText,
        lastMessageAtMs: res.lastMessageAtMs,
        interviewStartedAtMs:
          res.nextStatus === 'Interviewing'
            ? activeProposal.interviewStartedAtMs || res.lastMessageAtMs
            : activeProposal.interviewStartedAtMs,
      });
    } catch (err) {
      setActionBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to send message.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-4">
      {actionBanner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-medium ${
            actionBanner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <span>{actionBanner.text}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT THREADS LIST */}
        <div className="lg:col-span-5 xl:col-span-4 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100 space-y-3 bg-slate-50/70">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Inbox className="w-4 h-4 text-[#4B1438]" />
                <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                  {viewerMode === 'admin' ? 'All Proposals & Interviews' : 'Proposal & Interview Inbox'}
                </h3>
              </div>
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-[#4B1438]/10 text-[#4B1438]">
                {filteredProposals.length}
              </span>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search applicant, job code, message..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4B1438]/30"
              />
            </div>

            {viewerMode === 'admin' ? (
              <div className="flex flex-wrap gap-1.5">
                {(['All', 'Submitted', 'Shortlisted', 'Interviewing', 'Hired', 'Rejected'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setAdminFilter(st)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                      adminFilter === st
                        ? 'bg-[#4B1438] text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: 'All Threads' },
                  { id: 'hiring', label: 'Received on My Jobs' },
                  { id: 'interviewing', label: 'Active Interviews' },
                  { id: 'applied', label: 'My Sent Proposals' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPortalFilter(f.id as typeof portalFilter)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                      portalFilter === f.id
                        ? 'bg-[#4B1438] text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="divide-y divide-slate-100 max-h-[640px] overflow-y-auto">
            {filteredProposals.length === 0 ? (
              <div className="p-8 text-center">
                <MessageSquare className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-700">No proposal conversations yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  {viewerMode === 'admin'
                    ? 'When freelancers submit proposals on remote jobs, every thread and interview appears here.'
                    : 'Post a remote job to receive proposals here, or pay the $1 Crypto pass on Remote Jobs to apply.'}
                </p>
              </div>
            ) : (
              filteredProposals.map((p) => {
                const isSelected = activeProposal?.id === p.id;
                const isOwnerThread = p.jobOwnerUid === currentUid;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(p.id);
                      setShowInviteBox(false);
                      setActionBanner(null);
                    }}
                    className={`w-full text-left p-4 transition-colors ${
                      isSelected ? 'bg-[#4B1438]/[0.06] border-l-4 border-l-[#4B1438]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <span className="text-[11px] font-mono font-bold text-slate-500">
                        {p.jobCode} · {p.proposalCode}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${getStatusBadgeClasses(
                          p.status,
                        )}`}
                      >
                        {p.status === 'Interviewing' && (
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 animate-pulse" />
                        )}
                        {p.status}
                      </span>
                    </div>

                    <p className="text-sm font-bold text-slate-900 truncate">{p.jobTitle}</p>

                    <div className="flex items-center justify-between gap-2 mt-1">
                      <span className="text-xs font-semibold text-[#4B1438] truncate">
                        {viewerMode === 'admin'
                          ? `${p.freelancerName}`
                          : isOwnerThread
                            ? `Applicant: ${p.freelancerName}`
                            : 'My Application'}
                      </span>
                      <span className="text-xs font-bold text-slate-800 shrink-0">
                        {p.pricingModel === 'Hourly'
                          ? `${formatUSD(p.proposedRateUsd)}/hr`
                          : formatUSD(p.totalBidUsd)}
                      </span>
                    </div>

                    <p className="text-xs text-slate-500 mt-1.5 line-clamp-2">
                      {p.lastMessageText || p.coverLetter}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT CONVERSATION & WORKFLOW WORKSPACE */}
        <div className="lg:col-span-7 xl:col-span-8 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          {!activeProposal || !workflowActions ? (
            <div className="p-12 text-center">
              <Briefcase className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h4 className="text-base font-bold text-slate-800">Select a Proposal to Inspect & Interview</h4>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Review cover letters, invite qualified applicants to a 1-on-1 Interview chat, and hire directly into a live screenshot-tracked or contract Workroom.
              </p>
            </div>
          ) : (
            <div className="flex flex-col">
              {/* PROPOSAL HEADER + SUMMARY */}
              <div className="p-5 border-b border-slate-100 bg-gradient-to-r from-slate-50 via-white to-amber-50/30 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                        {activeProposal.jobCode}
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-500">
                        {activeProposal.proposalCode}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full border ${getStatusBadgeClasses(
                          activeProposal.status,
                        )}`}
                      >
                        {activeProposal.status}
                      </span>
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                        {activeProposal.pricingModel}
                      </span>
                    </div>
                    <h3 className="text-lg font-black text-slate-900">{activeProposal.jobTitle}</h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Freelancer: <strong className="text-slate-900">{activeProposal.freelancerName}</strong> ({activeProposal.freelancerEmail})
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-right shadow-xs">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Proposed Terms
                    </div>
                    <div className="text-base font-black text-[#4B1438]">
                      {activeProposal.pricingModel === 'Hourly'
                        ? `${formatUSD(activeProposal.proposedRateUsd)}/hr · ~${activeProposal.estimatedHours} hrs`
                        : `${formatUSD(activeProposal.totalBidUsd)} Fixed`}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Delivery: {activeProposal.deliveryDays} days
                    </div>
                  </div>
                </div>

                {/* COVER LETTER */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      Freelancer Proposal Cover Letter
                    </span>
                    {activeProposal.portfolioUrl && (
                      <a
                        href={activeProposal.portfolioUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#4B1438] hover:underline"
                      >
                        Portfolio Link <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {activeProposal.coverLetter}
                  </p>
                </div>

                {/* WORKFLOW ACTION BAR */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {workflowActions.canStartInterview && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => setShowInviteBox((prev) => !prev)}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#4B1438] text-white text-xs font-bold hover:bg-[#3A0F2B] transition-colors disabled:opacity-60"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#E8B84B]" />
                        Invite to Interview & Open Chat
                      </button>
                    )}

                    {workflowActions.canShortlist && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handleStatusChange('Shortlisted')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold hover:bg-amber-100 transition-colors disabled:opacity-60"
                      >
                        <Clock className="w-3.5 h-3.5" />
                        Shortlist
                      </button>
                    )}

                    {workflowActions.canHire ? (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handleHire()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors disabled:opacity-60 shadow-xs"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        {busyAction === 'hire' ? 'Opening Workroom...' : 'Hire & Open Workroom'}
                      </button>
                    ) : workflowActions.hireBlockedReason ? (
                      <span
                        title={workflowActions.hireBlockedReason}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 text-slate-500 text-xs font-semibold"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Interview Required Before Hire
                      </span>
                    ) : null}

                    {workflowActions.canReject && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handleStatusChange('Rejected')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100 transition-colors disabled:opacity-60"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Decline
                      </button>
                    )}

                    {workflowActions.canWithdraw && (
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => void handleStatusChange('Withdrawn')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs font-bold hover:bg-slate-50 disabled:opacity-60"
                      >
                        Withdraw Proposal
                      </button>
                    )}

                    {activeProposal.status === 'Hired' && activeProposal.hiredOrderId && (
                      <button
                        type="button"
                        onClick={() => {
                          onHiredWorkroom(activeProposal.hiredOrderId!, activeProposal.proposalCode);
                          if (onNavigate && viewerMode !== 'admin') {
                            onNavigate('/portal');
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Open Live Workroom <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {viewerRole === 'admin' && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#4B1438]">
                      <ShieldCheck className="w-3.5 h-3.5" /> Admin Control Mode
                    </span>
                  )}
                </div>

                {/* OPTIONAL INTERVIEW INVITE COMPOSER */}
                {showInviteBox && workflowActions.canStartInterview && (
                  <div className="rounded-xl border border-[#4B1438]/20 bg-[#4B1438]/[0.03] p-3 space-y-2">
                    <label className="block text-xs font-bold text-slate-800">
                      Interview Invitation Message (optional custom note):
                    </label>
                    <textarea
                      rows={2}
                      value={inviteNote}
                      onChange={(e) => setInviteNote(e.target.value)}
                      placeholder={`Hi ${activeProposal.freelancerName}, we reviewed your proposal for ${activeProposal.jobTitle} and would like to interview you about milestones, hourly rate, and availability...`}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4B1438]/30"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowInviteBox(false)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === 'interview'}
                        onClick={() => void handleStartInterview(inviteNote)}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#4B1438] text-white text-xs font-bold hover:bg-[#3A0F2B] disabled:opacity-60"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {busyAction === 'interview' ? 'Starting Interview...' : 'Send Invite & Start Interview'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* LIVE INTERVIEW CHAT THREAD */}
              <div className="p-4 sm:p-5 bg-slate-50/70 min-h-[300px] max-h-[420px] overflow-y-auto space-y-3">
                {loadingMsgs ? (
                  <div className="py-10 text-center text-xs font-medium text-slate-500">
                    Loading live interview conversation...
                  </div>
                ) : msgError ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                    {msgError}
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-10 text-center space-y-1.5">
                    <MessageSquare className="w-7 h-7 text-slate-300 mx-auto" />
                    <p className="text-xs font-bold text-slate-700">
                      {activeProposal.status === 'Interviewing'
                        ? 'Interview started — send your first question below.'
                        : viewerRole === 'freelancer'
                          ? 'Awaiting Client Interview Invitation'
                          : 'No interview messages yet — click "Invite to Interview & Open Chat" above.'}
                    </p>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.senderUid === currentUid;
                    if (m.messageType === 'interview_invite') {
                      return (
                        <div
                          key={m.id}
                          className="rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-3 text-xs text-indigo-950"
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-extrabold uppercase tracking-wider text-indigo-700">
                              Interview Started · {m.senderName} ({m.senderRole})
                            </span>
                            <span className="text-[10px] text-indigo-500">
                              {new Date(m.createdAtMs).toLocaleString()}
                            </span>
                          </div>
                          <p className="leading-relaxed whitespace-pre-wrap">{m.text}</p>
                        </div>
                      );
                    }
                    if (m.messageType === 'system') {
                      return (
                        <div
                          key={m.id}
                          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 text-center"
                        >
                          {m.text}
                        </div>
                      );
                    }
                    return (
                      <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm shadow-xs ${
                            isMine
                              ? 'bg-[#4B1438] text-white rounded-br-sm'
                              : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 mb-1 text-[10px] opacity-80 font-bold">
                            <span>
                              {m.senderName} · {m.senderRole.toUpperCase()}
                            </span>
                            <span>{new Date(m.createdAtMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                          <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {/* COMPOSER */}
              <div className="p-4 border-t border-slate-200 bg-white">
                {workflowActions.canChat ? (
                  <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      placeholder={
                        activeProposal.status === 'Submitted' || activeProposal.status === 'Shortlisted'
                          ? 'Send a message to start the Interview & unlock freelancer replies...'
                          : 'Write an interview message, clarify scope, or confirm rate...'
                      }
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4B1438]/30 focus:bg-white"
                    />
                    <button
                      type="submit"
                      disabled={!draftText.trim() || busyAction === 'send'}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#4B1438] text-white text-xs sm:text-sm font-bold hover:bg-[#3A0F2B] transition-colors disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      Send
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
                    <Lock className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      {activeProposal.status === 'Rejected' || activeProposal.status === 'Withdrawn'
                        ? `This proposal thread is closed (${activeProposal.status}).`
                        : 'Interview chat is locked until the Client (or Admin) invites you to an Interview.'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
