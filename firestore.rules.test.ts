/**
 * Dirty Dozen Security Rule Verification Specification (Test Harness)
 * Verifies all 12 adversarial payloads against DRAFT_firestore.rules / firestore.rules.
 */
export interface RuleTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: RuleTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read on shared portfolio',
    operation: 'get',
    path: 'land_portfolios/apiwat_portfolio_shared',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unlisted verified stranger reading shared portfolio',
    operation: 'get',
    path: 'land_portfolios/apiwat_portfolio_shared',
    auth: { uid: 'stranger-1', email: 'stranger@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified admin email spoof attack',
    operation: 'get',
    path: 'land_portfolios/apiwat_portfolio_shared',
    auth: { uid: 'spoof-1', email: 'aspowernetwork@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Collection list query on land_portfolios',
    operation: 'list',
    path: 'land_portfolios',
    auth: { uid: 'admin-1', email: 'aspowernetwork@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow ghost field injection (isAdmin: true)',
    operation: 'create',
    path: 'land_portfolios/apiwat_portfolio_shared',
    auth: { uid: 'admin-1', email: 'aspowernetwork@gmail.com', email_verified: true },
    payload: {
      plots: [],
      settings: {},
      clientUpdatedAtMs: 1,
      senderSessionId: 'sess-1',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Identity spoofing via updatedByEmail',
    operation: 'create',
    path: 'land_portfolios/user-abc',
    auth: { uid: 'user-abc', email: 'other@gmail.com', email_verified: true },
    payload: {
      plots: [],
      settings: {},
      clientUpdatedAtMs: 1,
      senderSessionId: 'sess-1',
      updatedByEmail: 'aspowernetwork@gmail.com',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Forged updatedAt timestamp instead of serverTimestamp',
    operation: 'create',
    path: 'land_portfolios/user-abc',
    auth: { uid: 'user-abc', email: 'other@gmail.com', email_verified: true },
    payload: {
      plots: [],
      settings: {},
      updatedAt: '2020-01-01T00:00:00Z',
      clientUpdatedAtMs: 1,
      senderSessionId: 'sess-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Path variable ID poisoning (>128 chars)',
    operation: 'get',
    path: `land_portfolios/${'a'.repeat(130)}`,
    auth: { uid: 'admin-1', email: 'aspowernetwork@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Regex violation on senderSessionId',
    operation: 'create',
    path: 'land_portfolios/apiwat_portfolio_shared',
    auth: { uid: 'admin-1', email: 'aspowernetwork@gmail.com', email_verified: true },
    payload: {
      plots: [],
      settings: {},
      clientUpdatedAtMs: 1,
      senderSessionId: '<script>alert(1)</script>',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Invalid plots type (string instead of list)',
    operation: 'create',
    path: 'land_portfolios/apiwat_portfolio_shared',
    auth: { uid: 'admin-1', email: 'aspowernetwork@gmail.com', email_verified: true },
    payload: {
      plots: 'corrupt',
      settings: {},
      clientUpdatedAtMs: 1,
      senderSessionId: 'sess-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Viewer member attempting write to shared portfolio',
    operation: 'update',
    path: 'land_portfolios/apiwat_portfolio_shared',
    auth: { uid: 'viewer-1', email: 'viewer@gmail.com', email_verified: true },
    payload: {
      plots: [],
      settings: {},
      clientUpdatedAtMs: 1,
      senderSessionId: 'sess-1',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Non-admin attempting role escalation in portfolio_members',
    operation: 'create',
    path: 'portfolio_members/hacker@gmail.com',
    auth: { uid: 'hacker-1', email: 'hacker@gmail.com', email_verified: true },
    payload: {
      email: 'hacker@gmail.com',
      role: 'owner',
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
  },
];
