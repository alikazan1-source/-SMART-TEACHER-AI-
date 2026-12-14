import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { logWarn } from './logger';

export interface FirebaseAppletConfig {
  apiKey: string;
  projectId: string;
  firestoreDatabaseId?: string;
}

let cachedFirebaseConfig: FirebaseAppletConfig | null = null;

export function getFirebaseConfig(): FirebaseAppletConfig | null {
  if (cachedFirebaseConfig) return cachedFirebaseConfig;
  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ];
  for (const configPath of candidatePaths) {
    try {
      if (fs.existsSync(configPath)) {
        cachedFirebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as FirebaseAppletConfig;
        return cachedFirebaseConfig;
      }
    } catch {
      // Try next path
    }
  }
  return null;
}

export interface AuthenticatedRequest extends Request {
  user?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    isAdmin?: boolean;
  };
}

function getConfiguredAdminEmails(): Set<string> {
  const out = new Set<string>();
  const primary = (process.env.PRIMARY_ADMIN_EMAIL || '').trim().toLowerCase();
  if (primary) out.add(primary);
  const extra = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  for (const email of extra) out.add(email);
  return out;
}

/**
 * Synchronous check for admin authorization using either env-configured admin emails
 * or the verified Firestore `/admins/{uid}` flag hydrated onto `req.user`.
 */
export function isAdminUser(user?: {
  email?: string;
  emailVerified?: boolean;
  isAdmin?: boolean;
}): boolean {
  if (!user?.emailVerified) return false;
  if (user.isAdmin === true) return true;
  if (!user.email) return false;
  const emailLower = user.email.trim().toLowerCase();
  return getConfiguredAdminEmails().has(emailLower);
}

// Short-lived cache of Firestore /admins/{uid} lookups (5 minutes)
const adminLookupCache = new Map<string, { isAdmin: boolean; expiresAt: number }>();
const ADMIN_CACHE_TTL_MS = 5 * 60 * 1000;

export async function verifyAdminInFirestore(uid: string, idToken: string): Promise<boolean> {
  if (!uid || !idToken) return false;
  const cached = adminLookupCache.get(uid);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.isAdmin;
  }

  const fbConfig = getFirebaseConfig();
  if (!fbConfig?.projectId) return false;
  const dbId = fbConfig.firestoreDatabaseId || '(default)';
  const safeUid = encodeURIComponent(uid);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    fbConfig.projectId
  )}/databases/${encodeURIComponent(dbId)}/documents/admins/${safeUid}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(5_000),
    });
    const isAdmin = res.ok;
    if (adminLookupCache.size > 500) adminLookupCache.clear();
    adminLookupCache.set(uid, { isAdmin, expiresAt: Date.now() + ADMIN_CACHE_TTL_MS });
    return isAdmin;
  } catch {
    return false;
  }
}

/**
 * Asynchronous admin check combining env configuration + live Firestore `/admins/{uid}` verification.
 * Caches result onto `req.user.isAdmin` so downstream handlers can call `isAdminUser(req.user)`.
 */
export async function resolveAdminStatus(req: AuthenticatedRequest): Promise<boolean> {
  if (!req.user?.uid || !req.user.emailVerified) return false;
  if (isAdminUser(req.user)) {
    req.user.isAdmin = true;
    return true;
  }
  const idToken = extractFirebaseIdToken(req);
  const firestoreAdmin = await verifyAdminInFirestore(req.user.uid, idToken);
  if (firestoreAdmin) {
    req.user.isAdmin = true;
  }
  return firestoreAdmin;
}

// --- Local Cryptographic RS256 Firebase JWT Verification ---
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CertCacheEntry {
  certs: Record<string, string>;
  expiresAt: number;
}
let certCache: CertCacheEntry | null = null;
let certFetchInFlight: Promise<Record<string, string> | null> | null = null;

function decodeBase64UrlToBuffer(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed >= 60 ? Math.min(parsed, 86400) : 3600;
}

async function fetchGoogleFirebaseCerts(forceRefresh = false): Promise<Record<string, string> | null> {
  if (!forceRefresh && certCache && Date.now() < certCache.expiresAt) {
    return certCache.certs;
  }
  if (certFetchInFlight) return certFetchInFlight;

  certFetchInFlight = (async () => {
    try {
      const resp = await fetch(FIREBASE_CERTS_URL, {
        method: 'GET',
        signal: AbortSignal.timeout(6_000),
      });
      if (!resp.ok) return certCache?.certs ?? null;
      const certs = (await resp.json()) as Record<string, string>;
      const ttlSeconds = parseMaxAgeSeconds(resp.headers.get('cache-control'));
      certCache = {
        certs,
        expiresAt: Date.now() + ttlSeconds * 1000,
      };
      return certs;
    } catch {
      return certCache?.certs ?? null;
    } finally {
      certFetchInFlight = null;
    }
  })();

  return certFetchInFlight;
}

export interface VerifiedFirebasePayload {
  uid: string;
  email: string;
  emailVerified: boolean;
}

export function verifyFirebaseJwtWithCerts(
  idToken: string,
  projectId: string,
  certs: Record<string, string>,
  nowSeconds = Math.floor(Date.now() / 1000)
): { status: 'valid'; user: VerifiedFirebasePayload } | { status: 'unknown_kid' } | { status: 'invalid' } {
  const parts = idToken.split('.');
  if (parts.length !== 3) return { status: 'invalid' };
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return { status: 'invalid' };

  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
  };
  try {
    header = JSON.parse(decodeBase64UrlToBuffer(headerB64).toString('utf-8'));
    payload = JSON.parse(decodeBase64UrlToBuffer(payloadB64).toString('utf-8'));
  } catch {
    return { status: 'invalid' };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return { status: 'invalid' };
  }

  const certPem = certs[header.kid];
  if (!certPem) {
    return { status: 'unknown_kid' };
  }

  // Standard Firebase Auth ID token claims validation (with 60s clock skew tolerance)
  const expectedIss = `https://securetoken.google.com/${projectId}`;
  if (
    payload.aud !== projectId ||
    payload.iss !== expectedIss ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    payload.sub.length > 128 ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSeconds - 60 ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSeconds + 300
  ) {
    return { status: 'invalid' };
  }

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signature = decodeBase64UrlToBuffer(sigB64);
    const valid = verifier.verify(certPem, signature);
    if (!valid) return { status: 'invalid' };
  } catch {
    return { status: 'invalid' };
  }

  return {
    status: 'valid',
    user: {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      emailVerified: Boolean(payload.email_verified),
    },
  };
}

// Short-lived in-memory cache of verified ID tokens (2 minutes)
interface CachedVerifiedUser extends VerifiedFirebasePayload {
  expiresAt: number;
}
const verifiedTokenCache = new Map<string, CachedVerifiedUser>();
const TOKEN_CACHE_TTL_MS = 2 * 60 * 1000;
const MAX_TOKEN_CACHE_SIZE = 500;

function hashToken(idToken: string): string {
  return crypto.createHash('sha256').update(idToken).digest('hex');
}

function getCachedUser(tokenHash: string): CachedVerifiedUser | null {
  const entry = verifiedTokenCache.get(tokenHash);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    verifiedTokenCache.delete(tokenHash);
    return null;
  }
  return entry;
}

function setCachedUser(tokenHash: string, user: VerifiedFirebasePayload): void {
  if (verifiedTokenCache.size >= MAX_TOKEN_CACHE_SIZE) {
    const firstKey = verifiedTokenCache.keys().next().value;
    if (firstKey) verifiedTokenCache.delete(firstKey);
  }
  verifiedTokenCache.set(tokenHash, {
    ...user,
    expiresAt: Date.now() + TOKEN_CACHE_TTL_MS,
  });
}

async function lookupFirebaseTokenWithRetry(apiKey: string, idToken: string): Promise<globalThis.Response> {
  const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(10_000),
      });
      if ((response.status === 502 || response.status === 503 || response.status === 504) && attempt === 0) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      return response;
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
    }
  }
  throw lastError;
}

/**
 * Extracts the Firebase ID token from `X-Firebase-Auth` (preferred on Cloud Run / AI Studio proxies
 * where the standard `Authorization` header can collide with Google Frontend / IAP auth) or falls
 * back to `Authorization: Bearer <token>`.
 */
export function extractFirebaseIdToken(req: Request): string {
  const customHeader = req.headers['x-firebase-auth'];
  if (typeof customHeader === 'string' && customHeader.trim()) {
    const cleaned = customHeader.trim();
    return cleaned.startsWith('Bearer ') ? cleaned.slice(7).trim() : cleaned;
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

/**
 * Verifies a Firebase Auth ID token using local cryptographic RS256 JWT verification against
 * Google's cached x509 public keys, with automatic fallback to Identity Toolkit accounts:lookup.
 */
export async function verifyFirebaseToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const idToken = extractFirebaseIdToken(req);
  if (!idToken) {
    res.status(401).json({ error: 'يلزم تسجيل الدخول بحساب معلّم أولاً لإتمام هذه العملية.' });
    return;
  }

  if (idToken.length > 4096) {
    res.status(401).json({ error: 'رمز الجلسة غير صالح. يرجى إعادة تسجيل الدخول.' });
    return;
  }

  const tokenHash = hashToken(idToken);
  const cached = getCachedUser(tokenHash);
  if (cached) {
    req.user = {
      uid: cached.uid,
      email: cached.email,
      emailVerified: cached.emailVerified,
    };
    next();
    return;
  }

  const fbConfig = getFirebaseConfig();
  if (!fbConfig?.projectId && !fbConfig?.apiKey) {
    res.status(503).json({ error: 'خدمة المصادقة غير مهيأة على الخادم.' });
    return;
  }

  // 1. Prefer fast local RS256 signature verification (zero per-token network latency)
  if (fbConfig.projectId) {
    let certs = await fetchGoogleFirebaseCerts(false);
    if (certs) {
      let check = verifyFirebaseJwtWithCerts(idToken, fbConfig.projectId, certs);
      if (check.status === 'unknown_kid') {
        certs = await fetchGoogleFirebaseCerts(true);
        if (certs) {
          check = verifyFirebaseJwtWithCerts(idToken, fbConfig.projectId, certs);
        }
      }
      if (check.status === 'valid') {
        setCachedUser(tokenHash, check.user);
        req.user = { ...check.user };
        next();
        return;
      }
      if (check.status === 'invalid') {
        res.status(401).json({ error: 'انتهت صلاحية الجلسة أو الرمز غير صالح. يرجى إعادة تسجيل الدخول.' });
        return;
      }
    }
  }

  // 2. Fallback to Firebase Identity Toolkit accounts:lookup when public certs are unreachable
  if (!fbConfig.apiKey) {
    res.status(503).json({ error: 'تعذر التحقق من الجلسة مؤقتًا.' });
    return;
  }

  try {
    const response = await lookupFirebaseTokenWithRetry(fbConfig.apiKey, idToken);

    if (!response.ok) {
      res.status(401).json({ error: 'انتهت صلاحية الجلسة أو الرمز غير صالح. يرجى إعادة تسجيل الدخول.' });
      return;
    }

    const data = (await response.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const userRecord = data.users?.[0];
    if (!userRecord?.localId) {
      res.status(401).json({ error: 'تعذر التحقق من هوية الحساب.' });
      return;
    }

    const verifiedUser: VerifiedFirebasePayload = {
      uid: userRecord.localId,
      email: userRecord.email || '',
      emailVerified: Boolean(userRecord.emailVerified),
    };
    setCachedUser(tokenHash, verifiedUser);
    req.user = { ...verifiedUser };
    next();
  } catch (err) {
    logWarn('auth_verification_fallback_error', { error: err });
    res.status(503).json({ error: 'تعذر التحقق من الجلسة مؤقتًا بسبب بطء الاتصال بخدمة المصادقة. يرجى إعادة المحاولة.' });
  }
}

// Per-user sliding-window rate limiter to protect Gemini quota and server resources
const requestLog = new Map<string, number[]>();
const exportRequestLog = new Map<string, number[]>();
const chunkUploadRequestLog = new Map<string, number[]>();

function createSlidingWindowRateLimiter(
  bucket: Map<string, number[]>,
  maxRequests: number,
  windowMs: number,
  errorMessage: string
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const key = req.user?.uid || req.ip || 'anonymous';
    const now = Date.now();
    if (bucket.size > 5000) {
      for (const [k, list] of bucket.entries()) {
        if (!list.some((ts) => now - ts < windowMs)) {
          bucket.delete(k);
        }
      }
    }
    const timestamps = (bucket.get(key) || []).filter((ts) => now - ts < windowMs);
    if (timestamps.length >= maxRequests) {
      res.status(429).json({ error: errorMessage });
      return;
    }
    timestamps.push(now);
    bucket.set(key, timestamps);
    next();
  };
}

export function aiRateLimiter(maxRequests = 20, windowMs = 10 * 60 * 1000) {
  return createSlidingWindowRateLimiter(
    requestLog,
    maxRequests,
    windowMs,
    'تم تجاوز الحد المسموح به لطلبات الذكاء الاصطناعي مؤقتًا. يرجى الانتظار بضع دقائق.'
  );
}

export function chunkUploadRateLimiter(maxRequests = 240, windowMs = 10 * 60 * 1000) {
  return createSlidingWindowRateLimiter(
    chunkUploadRequestLog,
    maxRequests,
    windowMs,
    'تم إرسال عدد كبير جدًا من أجزاء الملفات في وقت قصير. يرجى الانتظار لحظات ثم المتابعة.'
  );
}

export function exportRateLimiter(maxRequests = 40, windowMs = 10 * 60 * 1000) {
  return createSlidingWindowRateLimiter(
    exportRequestLog,
    maxRequests,
    windowMs,
    'تم تجاوز الحد المسموح به لطلبات تصدير الملفات مؤقتًا. يرجى الانتظار بضع دقائق.'
  );
}
