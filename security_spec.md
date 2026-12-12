# Security Specification — Nikkou Smart HRMS (Phase 0 TDD)

## 1. Data Invariants
1. **Authentication & Email Verification**: All reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
2. **No Self-Assigned Privileges**: Users creating their own `/users/{userId}` document may only assign `role: 'Employee'` unless they are the verified bootstrapped admin (`rateesh@nikkoucorporation.com`) or an existing `/admins/{uid}`. Users cannot elevate their own `role` or `status` via self-update.
3. **PII Isolation**: `/users/{userId}` can only be read (`get`) by `isOwner(userId)` or `isAdmin()`, and listed only by `isAdmin()`.
4. **Path Variable Hardening**: Every document ID path variable (`userId`, `configId`, `reqId`, `empId`, `contractId`, `exitId`, `logId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars.
5. **Identity Integrity & Immutability**: Every created document must bind `createdByUid == request.auth.uid` (or `actorUid == request.auth.uid` for audit logs), and `createdByUid` + `createdAt` + `companyCode` are immutable on update.
6. **Temporal Integrity**: All `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
7. **Terminal State Locking**: Once a `ManpowerRequisition` reaches `ACTIVATED`, `REJECTED`, or `REVOKED`, non-admin users cannot mutate it.
8. **Immutable Audit Trail**: `/auditLogs/{logId}` supports `create` and `get`/`list` by authorized staff/admins only; `update` and `delete` are strictly denied for everyone.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: `GET /requisitions/REQ-001` with `auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoofing**: `CREATE /orgConfigs/nikkou_master` with `email: 'rateesh@nikkoucorporation.com'` and `email_verified: false` -> `PERMISSION_DENIED`.
3. **Self-Assigned Admin Role**: `CREATE /users/user_abc` with `uid: 'user_abc'`, `role: 'System Admin'` by non-admin -> `PERMISSION_DENIED`.
4. **Role Escalation on Update**: `UPDATE /users/user_abc` changing `role` from `'Employee'` to `'HR Head'` -> `PERMISSION_DENIED`.
5. **PII Cross-User Scrape**: `GET /users/other_uid` or `LIST /users` by non-admin `'Employee'` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: `CREATE /requisitions/<1500-char-junk-id>` -> `PERMISSION_DENIED`.
7. **Shadow / Ghost Field Injection**: `CREATE /requisitions/REQ-999` with extra field `isBypassed: true` -> `PERMISSION_DENIED`.
8. **CreatedBy Spoofing**: `CREATE /requisitions/REQ-999` with `createdByUid: 'someone_else'` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: `CREATE /requisitions/REQ-999` with `createdAt: '2020-01-01T00:00:00Z'` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Terminal State Mutation**: Non-admin `UPDATE /requisitions/REQ-001` where `existing.currentStage == 'ACTIVATED'` -> `PERMISSION_DENIED`.
11. **Value Poisoning**: `UPDATE /requisitions/REQ-001` with `proposedMonthlyCtc: "999999"` (string instead of number) or oversized `notes` (`> 500` chars) -> `PERMISSION_DENIED`.
12. **Audit Log Tampering**: `UPDATE` or `DELETE` on `/auditLogs/LOG-001` even by an admin -> `PERMISSION_DENIED`.
