import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync('firestore.rules', 'utf8');

test('firestore.rules includes default-deny safety net and Eight Pillars primitives', () => {
  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
});

test('all private ERP collections forbid unauthenticated access', () => {
  const privateCollections = [
    'customers', 'projects', 'project_payments', 'invoices',
    'quotations', 'income', 'expenses', 'accounts',
    'account_transactions', 'ledger_entries', 'activity_logs', 'backups', 'users', 'client_profiles',
  ];
  for (const col of privateCollections) {
    const matchRegex = new RegExp(`match /${col}/\\{[^}]+\\}\\s*\\{([\\s\\S]*?)\\n\\s*\\}`);
    const m = rules.match(matchRegex);
    assert.ok(m, `Missing match block for ${col}`);
    assert.ok(!/allow (get|list|read):\s*if true/.test(m[1]), `${col} must not allow public read`);
  }
});

test('public lead creation locks initial status to New and forbids public read', () => {
  const m = rules.match(/match \/leads\/\{leadId\}\s*\{([\s\S]*?)\n\s*\}/);
  assert.ok(m);
  assert.match(m[1], /incoming\(\)\.status == 'New'/);
  assert.ok(!/allow (get|list|read):\s*if true/.test(m[1]));
});

test('public client sign-up profiles are isolated from ERP staff roles and forbid privilege escalation', () => {
  const cp = rules.match(/match \/client_profiles\/\{userId\}\s*\{([\s\S]*?)\n\s*\}/);
  assert.ok(cp, 'Missing client_profiles match block');
  assert.match(cp[1], /incoming\(\)\.role == 'client'/);
  assert.match(cp[1], /request\.auth\.uid == userId/);
  assert.match(cp[1], /allow list:\s*if isSuperAdmin\(\);/);
  assert.match(cp[1], /affectedKeys\(\)\.hasOnly\(\['displayName', 'phone', 'company', 'updatedAt'\]\)/);

  const users = rules.match(/match \/users\/\{userId\}\s*\{([\s\S]*?)\n\s*\}/);
  assert.ok(users);
  assert.ok(!/incoming\(\)\.role == 'client'/.test(users[1]), 'client signups must never write to /users');
});

test('site_settings allows promoBanner and portfolio/projects support expanded SEO & mobile categories', () => {
  assert.match(rules, /'promoBanner'/);
  assert.match(rules, /'SEO & Digital Marketing'/);
  assert.match(rules, /'Digital Marketing & SEO'/);
  assert.match(rules, /'Mobile App Development'/);
});

test('paymentMethod is strictly restricted to Crypto across payment, income, expense, order, and $1 pass rules', () => {
  const matches = rules.match(/data\.paymentMethod\s*==\s*'Crypto'/g) || [];
  assert.equal(matches.length, 5);
  assert.ok(!/JazzCash|Easypaisa|Bank Transfer/.test(rules));
});

test('public order creation locks initial status to Pending Payment and forbids public reads', () => {
  const m = rules.match(/match \/orders\/\{orderId\}\s*\{([\s\S]*?)\n\s*\}/);
  assert.ok(m, 'Missing match block for /orders');
  assert.match(m[1], /incoming\(\)\.status == 'Pending Payment'/);
  assert.ok(!/allow (get|list|read):\s*if true/.test(m[1]));
});

test('site_settings allows admin control of crypto wallet and order booking fields', () => {
  assert.match(rules, /'orderBookingEnabled'/);
  assert.match(rules, /'cryptoWalletAddress'/);
  assert.match(rules, /'cryptoNetworks'/);
  assert.match(rules, /'orderInstructions'/);
});

test('services and orders support dual Project Contract and Hourly pricing models', () => {
  assert.match(rules, /'hourlyRate'/);
  assert.match(rules, /'pricingModel'/);
  assert.match(rules, /'Project Contract',\s*'Hourly'/);
  assert.match(rules, /data\.quantity\s*<=\s*500/);
});

test('order work_logs and messages subcollections enforce Master Gate, client approval field lock, and role-locked chat', () => {
  assert.match(rules, /match \/work_logs\/\{logId\}/);
  assert.match(rules, /match \/messages\/\{messageId\}/);
  assert.match(rules, /isOrderParticipant\(orderId\)/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['status', 'clientNote', 'updatedAt'\]\)/);
  assert.match(rules, /incoming\(\)\.senderRole == 'client'/);
  assert.match(rules, /incoming\(\)\.messageType in \['text', 'attachment'\]/);
});

test('remote jobs marketplace enforces strict $1 crypto pass before proposal submission, interview Inbox subcollection, and PII protection', () => {
  const jobsBlock = rules.match(/match \/jobs\/\{jobId\}\s*\{([\s\S]*?)\n\s*\}/);
  assert.ok(jobsBlock, 'Missing /jobs match block');
  assert.ok(!/posterEmail/.test(jobsBlock[1]), 'Public /jobs docs must not expose posterEmail PII');

  const passBlock = rules.match(/match \/freelancer_passes\/\{passId\}\s*\{([\s\S]*?)\n\s*\}/);
  assert.ok(passBlock, 'Missing /freelancer_passes match block');
  assert.match(rules, /data\.feeUsd == 1/);
  assert.match(rules, /'proofImageDataUrl'/);
  assert.match(passBlock[1], /incoming\(\)\.status == 'Pending Verification'/);
  assert.match(passBlock[1], /incoming\(\)\.unlimitedProposals == false/);
  assert.match(passBlock[1], /'proofImageDataUrl'/);

  const propStart = rules.indexOf('match /job_proposals/{proposalId}');
  const custStart = rules.indexOf('match /customers/{customerId}');
  assert.ok(propStart > -1 && custStart > propStart, 'Missing /job_proposals match block');
  const propSection = rules.slice(propStart, custStart);
  assert.match(propSection, /hasActiveFreelancerPass\(\)/);
  assert.ok(!/\(isOrderStaff\(\) \|\| hasActiveFreelancerPass\(\)\)/.test(propSection), 'Must enforce strict $1 pass without staff bypass on create');
  assert.match(propSection, /incoming\(\)\.status == 'Submitted'/);
  assert.match(propSection, /match \/messages\/\{messageId\}/);
  assert.match(propSection, /isProposalParticipant\(proposalId\)/);
  assert.match(propSection, /'Interviewing'/);
  assert.ok(!/allow (get|list|read):\s*if true/.test(propSection));
});

