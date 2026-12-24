import type { Express, Response } from 'express';
import {
  type AuthenticatedRequest,
  exportRateLimiter,
  isAdminUser,
  resolveAdminStatus,
  verifyFirebaseToken,
} from './authMiddleware';
import { buildOfficialLessonDocxBuffer, buildStudentWorksheetDocxBuffer } from './docxService';
import { buildEditablePptxBuffer } from './pptxService';
import type { LessonProject } from '../src/types/lesson';
import { DEMO_SAMPLE_PROJECT } from '../src/data/templates';
import { normalizeDocumentExportTemplateId } from '../src/services/documentExportTemplates';
import { enforceTwelverSalutationDeep } from '../src/services/islamicSalutationGuard';

function isBuiltInDemoProject(project: LessonProject): boolean {
  return project.id === 'demo_photosynthesis_sample' && project.ownerId === 'demo';
}

function isAuthorizedProjectExporter(
  project: LessonProject,
  user?: { uid: string; email?: string; emailVerified?: boolean }
): boolean {
  if (!user?.uid) return false;
  if (isBuiltInDemoProject(project)) return true;
  if (!project.ownerId) return false;
  if (project.ownerId === user.uid) return true;
  if (isAdminUser(user)) return true;
  if (
    project.collaborationEnabled === true &&
    Array.isArray(project.collaboratorUids) &&
    project.collaboratorUids.includes(user.uid)
  ) {
    return true;
  }
  return false;
}

async function authorizeExportRequest(
  req: AuthenticatedRequest,
  res: Response,
  project: LessonProject
): Promise<LessonProject | null> {
  if (isBuiltInDemoProject(project)) {
    // Unauthenticated demo exports strictly use the trusted server-side sample project
    // so arbitrary external URLs, SVGs, or oversized payloads cannot bypass authentication.
    return DEMO_SAMPLE_PROJECT;
  }

  let verified = false;
  await verifyFirebaseToken(req, res, () => {
    verified = true;
  });
  if (!verified) return null;

  if (!isAuthorizedProjectExporter(project, req.user)) {
    const isFirestoreAdmin = await resolveAdminStatus(req);
    if (!isFirestoreAdmin) {
      res.status(403).json({ error: 'غير مصرح لك بتصدير مشروع لا يتبع لحسابك أو لم تتم دعوتك للتعاون فيه.' });
      return null;
    }
  }
  return project;
}

function buildSafeAttachmentName(title: string | undefined, fallback: string): string {
  const cleaned = (title || fallback)
    .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_')
    .slice(0, 60);
  return cleaned || fallback;
}

/**
 * Registers PPTX, official Lesson Prep DOCX, and Student Worksheet DOCX export endpoints.
 * Authorizes project owners, active collaborators, and verified platform admins.
 */
export function registerExportRoutes(app: Express): void {
  // 1. Generate genuine editable 16:9 PowerPoint (.pptx) via PptxGenJS
  app.post(
    '/api/export/pptx',
    exportRateLimiter(40, 10 * 60 * 1000),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const project = req.body?.project as LessonProject | undefined;
        if (
          !project ||
          typeof project.title !== 'string' ||
          !Array.isArray(project.presentation?.slides) ||
          project.presentation.slides.length === 0 ||
          project.presentation.slides.length > 40
        ) {
          res.status(400).json({ error: 'بيانات العرض التقديمي غير مكتملة أو تتجاوز الحد المسموح (40 شريحة).' });
          return;
        }

        const authorizedProject = await authorizeExportRequest(req, res, project);
        if (!authorizedProject) return;

        const sanitizedProject = enforceTwelverSalutationDeep(authorizedProject);
        const buffer = await buildEditablePptxBuffer(sanitizedProject);
        const safeFilename = buildSafeAttachmentName(authorizedProject.title, 'SmartTeacherAI');

        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="lesson.pptx"; filename*=UTF-8''${encodeURIComponent(safeFilename)}.pptx`
        );
        res.send(buffer);
      } catch (err) {
        console.error('PPTX export error:', err);
        res.status(500).json({ error: 'حدث خطأ أثناء إنشاء ملف PowerPoint.' });
      }
    }
  );

  // 2. Generate formatted Arabic RTL Microsoft Word (.docx) official lesson preparation sheet
  app.post(
    '/api/export/docx',
    exportRateLimiter(40, 10 * 60 * 1000),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const project = req.body?.project as LessonProject | undefined;
        if (!project || typeof project.title !== 'string' || !project.lessonPlan) {
          res.status(400).json({ error: 'بيانات خطة تحضير الدرس غير مكتملة.' });
          return;
        }

        const authorizedProject = await authorizeExportRequest(req, res, project);
        if (!authorizedProject) return;

        const rawBranding = req.body?.branding as
          | { teacherName?: string; schoolName?: string; templateId?: string }
          | undefined;
        const branding = rawBranding
          ? {
              teacherName: typeof rawBranding.teacherName === 'string' ? rawBranding.teacherName.slice(0, 120) : undefined,
              schoolName: typeof rawBranding.schoolName === 'string' ? rawBranding.schoolName.slice(0, 160) : undefined,
              templateId: normalizeDocumentExportTemplateId(rawBranding.templateId),
            }
          : undefined;
        const sanitizedProject = enforceTwelverSalutationDeep(authorizedProject);
        const buffer = await buildOfficialLessonDocxBuffer(sanitizedProject, branding);
        const safeFilename = buildSafeAttachmentName(authorizedProject.title, 'Lesson_Prep');

        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="lesson_prep.docx"; filename*=UTF-8''${encodeURIComponent(safeFilename)}_prep.docx`
        );
        res.send(buffer);
      } catch (err) {
        console.error('DOCX export error:', err);
        res.status(500).json({ error: 'حدث خطأ أثناء إنشاء ملف Word (.docx).' });
      }
    }
  );

  // 3. Generate printable Student Activity Worksheet (.docx) strictly stripped of model answers
  app.post(
    '/api/export/student-worksheet-docx',
    exportRateLimiter(40, 10 * 60 * 1000),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const project = req.body?.project as LessonProject | undefined;
        const rawOptions = req.body?.options as
          | {
              includeWarmup?: boolean;
              includeActivity?: boolean;
              includeAssessment?: boolean;
              includeHomework?: boolean;
              templateId?: string;
              teacherName?: string;
              schoolName?: string;
            }
          | undefined;
        if (!project || typeof project.title !== 'string') {
          res.status(400).json({ error: 'بيانات الدرس غير مكتملة لتوليد بطاقة النشاط.' });
          return;
        }

        const authorizedProject = await authorizeExportRequest(req, res, project);
        if (!authorizedProject) return;

        const options = rawOptions
          ? {
              includeWarmup: Boolean(rawOptions.includeWarmup ?? true),
              includeActivity: Boolean(rawOptions.includeActivity ?? true),
              includeAssessment: Boolean(rawOptions.includeAssessment ?? true),
              includeHomework: Boolean(rawOptions.includeHomework ?? true),
              teacherName: typeof rawOptions.teacherName === 'string' ? rawOptions.teacherName.slice(0, 120) : undefined,
              schoolName: typeof rawOptions.schoolName === 'string' ? rawOptions.schoolName.slice(0, 160) : undefined,
              templateId: normalizeDocumentExportTemplateId(rawOptions.templateId),
            }
          : undefined;
        const sanitizedProject = enforceTwelverSalutationDeep(authorizedProject);
        const buffer = await buildStudentWorksheetDocxBuffer(sanitizedProject, options);
        const safeFilename = buildSafeAttachmentName(authorizedProject.title, 'Student_Worksheet');

        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="student_worksheet.docx"; filename*=UTF-8''${encodeURIComponent(safeFilename)}_worksheet.docx`
        );
        res.send(buffer);
      } catch (err) {
        console.error('Student worksheet DOCX export error:', err);
        res.status(500).json({ error: 'حدث خطأ أثناء إنشاء بطاقة نشاط الطلبة (.docx).' });
      }
    }
  );
}
