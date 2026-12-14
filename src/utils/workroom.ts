import type { ServiceOrder, WorkLogEntry } from '../types/nexora';
import { roundCurrency } from './accounting';

export interface DailyWorkBreakdown {
  date: string;
  hours: number;
  amount: number;
  screenshots: number;
}

export interface WorkroomAccountingSummary {
  isHourly: boolean;
  hourlyRate: number;
  bookedHours: number;
  billableHours: number;
  approvedHours: number;
  pendingReviewHours: number;
  disputedHours: number;
  remainingHours: number;
  overageHours: number;
  totalEarnedUsd: number;
  prepaidUsd: number;
  remainingBudgetUsd: number;
  avgActivityPercent: number;
  screenshotCount: number;
  progressPercent: number;
  dailyBreakdown: DailyWorkBreakdown[];
}

export interface AutoCaptureIntervalOption {
  seconds: number;
  label: string;
}

export const AUTO_CAPTURE_INTERVALS: AutoCaptureIntervalOption[] = [
  { seconds: 60, label: 'Every 1 min (Fast)' },
  { seconds: 300, label: 'Every 5 min' },
  { seconds: 600, label: 'Every 10 min (Upwork)' },
  { seconds: 900, label: 'Every 15 min' },
];

export function clampActivityPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function calculateIntervalHours(elapsedSeconds: number): number {
  const safeSeconds = Math.max(1, Number(elapsedSeconds) || 0);
  const hours = roundCurrency(safeSeconds / 3600);
  return Math.max(0.01, Math.min(24, hours));
}

export function formatCountdownTimer(secondsRemaining: number): string {
  const safe = Math.max(0, Math.floor(Number(secondsRemaining) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildAutoWorkMemo(
  customMemo: string,
  workerRole: string,
  autoSnapNumber: number,
): string {
  const trimmed = (customMemo || '').trim();
  if (trimmed) return trimmed;
  const role = (workerRole || 'Specialist').trim() || 'Specialist';
  const count = Math.max(1, Math.floor(autoSnapNumber || 1));
  return `${role} active work session (Auto-screenshot #${count})`;
}

export function formatHoursHuman(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '0h 00m';
  const totalMinutes = Math.round(hours * 60);
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hrs}h ${String(mins).padStart(2, '0')}m`;
}

export function formatElapsedTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function calculateWorkroomAccounting(
  order: Pick<ServiceOrder, 'pricingModel' | 'quantity' | 'unitPrice' | 'totalAmount'>,
  workLogs: WorkLogEntry[],
): WorkroomAccountingSummary {
  const isHourly = order.pricingModel === 'Hourly';
  const bookedHours = isHourly ? Math.max(0, Number(order.quantity) || 0) : 0;
  const hourlyRate = isHourly
    ? roundCurrency(Math.max(0, Number(order.unitPrice) || 0))
    : 0;
  const prepaidUsd = roundCurrency(Math.max(0, Number(order.totalAmount) || 0));

  let billableHours = 0;
  let approvedHours = 0;
  let pendingReviewHours = 0;
  let disputedHours = 0;
  let totalEarnedUsd = 0;
  let weightedActivitySum = 0;
  let screenshotCount = 0;

  const dailyMap = new Map<string, DailyWorkBreakdown>();

  for (const log of workLogs) {
    const hrs = roundCurrency(Math.max(0, Number(log.hoursWorked) || 0));
    const amt = roundCurrency(
      Number.isFinite(log.billableAmount) && log.billableAmount >= 0
        ? log.billableAmount
        : hrs * (Number(log.hourlyRate) || hourlyRate),
    );
    const hasScreenshot = Boolean((log.screenshotUrl || '').trim());
    if (hasScreenshot) screenshotCount += 1;

    if (log.status === 'Disputed') {
      disputedHours = roundCurrency(disputedHours + hrs);
      continue;
    }

    billableHours = roundCurrency(billableHours + hrs);
    totalEarnedUsd = roundCurrency(totalEarnedUsd + amt);
    weightedActivitySum += hrs * clampActivityPercent(log.activityPercent);

    if (log.status === 'Approved') {
      approvedHours = roundCurrency(approvedHours + hrs);
    } else {
      pendingReviewHours = roundCurrency(pendingReviewHours + hrs);
    }

    const dayKey = log.workDate || 'Undated';
    const existing = dailyMap.get(dayKey) || {
      date: dayKey,
      hours: 0,
      amount: 0,
      screenshots: 0,
    };
    existing.hours = roundCurrency(existing.hours + hrs);
    existing.amount = roundCurrency(existing.amount + amt);
    if (hasScreenshot) existing.screenshots += 1;
    dailyMap.set(dayKey, existing);
  }

  const remainingHours = isHourly
    ? roundCurrency(Math.max(0, bookedHours - billableHours))
    : 0;
  const overageHours = isHourly
    ? roundCurrency(Math.max(0, billableHours - bookedHours))
    : 0;
  const remainingBudgetUsd = roundCurrency(prepaidUsd - totalEarnedUsd);
  const avgActivityPercent =
    billableHours > 0 ? Math.round(weightedActivitySum / billableHours) : 0;
  const progressPercent =
    bookedHours > 0
      ? Math.min(100, Math.round((billableHours / bookedHours) * 100))
      : 0;

  const dailyBreakdown = Array.from(dailyMap.values()).sort((a, b) =>
    b.date.localeCompare(a.date),
  );

  return {
    isHourly,
    hourlyRate,
    bookedHours,
    billableHours,
    approvedHours,
    pendingReviewHours,
    disputedHours,
    remainingHours,
    overageHours,
    totalEarnedUsd,
    prepaidUsd,
    remainingBudgetUsd,
    avgActivityPercent,
    screenshotCount,
    progressPercent,
    dailyBreakdown,
  };
}
