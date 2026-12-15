import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  DollarSign,
  Flag,
  Image as ImageIcon,
  MessageSquare,
  Monitor,
  Paperclip,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  deleteWorkLogEntry,
  logWorkDiarySession,
  reviewWorkLogEntry,
  sendWorkroomMessage,
  subscribeWorkroomData,
  type ActorInfo,
} from '../services/erpService';
import type {
  ServiceOrder,
  WorkLogEntry,
  WorkLogStatus,
  WorkroomMessage,
} from '../types/nexora';
import { formatUSD, todayKarachiDate } from '../utils/accounting';
import { compressImageToDataUrl } from '../utils/exporters';
import {
  AUTO_CAPTURE_INTERVALS,
  buildAutoWorkMemo,
  calculateIntervalHours,
  calculateWorkroomAccounting,
  formatCountdownTimer,
  formatElapsedTimer,
  formatHoursHuman,
} from '../utils/workroom';

interface WorkroomWorkspaceProps {
  order: ServiceOrder;
  viewerRole: 'admin' | 'client' | 'freelancer';
  currentUid: string;
  currentName: string;
  currentEmail?: string;
}

const WORKER_ROLES = [
  'Designer',
  'Frontend Developer',
  'Backend Developer',
  'Mobile Developer',
  'SEO & Ads Specialist',
  'Project Lead',
];

function formatShortTime(ms: number): string {
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getWorkLogStatusBadge(status: WorkLogStatus): string {
  switch (status) {
    case 'Approved':
      return 'border-emerald-300 bg-emerald-50 text-emerald-800';
    case 'Disputed':
      return 'border-rose-300 bg-rose-50 text-rose-800';
    default:
      return 'border-amber-300 bg-amber-50 text-amber-800';
  }
}

export const WorkroomWorkspace: React.FC<WorkroomWorkspaceProps> = ({
  order,
  viewerRole,
  currentUid,
  currentName,
  currentEmail = '',
}) => {
  const [workLogs, setWorkLogs] = useState<WorkLogEntry[]>([]);
  const [messages, setMessages] = useState<WorkroomMessage[]>([]);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [diaryFilter, setDiaryFilter] = useState<'All' | WorkLogStatus>('All');
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  // Live Work Timer & Auto-Screenshot Tracker (Admin / Worker)
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerStartLabel, setTimerStartLabel] = useState<string>('');
  const [autoCaptureActive, setAutoCaptureActive] = useState(false);
  const [screenConnected, setScreenConnected] = useState(false);
  const [autoIntervalSec, setAutoIntervalSec] = useState<number>(600);
  const [autoCountdownSec, setAutoCountdownSec] = useState<number>(600);
  const [autoSnapsSent, setAutoSnapsSent] = useState<number>(0);
  const [autoCapturingNow, setAutoCapturingNow] = useState<boolean>(false);

  const autoStreamRef = useRef<MediaStream | null>(null);
  const autoVideoRef = useRef<HTMLVideoElement | null>(null);
  const autoSlotStartRef = useRef<string>('');
  const autoSnapBusyRef = useRef<boolean>(false);
  const autoCountdownRef = useRef<number>(600);

  // Log Session Form (Admin / Worker)
  const [workerName, setWorkerName] = useState(currentName || 'David');
  const [workerRole, setWorkerRole] = useState('Designer');
  const [workDate, setWorkDate] = useState(todayKarachiDate());
  const [timeSlot, setTimeSlot] = useState('10:00 AM – 11:00 AM');
  const [hoursWorked, setHoursWorked] = useState('1');
  const [activityPercent, setActivityPercent] = useState(92);
  const [taskMemo, setTaskMemo] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [screenshotName, setScreenshotName] = useState('');
  const [postToChat, setPostToChat] = useState(true);
  const [loggingWork, setLoggingWork] = useState(false);

  // Client Flag / Review state
  const [disputeTargetId, setDisputeTargetId] = useState<string | null>(null);
  const [disputeNote, setDisputeNote] = useState('');
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);

  // Chat Composer State
  const [chatInput, setChatInput] = useState('');
  const [chatAttachUrl, setChatAttachUrl] = useState('');
  const [chatAttachName, setChatAttachName] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const autoConfigRef = useRef({
    order,
    currentUid,
    currentEmail,
    currentName,
    workerName,
    workerRole,
    workDate,
    activityPercent,
    taskMemo,
    postToChat,
    autoSnapsSent,
    autoIntervalSec,
    autoCountdownSec,
  });

  useEffect(() => {
    setWorkerName((prev) => prev || currentName || 'David');
  }, [currentName]);

  const stopScreenStream = () => {
    if (autoStreamRef.current) {
      autoStreamRef.current.getTracks().forEach((t) => t.stop());
      autoStreamRef.current = null;
    }
    if (autoVideoRef.current) {
      autoVideoRef.current.srcObject = null;
    }
    setScreenConnected(false);
    setAutoCaptureActive(false);
  };

  useEffect(() => {
    setStreamError(null);
    stopScreenStream();
    setAutoSnapsSent(0);
    setElapsedSeconds(0);
    setTimerRunning(false);
    const unsub = subscribeWorkroomData(
      order.id,
      (logs) => setWorkLogs(logs),
      (msgs) => setMessages(msgs),
      (errMsg) => setStreamError(errMsg),
    );
    return () => {
      unsub();
      stopScreenStream();
    };
  }, [order.id]);

  useEffect(() => {
    if (screenConnected && autoVideoRef.current && autoStreamRef.current) {
      if (autoVideoRef.current.srcObject !== autoStreamRef.current) {
        autoVideoRef.current.srcObject = autoStreamRef.current;
        void autoVideoRef.current.play().catch(() => {});
      }
    }
  }, [screenConnected]);

  useEffect(() => {
    autoConfigRef.current = {
      order,
      currentUid,
      currentEmail,
      currentName,
      workerName,
      workerRole,
      workDate,
      activityPercent,
      taskMemo,
      postToChat,
      autoSnapsSent,
      autoIntervalSec,
      autoCountdownSec,
    };
  }, [
    order,
    currentUid,
    currentEmail,
    currentName,
    workerName,
    workerRole,
    workDate,
    activityPercent,
    taskMemo,
    postToChat,
    autoSnapsSent,
    autoIntervalSec,
    autoCountdownSec,
  ]);

  useEffect(() => {
    if (!timerRunning && !autoCaptureActive) return;
    const interval = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
      if (autoCaptureActive) {
        const next = autoCountdownRef.current - 1;
        if (next <= 0) {
          const intervalSec = autoConfigRef.current.autoIntervalSec;
          autoCountdownRef.current = intervalSec;
          setAutoCountdownSec(intervalSec);
          void triggerAutoSnap(intervalSec);
        } else {
          autoCountdownRef.current = next;
          setAutoCountdownSec(next);
        }
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timerRunning, autoCaptureActive]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages.length]);

  const accounting = useMemo(
    () => calculateWorkroomAccounting(order, workLogs),
    [order, workLogs],
  );

  const effectiveRateForForm = useMemo(() => {
    if (order.pricingModel === 'Hourly' && Number(order.unitPrice) > 0) {
      return Number(order.unitPrice);
    }
    return 12;
  }, [order]);

  const filteredLogs = useMemo(() => {
    if (diaryFilter === 'All') return workLogs;
    return workLogs.filter((l) => l.status === diaryFilter);
  }, [workLogs, diaryFilter]);

  const actor: ActorInfo = {
    uid: currentUid,
    email: currentEmail,
    displayName: currentName || 'NEXORA Team',
  };

  const flashNotice = (msg: string) => {
    setActionNotice(msg);
    window.setTimeout(() => setActionNotice(null), 4000);
  };

  const handleToggleTimer = () => {
    if (!timerRunning) {
      if (elapsedSeconds === 0) {
        setTimerStartLabel(
          new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        );
      }
      setTimerRunning(true);
    } else {
      setTimerRunning(false);
      const mins = Math.max(3, Math.round(elapsedSeconds / 60));
      const decimalHours = Math.max(0.05, Math.round((mins / 60) * 100) / 100);
      setHoursWorked(String(decimalHours));
      const endLabel = new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      });
      if (timerStartLabel) {
        setTimeSlot(`${timerStartLabel} – ${endLabel}`);
      }
    }
  };

  const handleResetTimer = () => {
    setTimerRunning(false);
    setElapsedSeconds(0);
    setTimerStartLabel('');
  };

  const handleScreenshotFile = async (file: File, target: 'diary' | 'chat') => {
    if (file.size > 5 * 1024 * 1024) {
      setActionError('Image file must be under 5 MB.');
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file, 1100, 0.75);
      if (target === 'diary') {
        setScreenshotUrl(compressed.dataUrl);
        setScreenshotName(file.name || 'work-screenshot.jpg');
      } else {
        setChatAttachUrl(compressed.dataUrl);
        setChatAttachName(file.name || 'chat-screenshot.jpg');
      }
      setActionError(null);
    } catch {
      setActionError('Could not process selected image.');
    }
  };

  const captureFrameFromAutoVideo = (): string => {
    const video = autoVideoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
      return '';
    }
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1100 / Math.max(1, video.videoWidth));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    let dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    if (dataUrl.length > 430000) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.55);
    }
    return dataUrl;
  };

  async function triggerAutoSnap(secondsForLog: number) {
    if (autoSnapBusyRef.current) return;
    const stream = autoStreamRef.current;
    const hasLiveTrack = Boolean(
      stream && stream.getVideoTracks().some((t) => t.readyState === 'live'),
    );
    if (!hasLiveTrack) {
      setAutoCaptureActive(false);
      setScreenConnected(false);
      return;
    }

    autoSnapBusyRef.current = true;
    setAutoCapturingNow(true);
    try {
      const dataUrl = captureFrameFromAutoVideo();
      if (!dataUrl) {
        setActionError('Waiting for screen video frame. Keep your shared window open.');
        return;
      }

      const cfg = autoConfigRef.current;
      const hourlyRate =
        cfg.order.pricingModel === 'Hourly' && Number(cfg.order.unitPrice) > 0
          ? Number(cfg.order.unitPrice)
          : 12;
      const hrs = calculateIntervalHours(secondsForLog);
      const endLabel = new Date().toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const startLabel = autoSlotStartRef.current || endLabel;
      const slot = startLabel === endLabel ? `${endLabel} (Auto)` : `${startLabel} – ${endLabel}`;
      autoSlotStartRef.current = endLabel;

      const snapNum = cfg.autoSnapsSent + 1;
      const memo = buildAutoWorkMemo(cfg.taskMemo, cfg.workerRole, snapNum);
      const snapName = `auto-snap-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.jpg`;

      await logWorkDiarySession({
        actor: {
          uid: cfg.currentUid,
          email: cfg.currentEmail,
          displayName: cfg.currentName || 'NEXORA Team',
        },
        order: cfg.order,
        senderRole: viewerRole === 'freelancer' ? 'freelancer' : 'admin',
        workerName: cfg.workerName,
        workerRole: cfg.workerRole,
        workDate: cfg.workDate,
        timeSlot: slot,
        hoursWorked: hrs,
        hourlyRate,
        activityPercent: cfg.activityPercent,
        taskMemo: memo,
        screenshotUrl: dataUrl,
        screenshotName: snapName,
        postToChat: cfg.postToChat,
      });

      setScreenshotUrl(dataUrl);
      setScreenshotName(snapName);
      setAutoSnapsSent((n) => n + 1);
      setActionError(null);
      flashNotice(`Auto-screenshot #${snapNum} (${hrs} hrs) sent to ${cfg.order.customerName}'s Work Diary & Chat.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Auto-screenshot upload failed.');
    } finally {
      autoSnapBusyRef.current = false;
      setAutoCapturingNow(false);
    }
  }

  const handleToggleAutoCapture = async () => {
    setActionError(null);
    if (autoCaptureActive) {
      setAutoCaptureActive(false);
      setTimerRunning(false);
      flashNotice('Auto-screenshot tracker paused. Screen stream remains ready.');
      return;
    }

    const existingLive =
      autoStreamRef.current &&
      autoStreamRef.current.getVideoTracks().some((t) => t.readyState === 'live');

    if (!existingLive) {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
        setActionError('Auto screen capture is unavailable in this browser. Upload or paste (Ctrl+V) a screenshot instead.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        autoStreamRef.current = stream;
        const [track] = stream.getVideoTracks();
        if (track) {
          track.onended = () => {
            stopScreenStream();
            setTimerRunning(false);
            setActionError('Screen sharing stopped — auto-screenshot tracker paused.');
          };
        }
        setScreenConnected(true);
      } catch {
        setActionError('Screen share permission was cancelled or blocked. Allow screen sharing once to enable automatic screenshots.');
        return;
      }
    }

    const nowLabel = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
    });
    if (!timerStartLabel) setTimerStartLabel(nowLabel);
    autoSlotStartRef.current = nowLabel;
    autoCountdownRef.current = autoIntervalSec;
    setAutoCountdownSec(autoIntervalSec);
    setAutoCaptureActive(true);
    setTimerRunning(true);
    flashNotice(`Auto-screenshot active — capturing & sending every ${Math.round(autoIntervalSec / 60)} min.`);
  };

  const handleManualAutoSnapNow = async () => {
    if (!screenConnected) return;
    const elapsedInCycle = Math.max(60, autoIntervalSec - autoCountdownRef.current);
    autoCountdownRef.current = autoIntervalSec;
    setAutoCountdownSec(autoIntervalSec);
    await triggerAutoSnap(elapsedInCycle);
  };

  const handleCaptureScreenSnapshot = async () => {
    setActionError(null);
    if (screenConnected) {
      const frame = captureFrameFromAutoVideo();
      if (frame) {
        setScreenshotUrl(frame);
        setScreenshotName(`screen-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.jpg`);
        return;
      }
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      setActionError('Screen capture is unavailable in this browser. Upload or paste (Ctrl+V) a screenshot instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1100 / Math.max(1, video.videoWidth));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        setScreenshotUrl(dataUrl);
        setScreenshotName(
          `screen-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.jpg`,
        );
      }
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      setActionError('Screen capture permission was cancelled or blocked. You can upload an image or press Ctrl+V to paste a screenshot.');
    }
  };

  const handlePasteImage = (e: React.ClipboardEvent, target: 'diary' | 'chat') => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void handleScreenshotFile(file, target);
          break;
        }
      }
    }
  };

  const handleSubmitWorkLog = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    if (!taskMemo.trim()) {
      setActionError('Please describe what was completed in this work session.');
      return;
    }
    const hrs = Number(hoursWorked);
    if (!Number.isFinite(hrs) || hrs < 0.01 || hrs > 24) {
      setActionError('Hours worked must be between 0.01 and 24 hours per session.');
      return;
    }

    setLoggingWork(true);
    try {
      await logWorkDiarySession({
        actor,
        order,
        senderRole: viewerRole === 'freelancer' ? 'freelancer' : 'admin',
        workerName,
        workerRole,
        workDate,
        timeSlot,
        hoursWorked: hrs,
        hourlyRate: effectiveRateForForm,
        activityPercent,
        taskMemo,
        screenshotUrl,
        screenshotName,
        postToChat,
      });
      setTaskMemo('');
      setScreenshotUrl('');
      setScreenshotName('');
      handleResetTimer();
      flashNotice(`Logged ${hrs} hrs and sent work proof to ${order.customerName}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to log work session.');
    } finally {
      setLoggingWork(false);
    }
  };

  const handleClientReview = async (logId: string, status: WorkLogStatus, note: string = '') => {
    setReviewBusyId(logId);
    setActionError(null);
    try {
      await reviewWorkLogEntry({
        orderId: order.id,
        logId,
        status,
        clientNote: note,
      });
      setDisputeTargetId(null);
      setDisputeNote('');
      flashNotice(status === 'Approved' ? 'Work session approved.' : 'Session flagged for team review.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update session review.');
    } finally {
      setReviewBusyId(null);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() && !chatAttachUrl) return;
    setSendingChat(true);
    setActionError(null);
    try {
      await sendWorkroomMessage({
        orderId: order.id,
        senderUid: currentUid,
        senderName: currentName || (viewerRole === 'admin' ? 'NEXORA Team' : order.customerName),
        senderRole: viewerRole,
        text: chatInput,
        attachmentUrl: chatAttachUrl,
        attachmentName: chatAttachName,
      });
      setChatInput('');
      setChatAttachUrl('');
      setChatAttachName('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSendingChat(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Workroom Header + Live Accounting Strip */}
      <div className="rounded-2xl bg-gradient-to-br from-[#240612] via-[#3A0A22] to-[#121636] p-5 sm:p-6 text-white shadow-xl border border-[#F2B94B]/30 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded bg-[#F2B94B] px-2 py-0.5 font-mono font-extrabold text-[#1A050D]">
                {order.orderCode}
              </span>
              <span className="rounded border border-white/20 bg-white/10 px-2 py-0.5 font-semibold text-[#FDE68A]">
                {order.pricingModel === 'Hourly' ? 'Hourly Workroom' : 'Contract Workroom'}
              </span>
              <span className="rounded border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-200">
                {order.status}
              </span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold mt-2">
              {order.serviceTitle} ({order.packageTier})
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              Client: <strong className="text-white">{order.customerName}</strong> ({order.email}) ·
              Crypto Settlement: {order.cryptoNetwork}
            </p>
          </div>

          <div className="rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-right">
            <div className="text-[11px] uppercase tracking-wider text-[#FDE68A]">
              {accounting.isHourly ? 'Active Hourly Rate' : 'Contract Total'}
            </div>
            <div className="font-mono text-xl font-extrabold text-[#F2B94B] tabular-nums">
              {accounting.isHourly
                ? `${formatUSD(accounting.hourlyRate)}/hr`
                : formatUSD(accounting.prepaidUsd)}
            </div>
          </div>
        </div>

        {/* 4 Accounting KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-white/15 bg-white/10 p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>{accounting.isHourly ? 'Booked Hours' : 'Order Scope'}</span>
              <Clock className="w-3.5 h-3.5 text-[#F2B94B]" />
            </div>
            <div className="font-mono text-lg sm:text-xl font-extrabold text-white mt-1 tabular-nums">
              {accounting.isHourly
                ? `${accounting.bookedHours} hrs`
                : `× ${order.quantity}`}
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              Prepaid: {formatUSD(accounting.prepaidUsd)}
            </div>
          </div>

          <div className="rounded-xl border border-white/15 bg-white/10 p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>Hours Worked</span>
              <Activity className="w-3.5 h-3.5 text-emerald-300" />
            </div>
            <div className="font-mono text-lg sm:text-xl font-extrabold text-emerald-300 mt-1 tabular-nums">
              {formatHoursHuman(accounting.billableHours)}
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              {accounting.billableHours.toFixed(2)} hrs · {accounting.approvedHours.toFixed(2)} approved
            </div>
          </div>

          <div className="rounded-xl border border-white/15 bg-white/10 p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>
                {accounting.overageHours > 0 ? 'Extra Hours Logged' : 'Hours Remaining'}
              </span>
              <ShieldCheck className="w-3.5 h-3.5 text-[#F2B94B]" />
            </div>
            <div
              className={`font-mono text-lg sm:text-xl font-extrabold mt-1 tabular-nums ${
                accounting.overageHours > 0 ? 'text-amber-300' : 'text-white'
              }`}
            >
              {accounting.isHourly
                ? accounting.overageHours > 0
                  ? `+${accounting.overageHours.toFixed(2)} hrs`
                  : formatHoursHuman(accounting.remainingHours)
                : `${workLogs.length} updates`}
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              {accounting.screenshotCount} screenshot proofs · {accounting.avgActivityPercent}% avg focus
            </div>
          </div>

          <div className="rounded-xl border border-white/15 bg-white/10 p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-300">
              <span>Billable vs Credit</span>
              <DollarSign className="w-3.5 h-3.5 text-[#F2B94B]" />
            </div>
            <div className="font-mono text-lg sm:text-xl font-extrabold text-[#F2B94B] mt-1 tabular-nums">
              {formatUSD(accounting.totalEarnedUsd)}
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5">
              {accounting.remainingBudgetUsd >= 0
                ? `${formatUSD(accounting.remainingBudgetUsd)} credit remaining`
                : `${formatUSD(Math.abs(accounting.remainingBudgetUsd))} extra due`}
            </div>
          </div>
        </div>

        {/* Hourly Progress Bar + Daily Breakdown */}
        {accounting.isHourly && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-200">
              <span>
                Hourly Completion ({accounting.billableHours.toFixed(2)} / {accounting.bookedHours} hrs)
              </span>
              <span className="font-mono font-bold text-[#F2B94B]">{accounting.progressPercent}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#F2B94B] to-emerald-400 transition-all duration-300"
                style={{ width: `${accounting.progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {accounting.dailyBreakdown.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {accounting.dailyBreakdown.slice(0, 6).map((day) => (
              <div
                key={day.date}
                className="rounded-lg border border-white/15 bg-black/25 px-3 py-1.5 text-[11px]"
              >
                <span className="font-semibold text-[#FDE68A]">{day.date}:</span>{' '}
                <span className="font-mono text-white">{day.hours.toFixed(2)}h</span> ·{' '}
                <span className="font-mono text-emerald-300">{formatUSD(day.amount)}</span> ·{' '}
                <span className="text-slate-300">{day.screenshots} snaps</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {(streamError || actionError) && (
        <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-800">
          {actionError || streamError}
        </div>
      )}
      {actionNotice && (
        <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs text-emerald-800">
          {actionNotice}
        </div>
      )}

      {/* Main Split Workspace: Left Work Diary & Proofs (7 cols), Right Live Chat Box (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Work Diary + Logger */}
        <div className="xl:col-span-7 space-y-6">
          {/* Admin / Hired Freelancer Work Tracker & Screenshot Uploader */}
          {(viewerRole === 'admin' || viewerRole === 'freelancer') && (
            <form
              onSubmit={handleSubmitWorkLog}
              onPaste={(e) => handlePasteImage(e, 'diary')}
              className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Log Work Session & Screenshot Proof
                  </h3>
                  <p className="text-xs text-slate-500">
                    Track live time, attach or paste (Ctrl+V) a work screenshot, and send straight to the client&apos;s Work Diary & Chat.
                  </p>
                </div>

                {/* Live Work Timer */}
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                  <span className="font-mono text-sm font-extrabold text-[#6A102E] tabular-nums">
                    {formatElapsedTimer(elapsedSeconds)}
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleTimer}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer ${
                      timerRunning ? 'bg-amber-600 hover:bg-amber-700' : 'bg-[#6A102E] hover:bg-[#82153A]'
                    }`}
                  >
                    {timerRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    {timerRunning ? 'Stop & Fill' : 'Start Timer'}
                  </button>
                  {elapsedSeconds > 0 && (
                    <button
                      type="button"
                      onClick={handleResetTimer}
                      aria-label="Reset work timer"
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Upwork-Style Automatic Screenshot Tracker Bar */}
              <div className="rounded-xl border border-[#F2B94B]/60 bg-gradient-to-r from-[#FFFBEB] to-[#F8FAFC] p-3.5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        autoCaptureActive
                          ? 'bg-emerald-500 animate-pulse'
                          : screenConnected
                            ? 'bg-amber-500'
                            : 'bg-slate-400'
                      }`}
                    />
                    <div>
                      <div className="font-bold text-slate-900">
                        Automatic Screenshot Tracker
                        {autoCaptureActive && (
                          <span className="ml-2 font-mono text-emerald-700">
                            · Next snap in {formatCountdownTimer(autoCountdownSec)}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Share screen once to automatically capture screenshots, compute hours, and post proofs to the client&apos;s Work Diary & Chat.
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="wl-auto-interval" className="sr-only">
                      Auto-screenshot interval
                    </label>
                    <select
                      id="wl-auto-interval"
                      value={autoIntervalSec}
                      onChange={(e) => {
                        const sec = Number(e.target.value);
                        autoCountdownRef.current = sec;
                        setAutoIntervalSec(sec);
                        setAutoCountdownSec(sec);
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800"
                    >
                      {AUTO_CAPTURE_INTERVALS.map((opt) => (
                        <option key={opt.seconds} value={opt.seconds}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => void handleToggleAutoCapture()}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer ${
                        autoCaptureActive
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-emerald-600 hover:bg-emerald-700'
                      }`}
                    >
                      {autoCaptureActive ? <Pause className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                      {autoCaptureActive ? 'Pause Auto-Capture' : 'Start Auto-Capture'}
                    </button>

                    {screenConnected && (
                      <>
                        <button
                          type="button"
                          disabled={autoCapturingNow}
                          onClick={() => void handleManualAutoSnapNow()}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#6A102E] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#6A102E] hover:bg-[#6A102E]/5 disabled:opacity-50 cursor-pointer"
                        >
                          <Monitor className="w-3.5 h-3.5" />
                          {autoCapturingNow ? 'Sending...' : 'Snap & Send Now'}
                        </button>
                        <button
                          type="button"
                          onClick={stopScreenStream}
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:text-rose-700 cursor-pointer"
                        >
                          Stop Screen
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {screenConnected && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-white px-3 py-2">
                    <div className="flex items-center gap-3">
                      <video
                        ref={autoVideoRef}
                        muted
                        playsInline
                        autoPlay
                        className="h-12 w-20 rounded border border-slate-200 bg-black object-cover"
                      />
                      <div>
                        <div className="text-[11px] font-bold text-emerald-800">
                          Live Screen Connected
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Auto-snapshots logged this session:{' '}
                          <span className="font-mono font-bold text-slate-800">{autoSnapsSent}</span>
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-[#6A102E]">
                      +{calculateIntervalHours(autoIntervalSec)} hrs / snap
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label htmlFor="wl-worker" className="block font-semibold text-slate-600 mb-1">
                    Specialist Name *
                  </label>
                  <input
                    id="wl-worker"
                    required
                    value={workerName}
                    onChange={(e) => setWorkerName(e.target.value)}
                    placeholder="David"
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="wl-role" className="block font-semibold text-slate-600 mb-1">
                    Role
                  </label>
                  <select
                    id="wl-role"
                    value={workerRole}
                    onChange={(e) => setWorkerRole(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  >
                    {WORKER_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="wl-date" className="block font-semibold text-slate-600 mb-1">
                    Work Date
                  </label>
                  <input
                    id="wl-date"
                    type="date"
                    value={workDate}
                    onChange={(e) => setWorkDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label htmlFor="wl-hours" className="block font-semibold text-slate-600 mb-1">
                    Hours Worked * ({formatUSD(Number(hoursWorked || 0) * effectiveRateForForm)})
                  </label>
                  <input
                    id="wl-hours"
                    type="number"
                    step="0.01"
                    min="0.01"
                    max="24"
                    required
                    value={hoursWorked}
                    onChange={(e) => setHoursWorked(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono font-bold text-slate-900"
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {[0.25, 0.5, 1, 2, 4].map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => setHoursWorked(String(h))}
                        className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 hover:border-[#6A102E] cursor-pointer"
                      >
                        +{h}h
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label htmlFor="wl-slot" className="block font-semibold text-slate-600 mb-1">
                    Time Window
                  </label>
                  <input
                    id="wl-slot"
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
                    placeholder="10:00 AM – 11:30 AM"
                    className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor="wl-activity" className="block font-semibold text-slate-600 mb-1">
                    Activity Focus: <span className="font-mono text-[#6A102E]">{activityPercent}%</span>
                  </label>
                  <input
                    id="wl-activity"
                    type="range"
                    min={10}
                    max={100}
                    value={activityPercent}
                    onChange={(e) => setActivityPercent(Number(e.target.value))}
                    className="w-full accent-[#6A102E] mt-2"
                  />
                </div>
              </div>

              <div className="text-xs">
                <label htmlFor="wl-memo" className="block font-semibold text-slate-600 mb-1">
                  Work Memo (Visible to Client) *
                </label>
                <input
                  id="wl-memo"
                  required
                  value={taskMemo}
                  onChange={(e) => setTaskMemo(e.target.value)}
                  placeholder="e.g., Completed responsive Figma hero design & exported UI assets"
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-slate-900"
                />
              </div>

              {/* Screenshot Proof Capture / Upload / Paste */}
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3.5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                    <Camera className="w-4 h-4 text-[#6A102E]" />
                    Work Screenshot Proof (Upload, Capture Screen, or Ctrl+V)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:border-[#6A102E] cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#6A102E]" />
                      Upload Image
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void handleScreenshotFile(f, 'diary');
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleCaptureScreenSnapshot()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#6A102E]/40 bg-white px-2.5 py-1.5 font-semibold text-[#6A102E] hover:bg-[#6A102E]/5 cursor-pointer"
                    >
                      <Monitor className="w-3.5 h-3.5" /> Capture Screen
                    </button>
                  </div>
                </div>

                {screenshotUrl && (
                  <div className="relative rounded-lg border border-slate-200 bg-white p-2 flex items-center gap-3">
                    <img
                      src={screenshotUrl}
                      alt={screenshotName || 'Work screenshot preview'}
                      className="h-16 w-28 rounded object-cover border border-slate-200"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {screenshotName || 'Screenshot ready'}
                      </div>
                      <div className="text-[11px] text-emerald-700">
                        Compressed & ready for Work Diary + Chat stream
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setScreenshotUrl('');
                        setScreenshotName('');
                      }}
                      aria-label="Remove screenshot"
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={postToChat}
                    onChange={(e) => setPostToChat(e.target.checked)}
                    className="accent-[#6A102E]"
                  />
                  Post screenshot & hour summary card in Chat Box automatically
                </label>
                <button
                  type="submit"
                  disabled={loggingWork}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#6A102E] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#82153A] disabled:opacity-60 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 text-[#F2B94B]" />
                  {loggingWork ? 'Logging Session...' : 'Log Work & Send Proof'}
                </button>
              </div>
            </form>
          )}

          {/* Work Diary Screenshot Gallery */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Work Diary & Screenshot Proofs ({filteredLogs.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Timestamped screenshots, activity scores, and hourly accounting for {order.orderCode}.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['All', 'Logged', 'Approved', 'Disputed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setDiaryFilter(st)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      diaryFilter === st
                        ? 'bg-[#6A102E] text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {filteredLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center space-y-2">
                <Camera className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-semibold text-slate-700">
                  No work diary snapshots logged yet
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {viewerRole === 'admin' || viewerRole === 'freelancer'
                    ? 'Use the live timer, auto-screenshot tracker, or session logger above to record worked hours and attach screenshot proof.'
                    : 'Once the assigned specialist or team starts working on your order, timestamped screenshots and logged hours will appear here live.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredLogs.map((log) => (
                  <article
                    key={log.id}
                    className="rounded-xl border border-slate-200 bg-[#F8FAFC] overflow-hidden flex flex-col justify-between"
                  >
                    {log.screenshotUrl ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxImage({
                            url: log.screenshotUrl!,
                            title: `${log.workDate} · ${log.timeSlot} — ${log.taskMemo}`,
                          })
                        }
                        className="relative group block w-full h-44 bg-slate-900 overflow-hidden cursor-pointer"
                        aria-label={`Zoom screenshot for ${log.taskMemo}`}
                      >
                        <img
                          src={log.screenshotUrl}
                          alt={log.taskMemo}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <span className="absolute top-2 left-2 rounded bg-black/75 px-2 py-0.5 font-mono text-[10px] font-bold text-[#F2B94B]">
                          {log.hoursWorked.toFixed(2)} hrs · {formatUSD(log.billableAmount)}
                        </span>
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                          <ZoomIn className="w-3 h-3" /> Zoom
                        </span>
                      </button>
                    ) : (
                      <div className="h-24 bg-gradient-to-r from-[#240612] to-[#4A0B24] px-4 py-3 flex items-center justify-between text-white">
                        <div className="text-xs">
                          <div className="font-mono font-bold text-[#F2B94B]">
                            {log.hoursWorked.toFixed(2)} hrs · {formatUSD(log.billableAmount)}
                          </div>
                          <div className="text-[11px] text-slate-300">Manual Time Entry</div>
                        </div>
                        <ImageIcon className="w-6 h-6 text-white/30" />
                      </div>
                    )}

                    <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between text-xs">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {log.workerName} · <span className="text-slate-500">{log.workerRole}</span>
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${getWorkLogStatusBadge(log.status)}`}
                          >
                            {log.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {log.workDate} · {log.timeSlot}
                        </div>
                        <p className="text-slate-800 font-medium leading-snug">{log.taskMemo}</p>

                        {/* Activity Bar */}
                        <div className="pt-1">
                          <div className="flex items-center justify-between text-[10px] text-slate-500 mb-0.5">
                            <span>Activity Level</span>
                            <span className="font-mono font-bold text-slate-700">
                              {log.activityPercent}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                log.activityPercent >= 75 ? 'bg-emerald-500' : 'bg-amber-500'
                              }`}
                              style={{ width: `${log.activityPercent}%` }}
                            />
                          </div>
                        </div>

                        {log.clientNote && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                            Client note: {log.clientNote}
                          </div>
                        )}
                      </div>

                      {/* Client Approve / Flag OR Admin Delete */}
                      <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        {viewerRole === 'client' ? (
                          <div className="w-full space-y-2">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={reviewBusyId === log.id || log.status === 'Approved'}
                                onClick={() => void handleClientReview(log.id, 'Approved', '')}
                                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {log.status === 'Approved' ? 'Approved' : 'Approve'}
                              </button>
                              <button
                                type="button"
                                disabled={reviewBusyId === log.id}
                                onClick={() => {
                                  setDisputeTargetId(disputeTargetId === log.id ? null : log.id);
                                  setDisputeNote(log.clientNote || '');
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                              >
                                <Flag className="w-3 h-3" /> Flag
                              </button>
                            </div>
                            {disputeTargetId === log.id && (
                              <div className="flex gap-1.5">
                                <input
                                  value={disputeNote}
                                  onChange={(e) => setDisputeNote(e.target.value)}
                                  placeholder="Explain question or issue..."
                                  className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleClientReview(log.id, 'Disputed', disputeNote)
                                  }
                                  className="rounded bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                                >
                                  Submit
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <>
                            <span className="font-mono text-[11px] font-semibold text-[#6A102E]">
                              {formatHoursHuman(log.hoursWorked)}
                            </span>
                            {viewerRole === 'admin' && (
                              <button
                                type="button"
                                onClick={() => void deleteWorkLogEntry(actor, order.id, log.id)}
                                className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:underline cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" /> Remove
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Real-Time Workroom Chat Box */}
        <div className="xl:col-span-5 rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col h-[660px] overflow-hidden">
          <div className="border-b border-slate-200 bg-[#240612] px-5 py-4 text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-full bg-[#F2B94B] text-[#1A050D] flex items-center justify-center font-bold">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-sm font-bold text-white">
                  Workroom Live Chat · {order.orderCode}
                </h3>
                <p className="text-[11px] text-[#FDE68A]/85">
                  Hours logged, screenshots & direct messages update here live
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live
            </span>
          </div>

          {/* Messages Feed */}
          <div
            ref={chatScrollRef}
            className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F4F6FA]"
          >
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-2">
                <MessageSquare className="w-8 h-8 text-slate-300" />
                <div className="text-xs font-semibold text-slate-700">
                  Start the conversation on {order.orderCode}
                </div>
                <p className="text-[11px] text-slate-500 max-w-xs">
                  Messages, revision requests, work screenshots, and hourly progress updates between client and team appear right here.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMine = viewerRole === msg.senderRole;

                if (msg.messageType === 'worklog') {
                  return (
                    <div
                      key={msg.id}
                      className="rounded-xl border border-[#F2B94B]/60 bg-white p-3.5 shadow-sm space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1 font-bold text-[#6A102E]">
                          <Camera className="w-3.5 h-3.5 text-[#C89B3C]" />
                          Work Diary Snapshot · {msg.senderName}
                        </span>
                        <span className="text-slate-400">{formatShortTime(msg.createdAtMs)}</span>
                      </div>
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        <span className="rounded bg-[#240612] px-2 py-0.5 font-mono font-bold text-[#F2B94B]">
                          +{(msg.hoursLogged || 0).toFixed(2)} hrs
                        </span>
                        <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-mono font-bold text-emerald-700">
                          {formatUSD(msg.billableAmount || 0)}
                        </span>
                        {typeof msg.activityPercent === 'number' && (
                          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-slate-700">
                            {msg.activityPercent}% focus
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-800 leading-relaxed">{msg.text}</p>
                      {msg.attachmentUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: msg.attachmentUrl!,
                              title: `${msg.senderName} — ${msg.text}`,
                            })
                          }
                          className="block w-full overflow-hidden rounded-lg border border-slate-200 cursor-pointer group relative"
                        >
                          <img
                            src={msg.attachmentUrl}
                            alt={msg.attachmentName || 'Work diary screenshot'}
                            className="w-full h-36 object-cover group-hover:scale-105 transition-transform"
                          />
                          <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-2 py-0.5 text-[10px] text-white">
                            Click to view full screenshot
                          </span>
                        </button>
                      )}
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1.5 shadow-sm ${
                        isMine
                          ? 'bg-[#6A102E] text-white rounded-br-sm'
                          : 'bg-white border border-slate-200 text-slate-900 rounded-bl-sm'
                      }`}
                    >
                      <div
                        className={`flex items-center justify-between gap-3 text-[10px] ${
                          isMine ? 'text-[#FDE68A]' : 'text-slate-500'
                        }`}
                      >
                        <span className="font-bold">
                          {msg.senderName} ({msg.senderRole === 'admin' ? 'NEXORA' : msg.senderRole === 'freelancer' ? 'Freelancer' : 'Client'})
                        </span>
                        <span>{formatShortTime(msg.createdAtMs)}</span>
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                      {msg.attachmentUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: msg.attachmentUrl!,
                              title: msg.attachmentName || msg.text,
                            })
                          }
                          className="block overflow-hidden rounded-lg border border-white/20 cursor-pointer"
                        >
                          <img
                            src={msg.attachmentUrl}
                            alt={msg.attachmentName || 'Chat attachment'}
                            className="max-h-40 w-full object-cover"
                          />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Chat Composer */}
          <form
            onSubmit={handleSendChat}
            onPaste={(e) => handlePasteImage(e, 'chat')}
            className="border-t border-slate-200 bg-white p-3 space-y-2"
          >
            {chatAttachUrl && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={chatAttachUrl}
                    alt="Attachment preview"
                    className="h-8 w-10 rounded object-cover"
                  />
                  <span className="truncate text-slate-700 font-medium">
                    {chatAttachName || 'Screenshot attached'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setChatAttachUrl('');
                    setChatAttachName('');
                  }}
                  aria-label="Remove chat attachment"
                  className="text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <label
                className="rounded-lg border border-slate-300 bg-slate-50 p-2 text-slate-600 hover:border-[#6A102E] hover:text-[#6A102E] cursor-pointer shrink-0"
                title="Attach screenshot or image"
              >
                <Paperclip className="w-4 h-4" />
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleScreenshotFile(f, 'chat');
                  }}
                />
              </label>
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Type message or paste screenshot (Ctrl+V)..."
                aria-label="Workroom chat message"
                className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-[#6A102E] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingChat || (!chatInput.trim() && !chatAttachUrl)}
                aria-label="Send message"
                className="inline-flex items-center gap-1 rounded-lg bg-[#6A102E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#82153A] disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5 text-[#F2B94B]" />
                Send
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Screenshot Full-Size Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-5xl w-full rounded-2xl bg-[#1A050D] border border-white/15 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 text-xs text-white">
              <span className="font-semibold truncate">{lightboxImage.title}</span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close screenshot preview"
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[80vh] overflow-auto">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="max-w-full max-h-[80vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
