import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, GoogleAuthProvider, setPersistence } from 'firebase/auth';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// CRITICAL: Connect to the provisioned Firestore database ID.
// Uses memoryLocalCache() + experimentalAutoDetectLongPolling to avoid Firestore Web SDK
// multi-tab IndexedDB target lease corruption and forced long-polling aborts (ID: ca9 / b815).
// Offline project/folder caching and write-outbox syncing are managed cleanly by our dedicated IndexedDB services.
function createStableFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        ignoreUndefinedProperties: true,
        experimentalAutoDetectLongPolling: true,
        localCache: memoryLocalCache(),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createStableFirestore();
export const auth = getAuth(app);
export const storage = getStorage(app);

// Keep teacher signed in across browser reloads and PWA offline launches
setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore if running in restricted privacy context
});

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;
export const FIREBASE_STORAGE_BUCKET = firebaseConfig.storageBucket;
export const FIRESTORE_UPGRADE_URL = `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/firestore/databases/${FIRESTORE_DATABASE_ID}/data?openUpgradeDialog=true`;

export function isFirestoreQuotaError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    code.includes('resource-exhausted') ||
    msg.includes('quota limit exceeded') ||
    msg.includes('quota exceeded') ||
    msg.includes('free daily read units') ||
    msg.includes('free daily write units') ||
    msg.includes('free tier database')
  );
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface FirebaseProbeResult {
  reachable: boolean;
  latencyMs: number | null;
  checkedAt: number;
  reason?: string;
}

let lastFirebaseProbe: FirebaseProbeResult | null = null;

function isOfflineOrUnreachableFirebaseError(error: unknown): boolean {
  if (!error) return false;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '').toLowerCase()
      : '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  if (
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    code.includes('failed-precondition') ||
    msg.includes('the client is offline') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('network') ||
    msg.includes('timeout')
  ) {
    return true;
  }
  return false;
}

export async function probeFirebaseServerConnectivity(): Promise<FirebaseProbeResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    lastFirebaseProbe = {
      reachable: false,
      latencyMs: null,
      checkedAt: Date.now(),
      reason: 'offline',
    };
    return lastFirebaseProbe;
  }

  const started = Date.now();
  try {
    await Promise.race([
      getDocFromServer(doc(db, 'test', 'connection')),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('timeout')), 6_000)
      ),
    ]);
    lastFirebaseProbe = {
      reachable: true,
      latencyMs: Date.now() - started,
      checkedAt: Date.now(),
    };
    return lastFirebaseProbe;
  } catch (error) {
    const latencyMs = Date.now() - started;
    if (isOfflineOrUnreachableFirebaseError(error)) {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        console.error('Please check your Firebase configuration.');
      }
      lastFirebaseProbe = {
        reachable: false,
        latencyMs,
        checkedAt: Date.now(),
        reason: error instanceof Error ? error.message : 'unreachable',
      };
      return lastFirebaseProbe;
    }
    // A permission-denied response from Firestore confirms the server itself responded cleanly
    lastFirebaseProbe = {
      reachable: true,
      latencyMs,
      checkedAt: Date.now(),
    };
    return lastFirebaseProbe;
  }
}

export function getLastFirebaseProbe(): FirebaseProbeResult | null {
  return lastFirebaseProbe;
}

async function testConnection() {
  await probeFirebaseServerConnectivity();
}

void testConnection();

