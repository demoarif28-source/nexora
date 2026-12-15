# NEXORA Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Public/Private Isolation**: Financial, CRM, HR, invoice, quotation, ledger, account, backup, and lead records MUST NEVER be readable (`get` or `list`) by unauthenticated visitors or unverified accounts.
2. **Verified Staff & Role-Based Access**: Only verified authenticated users (`request.auth.token.email_verified == true`) registered as active staff in `/users/{uid}` or bootstrapped Super Admin (`demoarif28@gmail.com` or `/admins/{uid}`) may read/write private ERP collections according to their role (`super_admin`, `accountant`, `project_manager`, `staff`).
3. **Public Lead Submission Integrity**: Unauthenticated visitors may ONLY `create` documents in `/leads/{leadId}` with `status == 'New'` and `createdAt == request.time`, and may NEVER `get`, `list`, `update`, or `delete` leads.
4. **Immutable Audit & Accounting History**: Financial records (`income`, `expenses`, `project_payments`, `ledger_entries`, `account_transactions`, `activity_logs`) must preserve server timestamps (`createdAt == request.time`) and prevent tampering with immutable audit fields.
5. **Path Variable & Payload Size Hardening**: Every single-document operation enforces `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars), strict `keys().hasAll(...)` + `keys().hasOnly(...)`, and explicit `.size()` bounds on all strings and lists.

## 2. Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/customers/{id}` or `/invoices/{id}`.
2. Unauthenticated `list` of `/leads` or `/expenses`.
3. Public lead submission attempting to set `status: 'Converted'` on creation.
4. Public lead submission injecting shadow field `isAdmin: true`.
5. Unverified email user (`email_verified == false`) attempting to write `/customers/{id}`.
6. Staff user attempting to escalate own role in `/users/{uid}` (`role: 'super_admin'`).
7. Non-admin staff attempting to delete `/backups/{id}` or modify `/site_settings/main`.
8. Oversized ID injection (`1500` chars) on `/projects/{projectId}`.
9. Client forging backdated `createdAt` timestamp (`createdAt != request.time`) on `/income/{id}`.
10. Accountant attempting to read/write without active status (`active: false`).
11. Public visitor attempting `list` on `/services` without `available == true` filter.
12. Shadow update modifying immutable `customerCode` or `createdAt` on `/customers/{id}`.
13. Freelancer attempting to self-activate `/freelancer_passes/{uid}` (`status: 'Active'` or `unlimitedProposals: true`) on create, or paying other than `$1` via `'Crypto'`.
14. Freelancer (or any user without an `'Active'` `$1` registration pass in `/freelancer_passes/{uid}`) attempting to submit `/job_proposals/{proposalId}`.
15. Non-owner reading or hijacking another user's private proposals in `/job_proposals/{proposalId}`.
16. Freelancer attempting to message inside `/job_proposals/{proposalId}/messages/{messageId}` before the customer/admin moves the proposal to `'Interviewing'` or `'Hired'`.

