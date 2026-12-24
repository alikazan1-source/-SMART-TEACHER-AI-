import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest, extractFirebaseIdToken, isAdminUser } from './authMiddleware';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

let cachedConfig: FirebaseAppletConfig | null = null;

function getFirebaseProjectInfo(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;
  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ];
  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      cachedConfig = JSON.parse(fs.readFileSync(p, 'utf-8')) as FirebaseAppletConfig;
      return cachedConfig;
    }
  }
  const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID || '';
  if (!projectId) {
    throw new Error('إعدادات مشروع Firebase غير متوفرة على الخادم.');
  }
  cachedConfig = {
    projectId,
    firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID || '(default)',
  };
  return cachedConfig;
}

const createTeacherSchema = z.object({
  fullName: z.string().trim().min(1, 'اسم المعلم مطلوب.').max(120),
  email: z.string().trim().email('صيغة البريد الإلكتروني غير صحيحة.').max(200),
  fileNumber: z.string().trim().max(60).optional(),
  filePrefix: z.string().trim().max(12).optional(),
  department: z.string().trim().max(120).optional(),
  schoolName: z.string().trim().max(160).optional(),
  planTier: z.enum(['starter', 'pro', 'institution']).default('starter'),
  status: z.enum(['active', 'suspended']).default('active'),
  notes: z.string().trim().max(400).optional(),
});

function sanitizePrefix(raw?: string): string {
  const cleaned = (raw || 'TCH').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return cleaned.length >= 2 ? cleaned : 'TCH';
}

function generateCandidateFileNumber(prefix: string): string {
  const year = new Date().getFullYear();
  const digits = crypto.randomInt(100000, 999999);
  return `${prefix}-${year}-${digits}`;
}

function getFirestoreBaseUrl(): { baseUrl: string; dbRoot: string } {
  const cfg = getFirebaseProjectInfo();
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const dbRoot = `projects/${cfg.projectId}/databases/${dbId}/documents`;
  return {
    baseUrl: `https://firestore.googleapis.com/v1/${dbRoot}`,
    dbRoot,
  };
}

async function verifyIsAdminViaFirestore(uid: string, idToken: string): Promise<boolean> {
  const { baseUrl } = getFirestoreBaseUrl();
  const res = await fetch(`${baseUrl}/admins/${encodeURIComponent(uid)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  return res.ok;
}

interface FirestoreRunQueryRow {
  document?: {
    name?: string;
    fields?: Record<string, { stringValue?: string }>;
  };
}

async function findByField(
  collectionId: string,
  fieldPath: string,
  value: string,
  idToken: string
): Promise<FirestoreRunQueryRow['document'] | null> {
  const { baseUrl } = getFirestoreBaseUrl();
  const res = await fetch(`${baseUrl}:runQuery`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: 'EQUAL',
            value: { stringValue: value },
          },
        },
        limit: 1,
      },
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    console.error(`Firestore query failed (${res.status}):`, text.slice(0, 180));
    throw new Error('تعذر التحقق من سجل المعلمين في قاعدة البيانات حاليًا.');
  }

  const rows = (await res.json()) as FirestoreRunQueryRow[];
  const hit = rows.find((r) => r.document?.name);
  return hit?.document || null;
}

/**
 * Express handler for POST /api/admin/teachers
 * Shared between Firebase Cloud Functions v2 (functions/src/index.ts) and Express (server.ts).
 * Uses the verified Admin's Firebase ID token against Firestore REST API so firestore.rules
 * are strictly enforced without requiring IAM service-account privileges.
 */
export async function handleAdminCreateTeacher(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const idToken = extractFirebaseIdToken(req);
    if (!req.user?.uid || !idToken) {
      res.status(401).json({ error: 'يلزم تسجيل الدخول بحساب مدير موثّق.' });
      return;
    }

    if (!req.user.emailVerified) {
      res.status(403).json({ error: 'يجب تأكيد البريد الإلكتروني لحساب المدير أولاً.' });
      return;
    }

    const adminAuthorized =
      isAdminUser(req.user) || (await verifyIsAdminViaFirestore(req.user.uid, idToken));
    if (!adminAuthorized) {
      res.status(403).json({ error: 'صلاحية إضافة المعلمين محصورة بمدير المنصة فقط.' });
      return;
    }

    const parsed = createTeacherSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'بيانات المعلم غير مكتملة أو غير صالحة.';
      res.status(400).json({ error: firstIssue });
      return;
    }

    const input = parsed.data;
    const emailLower = input.email.toLowerCase();

    // 1. Check duplicate email in teacherDirectory
    const existingByEmail = await findByField('teacherDirectory', 'emailLower', emailLower, idToken);
    if (existingByEmail) {
      const existingFile = existingByEmail.fields?.fileNumber?.stringValue || '';
      res.status(409).json({
        error: existingFile
          ? `البريد الإلكتروني (${input.email}) مسجّل مسبقًا برقم ملف (${existingFile}).`
          : `البريد الإلكتروني (${input.email}) مسجّل مسبقًا في دليل المعلمين.`,
      });
      return;
    }

    // 2. Resolve or generate guaranteed-unique teacher file number
    let resolvedFileNumber = (input.fileNumber || '').trim();
    if (resolvedFileNumber) {
      const existingByFile = await findByField('teacherDirectory', 'fileNumber', resolvedFileNumber, idToken);
      if (existingByFile) {
        res.status(409).json({
          error: `رقم الملف (${resolvedFileNumber}) مستخدم بالفعل لمعلم آخر. اختر رقمًا مختلفًا أو استخدم التوليد التلقائي.`,
        });
        return;
      }
    } else {
      const prefix = sanitizePrefix(input.filePrefix);
      let uniqueFound = '';
      for (let attempt = 0; attempt < 6; attempt++) {
        const candidate = generateCandidateFileNumber(prefix);
        const dup = await findByField('teacherDirectory', 'fileNumber', candidate, idToken);
        if (!dup) {
          uniqueFound = candidate;
          break;
        }
      }
      if (!uniqueFound) {
        res.status(500).json({ error: 'تعذر توليد رقم ملف فريد في الوقت الحالي. يرجى المحاولة مرة أخرى.' });
        return;
      }
      resolvedFileNumber = uniqueFound;
    }

    // 3. Check if teacher already signed in under /users to link automatically
    let linkedUid = '';
    try {
      const existingUserDoc = await findByField('users', 'email', input.email, idToken);
      if (existingUserDoc?.name) {
        linkedUid = existingUserDoc.name.split('/').pop() || '';
      }
    } catch {
      // Optional auto-link; non-blocking
    }

    // 4. Commit new teacherDirectory document with Firestore server timestamps (REQUEST_TIME)
    const recordId = `tdir_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const { baseUrl, dbRoot } = getFirestoreBaseUrl();
    const docName = `${dbRoot}/teacherDirectory/${recordId}`;

    const fields: Record<string, { stringValue: string }> = {
      id: { stringValue: recordId },
      fullName: { stringValue: input.fullName },
      email: { stringValue: input.email },
      emailLower: { stringValue: emailLower },
      fileNumber: { stringValue: resolvedFileNumber },
      status: { stringValue: input.status },
      planTier: { stringValue: input.planTier },
      createdByUid: { stringValue: req.user.uid },
    };

    if (input.department) fields.department = { stringValue: input.department };
    if (input.schoolName) fields.schoolName = { stringValue: input.schoolName };
    if (linkedUid) fields.linkedUid = { stringValue: linkedUid };
    if (input.notes) fields.notes = { stringValue: input.notes };

    const commitRes = await fetch(`${baseUrl}:commit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: docName,
              fields,
            },
            currentDocument: { exists: false },
            updateTransforms: [
              { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
      }),
    });

    if (!commitRes.ok) {
      const errText = await commitRes.text();
      console.error('Firestore REST commit failed:', commitRes.status, errText);
      res.status(commitRes.status === 403 ? 403 : 500).json({
        error:
          commitRes.status === 403
            ? 'رفضت قواعد Firestore العملية. تأكد من تسجيل الدخول بحساب مدير موثّق.'
            : 'تعذر حفظ ملف المعلم في Firestore.',
      });
      return;
    }

    // 5. Best-effort sync fileNumber to /users/{linkedUid} if teacher already registered
    if (linkedUid) {
      const userDocName = `${dbRoot}/users/${linkedUid}`;
      const updateMaskPaths = ['fileNumber', 'accountStatus', 'planTier'];
      const userFields: Record<string, { stringValue: string }> = {
        fileNumber: { stringValue: resolvedFileNumber },
        accountStatus: { stringValue: input.status },
        planTier: { stringValue: input.planTier },
      };
      if (input.schoolName) {
        userFields.schoolName = { stringValue: input.schoolName };
        updateMaskPaths.push('schoolName');
      }
      if (input.department) {
        userFields.specialty = { stringValue: input.department };
        updateMaskPaths.push('specialty');
      }
      await fetch(`${baseUrl}:commit`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          writes: [
            {
              update: { name: userDocName, fields: userFields },
              updateMask: { fieldPaths: updateMaskPaths },
              currentDocument: { exists: true },
              updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
            },
          ],
        }),
      }).catch(() => {});
    }

    res.status(201).json({
      ok: true,
      teacher: {
        id: recordId,
        fullName: input.fullName,
        email: input.email,
        emailLower,
        fileNumber: resolvedFileNumber,
        department: input.department || '',
        schoolName: input.schoolName || '',
        status: input.status,
        planTier: input.planTier,
        linkedUid: linkedUid || undefined,
        notes: input.notes || '',
        createdByUid: req.user.uid,
      },
    });
  } catch (err) {
    console.error('Admin create teacher API error:', err);
    res.status(500).json({
      error: 'حدث خطأ غير متوقع أثناء إضافة المعلم. يرجى المحاولة مرة أخرى.',
    });
  }
}
