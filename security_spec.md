# Revfin RSA — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Dynamic Primary Owner Root of Trust**: Only `/systemConfig/ownership.primaryOwnerEmail` (or `navovianext@gmail.com` before initialization) with `email_verified == true` satisfies `isOwner()`.
2. **Invite Code Atomicity & Ownership PII Isolation**: `/authorizedEmails`, `/inviteCodes`, and `/systemConfig/ownership` remain strictly isolated from non-owners.
3. **Verified Authentication Gate**: All 7 operational collections (`master_tools`, `master_parts`, `team_members`, `tickets`, `daily_sessions`, `inventory_logs`, `pending_shortages`) require `isVerifiedUser()` (authenticated with verified email).
4. **No Plaintext Passwords in Firestore**: `team_members` allows only optional `passwordHash` and `passwordSalt`; plaintext `password` is strictly rejected by `hasOnly(...)`.
5. **Bounded Arrays & Safe Document Sizes**: All list fields (`issuedTools`, `returnedTools`, `missingTools`, `issuedParts`, `returnedParts`, `tools`, `parts`, `partsUsed`) enforce `.size() <= 60` and photo fields stay capped at 600,000 characters.
6. **Permanent Shortage Integrity**: `pending_shortages` forbids `expiresAt` shadow fields so pending shortages can never be accidentally deleted by TTL. Every shortage requires non-empty `reason` and `shortageQty >= 1 && shortageQty <= 1000`.
7. **Retention Policy Metadata**: `daily_sessions` and `inventory_logs` require `expiresAt` timestamp (+30 days).

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read/write on any collection (`auth == null`).
2. List scraping `/authorizedEmails` or `/inviteCodes` as a non-owner.
3. Reading `/systemConfig/ownership` as a non-owner.
4. Injecting plaintext `password` field into `/team_members/{id}`.
5. Deleting a `/team_members/{id}` record as a non-Ops user.
6. Creating `/pending_shortages/{id}` with empty `reason` or `shortageQty: 0`.
7. Adding an `expiresAt` shadow field to `/pending_shortages/{id}` to try to bypass permanent retention.
8. Creating `/daily_sessions/{id}` with an invalid status enum (`"HACKED"`).
9. Injecting a 200-element array into `issuedTools` on `/daily_sessions/{id}`.
10. Creating `/master_tools/{id}` or `/master_parts/{id}` with path-poisoning ID (`../../evil`).
11. Creating `/inventory_logs/{id}` without `expiresAt` timestamp.
12. Tampering with `createdAt` or `primaryOwnerEmail` on `/systemConfig/ownership`.
