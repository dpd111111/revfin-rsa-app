# Revfin RSA — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Primary Owner Root of Trust**: Only `navovianext@gmail.com` with `request.auth.token.email_verified == true` has Owner privileges (`isOwner()`).
2. **One-Time Invite Redemption Atomicity**: A non-owner Google user can ONLY create `/authorizedEmails/{request.auth.uid}` inside an atomic batch that simultaneously transitions an existing `ACTIVE` `/inviteCodes/{codeId}` document to `USED` with `usedByUid == request.auth.uid` and `usedByEmail == request.auth.token.email.lower()`.
3. **Terminal State Lock on Used Codes**: Once an `/inviteCodes/{codeId}` document has `status == 'USED'`, no non-owner can read, update, or reuse it. Only the Primary Owner can reset it to `ACTIVE` (clearing PII fields) or delete it.
4. **PII Isolation**:
   - `/authorizedEmails` cannot be listed by non-owners; non-owners can only `get` their own document `/authorizedEmails/{request.auth.uid}`.
   - `/inviteCodes` cannot be listed by non-owners; non-owners can only `get` a specific code ID if `status == 'ACTIVE'` (which carries zero user PII).
5. **No Self-Assigned Owner Role**: Non-owners cannot create an `AuthorizedEmail` with `role: 'OWNER'`.
6. **Strict Schema & Server Timestamps**: Every document enforces exact key allowlists (`hasAll` + `hasOnly`), string length bounds, ID regex (`^[a-zA-Z0-9_\-]+$`), and `request.time` server timestamps.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read of Invite Codes**: `GET /inviteCodes/DEvi0001` with `auth = null`.
2. **List Scraping Invite Codes**: `LIST /inviteCodes` as a non-owner verified Google user.
3. **List Scraping Authorized Emails (PII Leak)**: `LIST /authorizedEmails` as a non-owner verified Google user.
4. **Cross-User PII Read**: `GET /authorizedEmails/otherUserUid` as `userA`.
5. **Email Spoofing (Unverified Owner)**: `LIST /inviteCodes` with `email = 'navovianext@gmail.com'` and `email_verified = false`.
6. **Self-Authorization Without Invite Code**: `CREATE /authorizedEmails/{uid}` with `inviteCodeUsed: 'FAKE9999'` without a matching `ACTIVE` code update in the same batch.
7. **Invite Code Replay Attack**: `UPDATE /inviteCodes/DEvi0001` from `USED` -> `USED` (or `USED` -> `ACTIVE`) by a second user.
8. **Shadow Field Injection**: `CREATE /authorizedEmails/{uid}` including an extra ghost field `{ isSuperAdmin: true }`.
9. **Privilege Escalation to OWNER**: Non-owner attempting `CREATE /authorizedEmails/{uid}` with `role: 'OWNER'` while redeeming a valid code.
10. **Reading Used Code PII**: Non-owner attempting `GET /inviteCodes/DEvi0001` after `status == 'USED'`.
11. **Resource Poisoning / Invalid ID**: `CREATE /inviteCodes/../../admin!!` or a 200KB string in `displayName`.
12. **Client Timestamp Tampering**: `CREATE /authorizedEmails/{uid}` with `createdAt: Timestamp(2020-01-01)` instead of `request.time`.
