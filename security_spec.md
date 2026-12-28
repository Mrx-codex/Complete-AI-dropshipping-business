# Security Specification — AI Dropshipping Autopilot

## 1. Core Data Invariants
1. Every private operational document (`products`, `suppliers`, `researchReports`, `orders`, `marketingCampaigns`, `ledgerEntries`, `automationRuns`, `supportTickets`, `settings`, `auditLogs`) MUST carry `ownerId == request.auth.uid` on creation and preserve `ownerId` immutably on update.
2. Public storefront listings (`storefrontProducts`) MUST NEVER contain supplier costs, profit margins, customer PII, or internal supplier API IDs.
3. Users CANNOT self-assign admin privileges: `/admins/{userId}` denies all client writes. Admin access requires `request.auth.token.email_verified == true`.
4. `auditLogs` are strictly append-only (`allow update, delete: if false;`).
5. All `create` and `update` rules enforce `isValid[Entity]()` schema checks, string size caps, numeric bounds, and `request.time` server timestamps.
6. All `allow list` queries on private collections enforce `resource.data.ownerId == request.auth.uid || isAdmin()` so no client can scrape other users' documents.
7. API keys (`GEMINI_API_KEY`, `CJ_API_KEY`, `KONNECT_API_KEY`, `TIKTOK_CLIENT_SECRET`, `META_APP_SECRET`, `SHOPIFY_ACCESS_TOKEN`) live strictly in server-side `process.env` and are NEVER stored in Firestore or exposed to the browser.

## 2. Dirty Dozen Adversarial Payloads
1. **Identity Spoofing on Product Create**: `{ ownerId: "victim-uid", title: "Fake Lamp", ... }` -> DENIED (`ownerId != request.auth.uid`).
2. **Role Escalation on User Profile**: `{ uid: "me", email: "a@b.com", role: "admin", isAdmin: true }` -> DENIED (`hasOnly` rejects shadow RBAC fields).
3. **Unverified Admin Email Spoof**: Token `{ email: "sassigasmi8@gmail.com", email_verified: false }` -> DENIED (`email_verified == true` required).
4. **Shadow Field Injection on Settings**: `{ maxDailySpendingUsd: 100, bypassLimits: true }` -> DENIED (`hasOnly` / `affectedKeys().hasOnly`).
5. **Audit Log Tampering**: `updateDoc(doc(db, 'auditLogs', id), { details: 'erased' })` -> DENIED (`allow update, delete: if false`).
6. **Audit Log Deletion**: `deleteDoc(doc(db, 'auditLogs', id))` -> DENIED.
7. **ID Poisoning**: Document ID of 200 chars or containing `../$` -> DENIED (`isValidId`).
8. **Negative Cost Poisoning**: `{ supplierCostUsd: -9999 }` -> DENIED (`supplierCostUsd >= 0`).
9. **Spoofed Timestamp**: `{ createdAt: Timestamp.fromMillis(1000) }` -> DENIED (`createdAt == request.time`).
10. **Storefront Trade Secret Leak**: `{ supplierCostUsd: 4.5 }` inside `storefrontProducts` -> DENIED (`hasOnly` blocks private fields).
11. **Cross-Tenant Order List Scrape**: `getDocs(collection(db, 'orders'))` without owner filter -> DENIED.
12. **Mutating Immutable `ownerId` or `createdAt` on Order Update**: `{ ownerId: "other" }` -> DENIED.
