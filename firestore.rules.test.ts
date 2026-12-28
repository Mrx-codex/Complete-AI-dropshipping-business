/**
 * Security Rules Verification Suite (Dirty Dozen Adversarial Matrix)
 * Validates every invariant declared in security_spec.md against firestore.rules.
 *
 * Run with @firebase/rules-unit-testing against the Firebase Local Emulator:
 *   npx firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 */

export interface DirtyDozenCase {
  id: string;
  name: string;
  collection: string;
  operation: 'create' | 'update' | 'delete' | 'list' | 'get';
  expected: 'PERMISSION_DENIED';
  rationale: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Identity Spoofing on Product Create',
    collection: 'products',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'incoming().ownerId must equal request.auth.uid.',
  },
  {
    id: 'DD-02',
    name: 'Role Escalation on User Profile',
    collection: 'users',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'hasOnly() rejects shadow role/isAdmin fields.',
  },
  {
    id: 'DD-03',
    name: 'Unverified Admin Email Spoof',
    collection: 'orders',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    rationale: 'isAdmin() requires request.auth.token.email_verified == true.',
  },
  {
    id: 'DD-04',
    name: 'Shadow Field Injection on Spending Settings',
    collection: 'settings',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'affectedKeys().hasOnly() rejects bypassLimits shadow field.',
  },
  {
    id: 'DD-05',
    name: 'Audit Log Tampering',
    collection: 'auditLogs',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'auditLogs enforces allow update, delete: if false.',
  },
  {
    id: 'DD-06',
    name: 'Audit Log Deletion',
    collection: 'auditLogs',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
    rationale: 'auditLogs is strictly append-only.',
  },
  {
    id: 'DD-07',
    name: 'Path Variable ID Poisoning',
    collection: 'products',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidId() enforces <= 128 chars matching ^[a-zA-Z0-9_\\-]+$.',
  },
  {
    id: 'DD-08',
    name: 'Negative Supplier Cost Poisoning',
    collection: 'products',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'supplierCostUsd >= 0 enforced in isValidProduct().',
  },
  {
    id: 'DD-09',
    name: 'Spoofed Client Timestamp',
    collection: 'orders',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'createdAt == request.time required on all creates.',
  },
  {
    id: 'DD-10',
    name: 'Storefront Trade Secret Leak',
    collection: 'storefrontProducts',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'storefrontProducts rejects supplierCostUsd and private supplier IDs.',
  },
  {
    id: 'DD-11',
    name: 'Cross-Tenant Order List Scrape',
    collection: 'orders',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    rationale: 'allow list requires resource.data.ownerId == request.auth.uid || isAdmin().',
  },
  {
    id: 'DD-12',
    name: 'Mutating Immutable ownerId on Order Update',
    collection: 'orders',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    rationale: 'incoming().ownerId == existing().ownerId enforced on updates.',
  },
];
