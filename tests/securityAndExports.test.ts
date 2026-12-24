import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerEmbedRoutes } from '../server/embedRoutes';
import { registerExportRoutes } from '../server/exportRoutes';
import {
  normalizeUploadedFilename,
  prepareValidatedUploadFile,
} from '../server/lessonUploadParser';
import {
  isPrivateOrReservedIp,
  isSafeExternalMediaUrl,
  sanitizeExternalIconSvg,
} from '../server/slideMediaService';
import {
  concatenateWavBuffers,
  ensureWavBuffer,
  normalizeTextForArabicTts,
  splitNarrationIntoTtsChunks,
} from '../server/ttsAudioService';
import { repairMalformedJson } from '../server/geminiCore';
import JSZip from 'jszip';
import { DEMO_SAMPLE_PROJECT } from '../src/data/templates';
import { isSafePrintImageUrl } from '../src/services/pdfPrintCore';
import { normalizePublicOrigin } from '../src/services/publicUrlService';
import { sanitizeIllustrationSvg } from '../src/services/slideVisualGenerator';
import { extractFirestoreMillis, sectionToHash } from '../src/services/appRouteUtils';
import {
  buildLessonsExcelBuffer,
  sanitizeExcelText,
} from '../src/services/lessonsExcelExporter';
import {
  buildActivityReportData,
  buildActivityReportHtml,
} from '../src/services/activityReportPdfExporter';
import {
  createGroupMessage,
  resetGroupMessageCooldownForTest,
  sanitizeMessagingText,
  saveTeacherMessageRecord,
} from '../src/services/teacherMessagesService';

describe('Export Routes Authorization & Office Document Generation', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = express();
    app.use(express.json({ limit: '5mb' }));
    registerExportRoutes(app);
    registerEmbedRoutes(app);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('rejects unauthenticated PPTX export for non-demo projects with HTTP 401', async () => {
    const res = await fetch(`${baseUrl}/api/export/pptx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project: {
          id: 'proj_private_1',
          ownerId: 'teacher_uid_123',
          title: 'درس خاص',
          presentation: { slides: [{ id: 's1', title: 'شريحة 1', bullets: ['نقطة'] }] },
        },
      }),
    });
    expect(res.status).toBe(401);
  });

  it('rejects unauthenticated PPTX export when ownerId is omitted (no anonymous owner bypass)', async () => {
    const res = await fetch(`${baseUrl}/api/export/pptx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project: {
          id: 'proj_no_owner',
          title: 'درس بدون مالك',
          presentation: { slides: [{ id: 's1', title: 'شريحة 1', bullets: ['نقطة'] }] },
        },
      }),
    });
    expect(res.status).toBe(401);
  });

  it('rejects PPTX exports exceeding 40 slides with HTTP 400', async () => {
    const tooManySlides = Array.from({ length: 41 }, (_, i) => ({
      id: `s${i}`,
      title: `Slide ${i}`,
    }));
    const res = await fetch(`${baseUrl}/api/export/pptx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project: {
          id: 'demo_photosynthesis_sample',
          ownerId: 'demo',
          title: 'Oversized',
          presentation: { slides: tooManySlides },
        },
      }),
    });
    expect(res.status).toBe(400);
  });

  it('exports built-in demo PPTX using canonical server-side project and ignores spoofed client title', async () => {
    const res = await fetch(`${baseUrl}/api/export/pptx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project: {
          id: 'demo_photosynthesis_sample',
          ownerId: 'demo',
          title: 'SPOOFED_UNTRUSTED_TITLE',
          presentation: {
            slides: [
              {
                id: 'evil',
                title: 'Evil Slide',
                externalImageUrl: 'http://169.254.169.254/latest/meta-data/',
              },
            ],
          },
        },
      }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain(
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    );
    const disposition = decodeURIComponent(res.headers.get('content-disposition') || '');
    expect(disposition).not.toContain('SPOOFED_UNTRUSTED_TITLE');
    expect(disposition).toContain(DEMO_SAMPLE_PROJECT.title.replace(/\s+/g, '_').slice(0, 10));

    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(20_000);
    // Office Open XML (.pptx) is a ZIP archive starting with PK\x03\x04
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  }, 15_000);

  it('exports built-in demo official Word DOCX and student worksheet DOCX cleanly', async () => {
    const [docxRes, worksheetRes] = await Promise.all([
      fetch(`${baseUrl}/api/export/docx`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project: {
            id: 'demo_photosynthesis_sample',
            ownerId: 'demo',
            title: 'demo',
            lessonPlan: {},
          },
          branding: { teacherName: 'أ. علي', schoolName: 'ثانوية المصطفى' },
        }),
      }),
      fetch(`${baseUrl}/api/export/student-worksheet-docx`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project: {
            id: 'demo_photosynthesis_sample',
            ownerId: 'demo',
            title: 'demo',
          },
          options: { includeWarmup: true, includeActivity: true },
        }),
      }),
    ]);

    expect(docxRes.status).toBe(200);
    expect(worksheetRes.status).toBe(200);

    const docxBytes = new Uint8Array(await docxRes.arrayBuffer());
    const wsBytes = new Uint8Array(await worksheetRes.arrayBuffer());
    expect(docxBytes[0]).toBe(0x50);
    expect(docxBytes[1]).toBe(0x4b);
    expect(wsBytes[0]).toBe(0x50);
    expect(wsBytes[1]).toBe(0x4b);
  });

  it('requires authentication on /api/embed/resolve-wordwall', async () => {
    const res = await fetch(`${baseUrl}/api/embed/resolve-wordwall`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ resourceId: '123456' }),
    });
    expect(res.status).toBe(401);
  });
});

describe('File Upload Validation & Magic Byte Inspection', () => {
  it('blocks executable extensions even when claiming safe MIME types', () => {
    const pdfMagic = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n');
    for (const badName of ['payload.exe', 'script.sh', 'shell.bat', 'run.js', 'macro.cmd']) {
      const result = prepareValidatedUploadFile(badName, 'application/pdf', pdfMagic);
      expect(result.ok).toBe(false);
    }
  });

  it('accepts valid PDF, PNG, JPEG, and UTF-8 lesson text buffers', () => {
    const pdf = prepareValidatedUploadFile(
      'lesson.pdf',
      'application/pdf',
      Buffer.from('%PDF-1.7\n%sample\n')
    );
    expect(pdf.ok).toBe(true);
    if (pdf.ok) expect(pdf.file.mimetype).toBe('application/pdf');

    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const png = prepareValidatedUploadFile('diagram.png', 'image/png', pngHeader);
    expect(png.ok).toBe(true);
    if (png.ok) expect(png.file.mimetype).toBe('image/png');

    const jpgHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
    const jpg = prepareValidatedUploadFile('page.jpg', 'image/jpeg', jpgHeader);
    expect(jpg.ok).toBe(true);
    if (jpg.ok) expect(jpg.file.mimetype).toBe('image/jpeg');

    const txt = prepareValidatedUploadFile(
      'notes.txt',
      'text/plain',
      Buffer.from('أهداف الدرس: فهم عملية البناء الضوئي في النباتات الخضراء.', 'utf8')
    );
    expect(txt.ok).toBe(true);
    if (txt.ok) expect(txt.file.mimetype).toBe('text/plain');
  });

  it('rejects binary ELF/MZ executables disguised with a .pdf or .png extension', () => {
    const mzExe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00]);
    const res = prepareValidatedUploadFile('fake_lesson.pdf', 'application/pdf', mzExe);
    expect(res.ok).toBe(false);
  });

  it('strips directory traversal segments from uploaded filenames', () => {
    const clean = normalizeUploadedFilename('../../etc/passwd', 'application/pdf');
    expect(clean).not.toContain('..');
    expect(clean).not.toContain('/');
    expect(clean.endsWith('.pdf')).toBe(true);
  });
});

describe('Network SSRF Guards, SVG Sanitization & URL Hygiene', () => {
  it('blocks private, loopback, metadata, CGNAT, and IPv4-mapped IPv6 addresses', () => {
    const blocked = [
      '127.0.0.1',
      '10.0.0.5',
      '172.16.0.1',
      '192.168.1.10',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fc00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:169.254.169.254',
    ];
    for (const ip of blocked) {
      expect(isPrivateOrReservedIp(ip)).toBe(true);
    }

    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);
    expect(isPrivateOrReservedIp('1.1.1.1')).toBe(false);
    expect(isPrivateOrReservedIp('2606:4700:4700::1111')).toBe(false);
  });

  it('enforces HTTPS public hosts in isSafeExternalMediaUrl', () => {
    expect(isSafeExternalMediaUrl('https://images.unsplash.com/photo-123')).toBe(true);
    expect(isSafeExternalMediaUrl('http://images.unsplash.com/photo-123')).toBe(false);
    expect(isSafeExternalMediaUrl('https://localhost/secret.png')).toBe(false);
    expect(isSafeExternalMediaUrl('https://169.254.169.254/latest')).toBe(false);
    expect(isSafeExternalMediaUrl('file:///etc/passwd')).toBe(false);
  });

  it('strips active scripts, styles, animations, hrefs, and unquoted handlers from SVG', () => {
    const dirtySvg =
      '<svg xmlns="http://www.w3.org/2000/svg" onload=alert(1)><script>alert(2)</script><style>body{}</style><use href="https://evil.test/x.svg#a"/><animate attributeName="x"/><path d="M0 0 L10 10" onclick="evil()"/></svg>';

    const cleanedClient = sanitizeIllustrationSvg(dirtySvg);
    expect(cleanedClient).toContain('<path');
    expect(cleanedClient).not.toMatch(/<script|<style|<use|<animate|onload|onclick|href/i);

    const cleanedServer = sanitizeExternalIconSvg(dirtySvg);
    expect(cleanedServer).not.toBeNull();
    expect(cleanedServer || '').not.toMatch(/<script|<style|<use|<animate|onload|onclick|href/i);
  });

  it('blocks data:image/svg+xml in print images and non-http protocols in public share origins', () => {
    expect(isSafePrintImageUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isSafePrintImageUrl('https://example.com/logo.png')).toBe(true);
    expect(isSafePrintImageUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isSafePrintImageUrl('javascript:alert(1)')).toBe(false);

    expect(normalizePublicOrigin('https://ais-dev-demo.run.app/path')).toBe('https://ais-pre-demo.run.app');
    expect(normalizePublicOrigin('javascript:alert(1)')).toBe('');
    expect(normalizePublicOrigin('data:text/html,<h1>x</h1>')).toBe('');
    expect(normalizePublicOrigin('not a valid url')).toBe('');
  });
});

describe('Modular Refactored Utilities (TTS Audio, JSON Repair & App Routing)', () => {
  it('wraps raw PCM into valid RIFF WAVE headers and concatenates multi-chunk WAV audio', () => {
    const pcmA = Buffer.alloc(160, 0x11);
    const pcmB = Buffer.alloc(240, 0x22);
    const wavA = ensureWavBuffer(pcmA, 'audio/L16;rate=24000');
    const wavB = ensureWavBuffer(pcmB, 'audio/L16;rate=24000');

    expect(wavA.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wavA.toString('ascii', 8, 12)).toBe('WAVE');

    const merged = concatenateWavBuffers([wavA, wavB]);
    expect(merged.toString('ascii', 0, 4)).toBe('RIFF');
    expect(merged.length).toBe(44 + pcmA.length + pcmB.length);
  });

  it('normalizes Arabic TTS abbreviations and splits long scripts cleanly', () => {
    const normalized = normalizeTextForArabicTts('ملخص PDF حول مهارات analysis و QR في الدرس');
    expect(normalized).toContain('ملف بي دي إف');
    expect(normalized).toContain('التحليل');
    expect(normalized).toContain('رمز الاستجابة السريع');

    const longText = Array.from({ length: 12 }, (_, i) => `هذه جملة تعليمية واضحة رقم ${i + 1}.`).join(' ');
    const chunks = splitNarrationIntoTtsChunks(longText, 120, 4);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.length).toBeLessThanOrEqual(4);
  });

  it('repairs malformed LLM JSON outputs with trailing commas and missing opening quotes', () => {
    const broken = '{"title": "الدرس", "hint": عكس السر", "items": [1, 2, ],}';
    const repaired = JSON.parse(repairMalformedJson(broken)) as {
      title: string;
      hint: string;
      items: number[];
    };
    expect(repaired.title).toBe('الدرس');
    expect(repaired.hint).toBe('عكس السر');
    expect(repaired.items).toEqual([1, 2]);
  });

  it('maps navigation sections to hashes and extracts Firestore timestamps accurately', () => {
    expect(sectionToHash('dashboard')).toBe('#/dashboard');
    expect(sectionToHash('new')).toBe('#/new-project');
    expect(sectionToHash('library')).toBe('#/executed-projects');
    expect(sectionToHash('admin')).toBe('#/admin');

    expect(extractFirestoreMillis({ toMillis: () => 1700000000000 })).toBe(1700000000000);
    expect(extractFirestoreMillis({ seconds: 1700000 })).toBe(1700000000);
    expect(extractFirestoreMillis(null)).toBe(0);
  });
});

describe('Formatted Excel (.xlsx) Lessons List Exporter', () => {
  it('generates a valid RTL OpenXML .xlsx workbook with teacher details, lessons table, and grade summary', async () => {
    const secondLesson = {
      ...DEMO_SAMPLE_PROJECT,
      id: 'lesson_2',
      title: 'أركان الصلاة ومقدماتها',
      subject: 'التربية الدينية',
      stage: 'المرحلة المتوسطة',
      grade: 'الصف السابع',
      semester: 'second',
      durationMinutes: 50,
      status: 'analyzing' as const,
      scheduledSession: { date: '2026-05-10', time: '09:30', className: 'السابع ب' },
    };

    const { buffer, gradeGroupsCount } = await buildLessonsExcelBuffer({
      projects: [DEMO_SAMPLE_PROJECT, secondLesson],
      teacher: {
        displayName: 'أ. حسن علي الموسوي',
        schoolName: 'ثانوية المصطفى النموذجية',
        specialty: 'العلوم والتربية الدينية',
        fileNumber: 'TCH-2048',
        email: 'hassan@school.edu',
      },
      lang: 'ar',
      filterLabel: 'قائمة الدروس الحالية بالكامل',
      exportedAt: new Date('2026-05-01T10:00:00Z'),
    });

    // Valid ZIP header (PK\x03\x04)
    expect(buffer[0]).toBe(0x50);
    expect(buffer[1]).toBe(0x4b);
    expect(gradeGroupsCount).toBe(2);

    const zip = await JSZip.loadAsync(buffer);
    const requiredParts = [
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ];
    for (const part of requiredParts) {
      expect(zip.file(part)).not.toBeNull();
    }

    const workbookXml = await zip.file('xl/workbook.xml')!.async('string');
    expect(workbookXml).toContain('قائمة الدروس');
    expect(workbookXml).toContain('ملخص الصفوف والمراحل');

    const sheet1Xml = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sheet1Xml).toContain('rightToLeft="1"');
    expect(sheet1Xml).toContain('أ. حسن علي الموسوي');
    expect(sheet1Xml).toContain('ثانوية المصطفى النموذجية');
    expect(sheet1Xml).toContain('TCH-2048');
    expect(sheet1Xml).toContain('أركان الصلاة ومقدماتها');
    expect(sheet1Xml).toContain('الصف السابع');
    expect(sheet1Xml).toContain('COUNTA(B8:B9)');
    expect(sheet1Xml).toContain('SUM(G8:G9)');

    const sheet2Xml = await zip.file('xl/worksheets/sheet2.xml')!.async('string');
    expect(sheet2Xml).toContain('rightToLeft="1"');
    expect(sheet2Xml).toContain('الصف السابع');
    expect(sheet2Xml).toContain('المرحلة المتوسطة');
    expect(sheet2Xml).toContain('SUM(D5:D6)');
  });

  it('neutralizes Excel formula injection in untrusted lesson titles and teacher fields', async () => {
    expect(sanitizeExcelText('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0");
    expect(sanitizeExcelText('+2+3')).toBe("'+2+3");
    expect(sanitizeExcelText('-SUM(A1:A5)')).toBe("'-SUM(A1:A5)");
    expect(sanitizeExcelText('@HYPERLINK("http://evil.test")')).toBe(
      '\'@HYPERLINK("http://evil.test")'
    );

    const maliciousLesson = {
      ...DEMO_SAMPLE_PROJECT,
      id: 'lesson_malicious',
      title: '=HYPERLINK("https://evil.example","Click")',
    };

    const { buffer } = await buildLessonsExcelBuffer({
      projects: [maliciousLesson],
      teacher: { displayName: '+1+1', schoolName: 'Safe <School> & Co' },
      lang: 'en',
    });

    const zip = await JSZip.loadAsync(buffer);
    const sheet1Xml = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    expect(sheet1Xml).toContain('rightToLeft="0"');
    expect(sheet1Xml).toContain('&apos;=HYPERLINK');
    expect(sheet1Xml).toContain('&apos;+1+1');
    expect(sheet1Xml).toContain('Safe &lt;School&gt; &amp; Co');
  });
});

describe('Dashboard Activity Report PDF Exporter', () => {
  it('aggregates interactive deliverables, classroom activities, and chronological events with timeframe filtering', () => {
    const now = new Date('2026-05-15T12:00:00Z');
    const recentEvent = {
      id: 'ev_recent',
      projectId: DEMO_SAMPLE_PROJECT.id,
      component: 'competition' as const,
      actionLabelAr: 'تحديث أسئلة المسابقة الصفّية',
      actionLabelEn: 'Updated classroom competition questions',
      detailsAr: 'تمت إضافة 5 أسئلة جديدة',
      createdAt: '2026-05-14T09:00:00Z',
      beforeState: {},
      resolvedActor: 'teacher' as const,
      resolvedProjectTitle: DEMO_SAMPLE_PROJECT.title,
      resolvedProjectSubject: DEMO_SAMPLE_PROJECT.subject,
      restorableSections: [],
    };
    const oldEvent = {
      ...recentEvent,
      id: 'ev_old',
      component: 'plan' as const,
      actionLabelAr: 'تعديل قديم للخطة',
      createdAt: '2026-03-01T09:00:00Z',
      resolvedActor: 'ai' as const,
    };

    const allData = buildActivityReportData({
      projects: [DEMO_SAMPLE_PROJECT],
      lang: 'ar',
      period: 'all',
      changelogOverride: [recentEvent, oldEvent],
      generatedAt: now,
    });
    expect(allData.totalLessons).toBe(1);
    expect(allData.totalActivityEvents).toBe(2);
    expect(allData.teacherActionsCount).toBe(1);
    expect(allData.aiActionsCount).toBe(1);
    expect(allData.categoryMetrics.length).toBe(6);

    const last7dData = buildActivityReportData({
      projects: [DEMO_SAMPLE_PROJECT],
      lang: 'ar',
      period: '7d',
      changelogOverride: [recentEvent, oldEvent],
      generatedAt: now,
    });
    expect(last7dData.totalActivityEvents).toBe(1);
    expect(last7dData.recentEvents[0]?.id).toBe('ev_recent');
  });

  it('builds RTL Arabic printable HTML and escapes untrusted XSS payloads in teacher/lesson fields', () => {
    const xssProject = {
      ...DEMO_SAMPLE_PROJECT,
      id: 'proj_xss',
      title: 'درس <script>alert("xss")</script> الأنشطة',
    };
    const html = buildActivityReportHtml({
      projects: [xssProject],
      teacher: {
        displayName: 'أ. علي <img src=x onerror=alert(1)>',
        schoolName: 'مدرسة النور النموذجية',
        fileNumber: 'F-901',
        schoolLogoDataUrl: 'javascript:alert(2)',
      },
      lang: 'ar',
      period: '30d',
      changelogOverride: [],
      generatedAt: new Date('2026-05-15T12:00:00Z'),
    });

    expect(html).toContain('dir="rtl"');
    expect(html).toContain('تقرير الأنشطة والإنجاز التعليمي الشامل');
    expect(html).toContain('مدرسة النور النموذجية');
    expect(html).toContain('F-901');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('javascript:alert(2)');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});

describe('Group Messaging & Firestore / Storage Security Hardening', () => {
  it('strips Unicode Bidi-override and ASCII control characters from messaging text while preserving Arabic/English and multiline newlines', () => {
    const spoofedSubject = 'إعلان \u202Eعاجل\u202C\u0000\u0007\nمهم';
    const cleanSubject = sanitizeMessagingText(spoofedSubject, 180, false);
    expect(cleanSubject).toBe('إعلان عاجلمهم');
    expect(cleanSubject).not.toMatch(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/);

    const multilineBody = 'السطر الأول\nالسطر الثاني\u2066المخفي\u2069\u0000';
    const cleanBody = sanitizeMessagingText(multilineBody, 3000, true);
    expect(cleanBody).toBe('السطر الأول\nالسطر الثانيالمخفي');
  });

  it('rejects demo sender, whitespace-only/control-only group messages, and empty selected recipient lists before Firestore writes', async () => {
    resetGroupMessageCooldownForTest();

    await expect(
      createGroupMessage({
        senderUid: 'demo',
        senderName: 'مستخدم تجريبي',
        senderRole: 'teacher',
        topic: 'general',
        subject: 'عنوان',
        body: 'محتوى',
      })
    ).rejects.toThrow();

    await expect(
      createGroupMessage({
        senderUid: 'teacher_uid_valid_1',
        senderName: 'أ. سالم',
        senderRole: 'teacher',
        topic: 'general',
        subject: '   \u202E\u0000  ',
        body: 'رسالة صحيحة',
      })
    ).rejects.toThrow();

    await expect(
      saveTeacherMessageRecord({
        senderUid: 'admin_uid_1',
        senderName: 'إدارة المنصة',
        category: 'private_message',
        audienceType: 'selected',
        recipientUids: [],
        recipientCount: 1,
        subject: 'رسالة خاصة',
        body: 'محتوى الرسالة',
        showInApp: true,
        emailDeliveryMode: 'in_app_only',
        emailSentCount: 0,
        emailFailedCount: 0,
      })
    ).rejects.toThrow();
  });

  it('enforces hardened Firestore security invariants across groupMessages, teacherMessages, teacherDirectory, users, and presence', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');

    // Global default-deny safety net
    expect(rules).toContain('match /{document=**} {\n      allow read, write: if false;');

    // Active (non-suspended) teacher helper and non-blank string helper
    expect(rules).toContain('function isActiveTeacher()');
    expect(rules).toContain("accountStatus != 'suspended'");
    expect(rules).toContain('function isNonBlankString(val, minLen, maxLen)');

    // teacherDirectory blocks unverified email spoofing (must use isVerified(), never isSignedIn())
    const dirBlock = rules.slice(
      rules.indexOf('match /teacherDirectory/{recordId}'),
      rules.indexOf('match /platformSettings/{settingId}')
    );
    expect(dirBlock).toContain('allow get: if isVerified()');
    expect(dirBlock).toContain('allow list: if isVerified()');
    expect(dirBlock).not.toContain('allow get: if isSignedIn()');
    expect(dirBlock).not.toContain('allow list: if isSignedIn()');

    // groupMessages enforces verified active teacher, anti-spoofing senderUid/senderRole/pinned, admin-only pin update
    const groupBlock = rules.slice(
      rules.indexOf('match /groupMessages/{messageId}'),
      rules.indexOf('match /sitePresence/{userId}')
    );
    expect(groupBlock).toContain('allow get: if isVerified()');
    expect(groupBlock).toContain('allow list: if isVerified()');
    expect(groupBlock).toContain('isActiveTeacher()');
    expect(groupBlock).toContain('incoming().senderUid == request.auth.uid');
    expect(groupBlock).toContain("incoming().senderRole == 'teacher' && incoming().pinned == false");
    expect(groupBlock).toContain("incoming().diff(existing()).affectedKeys().hasOnly(['pinned'])");
    expect(groupBlock).toContain('incoming().senderRole == existing().senderRole');
    expect(groupBlock).toContain('incoming().visibility == existing().visibility');

    // teacherMessages enforces verified active targeted reads, admin-only create/delete, immutable update
    const teacherMsgBlock = rules.slice(
      rules.indexOf('match /teacherMessages/{messageId}'),
      rules.indexOf('match /groupMessages/{messageId}')
    );
    expect(teacherMsgBlock).toContain('allow get: if isVerified()');
    expect(teacherMsgBlock).toContain('allow list: if isVerified()');
    expect(teacherMsgBlock).toContain('isActiveTeacher()');
    expect(teacherMsgBlock).toContain('allow create: if isAdmin()');
    expect(teacherMsgBlock).toContain('allow update: if false;');
    expect(teacherMsgBlock).toContain('allow delete: if isAdmin()');

    // users/{userId} enforces monotonic +1 aiGenerationsCount and immutable accountStatus
    const usersBlock = rules.slice(
      rules.indexOf('match /users/{userId}'),
      rules.indexOf('match /projectIndex/{projectId}')
    );
    expect(usersBlock).toContain('incoming().aiGenerationsCount >= existing().aiGenerationsCount');
    expect(usersBlock).toContain('incoming().aiGenerationsCount <= existing().aiGenerationsCount + 1');
    expect(usersBlock).toContain('incoming().accountStatus == existing().accountStatus');

    // project presence prevents collaborator isOwner spoofing
    const presenceBlock = rules.slice(
      rules.indexOf('match /presence/{memberUid}'),
      rules.indexOf('match /collabInvites/{collabToken}')
    );
    expect(presenceBlock).toContain(
      'incoming().isOwner == (get(/databases/$(database)/documents/projects/$(projectId)).data.ownerId == request.auth.uid)'
    );
  });

  it('rejects dot-dot path traversal segments in Firebase Storage rules', () => {
    const storageRules = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf-8');
    expect(storageRules).toContain("seg != '.'");
    expect(storageRules).toContain("seg != '..'");
    expect(storageRules).toContain("!seg.matches('.*\\\\.\\\\..*')");
  });
});



