# Revfin RSA — Cloud Retention & Auto-Delete Policy

## 1. Verification Photos (`verification-photos/` in Firebase Storage) — 3 Days
Every uploaded verification photo sets custom metadata `createdAt` and `expiresAt` (`createdAt + 3 days`).
Apply the included lifecycle rule using Google Cloud CLI:

```bash
gsutil lifecycle set storage.lifecycle.json gs://<YOUR_FIREBASE_STORAGE_BUCKET>
```

## 2. Completed `daily_sessions` & `inventory_logs` — 30 Days
Each `daily_sessions` and `inventory_logs` document includes an `expiresAt` Firestore Timestamp set to `createdAt + 30 days`.
Enable Firestore TTL on the `expiresAt` field for both collections:

```bash
gcloud firestore fields ttls update expiresAt --collection-group=daily_sessions --enable-ttl --database=ai-studio-vatucalrsaevroad-79311411-e4f4-4b8d-a5f5-820f3d8a9f2c
gcloud firestore fields ttls update expiresAt --collection-group=inventory_logs --enable-ttl --database=ai-studio-vatucalrsaevroad-79311411-e4f4-4b8d-a5f5-820f3d8a9f2c
```

## 3. Pending Shortages (`pending_shortages`) — Permanent Until Resolved
Documents in `pending_shortages` with `status == "pending"` intentionally **omit `expiresAt`**, so they are **never auto-deleted** by TTL after 30 days and remain active with a live day counter until a manager marks them `"resolved"`.

## 4. Google Sheets Webhook Setup
Deploy a Google Apps Script Web App (`doPost(e)`) that routes incoming JSON `{ sheetName, timestamp, data }` to the matching tab (`tickets`, `daily_sessions`, `inventory_logs`, `pending_shortages`, `team_members`), then configure `SHEET_WEBHOOK_URL` (server secret, recommended) or `VITE_SHEET_WEBHOOK_URL` in your environment variables.
