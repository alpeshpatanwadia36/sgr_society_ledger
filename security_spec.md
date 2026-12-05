# Society Ledger — Firestore Security Specification (Phase 0)

## 1. Data Invariants

1. **Zero-Trust Default Deny**: Every document path not explicitly matched is denied (`allow read, write: if false`).
2. **Verified Identity Mandate**: All read and write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Trusted Admin Resolution**: Admin privileges come strictly from `/admins/{uid}` or the bootstrapped verified admin email (`vasad36@gmail.com`), never from client-editable profile fields or custom claims.
4. **No Self-Assigned Roles**: A user creating `/members/{uid}` can only set `role == "member"` and `status == "active"`, and can never alter `role`, `status`, `uid`, `email`, or `createdAt` on update.
5. **PII Isolation**: `/members/{uid}` (containing `email` and `phone`) is readable only by the owner (`uid == request.auth.uid`) or a Society Admin.
6. **Payment & Dues Isolation**: `/dues/{dueId}` and `/payments/{paymentId}` are readable/listable by regular members strictly when `resource.data.memberUid == request.auth.uid`. Society Admins can read/list/write all records.
7. **Referential & Financial-Year Integrity**: Expenses, dues, and payments must reference an existing `/financialYears/{fyId}` (and existing `/flats/{flatId}` for dues/payments), with `fyMonthIndex` strictly in `[1..12]` and positive finite INR amounts.
8. **Temporal & Immutability Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on updates.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Unverified Admin Email Spoof**: Request with `email: "vasad36@gmail.com"`, `email_verified: false` attempting `create` on `/expenses/exp_spoof`.
2. **Self-Promotion on Registration**: Regular user creating `/members/{uid}` with `{ "role": "admin", "status": "active", ... }`.
3. **Privilege Escalation via Profile Update**: Regular user updating `/members/{uid}` with `{ "role": "admin" }`.
4. **Cross-Member PII Scrape**: Member A attempting `get` or `list` on `/members/{memberBUid}`.
5. **Cross-Member Dues Snooping**: Member A attempting `list` on `/dues` without `where("memberUid", "==", memberA.uid)` or `get` on Member B's due.
6. **Cross-Member Payment Snooping**: Member A attempting `get` on `/payments/{memberBPaymentId}`.
7. **Member Forging an Expense**: Regular member attempting `create` on `/expenses/exp_fake`.
8. **Member Forging a Payment Receipt**: Regular member attempting `create` on `/payments/pay_fake` to clear their own dues.
9. **Shadow Field Injection**: Admin or Member updating a document with an unlisted ghost field `{ "isVerifiedOverride": true }`.
10. **ID Poisoning / Resource Exhaustion**: Attempting `create` on `/expenses/{150-char-invalid-id}` or injecting a 5000-char `title`.
11. **Backdated Timestamp Tampering**: Creating an expense with client-forged `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
12. **Orphaned Expense / Negative Amount**: Admin creating an expense with a non-existent `financialYearId: "FY9999-00"` or `amount: -500`.
