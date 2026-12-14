import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_CAPTURE_INTERVALS,
  buildAutoWorkMemo,
  calculateIntervalHours,
  calculateWorkroomAccounting,
  clampActivityPercent,
  formatCountdownTimer,
  formatElapsedTimer,
  formatHoursHuman,
} from './workroom';
import type { ServiceOrder, WorkLogEntry } from '../types/nexora';

const SAMPLE_ORDER: Pick<ServiceOrder, 'pricingModel' | 'quantity' | 'unitPrice' | 'totalAmount'> = {
  pricingModel: 'Hourly',
  quantity: 10,
  unitPrice: 12,
  totalAmount: 108, // e.g., $120 with 10% XMAS10 discount
};

const SAMPLE_LOGS: WorkLogEntry[] = [
  {
    id: 'wl-1',
    orderId: 'ord-1',
    orderCode: 'ORD-1001',
    workerName: 'David',
    workerRole: 'Lead Designer',
    workDate: '2026-12-13',
    timeSlot: '09:00 – 11:00 PKT',
    hoursWorked: 2,
    hourlyRate: 12,
    billableAmount: 24,
    activityPercent: 90,
    taskMemo: 'Designed landing page wireframe & palette',
    screenshotUrl: 'data:image/png;base64,AAA',
    status: 'Approved',
    createdAtMs: 1000,
  },
  {
    id: 'wl-2',
    orderId: 'ord-1',
    orderCode: 'ORD-1001',
    workerName: 'Sara',
    workerRole: 'Frontend Developer',
    workDate: '2026-12-14',
    timeSlot: '14:00 – 16:30 PKT',
    hoursWorked: 2.5,
    hourlyRate: 12,
    billableAmount: 30,
    activityPercent: 96,
    taskMemo: 'Built responsive navigation and checkout flow',
    screenshotUrl: 'data:image/png;base64,BBB',
    status: 'Logged',
    createdAtMs: 2000,
  },
  {
    id: 'wl-3',
    orderId: 'ord-1',
    orderCode: 'ORD-1001',
    workerName: 'Sara',
    workerRole: 'Frontend Developer',
    workDate: '2026-12-14',
    timeSlot: '17:00 – 18:00 PKT',
    hoursWorked: 1,
    hourlyRate: 12,
    billableAmount: 12,
    activityPercent: 40,
    taskMemo: 'Idle test log disputed by client',
    screenshotUrl: '',
    status: 'Disputed',
    createdAtMs: 3000,
  },
];

test('calculateWorkroomAccounting computes worked, approved, remaining, disputed, and daily breakdown accurately', () => {
  const summary = calculateWorkroomAccounting(SAMPLE_ORDER, SAMPLE_LOGS);
  assert.equal(summary.isHourly, true);
  assert.equal(summary.bookedHours, 10);
  assert.equal(summary.billableHours, 4.5);
  assert.equal(summary.approvedHours, 2);
  assert.equal(summary.pendingReviewHours, 2.5);
  assert.equal(summary.disputedHours, 1);
  assert.equal(summary.remainingHours, 5.5);
  assert.equal(summary.overageHours, 0);
  assert.equal(summary.totalEarnedUsd, 54);
  assert.equal(summary.remainingBudgetUsd, 54); // 108 prepaid - 54 earned
  assert.equal(summary.screenshotCount, 2);
  assert.equal(summary.progressPercent, 45);
  assert.equal(summary.avgActivityPercent, 93); // (2*90 + 2.5*96)/4.5 = 420/4.5 = 93.33 -> 93
  assert.equal(summary.dailyBreakdown.length, 2);
  assert.equal(summary.dailyBreakdown[0].date, '2026-12-14');
  assert.equal(summary.dailyBreakdown[0].hours, 2.5);
});

test('calculateWorkroomAccounting tracks overage hours when worked exceeds booked', () => {
  const overageOrder = { ...SAMPLE_ORDER, quantity: 3, totalAmount: 36 };
  const summary = calculateWorkroomAccounting(overageOrder, SAMPLE_LOGS);
  assert.equal(summary.remainingHours, 0);
  assert.equal(summary.overageHours, 1.5);
  assert.equal(summary.remainingBudgetUsd, -18);
  assert.equal(summary.progressPercent, 100);
});

test('formatHoursHuman, formatElapsedTimer, and clampActivityPercent format cleanly', () => {
  assert.equal(formatHoursHuman(1.5), '1h 30m');
  assert.equal(formatHoursHuman(0.25), '0h 15m');
  assert.equal(formatHoursHuman(0), '0h 00m');
  assert.equal(formatElapsedTimer(3665), '01:01:05');
  assert.equal(clampActivityPercent(135), 100);
  assert.equal(clampActivityPercent(-5), 0);
});

test('auto-screenshot interval helpers convert intervals, format countdowns, and build fallback memos', () => {
  assert.ok(AUTO_CAPTURE_INTERVALS.some((opt) => opt.seconds === 60));
  assert.ok(AUTO_CAPTURE_INTERVALS.some((opt) => opt.seconds === 600));
  assert.equal(calculateIntervalHours(60), 0.02);
  assert.equal(calculateIntervalHours(300), 0.08);
  assert.equal(calculateIntervalHours(600), 0.17);
  assert.equal(calculateIntervalHours(900), 0.25);
  assert.equal(calculateIntervalHours(3600), 1);
  assert.equal(formatCountdownTimer(599), '09:59');
  assert.equal(formatCountdownTimer(0), '00:00');
  assert.equal(buildAutoWorkMemo('  Implemented header UI  ', 'Designer', 2), 'Implemented header UI');
  assert.equal(buildAutoWorkMemo('', 'Designer', 3), 'Designer active work session (Auto-screenshot #3)');
});
