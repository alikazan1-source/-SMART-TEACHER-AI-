/**
 * Security Rules Verification Spec (Dirty Dozen Payloads)
 * Designed for verification against firestore.rules using Firebase Rules Unit Testing.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Role Escalation on Profile Create',
    collectionPath: '/users/teacher1',
    operation: 'create',
    auth: { uid: 'teacher1', email: 't1@school.edu', email_verified: true },
    payload: { uid: 'teacher1', role: 'admin', planTier: 'institution' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Shadow Field Injection on Project Create',
    collectionPath: '/projects/proj_1',
    operation: 'create',
    auth: { uid: 'teacher1', email: 't1@school.edu', email_verified: true },
    payload: { id: 'proj_1', ownerId: 'teacher1', isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Identity Spoofing on Project Create',
    collectionPath: '/projects/proj_2',
    operation: 'create',
    auth: { uid: 'teacher1', email: 't1@school.edu', email_verified: true },
    payload: { id: 'proj_2', ownerId: 'teacher2', title: 'Hijack' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Cross-Tenant Project Read',
    collectionPath: '/projects/proj_owned_by_t1',
    operation: 'get',
    auth: { uid: 'teacher2', email: 't2@school.edu', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'PII Blanket Read on Another Teacher Profile',
    collectionPath: '/users/teacher1',
    operation: 'get',
    auth: { uid: 'teacher2', email: 't2@school.edu', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Unverified Email Admin Spoofing',
    collectionPath: '/users/teacher1',
    operation: 'get',
    auth: { uid: 'attacker', email: 'Ali.Kazan1@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'ID Poisoning with Invalid Characters',
    collectionPath: '/projects/bad$id!with%spaces',
    operation: 'create',
    auth: { uid: 'teacher1', email: 't1@school.edu', email_verified: true },
    payload: { id: 'bad$id!with%spaces', ownerId: 'teacher1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Resource Exhaustion Oversized Title',
    collectionPath: '/projects/proj_1',
    operation: 'update',
    auth: { uid: 'teacher1', email: 't1@school.edu', email_verified: true },
    payload: { title: 'A'.repeat(500) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Immutable OwnerId Tampering',
    collectionPath: '/projects/proj_1',
    operation: 'update',
    auth: { uid: 'teacher1', email: 't1@school.edu', email_verified: true },
    payload: { ownerId: 'teacher2' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Client Timestamp Forgery',
    collectionPath: '/projects/proj_3',
    operation: 'create',
    auth: { uid: 'teacher1', email: 't1@school.edu', email_verified: true },
    payload: { id: 'proj_3', ownerId: 'teacher1', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Orphaned Revision Under Non-Owned Project',
    collectionPath: '/projects/proj_owned_by_t1/revisions/rev_1',
    operation: 'create',
    auth: { uid: 'teacher2', email: 't2@school.edu', email_verified: true },
    payload: { projectId: 'proj_owned_by_t1', ownerId: 'teacher2', label: 'Inject' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Shared Projects Enumeration via List Query',
    collectionPath: '/sharedProjects',
    operation: 'list',
    auth: { uid: 'teacher2', email: 't2@school.edu', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-13',
    name: 'Recent Lesson Details Bulk List Scraping',
    collectionPath: '/recentLessonDetails',
    operation: 'list',
    auth: { uid: 'teacher2', email: 't2@school.edu', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-14',
    name: 'Cross-Owner Recent Lesson Detail Spoofing',
    collectionPath: '/recentLessonDetails/proj_owned_by_t1',
    operation: 'create',
    auth: { uid: 'teacher2', email: 't2@school.edu', email_verified: true },
    payload: { id: 'proj_owned_by_t1', projectId: 'proj_owned_by_t1', ownerId: 'teacher2', visibility: 'teachers' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-15',
    name: 'Student Submission missedItems Array Exhaustion',
    collectionPath: '/sharedProjects/share_tok_1/submissions/sub_1',
    operation: 'create',
    auth: null,
    payload: {
      shareToken: 'share_tok_1',
      projectId: 'proj_1',
      studentName: 'Student',
      activityType: 'competition',
      score: 50,
      accuracyPct: 50,
      totalItems: 10,
      elapsedSeconds: 45,
      missedItems: Array.from({ length: 40 }, (_, i) => `Q${i}`),
    },
    expected: 'PERMISSION_DENIED',
  },
];
