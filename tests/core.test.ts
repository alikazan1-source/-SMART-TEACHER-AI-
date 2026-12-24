import crypto from 'crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { verifyFirebaseJwtWithCerts, isAdminUser } from '../server/authMiddleware';
import {
  clearTeacherDailyQuotaForTest,
  getTeacherDailyQuotaSnapshot,
  refundTeacherDailyQuota,
  reserveTeacherDailyQuota,
} from '../server/teacherDailyQuota';
import { redactMetadata, redactString } from '../server/logger';
import {
  escapePrintHtml,
  isSafePrintImageUrl,
  sanitizeExportFilename,
} from '../src/services/pdfPrintCore';
import JSZip from 'jszip';
import { Packer } from 'docx';
import { vi } from 'vitest';
import { detectRevisionConflict } from '../src/services/syncOutboxService';
import {
  autoDistributeBareme,
  buildDefaultOfficialPdfOptions,
  buildOfficialCompetitionPrintHtml,
} from '../src/services/competitionPdfExporter';
import { buildOfficialCompetitionWordDocument } from '../src/services/competitionWordExporter';
import {
  clampClassSize,
  computeStudentTaskProgress,
} from '../src/utils/studentTaskProgressHelper';
import {
  categorizeExecutedProjects,
  isAllOutputsSelected,
  resolveInitialTabForOutputs,
  toggleRequestedOutput,
} from '../src/utils/lessonOutputsHelper';
import {
  createWorkspaceOpenGuard,
  resolveInstantWorkspaceProject,
} from '../src/utils/workspaceNavigationHelper';
import { ALL_LESSON_OUTPUTS } from '../src/types/lesson';
import {
  enforcePresentationPedagogicalRules,
  normalizeBullets6x6,
} from '../src/services/presentationRules';
import {
  COMPETITION_ACCREDITATION_STANDARDS,
  COMPETITION_BLOOM_ORDER,
  COMPETITION_STANDARDS_PROMPT_BLOCK,
  evaluateCompetitionAccreditationMatrix,
  hasReferenceDocumentMention,
  sanitizeCompetitionForStandards,
  stripCompetitionReferenceDocumentMentions,
} from '../src/services/competitionStandards';
import {
  buildLocalCompetitionFromProject,
  COMPETITION_BLOOM_LABELS,
} from '../src/services/competitionService';
import { prepareCompetitionGenerationPayload } from '../src/services/apiClient';
import {
  isGeminiModelInCooldown,
  recordGeminiModelFailure,
  resetGeminiModelCooldownsForTest,
} from '../server/geminiService';
import {
  generateWithBackupProviders,
  isBackupProviderInCooldown,
  resetBackupProviderCooldownsForTest,
} from '../server/aiFailoverProvider';
import { generateTeacherReferralCode } from '../src/services/colleagueInviteService';
import {
  buildSlideTransitionXml,
  injectPptxTransitions,
} from '../server/pptxXmlPostProcessor';
import {
  autoSplitDenseSlides,
  choreographSlideLayouts,
  computeAdaptiveArabicFontSize,
  injectSectionDividerSlides,
} from '../server/pptxEnhancements';
import {
  computeKaraokeWordIndex,
  resolveReelCanvasDimensions,
} from '../src/services/reelVideoRenderer';
import { buildPresentationPdfHtml } from '../src/services/presentationPdfExporter';
import {
  enforceTwelverSalutation,
  enforceTwelverSalutationDeep,
  expandPropheticAbbreviationForTts,
} from '../src/services/islamicSalutationGuard';
import {
  buildEnglishMediaQuery,
  isIslamicOrReligiousContext,
  isPhotoRelevantAndClean,
  scorePhotoForSlide,
} from '../server/slideMediaService';
import {
  buildConceptMatchBoard,
  buildLessonFlashcards,
  extractLessonPlanKeyConcepts,
} from '../src/utils/flashcardDeckBuilder';
import type { LessonProject, PresentationSlide } from '../src/types/lesson';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DurableJobStore } from '../server/jobPersistence';
import {
  buildUnifiedPrintableHtml,
  escapeExportHtml,
  normalizeExportText,
  sanitizeExportFilename as sanitizeUnifiedExportFilename,
} from '../src/services/exporters/unifiedExportKit';
import {
  buildLmsAssignmentBundle,
  buildScorm12ManifestXml,
  buildScorm12ZipPackage,
} from '../src/services/scormLmsExporter';

function base64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf-8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function createSignedJwt(
  privateKey: crypto.KeyObject,
  header: Record<string, unknown>,
  payload: Record<string, unknown>
): string {
  const h = base64Url(JSON.stringify(header));
  const p = base64Url(JSON.stringify(payload));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${h}.${p}`);
  signer.end();
  const sig = signer.sign(privateKey);
  return `${h}.${p}.${base64Url(sig)}`;
}

describe('Server Auth Middleware: Local RS256 Firebase JWT Verification', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const projectId = 'smart-teacher-test-proj';
  const nowSec = Math.floor(Date.now() / 1000);
  const certs = { 'test-kid-1': publicPem };

  it('verifies a valid RS256 Firebase ID token locally', () => {
    const token = createSignedJwt(
      privateKey,
      { alg: 'RS256', kid: 'test-kid-1', typ: 'JWT' },
      {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'teacher_uid_123',
        email: 'teacher@school.edu',
        email_verified: true,
        iat: nowSec - 10,
        exp: nowSec + 3600,
      }
    );

    const res = verifyFirebaseJwtWithCerts(token, projectId, certs, nowSec);
    expect(res.status).toBe('valid');
    if (res.status === 'valid') {
      expect(res.user.uid).toBe('teacher_uid_123');
      expect(res.user.email).toBe('teacher@school.edu');
      expect(res.user.emailVerified).toBe(true);
    }
  });

  it('rejects expired tokens, wrong audience, and tampered signatures', () => {
    const expired = createSignedJwt(
      privateKey,
      { alg: 'RS256', kid: 'test-kid-1' },
      {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'teacher_uid_123',
        iat: nowSec - 7200,
        exp: nowSec - 120,
      }
    );
    expect(verifyFirebaseJwtWithCerts(expired, projectId, certs, nowSec).status).toBe('invalid');

    const wrongAud = createSignedJwt(
      privateKey,
      { alg: 'RS256', kid: 'test-kid-1' },
      {
        aud: 'other-project',
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'teacher_uid_123',
        iat: nowSec - 10,
        exp: nowSec + 3600,
      }
    );
    expect(verifyFirebaseJwtWithCerts(wrongAud, projectId, certs, nowSec).status).toBe('invalid');

    const tampered = expired.slice(0, -4) + 'AAAA';
    expect(verifyFirebaseJwtWithCerts(tampered, projectId, certs, nowSec).status).toBe('invalid');
  });

  it('signals unknown_kid so the server refreshes Google certs on rotation', () => {
    const rotated = createSignedJwt(
      privateKey,
      { alg: 'RS256', kid: 'rotated-kid-2' },
      {
        aud: projectId,
        iss: `https://securetoken.google.com/${projectId}`,
        sub: 'teacher_uid_123',
        iat: nowSec - 10,
        exp: nowSec + 3600,
      }
    );
    expect(verifyFirebaseJwtWithCerts(rotated, projectId, certs, nowSec).status).toBe('unknown_kid');
  });

  it('authorizes verified Firestore admins and blocks unverified accounts', () => {
    expect(isAdminUser({ email: 'a@b.com', emailVerified: true, isAdmin: true })).toBe(true);
    expect(isAdminUser({ email: 'a@b.com', emailVerified: false, isAdmin: true })).toBe(false);
    expect(isAdminUser({ email: 'regular@b.com', emailVerified: true, isAdmin: false })).toBe(false);
  });
});

describe('Server Daily Teacher Quota Enforcement', () => {
  beforeEach(() => {
    clearTeacherDailyQuotaForTest();
  });

  it('tracks lesson and AI operation reservations and refunds cleanly', () => {
    const now = new Date('2026-12-13T10:00:00Z');
    const r1 = reserveTeacherDailyQuota('uid_teacher_1', 'lesson', { emailVerified: true }, now);
    expect(r1.allowed).toBe(true);
    expect(r1.snapshot.lessonsUsed).toBe(1);
    expect(r1.snapshot.opsUsed).toBe(1);

    const r2 = reserveTeacherDailyQuota('uid_teacher_1', 'ai_op', { emailVerified: true }, now);
    expect(r2.allowed).toBe(true);
    expect(r2.snapshot.lessonsUsed).toBe(1);
    expect(r2.snapshot.opsUsed).toBe(2);

    refundTeacherDailyQuota('uid_teacher_1', 'lesson', now);
    const snap = getTeacherDailyQuotaSnapshot('uid_teacher_1', { emailVerified: true }, now);
    expect(snap.lessonsUsed).toBe(0);
    expect(snap.opsUsed).toBe(1);
  });

  it('resets automatically on next UTC day and applies admin tier limits', () => {
    const day1 = new Date('2026-12-13T23:55:00Z');
    const day2 = new Date('2026-12-14T00:05:00Z');

    reserveTeacherDailyQuota('uid_teacher_2', 'lesson', { emailVerified: true }, day1);
    const nextDaySnap = getTeacherDailyQuotaSnapshot('uid_teacher_2', { emailVerified: true }, day2);
    expect(nextDaySnap.lessonsUsed).toBe(0);
    expect(nextDaySnap.opsUsed).toBe(0);

    const adminSnap = getTeacherDailyQuotaSnapshot(
      'uid_admin_1',
      { emailVerified: true, isAdmin: true },
      day2
    );
    expect(adminSnap.isAdminTier).toBe(true);
    expect(adminSnap.lessonsLimit).toBeGreaterThanOrEqual(100);
  });

  it('enforces the 5-lessons-per-day default cap for teachers and blocks the 6th lesson', () => {
    const now = new Date('2026-12-16T12:00:00Z');
    for (let i = 1; i <= 5; i++) {
      const res = reserveTeacherDailyQuota('uid_cap_5', 'lesson', { emailVerified: true }, now);
      expect(res.allowed).toBe(true);
      expect(res.snapshot.lessonsUsed).toBe(i);
      expect(res.snapshot.lessonsLimit).toBe(5);
    }
    const sixth = reserveTeacherDailyQuota('uid_cap_5', 'lesson', { emailVerified: true }, now);
    expect(sixth.allowed).toBe(false);
    expect(sixth.snapshot.lessonsRemaining).toBe(0);
  });
});

describe('Structured Server Logger Redaction', () => {
  it('redacts sensitive keys and secret token patterns', () => {
    const cleaned = redactString('Bearer AIzaSyTestFakeKey12345678901234567890 failed');
    expect(cleaned).not.toContain('AIzaSyTestFakeKey');
    expect(cleaned).toContain('[REDACTED]');

    const meta = redactMetadata({
      apiKey: 'secret-value',
      authorization: 'Bearer xyz',
      provider: 'gemini',
      latencyMs: 420,
    }) as Record<string, unknown>;
    expect(meta.apiKey).toBe('[REDACTED]');
    expect(meta.authorization).toBe('[REDACTED]');
    expect(meta.provider).toBe('gemini');
    expect(meta.latencyMs).toBe(420);
  });
});

describe('Shared PDF Print Core Utilities', () => {
  it('escapes untrusted HTML safely', () => {
    expect(escapePrintHtml('<script>alert("xss")</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'
    );
  });

  it('allows safe image URLs and blocks javascript/data-html schemes', () => {
    expect(isSafePrintImageUrl('https://example.com/logo.png')).toBe(true);
    expect(isSafePrintImageUrl('/assets/logo.png')).toBe(true);
    expect(isSafePrintImageUrl('data:image/png;base64,abc')).toBe(true);
    expect(isSafePrintImageUrl('javascript:alert(1)')).toBe(false);
    expect(isSafePrintImageUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafePrintImageUrl('//evil.example/x.png')).toBe(false);
  });

  it('sanitizes Arabic and English export filenames', () => {
    expect(sanitizeExportFilename('درس: الصدق / الأمانة!', 'lesson', 'pdf')).toBe(
      'درس_الصدق_الأمانة.pdf'
    );
    expect(sanitizeExportFilename('   ', 'fallback_plan', '.PDF')).toBe('fallback_plan.pdf');
  });
});

describe('Offline Sync Conflict Detection & Referral Codes', () => {
  it('detects collaborative revision conflicts cleanly', () => {
    expect(
      detectRevisionConflict({
        localBaseRevision: 3,
        cloudRevision: 5,
        collaborationEnabled: true,
      })
    ).toBe(true);
    expect(
      detectRevisionConflict({
        localBaseRevision: 5,
        cloudRevision: 5,
        collaborationEnabled: true,
      })
    ).toBe(false);
    expect(
      detectRevisionConflict({
        localBaseRevision: 0,
        cloudRevision: 5,
      })
    ).toBe(false);
  });

  it('generates deterministic teacher referral codes', () => {
    expect(generateTeacherReferralCode('abc123xyz')).toBe('ST-ABC123');
    expect(generateTeacherReferralCode('ab')).toBe('ST-ABXXXX');
  });
});

describe('PowerPoint Pro Engine: Transitions, Adaptive Fit, Auto-Split, Choreography & Dividers', () => {
  it('injects native OOXML slide transitions into PPTX archive slides and skips when none', async () => {
    expect(buildSlideTransitionXml('fade')).toContain('<p:fade/>');
    expect(buildSlideTransitionXml('push_rtl')).toContain('<p:push dir="r"/>');
    expect(buildSlideTransitionXml('wipe_rtl')).toContain('<p:wipe dir="r"/>');
    expect(buildSlideTransitionXml('none')).toBe('');

    const zip = new JSZip();
    zip.file(
      'ppt/slides/slide1.xml',
      '<?xml version="1.0"?><p:sld><p:cSld></p:cSld></p:sld>'
    );
    zip.file(
      'ppt/slides/slide2.xml',
      '<?xml version="1.0"?><p:sld><p:cSld></p:cSld><p:timing></p:timing></p:sld>'
    );
    const rawBuf = Buffer.from(await zip.generateAsync({ type: 'uint8array' }));

    const unchanged = await injectPptxTransitions(rawBuf, 'none');
    expect(unchanged).toBe(rawBuf);

    const outBuf = await injectPptxTransitions(rawBuf, 'push_rtl');
    const outZip = await JSZip.loadAsync(outBuf);
    const s1 = await outZip.file('ppt/slides/slide1.xml')!.async('string');
    const s2 = await outZip.file('ppt/slides/slide2.xml')!.async('string');
    expect(s1).toContain('<p:transition spd="med" advClick="1"><p:push dir="r"/></p:transition></p:sld>');
    expect(s2).toContain('<p:transition spd="med" advClick="1"><p:push dir="r"/></p:transition><p:timing>');
  });

  it('scales Arabic font size smoothly without dropping below minPt', () => {
    const shortSize = computeAdaptiveArabicFontSize(['نقطة قصيرة', 'فكرة ثانية'], 18, 11);
    const longBullets = Array.from({ length: 7 }, () => 'هذا نص عربي تعليمي مفصل يشرح المفهوم التربوي مع مثال تطبيقي واضح للطلاب في الصف الدراسي');
    const longSize = computeAdaptiveArabicFontSize(longBullets, 18, 11);
    expect(shortSize).toBe(18);
    expect(longSize).toBeLessThan(shortSize);
    expect(longSize).toBeGreaterThanOrEqual(11);
  });

  it('auto-splits dense slides (>6 bullets) into balanced (1/2) and (2/2) slides', () => {
    const denseSlide: PresentationSlide = {
      id: 's_dense',
      slideNumber: 2,
      layout: 'content_split',
      title: 'أركان الإيمان',
      bullets: ['1', '2', '3', '4', '5', '6', '7', '8'],
      speakerNotes: '',
      origin: 'source',
    };
    const result = autoSplitDenseSlides([denseSlide], true);
    expect(result).toHaveLength(2);
    expect(result[0].title).toContain('(1/2)');
    expect(result[1].title).toContain('(2/2)');
    expect(result[0].bullets).toHaveLength(4);
    expect(result[1].bullets).toHaveLength(4);
  });

  it('choreographs comparison, bloom, process, and consecutive content_split slides into native infographics', () => {
    const slides: PresentationSlide[] = [
      { id: 's0', slideNumber: 1, layout: 'cover', title: 'غلاف', bullets: [], speakerNotes: '', origin: 'source' },
      {
        id: 's1',
        slideNumber: 2,
        layout: 'content_split',
        title: 'مقارنة بين الصدق والكذب',
        bullets: ['الصدق يهدي للبر', 'الكذب يهدي للفجور'],
        speakerNotes: '',
        origin: 'source',
      },
      {
        id: 's2',
        slideNumber: 3,
        layout: 'content_split',
        title: 'خطوات الوضوء الصحيح',
        bullets: ['النية والبسملة', 'غسل اليدين', 'المضمضة والاستنشاق', 'غسل الوجه'],
        speakerNotes: '',
        origin: 'source',
      },
      {
        id: 's3',
        slideNumber: 4,
        layout: 'content_split',
        title: 'أثر الصدق في المجتمع',
        bullets: ['انتشار الثقة', 'ترابط الأسرة', 'سلامة التعاملات'],
        speakerNotes: '',
        origin: 'source',
      },
      {
        id: 's4',
        slideNumber: 5,
        layout: 'content_split',
        title: 'تطبيقات عملية للصدق',
        bullets: ['الصدق مع الوالدين', 'الصدق في المدرسة', 'الصدق في التجارة'],
        speakerNotes: '',
        origin: 'source',
      },
    ];
    const out = choreographSlideLayouts(slides);
    expect(out[1].layout).toBe('comparison_vs');
    expect(out[2].layout).toBe('diagram_flow');
    expect(out[4].layout).not.toBe('content_split');
  });

  it('injects section divider slides on decks with >=6 slides', () => {
    const baseSlides: PresentationSlide[] = [
      { id: 'c', slideNumber: 1, layout: 'cover', title: 'غلاف', bullets: [], speakerNotes: '', origin: 'source' },
      { id: 'w', slideNumber: 2, layout: 'warmup', title: 'تهيئة', bullets: ['سؤال'], speakerNotes: '', origin: 'source' },
      { id: 'k1', slideNumber: 3, layout: 'content_split', title: 'مفهوم 1', bullets: ['أ'], speakerNotes: '', origin: 'source' },
      { id: 'a1', slideNumber: 4, layout: 'activity', title: 'نشاط', bullets: ['ب'], speakerNotes: '', origin: 'source' },
      { id: 'k2', slideNumber: 5, layout: 'cards_grid', title: 'مفهوم 2', bullets: ['ج'], speakerNotes: '', origin: 'source' },
      { id: 'sum', slideNumber: 6, layout: 'summary', title: 'خلاصة', bullets: ['د'], speakerNotes: '', origin: 'source' },
    ];
    const withDividers = injectSectionDividerSlides(baseSlides, true);
    const dividerCount = withDividers.filter((s) => s.layout === 'section_divider').length;
    expect(dividerCount).toBe(3);
    expect(withDividers.length).toBe(9);
  });
});

describe('Educational Reels 1080p Engine & 1:1 Presentation PDF HTML', () => {
  it('resolves exact 1080p and 720p canvas dimensions for 9:16, 1:1, and 16:9', () => {
    expect(resolveReelCanvasDimensions('9:16', '1080p')).toMatchObject({ width: 1080, height: 1920 });
    expect(resolveReelCanvasDimensions('1:1', '1080p')).toMatchObject({ width: 1080, height: 1080 });
    expect(resolveReelCanvasDimensions('16:9', '1080p')).toMatchObject({ width: 1920, height: 1080 });
    expect(resolveReelCanvasDimensions('9:16', '720p')).toMatchObject({ width: 720, height: 1280 });
  });

  it('tracks karaoke word highlight index across scene progress', () => {
    const sentence = 'العلم نور يضيء طريق المتعلم نحو التميز';
    expect(computeKaraokeWordIndex(sentence, 0.05)).toBe(0);
    expect(computeKaraokeWordIndex(sentence, 0.5)).toBeGreaterThan(1);
    expect(computeKaraokeWordIndex(sentence, 0.95)).toBe(6);
    expect(computeKaraokeWordIndex('', 0.5)).toBe(-1);
  });

  it('builds a locked 16:9 Presentation PDF document with verbatim image contain and XSS escaping', () => {
    const project = {
      id: 'p1',
      title: 'درس <الصدق>',
      subject: 'التربية الإسلامية',
      grade: 'الخامس',
      stage: 'الابتدائية',
      durationMinutes: 45,
      language: 'ar',
      designConfig: {
        primaryColor: '#0B1F3A',
        accentColor: '#C6A253',
        backgroundColor: '#F8FAFC',
        fontFamily: 'Cairo',
        fontSize: 'standard',
        slideDensity: 'balanced',
        visualTone: 'balanced',
      },
      presentation: {
        slides: [
          {
            id: 's1',
            slideNumber: 1,
            layout: 'cover',
            title: 'درس <الصدق>',
            bullets: [],
            speakerNotes: '',
            origin: 'source',
          },
          {
            id: 's2',
            slideNumber: 2,
            layout: 'comparison_vs',
            title: 'الصدق مقابل الكذب',
            bullets: ['الصدق طمأنينة', 'الكذب ريبة'],
            imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
            speakerNotes: '',
            origin: 'source',
          },
        ],
      },
    } as unknown as LessonProject;

    const html = buildPresentationPdfHtml(project, {
      schoolName: 'مدرسة النور',
      schoolLogoUrl: 'data:image/png;base64,AAAA',
      teacherName: 'أ. سامي',
    });
    expect(html).toContain('size: 13.333in 7.5in');
    expect(html).toContain('object-fit: contain');
    expect(html).toContain('&lt;الصدق&gt;');
    expect(html).toContain('مدرسة النور');
    expect(html).toContain('أ. سامي');
  });
});

describe('Twelver Shia Salutation Guard («صلى الله عليه وآله وسلم»)', () => {
  it('converts all variants, abbreviations, and the ﷺ glyph strictly to «صلى الله عليه وآله وسلم»', () => {
    expect(enforceTwelverSalutation('قال النبي محمد صلى الله عليه وسلم')).toBe(
      'قال النبي محمد صلى الله عليه وآله وسلم'
    );
    expect(enforceTwelverSalutation('عن رسول الله صلّى اللهُ عليهِ وسلّم')).toBe(
      'عن رسول الله صلى الله عليه وآله وسلم'
    );
    expect(enforceTwelverSalutation('سيرة النبي محمد ﷺ')).toBe(
      'سيرة النبي محمد صلى الله عليه وآله وسلم'
    );
    expect(enforceTwelverSalutation('(صلى الله عليه وسلم)')).toBe(
      '(صلى الله عليه وآله وسلم)'
    );
    expect(enforceTwelverSalutation('قال النبي (ص): إنما بعثت لأتمم مكارم الأخلاق')).toBe(
      'قال النبي صلى الله عليه وآله وسلم: إنما بعثت لأتمم مكارم الأخلاق'
    );
    expect(enforceTwelverSalutation('النبي محمد (صلعم) قدوتنا')).toBe(
      'النبي محمد صلى الله عليه وآله وسلم قدوتنا'
    );
    expect(enforceTwelverSalutation('محمد صلى الله عليه وآله وصحبه وسلم')).toBe(
      'محمد صلى الله عليه وآله وسلم'
    );
  });

  it('never duplicates «وآله» and completes shortened «صلى الله عليه وآله» to «صلى الله عليه وآله وسلم»', () => {
    expect(enforceTwelverSalutation('محمد صلى الله عليه وآله وسلم')).toBe(
      'محمد صلى الله عليه وآله وسلم'
    );
    expect(enforceTwelverSalutation('رسول الله صلّى الله عليه وآله')).toBe(
      'رسول الله صلى الله عليه وآله وسلم'
    );
  });

  it('expands (ص) and salutation variants cleanly for Arabic TTS speech', () => {
    expect(expandPropheticAbbreviationForTts('قال رسول الله (ص): إنما بعثت لأتمم مكارم الأخلاق')).toBe(
      'قال رسول الله صلى الله عليه وآله وسلم: إنما بعثت لأتمم مكارم الأخلاق'
    );
  });

  it('sanitizes nested project content while keeping uploaded images byte-for-byte intact', () => {
    const sample = {
      title: 'أخلاق النبي محمد صلى الله عليه وسلم',
      imageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
      schoolLogoDataUrl: 'data:image/png;base64,AAAA',
      bullets: ['اقتداء بالرسول ﷺ', 'رسول الله صلى الله عليه وآله وسلم'],
    };
    const out = enforceTwelverSalutationDeep(sample);
    expect(out.title).toBe('أخلاق النبي محمد صلى الله عليه وآله وسلم');
    expect(out.bullets[0]).toBe('اقتداء بالرسول صلى الله عليه وآله وسلم');
    expect(out.bullets[1]).toBe('رسول الله صلى الله عليه وآله وسلم');
    expect(out.imageDataUrl).toBe(sample.imageDataUrl);
    expect(out.schoolLogoDataUrl).toBe(sample.schoolLogoDataUrl);
  });
});

describe('Realistic Slide & Flashcard Photo Screening, Query Translation & Scoring', () => {
  it('translates Islamic and Twelver Shia lesson titles into concrete realistic queries without clipart terms', () => {
    const najaf = buildEnglishMediaQuery('زيارة النجف الأشرف ومقام الإمام علي');
    expect(najaf).toContain('imam');
    expect(najaf).toContain('najaf');

    const karbala = buildEnglishMediaQuery('دروس من كربلاء');
    expect(karbala).toContain('karbala');

    const sadiq = buildEnglishMediaQuery('مدرسة الإمام الصادق العلمية');
    expect(sadiq).toContain('seminary');

    const kadhimiya = buildEnglishMediaQuery('زيارة الإمام الكاظم في الكاظمية');
    expect(kadhimiya).toContain('kadhimiya');

    const nahj = buildEnglishMediaQuery('مقتطفات من نهج البلاغة');
    expect(nahj).toContain('calligraphy');

    const parents = buildEnglishMediaQuery('بر الوالدين في الأسرة');
    expect(parents).toContain('family');
    expect(parents).toContain('parents');

    const objectives = buildEnglishMediaQuery('الأهداف التعلمية للدرس');
    expect(objectives).not.toContain('bullseye');
    expect(objectives).not.toContain('dartboard');
    expect(objectives).toContain('notebook');
  });

  it('detects Islamic and Twelver Shia religious educational contexts accurately', () => {
    expect(isIslamicOrReligiousContext('التربية الإسلامية', 'أخلاق المسلم')).toBe(true);
    expect(isIslamicOrReligiousContext('العلوم', 'زيارة كربلاء')).toBe(true);
    expect(isIslamicOrReligiousContext('الفقه', 'أحكام الخمس والتقليد')).toBe(true);
    expect(isIslamicOrReligiousContext('الفيزياء', 'solar system planets')).toBe(false);
  });

  it('rejects non-photographic files, figure depictions, bad aspect ratios, and culturally mismatched imagery in Islamic lessons', () => {
    expect(
      isPhotoRelevantAndClean(
        {
          title: 'Open Quran on wooden rehal stand in sunlight',
          url: 'https://example.org/photos/open-quran-stand.jpg',
          width: 1280,
          height: 853,
        },
        true
      )
    ).toBe(true);

    expect(
      isPhotoRelevantAndClean(
        {
          title: 'Miniature painting depiction of historical prophet',
          url: 'https://example.org/miniature-painting.jpg',
          width: 1200,
          height: 900,
        },
        true
      )
    ).toBe(false);

    expect(
      isPhotoRelevantAndClean(
        {
          title: 'Dartboard bullseye vector clipart',
          url: 'https://example.org/dartboard.png',
          width: 1000,
          height: 1000,
        },
        false
      )
    ).toBe(false);

    expect(
      isPhotoRelevantAndClean(
        {
          title: 'Locator map of Middle East diagram',
          url: 'https://example.org/map.jpg',
          width: 1200,
          height: 800,
        },
        false
      )
    ).toBe(false);

    expect(
      isPhotoRelevantAndClean(
        {
          title: 'Historic Gothic Cathedral church interior',
          url: 'https://example.org/cathedral.jpg',
          width: 1400,
          height: 900,
        },
        true
      )
    ).toBe(false);

    // Tall thin strip or tiny thumbnail rejected
    expect(
      isPhotoRelevantAndClean(
        {
          title: 'Mosque courtyard',
          url: 'https://example.org/mosque-banner.jpg',
          width: 1600,
          height: 400,
        },
        true
      )
    ).toBe(false);
    expect(
      isPhotoRelevantAndClean(
        {
          title: 'Mosque courtyard',
          url: 'https://example.org/mosque-tiny.jpg',
          width: 300,
          height: 200,
        },
        true
      )
    ).toBe(false);
  });

  it('scores keyword-matched landscape photos higher than unmatched portrait images', () => {
    const matchedLandscape = scorePhotoForSlide(
      {
        id: 'p1',
        title: 'Imam Ali Shrine golden dome Najaf courtyard',
        url: 'https://example.org/imam-ali-shrine-najaf.jpg',
        thumbnailUrl: 'https://example.org/thumb1.jpg',
        attribution: 'Photographer',
        source: 'openverse',
        license: 'CC BY 4.0',
        width: 1400,
        height: 900,
      },
      'imam ali shrine najaf'
    );

    const unmatchedPortrait = scorePhotoForSlide(
      {
        id: 'p2',
        title: 'Random building window',
        url: 'https://example.org/building.jpg',
        thumbnailUrl: 'https://example.org/thumb2.jpg',
        attribution: 'Wikimedia',
        source: 'wikimedia',
        license: 'CC BY-SA 4.0',
        width: 500,
        height: 700,
      },
      'imam ali shrine najaf'
    );

    expect(matchedLandscape).toBeGreaterThan(unmatchedPortrait);
  });
});

describe('Advanced Pedagogical Infographic Layouts & Choreography', () => {
  it('choreographSlideLayouts detects evidence_pillars, cause_effect, and pedagogical_arc automatically', () => {
    const slides = [
      {
        id: 's0',
        slideNumber: 1,
        layout: 'cover' as const,
        title: 'أصول الدين',
        bullets: [],
        speakerNotes: '',
        origin: 'source' as const,
      },
      {
        id: 's1',
        slideNumber: 2,
        layout: 'content_split' as const,
        title: 'أركان ودعائم الإيمان',
        bullets: ['التوحيد: إفراد الله بالعبادة', 'العدل: تنزيه الله عن الظلم', 'النبوة: هداية البشرية'],
        speakerNotes: '',
        origin: 'source' as const,
      },
      {
        id: 's2',
        slideNumber: 3,
        layout: 'content_split' as const,
        title: 'آثار الصدق وثماره في المجتمع',
        bullets: ['الصدق في القول ← بناء الثقة المتبادلة', 'الأمانة في العمل ← استقرار المجتمع'],
        speakerNotes: '',
        origin: 'source' as const,
      },
      {
        id: 's3',
        slideNumber: 4,
        layout: 'content_split' as const,
        title: 'مسار الدرس والتسلسل التربوي',
        bullets: ['التهيئة: سؤال محفز', 'الاستكشاف: تحليل الشاهد', 'التطبيق: نشاط صفي'],
        speakerNotes: '',
        origin: 'source' as const,
      },
    ];

    const out = choreographSlideLayouts(slides);
    expect(out[1].layout).toBe('evidence_pillars');
    expect(out[2].layout).toBe('cause_effect');
    expect(out[3].layout).toBe('pedagogical_arc');
  });

  it('renders pedagogical_arc, evidence_pillars, and cause_effect cleanly in 1:1 PDF HTML export', () => {
    const html = buildPresentationPdfHtml(
      {
        id: 'p_infographic',
        teacherUid: 't1',
        title: 'أصول الدين والتسلسل التربوي',
        subject: 'التربية الدينية',
        stage: 'المتوسطة',
        grade: 'السابع',
        semester: 'الأول',
        durationMinutes: 40,
        language: 'ar',
        status: 'ready',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        designConfig: {
          templateId: 'najaf_turquoise_dome',
          primaryColor: '#0B4F5C',
          accentColor: '#D4AF37',
          backgroundColor: '#F6FAFA',
          textColor: '#0E2F36',
          fontFamily: 'Cairo',
          fontSize: 'standard',
          slideDensity: 'balanced',
          imageStyle: 'editorial',
          motionLevel: 'subtle',
          visualTone: 'formal',
        },
        presentation: {
          slides: [
            {
              id: 'c1',
              slideNumber: 1,
              layout: 'cover',
              title: 'أصول الدين',
              bullets: [],
              speakerNotes: '',
              origin: 'source',
            },
            {
              id: 'c2',
              slideNumber: 2,
              layout: 'evidence_pillars',
              title: 'أركان الإيمان',
              bullets: ['التوحيد: واحد أحد', 'العدل: لا يظلم أحدًا', 'النبوة: بعثة الأنبياء'],
              speakerNotes: '',
              origin: 'source',
            },
            {
              id: 'c3',
              slideNumber: 3,
              layout: 'cause_effect',
              title: 'أثر الصلاة',
              bullets: ['الخشوع في الصلاة ← طمأنينة القلب', 'الالتزام بالوقت ← تنظيم الحياة'],
              speakerNotes: '',
              origin: 'source',
            },
            {
              id: 'c4',
              slideNumber: 4,
              layout: 'pedagogical_arc',
              title: 'رحلة التعلم',
              bullets: ['التهيئة: مدخل مشوق', 'البناء: عرض الشواهد', 'التقويم: سؤال ختامي'],
              speakerNotes: '',
              origin: 'source',
            },
          ],
        },
      } as any,
      { schoolName: 'جمعية التعليم الديني الإسلامي' }
    );

    expect(html).toContain('pillars-wrap');
    expect(html).toContain('ce-wrap');
    expect(html).toContain('arc-wrap');
  });
});

describe('Interactive Flashcard Study Mode — Lesson Plan Key Concept Extraction & Concept Match', () => {
  it('extracts structured key concepts from lesson plan stages, official prep rows, and critical questions with Twelver salutation enforcement', () => {
    const project = {
      id: 'proj_lp_flashcards',
      ownerId: 'u1',
      title: 'مكارم الأخلاق في سيرة النبي',
      subject: 'التربية الإسلامية',
      grade: 'الصف السابع',
      durationMinutes: 45,
      language: 'ar',
      requestedSlides: 8,
      status: 'ready',
      isShared: false,
      revisionCount: 1,
      lessonPlan: {
        objectives: [],
        warmUp: { hook: 'سؤال تمهيدي', minutes: 5, teacherPrompt: 'نقاش', origin: 'source' },
        priorKnowledge: { questions: [], connectionNote: '' },
        contentStages: [
          {
            id: 'st_1',
            title: 'مفهوم الإخلاص في العمل',
            summary: 'توجيه النية لله تعالى وحده في جميع الأقوال والأفعال.',
            keyPoints: [
              'الإخلاص: قصد وجه الله تعالى وحده دون رياء أو سمعة.',
              'الصدق: مطابقة القول للواقع اقتداءً بالنبي محمد صلى الله عليه وسلم.',
            ],
            pageRef: 'ص 14',
            origin: 'source',
          },
        ],
        strategies: ['الحوار والمناقشة'],
        activities: [],
        realLifeApplications: ['الأمانة المدرسية: المحافظة على ممتلكات الصف والوفاء بالوعد.'],
        criticalQuestions: [
          {
            question: 'لماذا يُعد الإخلاص شرطًا لقبول العمل؟',
            expectedInsight: 'لأن الله تعالى لا يقبل إلا ما كان خالصًا لوجهه الكريم.',
            origin: 'source',
          },
        ],
        formativeAssessment: [],
        summativeAssessment: [],
        homework: { optional: false, task: '', estimatedMinutes: 10 },
        timeline: [],
        officialPrepForm: {
          subject: 'التربية الإسلامية',
          lessonTitle: 'مكارم الأخلاق',
          grade: 'الصف السابع',
          date: '2026-12-14',
          durationMinutes: 45,
          thinkingLevel: 'التحليل',
          rows: [
            {
              id: 'r1',
              objective: 'أن يبيّن الطالب أثر الصدق في بناء الثقة الاجتماعية',
              bloomLevel: 'الفهم',
              method: 'العصف الذهني',
              stepsAndActivities: 'مناقشة موقف صفّي يوضّح أثر الصدق بين الزملاء.',
              examplesAndCitations: 'قال رسول الله صلى الله عليه وسلم: إن الصدق يهدي إلى البر.',
              aidsAndDocuments: 'الكتاب المدرسي',
              minutes: 15,
              assessment: 'اذكر مثالًا عمليًا للصدق في المدرسة.',
            },
          ],
          homeworkActivities: [],
          teacherNotes: [],
        },
      },
    } as unknown as LessonProject;

    const planConcepts = extractLessonPlanKeyConcepts(project, 'ar');
    expect(planConcepts.length).toBeGreaterThanOrEqual(5);
    expect(planConcepts.every((c) => c.category === 'lesson_plan_concept')).toBe(true);

    // Parses "Term: Definition" from contentStages.keyPoints
    const ikhlas = planConcepts.find((c) => c.term === 'الإخلاص');
    expect(ikhlas?.definition).toContain('قصد وجه الله');
    expect(ikhlas?.pageRef).toBe('ص 14');

    // Enforces «صلى الله عليه وآله وسلم» on extracted concepts & official prep rows
    const sidq = planConcepts.find((c) => c.term === 'الصدق');
    expect(sidq?.definition).toContain('صلى الله عليه وآله وسلم');
    expect(sidq?.definition).not.toMatch(/صلى الله عليه وسلم/);

    const prepRowCard = planConcepts.find((c) => c.term.includes('أثر الصدق'));
    expect(prepRowCard?.definition).toContain('صلى الله عليه وآله وسلم');
    expect(prepRowCard?.sourceSection).toContain('الفهم');

    // Includes lesson-plan concepts in full buildLessonFlashcards deck
    const fullDeck = buildLessonFlashcards(project, 'ar');
    expect(fullDeck.some((c) => c.category === 'lesson_plan_concept')).toBe(true);
  });

  it('builds a balanced, shuffled Concept Match board matching every term to its cardId', () => {
    const cards = [
      { id: 'c1', category: 'lesson_plan_concept' as const, term: 'التوحيد', definition: 'إفراد الله تعالى بالألوهية والربوبية' },
      { id: 'c2', category: 'lesson_plan_concept' as const, term: 'العدل', definition: 'تنزيه الله تعالى عن الظلم وفعل القبيح' },
      { id: 'c3', category: 'lesson_plan_concept' as const, term: 'النبوة', definition: 'بعثة الأنبياء لهداية البشرية' },
      { id: 'c4', category: 'lesson_plan_concept' as const, term: 'الإمامة', definition: 'القيادة الإلهية لحفظ الشريعة بعد النبي' },
    ];
    const board = buildConceptMatchBoard(cards, 6);
    expect(board.pairCount).toBe(4);
    expect(board.terms).toHaveLength(4);
    expect(board.definitions).toHaveLength(4);
    const termIds = new Set(board.terms.map((t) => t.cardId));
    const defIds = new Set(board.definitions.map((d) => d.cardId));
    expect(termIds).toEqual(defIds);
  });
});

describe('Official Competition & Barème Word (.docx) Exporter', () => {
  const sampleProject = {
    id: 'proj_word_comp',
    ownerId: 'u1',
    title: 'سيرة النبي محمد صلى الله عليه وسلم ومكارم الأخلاق',
    subject: 'التربية الدينية الإسلامية',
    grade: 'الصف السابع',
    durationMinutes: 45,
    language: 'ar',
    requestedSlides: 8,
    status: 'ready',
    isShared: false,
    revisionCount: 1,
  } as unknown as LessonProject;

  const sampleCompetition = {
    id: 'comp_word_1',
    title: 'مسابقة مكارم الأخلاق في سيرة الرسول صلى الله عليه وسلم',
    subtitle: 'تقييم تربوي شامل',
    format: 'quiz_arena',
    playMode: 'teams',
    defaultTimePerQuestion: 30,
    enableSpeedBonus: true,
    teams: [
      { id: 't1', name: 'الفرقان', color: '#0B1F3A' },
      { id: 't2', name: 'النور', color: '#C6A253' },
    ],
    questions: [
      {
        id: 'q1',
        type: 'single_choice',
        prompt: 'من أخلاق النبي محمد صلى الله عليه وسلم في التعامل مع الناس:',
        bloomLevel: 'understand',
        assessmentPurpose: 'conceptual',
        timeLimitSec: 30,
        points: 100,
        options: ['الصدق والأمانة', 'القسوة والشدة', 'الإهمال', 'التسرع'],
        correctIndex: 0,
        feedback: 'اتّصف الرسول صلى الله عليه وسلم بالصدق والأمانة قبل البعثة وبعدها.',
        origin: 'source',
      },
      {
        id: 'q2',
        type: 'true_false_justify',
        prompt: 'الصدق يهدي إلى البر ويقوّي أواصر الثقة في المجتمع.',
        bloomLevel: 'analyze',
        assessmentPurpose: 'reasoning',
        timeLimitSec: 30,
        points: 100,
        statementIsTrue: true,
        justificationPrompt: 'علّل إجابتك بمثال من حياة الطالب المدرسية.',
        modelJustification: 'لأن الطالب الصادق يكسب محبة معلميه وزملائه ويحفظ أمانة الصف.',
        feedback: 'الصدق أساس بناء المجتمع المتماسك.',
        origin: 'source',
      },
      {
        id: 'q3',
        type: 'matching',
        prompt: 'صل القيمة الأخلاقية بمعناها المناسب:',
        bloomLevel: 'apply',
        assessmentPurpose: 'application',
        timeLimitSec: 40,
        points: 100,
        matchingPairs: [
          { left: 'الإخلاص', right: 'قصد وجه الله تعالى وحده' },
          { left: 'الأمانة', right: 'حفظ الحقوق وأداؤها لأهلها' },
        ],
        feedback: 'أحسنت في الربط بين القيمة ومعناها.',
        origin: 'source',
      },
    ],
    createdAt: '2026-12-14T00:00:00.000Z',
    updatedAt: '2026-12-14T00:00:00.000Z',
  } as any;

  it('builds a valid editable .docx containing Student Copy, Answer Key, Barème table, and Twelver salutation enforcement', async () => {
    const baseOpts = buildDefaultOfficialPdfOptions(
      sampleProject,
      sampleCompetition,
      'ar',
      'ثانوية المصطفى'
    );

    const doc = await buildOfficialCompetitionWordDocument(sampleCompetition, 'ar', {
      ...baseOpts,
      variant: 'both',
      templateId: 'official_classic',
      showAssociationLogo: false,
      secondarySchoolLogoUrl: '',
      includeTeacherNotesBox: true,
      includePedagogicalFeedback: true,
      includePageFooter: true,
    });

    const buffer = await Packer.toBuffer(doc);
    expect(buffer.byteLength).toBeGreaterThan(2000);

    const zip = await JSZip.loadAsync(buffer);
    const documentXml = await zip.file('word/document.xml')?.async('string');
    expect(documentXml).toBeTruthy();

    // Contains RTL bidi markers, header, question prompts, Answer Key, and Barème summary
    expect(documentXml).toContain('w:bidi');
    expect(documentXml).toContain('جمعية التعليم الديني الإسلامي');
    expect(documentXml).toContain('المجموع الكلّي لعلامات المسابقة');
    expect(documentXml).toContain('الصدق يهدي إلى البر');
    expect(documentXml).toContain('الإخلاص');

    // Matches Official PDF Competition & Barème palette & structure 1:1
    expect(documentXml).toContain('14532D');
    expect(documentXml).toContain('EDF7F0');
    expect(documentXml).toContain('F0F8F2');
    expect(documentXml).toContain('A61C1C');
    expect(documentXml).toContain('العلامة المستحقة');
    expect(documentXml).toContain('الموضوع:');
    expect(documentXml).toContain('العبارة والتصحيح');
    expect(documentXml).toContain('الإشارة');
    expect(documentXml).toContain('العمود (أ)');
    expect(documentXml).toContain('الرمز');
    expect(documentXml).toContain('العمود (ب)');
    expect(documentXml).toContain('جدول باريم العلامة وتوزيع المهارات المعرفية');
    expect(documentXml).toContain('مصفوفة اعتماد المسابقة التربوية');

    // Enforces «صلى الله عليه وآله وسلم» and eliminates non-canonical salutation
    expect(documentXml).toContain('صلى الله عليه وآله وسلم');
    expect(documentXml).not.toContain('صلى الله عليه وسلم');
  });

  it('omits Answer Key and Barème summary sections when exporting student-only copy', async () => {
    const baseOpts = buildDefaultOfficialPdfOptions(sampleProject, sampleCompetition, 'ar');
    const doc = await buildOfficialCompetitionWordDocument(sampleCompetition, 'ar', {
      ...baseOpts,
      variant: 'student',
      templateId: 'official_classic',
      showAssociationLogo: false,
      secondarySchoolLogoUrl: '',
      includeTeacherNotesBox: false,
      includePedagogicalFeedback: false,
      includePageFooter: true,
    });

    const buffer = await Packer.toBuffer(doc);
    const zip = await JSZip.loadAsync(buffer);
    const documentXml = await zip.file('word/document.xml')?.async('string');
    expect(documentXml).toBeTruthy();

    expect(documentXml).toContain('جمعية التعليم الديني الإسلامي');
    expect(documentXml).toContain('الصدق يهدي إلى البر');
    expect(documentXml).not.toContain('المجموع الكلّي لعلامات المسابقة');
    expect(documentXml).not.toContain('اتّصف الرسول');
  });
});

describe('AI Quota Cooldown & Backup Provider 404 Failover Resilience', () => {
  beforeEach(() => {
    resetGeminiModelCooldownsForTest();
    resetBackupProviderCooldownsForTest();
  });

  it('isolates daily-quota 429 cooldown to the exhausted Gemini model while keeping gemini-3.5-flash-lite healthy', () => {
    expect(isGeminiModelInCooldown('gemini-4-hydrogen')).toBe(false);
    expect(isGeminiModelInCooldown('gemini-3.5-flash-lite')).toBe(false);

    recordGeminiModelFailure(
      'gemini-4-hydrogen',
      new Error(
        '429 RESOURCE_EXHAUSTED GenerateRequestsPerDayPerProjectPerModel-FreeTier limit: 20 retryDelay:"61822s"'
      )
    );

    expect(isGeminiModelInCooldown('gemini-4-hydrogen')).toBe(true);
    expect(isGeminiModelInCooldown('gemini-3.5-flash-lite')).toBe(false);
  });

  it('cools down backup providers returning HTTP 404 across all models and skips them on subsequent failovers', async () => {
    const prevGroq = process.env.GROQ_API_KEY;
    const prevOpenRouter = process.env.OPENROUTER_API_KEY;
    const prevOpenAi = process.env.OPENAI_API_KEY;
    process.env.GROQ_API_KEY = 'gsk_test_key_for_unit_test_12345';
    delete process.env.OPENROUTER_API_KEY;
    process.env.OPENAI_API_KEY = 'sk-test-openai-key-for-unit-test-12345';

    const calls: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('api.groq.com')) {
        return new Response(JSON.stringify({ error: { message: 'model_not_found' } }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"ok":true}' } }],
          usage: { total_tokens: 42 },
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    });

    try {
      const first = await generateWithBackupProviders({
        taskName: 'test_404_failover_1',
        prompt: 'Return JSON',
        expectJson: true,
      });
      expect(first.providerId).toBe('openai');
      expect(isBackupProviderInCooldown('groq')).toBe(true);

      const groqCallsAfterFirst = calls.filter((u) => u.includes('api.groq.com')).length;
      expect(groqCallsAfterFirst).toBeGreaterThan(0);

      // Second call must skip Groq completely and go straight to OpenAI
      const second = await generateWithBackupProviders({
        taskName: 'test_404_failover_2',
        prompt: 'Return JSON',
        expectJson: true,
      });
      expect(second.providerId).toBe('openai');
      expect(calls.filter((u) => u.includes('api.groq.com')).length).toBe(groqCallsAfterFirst);
    } finally {
      fetchSpy.mockRestore();
      if (prevGroq === undefined) delete process.env.GROQ_API_KEY;
      else process.env.GROQ_API_KEY = prevGroq;
      if (prevOpenRouter === undefined) delete process.env.OPENROUTER_API_KEY;
      else process.env.OPENROUTER_API_KEY = prevOpenRouter;
      if (prevOpenAi === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = prevOpenAi;
    }
  });

  it('discovers live Groq models via /models once across concurrent tasks instead of hitting retired 404 slugs', async () => {
    const prevGroq = process.env.GROQ_API_KEY;
    const prevOpenRouter = process.env.OPENROUTER_API_KEY;
    const prevOpenAi = process.env.OPENAI_API_KEY;
    process.env.GROQ_API_KEY = 'gsk_test_live_discovery_key_12345';
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENAI_API_KEY;

    let modelsFetchCount = 0;
    const requestedModels: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/openai/v1/models')) {
        modelsFetchCount += 1;
        return new Response(
          JSON.stringify({
            data: [
              { id: 'whisper-large-v3', active: true },
              { id: 'openai/gpt-oss-120b', active: true, context_window: 131072 },
              { id: 'openai/gpt-oss-20b', active: true, context_window: 131072 },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      const parsed = JSON.parse(String(init?.body || '{}')) as { model?: string };
      requestedModels.push(String(parsed.model || ''));
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"title":"اختبار"}' } }],
          usage: { total_tokens: 33 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    try {
      const [gameRes, reelRes] = await Promise.all([
        generateWithBackupProviders({
          taskName: 'generateEducationalGame',
          prompt: 'Return JSON',
          expectJson: true,
        }),
        generateWithBackupProviders({
          taskName: 'generateEducationalReelScript',
          prompt: 'Return JSON',
          expectJson: true,
        }),
      ]);

      expect(modelsFetchCount).toBe(1);
      expect(gameRes.providerId).toBe('groq');
      expect(gameRes.model).toBe('openai/gpt-oss-120b');
      expect(reelRes.model).toBe('openai/gpt-oss-120b');
      expect(requestedModels).toEqual(['openai/gpt-oss-120b', 'openai/gpt-oss-120b']);
    } finally {
      fetchSpy.mockRestore();
      if (prevGroq === undefined) delete process.env.GROQ_API_KEY;
      else process.env.GROQ_API_KEY = prevGroq;
      if (prevOpenRouter === undefined) delete process.env.OPENROUTER_API_KEY;
      else process.env.OPENROUTER_API_KEY = prevOpenRouter;
      if (prevOpenAi === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = prevOpenAi;
    }
  });

  it('immediately cools down OpenRouter on policy-blocked 404 without probing extra models or logging console.error when backup recovers', async () => {
    const prevGroq = process.env.GROQ_API_KEY;
    const prevOpenRouter = process.env.OPENROUTER_API_KEY;
    const prevOpenAi = process.env.OPENAI_API_KEY;
    delete process.env.GROQ_API_KEY;
    process.env.OPENROUTER_API_KEY = 'sk-or-v1-test_key_policy_404_12345';
    process.env.OPENAI_API_KEY = 'sk-test-openai-recovery-key-12345';

    let openRouterCompletions = 0;
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('openrouter.ai/api/v1/models')) {
        return new Response(
          JSON.stringify({
            data: [
              { id: 'google/gemma-3-27b-it:free', context_length: 32768 },
              { id: 'qwen/qwen3-next-80b:free', context_length: 65536 },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('openrouter.ai/api/v1/chat/completions')) {
        openRouterCompletions += 1;
        return new Response(
          JSON.stringify({
            error: { message: 'No endpoints found matching your data policy (Free model publication).' },
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"recovered":true}' } }],
          usage: { total_tokens: 21 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    try {
      const res = await generateWithBackupProviders({
        taskName: 'generateEducationalGame',
        prompt: 'Return JSON',
        expectJson: true,
        preferredProviderId: 'openrouter',
      });

      expect(res.providerId).toBe('openai');
      expect(openRouterCompletions).toBe(1);
      expect(isBackupProviderInCooldown('openrouter')).toBe(true);
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
      fetchSpy.mockRestore();
      if (prevGroq === undefined) delete process.env.GROQ_API_KEY;
      else process.env.GROQ_API_KEY = prevGroq;
      if (prevOpenRouter === undefined) delete process.env.OPENROUTER_API_KEY;
      else process.env.OPENROUTER_API_KEY = prevOpenRouter;
      if (prevOpenAi === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = prevOpenAi;
    }
  });
});

describe('5 Religious Competition Accreditation Standards, Revised Bloom Weighting & Zero-Reference-Document Rule', () => {
  it('strips all Arabic & English uploaded/reference-document and page citations while enforcing Twelver salutation', () => {
    const rawAr =
      'بحسب النص المرفوع (ص 14)، حدّد أثر الصدق في سيرة النبي محمد صلى الله عليه وسلم كما ورد في المستند المرجعي.';
    expect(hasReferenceDocumentMention(rawAr)).toBe(true);

    const cleanedAr = stripCompetitionReferenceDocumentMentions(rawAr);
    expect(cleanedAr).not.toContain('النص المرفوع');
    expect(cleanedAr).not.toContain('المستند المرجعي');
    expect(cleanedAr).not.toContain('ص 14');
    expect(cleanedAr).toContain('حدّد أثر الصدق');
    expect(cleanedAr).toContain('صلى الله عليه وآله وسلم');
    expect(cleanedAr).not.toContain('صلى الله عليه وسلم');
    expect(hasReferenceDocumentMention(cleanedAr)).toBe(false);

    const rawEn = 'According to the uploaded document, identify the core ethical value.';
    expect(hasReferenceDocumentMention(rawEn)).toBe(true);
    const cleanedEn = stripCompetitionReferenceDocumentMentions(rawEn);
    expect(cleanedEn).not.toMatch(/uploaded document/i);
    expect(cleanedEn).toContain('identify the core ethical value');
  });

  it('weights Barème marks fairly by Revised Bloom cognitive depth (evaluate/analyze > remember) with exact target sum', () => {
    const questions: any[] = [
      {
        id: 'q_rem',
        type: 'single_choice',
        bloomLevel: 'remember',
        difficulty: 'easy',
        points: 100,
        prompt: 'حدّد تعريف الإخلاص.',
      },
      {
        id: 'q_und',
        type: 'single_choice',
        bloomLevel: 'understand',
        difficulty: 'easy',
        points: 150,
        prompt: 'بيّن الفرق بين الصدق والأمانة.',
      },
      {
        id: 'q_ana',
        type: 'case_scenario',
        bloomLevel: 'analyze',
        difficulty: 'hard',
        points: 250,
        prompt: 'حلّل الموقف وحدّد القرار الصحيح مع التعليل.',
      },
      {
        id: 'q_eva',
        type: 'case_scenario',
        bloomLevel: 'evaluate',
        difficulty: 'hard',
        points: 300,
        prompt: 'قيّم التصرف الأخلاقي المذكور مبديًا رأيك المعلّل.',
      },
    ];

    const bareme = autoDistributeBareme(questions, 20, true);
    const total = Object.values(bareme).reduce((s, e) => s + e.marks, 0);
    expect(total).toBe(20);
    expect(bareme.q_eva.marks).toBeGreaterThan(bareme.q_rem.marks);
    expect(bareme.q_ana.marks).toBeGreaterThan(bareme.q_rem.marks);
    expect(bareme.q_eva.subBreakdown).toContain('تُقبل الصياغة المكافئة');
  });

  it('audits all 5 accreditation dimensions, flags reference-document leaks, and passes cleanly after sanitization + PDF export', () => {
    const leakyCompetition: any = {
      id: 'comp_std_1',
      title: 'مسابقة الصدق والأمانة وفق المستند المرجعي',
      subtitle: 'تقييم تربوي شامل',
      format: 'quiz_arena',
      playMode: 'teams',
      defaultTimePerQuestion: 30,
      enableSpeedBonus: true,
      enableLifelines: true,
      enableSoundEffects: true,
      showInstantFeedback: true,
      passingPercentage: 70,
      teams: [
        { id: 't1', name: 'الفريق الأول', color: '#0B1F3A' },
        { id: 't2', name: 'الفريق الثاني', color: '#A58032' },
      ],
      questions: [
        {
          id: 's1',
          type: 'single_choice',
          category: 'المفاهيم والعقيدة',
          bloomLevel: 'remember',
          assessmentPurpose: 'formative',
          difficulty: 'easy',
          points: 100,
          timeLimitSeconds: 25,
          prompt: 'بحسب النص المرفوع، حدّد معنى الأمانة في الإسلام:',
          options: ['حفظ الحقوق وأداؤها', 'التهاون بالمسؤولية', 'الإهمال', 'التأجيل'],
          correctIndex: 0,
          pedagogicalFeedback: 'الأمانة قيمة أساسية تشمل حفظ الحقوق المادية والمعنوية.',
          pageRef: 'ص 12',
          origin: 'source',
        },
        {
          id: 's2',
          type: 'case_scenario',
          category: 'القيم والسلوك اليومي',
          bloomLevel: 'evaluate',
          assessmentPurpose: 'summative',
          difficulty: 'hard',
          points: 300,
          timeLimitSeconds: 50,
          scenarioContext: 'عثر طالب في ساحة المدرسة على محفظة نقود ولم يره أحد.',
          prompt: 'قيّم التصرف الأمثل في هذا الموقف وبيّن أثر الصدق والأمانة في الثقة المجتمعية:',
          options: ['تسليمها لإدارة المدرسة فورًا', 'أخذها لنفسه', 'تركها في مكانها', 'إخفاؤها'],
          correctIndex: 0,
          pedagogicalFeedback: 'تُقبل أي صياغة سليمة تبرز المبادرة إلى ردّ الأمانة وتعزيز الثقة.',
          origin: 'source',
        },
        {
          id: 's3',
          type: 'true_false_justify',
          category: 'النصوص الشرعية',
          bloomLevel: 'analyze',
          assessmentPurpose: 'formative',
          difficulty: 'medium',
          points: 250,
          timeLimitSeconds: 45,
          prompt: 'علّل: الصدق في القول والعمل يبني الثقة داخل الأسرة والمدرسة.',
          isTrue: true,
          justification: 'لأن الصدق يمنع التنازع ويشيع الطمأنينة بين الناس.',
          pedagogicalFeedback: 'التعليل يربط القيمة الدينية بأثرها الاجتماعي المباشر.',
          origin: 'source',
        },
      ],
    };

    const leakyAudit = evaluateCompetitionAccreditationMatrix(leakyCompetition);
    expect(leakyAudit.referenceDocumentLeakCount).toBeGreaterThan(0);
    expect(leakyAudit.isAccreditedReady).toBe(false);

    const cleaned = sanitizeCompetitionForStandards(leakyCompetition);
    const cleanAudit = evaluateCompetitionAccreditationMatrix(cleaned);
    expect(cleanAudit.referenceDocumentLeakCount).toBe(0);
    expect(cleanAudit.dimensions).toHaveLength(6);
    expect(cleanAudit.isAccreditedReady).toBe(true);
    expect(cleaned.questions[0].pageRef).toBeUndefined();

    // PDF print HTML also enforces sanitization and includes Unified Rubric + 5-Dimension Matrix
    const pdfOpts = buildDefaultOfficialPdfOptions(
      { id: 'p1', title: 'الصدق والأمانة', subject: 'التربية الدينية', grade: 'الصف السابع' } as any,
      leakyCompetition,
      'ar'
    );
    const html = buildOfficialCompetitionPrintHtml(leakyCompetition, 'ar', {
      ...pdfOpts,
      variant: 'both',
    });
    expect(html).not.toContain('النص المرفوع');
    expect(html).not.toContain('المستند المرجعي');
    expect(html).toContain('سلّم التصحيح الموحّد ومبدأ الإنصاف التربوي');
    expect(html).toContain('مصفوفة اعتماد المسابقة التربوية');
  });

  it('sanitizes outgoing apiClient competition requests, enforces canonical 6-level Bloom order, and strips reference mentions', () => {
    const prepared = prepareCompetitionGenerationPayload({
      title: 'درس الصدق في سيرة النبي صلى الله عليه وسلم وفق المستند المرجعي',
      subject: 'التربية الدينية الإسلامية',
      language: 'ar',
      format: 'quiz_arena',
      playMode: 'teams',
      questionCount: 8,
      selectedTypes: ['single_choice', 'case_scenario', 'true_false_justify'],
      bloomLevels: ['create', 'remember', 'analyze', 'understand', 'evaluate', 'apply'],
      assessmentFocus: 'balanced',
      defaultTimePerQuestion: 30,
      enableSpeedBonus: true,
      enableLifelines: true,
      teamNames: ['فريق النور', 'فريق المعرفة'],
      lessonSummary:
        'بحسب النص المرفوع (ص 14)، كان النبي محمد صلى الله عليه وسلم معروفًا بالصادق الأمين قبل البعثة.',
      objectives: ['استنادًا إلى الملف المرفق، أن يبيّن الطالب أثر الصدق في المجتمع.'],
      keyConcepts: ['الصدق: مطابقة القول للواقع كما ورد في المستند المرجعي.'],
      customInstruction: 'ركّز على أسئلة التحليل والتقويم من النص المرفوع.',
    });

    expect(prepared.bloomLevels).toEqual([...COMPETITION_BLOOM_ORDER]);
    expect(prepared.enforceShariaStandards).toBe(true);
    expect(prepared.hideReferenceDocuments).toBe(true);
    expect(prepared.title).toContain('صلى الله عليه وآله وسلم');
    expect(prepared.title).not.toContain('المستند المرجعي');
    expect(prepared.lessonSummary).toContain('صلى الله عليه وآله وسلم');
    expect(prepared.lessonSummary).not.toContain('النص المرفوع');
    expect(prepared.lessonSummary).not.toContain('ص 14');
    expect(prepared.objectives[0]).not.toContain('الملف المرفق');
    expect(prepared.keyConcepts[0]).not.toContain('المستند المرجعي');
    expect(prepared.customInstruction).not.toContain('النص المرفوع');
  });

  it('exposes all 6 Arabic Revised Bloom labels and respects requested bloomLevels in buildLocalCompetitionFromProject with zero pageRef', () => {
    expect(COMPETITION_BLOOM_ORDER.map((lvl) => COMPETITION_BLOOM_LABELS[lvl].ar)).toEqual([
      'التذكّر',
      'الفهم',
      'التطبيق',
      'التحليل',
      'التقويم',
      'الإبداع',
    ]);

    const mockProject: any = {
      id: 'proj_bloom_local',
      ownerId: 'u1',
      title: 'الأمانة والصدق',
      subject: 'التربية الدينية الإسلامية',
      grade: 'الصف الثامن',
      language: 'ar',
      questionBank: [
        {
          id: 'qb1',
          type: 'mcq',
          bloomLevel: 'remember',
          difficulty: 'easy',
          question: 'بحسب النص المرفوع (ص 9)، ما لقب النبي صلى الله عليه وسلم قبل البعثة؟',
          options: ['الصادق الأمين', 'الكريم', 'الشجاع', 'الحليم'],
          answer: 'الصادق الأمين',
          explanation: 'لقّبه أهل مكة بالصادق الأمين قبل البعثة.',
          pageRef: 'ص 9',
          origin: 'source',
        },
        {
          id: 'qb2',
          type: 'mcq',
          bloomLevel: 'remember',
          difficulty: 'easy',
          question: 'في المستند المرجعي، ما أثر الأمانة في المجتمع؟',
          options: ['تعزيز الثقة والتكافل', 'نشر الخلاف', 'ضعف العلاقات', 'التساهل'],
          answer: 'تعزيز الثقة والتكافل',
          explanation: 'الأمانة تقوّي الثقة بين أفراد المجتمع.',
          pageRef: 'ص 10',
          origin: 'source',
        },
        {
          id: 'qb3',
          type: 'mcq',
          bloomLevel: 'remember',
          difficulty: 'easy',
          question: 'اختر السلوك الدال على حفظ الأمانة في المدرسة:',
          options: ['ردّ الأشياء لأصحابها', 'إخفاء الأخطاء', 'إهمال الواجب', 'التأخير'],
          answer: 'ردّ الأشياء لأصحابها',
          explanation: 'ردّ الحقوق والأغراض لأصحابها تطبيق عملي للأمانة.',
          pageRef: 'ص 11',
          origin: 'source',
        },
      ],
    };

    const built = buildLocalCompetitionFromProject(mockProject, {
      format: 'quiz_arena',
      playMode: 'teams',
      selectedTypes: ['single_choice'],
      bloomLevels: ['understand', 'apply', 'analyze', 'evaluate', 'create'],
      assessmentFocus: 'balanced',
      defaultTimePerQuestion: 30,
      enableSpeedBonus: true,
      enableLifelines: true,
      teamNames: ['الفريق الأول', 'الفريق الثاني'],
      lang: 'ar',
      questionCount: 6,
    });

    expect(built.questions.length).toBeGreaterThan(0);
    for (const q of built.questions) {
      expect(q.bloomLevel).not.toBe('remember');
      expect(q.pageRef).toBeUndefined();
      expect(hasReferenceDocumentMention(q.prompt)).toBe(false);
    }
    expect(built.questions[0].prompt).toContain('صلى الله عليه وآله وسلم');
    expect(built.questions[0].prompt).not.toContain('صلى الله عليه وسلم');
  });

  it('audits modern competency standards: 20-30%/70-80% Bloom split, item independence, double-negation & vague-verb guards', () => {
    expect(COMPETITION_ACCREDITATION_STANDARDS).toHaveLength(6);
    expect(COMPETITION_ACCREDITATION_STANDARDS.some((s) => s.id === 'competency_situation')).toBe(
      true
    );
    expect(COMPETITION_STANDARDS_PROMPT_BLOCK).toContain('20–30%');
    expect(COMPETITION_STANDARDS_PROMPT_BLOCK).toContain('70–80%');
    expect(COMPETITION_STANDARDS_PROMPT_BLOCK).toContain('وضعية مشكلة');
    expect(COMPETITION_STANDARDS_PROMPT_BLOCK).toContain('النفي المزدوج');

    const flawedCompetition: any = {
      id: 'comp_flawed_comp',
      title: 'مسابقة تجريبية',
      subtitle: 'اختبار الكفايات',
      format: 'quiz_arena',
      playMode: 'teams',
      defaultTimePerQuestion: 30,
      enableSpeedBonus: true,
      enableLifelines: true,
      enableSoundEffects: true,
      showInstantFeedback: true,
      passingPercentage: 70,
      teams: [{ id: 't1', name: 'الفريق الأول', color: '#0B1F3A' }],
      questions: [
        {
          id: 'f1',
          type: 'single_choice',
          category: 'القيم',
          bloomLevel: 'remember',
          assessmentPurpose: 'formative',
          difficulty: 'easy',
          points: 100,
          timeLimitSeconds: 25,
          prompt: 'تكلّم عن الصدق بشكل عام.',
          options: ['أ', 'ب', 'ج', 'د'],
          correctIndex: 0,
          pedagogicalFeedback: 'ملاحظة',
          origin: 'source',
        },
        {
          id: 'f2',
          type: 'case_scenario',
          category: 'المواقف',
          bloomLevel: 'analyze',
          assessmentPurpose: 'summative',
          difficulty: 'hard',
          points: 250,
          timeLimitSeconds: 45,
          scenarioContext: 'موقف يومي في المدرسة.',
          prompt: 'بناءً على إجابتك في السؤال السابق، لماذا لا يمكن ألا يلتزم الطالب بالأمانة؟',
          options: ['أ', 'ب', 'ج', 'د'],
          correctIndex: 0,
          pedagogicalFeedback: 'ملاحظة',
          origin: 'source',
        },
      ],
    };

    const audit = evaluateCompetitionAccreditationMatrix(flawedCompetition);
    expect(audit.chainedQuestionLeakCount).toBe(1);
    expect(audit.doubleNegationCount).toBe(1);
    expect(audit.vagueVerbCount).toBe(1);
    expect(audit.lowerOrderPercentage).toBe(50);
    expect(audit.higherOrderPercentage).toBe(50);
    expect(audit.isAccreditedReady).toBe(false);
    expect(audit.dimensions.find((d) => d.id === 'competency_situation')?.status).toBe('warning');
    expect(audit.dimensions.find((d) => d.id === 'formulation')?.status).toBe('warning');
  });
});

describe('Real-Time Student Task Completion Progress Tracker', () => {
  const baseProject = {
    id: 'proj_live_progress_1',
    title: 'الصلاة عمود الدين',
    subject: 'التربية الدينية',
    electronicCompetition: {
      questions: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }],
    },
    educationalGame: {
      memoryPairs: [{ id: 'm1' }, { id: 'm2' }],
    },
  } as unknown as LessonProject;

  it('aggregates unique students, per-task completion rates, and overall progress across competition & game submissions', () => {
    const submissions = [
      {
        id: 's1',
        shareToken: 'tok_abc',
        projectId: 'proj_live_progress_1',
        studentName: 'زينب حسن',
        activityType: 'competition' as const,
        activityTitle: 'مسابقة الصلاة',
        score: 450,
        accuracyPct: 90,
        totalItems: 3,
        elapsedSeconds: 45,
        createdAt: { seconds: 1700000100 },
      },
      {
        id: 's2',
        shareToken: 'tok_abc',
        projectId: 'proj_live_progress_1',
        studentName: '  زينب   حسن ',
        activityType: 'game' as const,
        activityTitle: 'لعبة الذاكرة',
        score: 300,
        accuracyPct: 80,
        totalItems: 2,
        elapsedSeconds: 32,
        createdAt: { seconds: 1700000200 },
      },
      {
        id: 's3',
        shareToken: 'tok_abc',
        projectId: 'proj_live_progress_1',
        studentName: 'علي محمد',
        activityType: 'competition' as const,
        activityTitle: 'مسابقة الصلاة',
        score: 250,
        accuracyPct: 70,
        totalItems: 3,
        elapsedSeconds: 60,
        createdAt: { seconds: 1700000300 },
      },
    ];

    const summary = computeStudentTaskProgress(baseProject, submissions, 4, 'ar');

    expect(summary.targetClassSize).toBe(4);
    expect(summary.availableTasks).toHaveLength(2);
    expect(summary.uniqueStudentsCount).toBe(2);
    expect(summary.fullyCompletedStudentsCount).toBe(1);
    expect(summary.inProgressStudentsCount).toBe(1);
    expect(summary.participationPercent).toBe(50);
    // 3 completed task slots (Zainab: 2, Ali: 1) out of 4 * 2 = 8 slots => 38%
    expect(summary.overallCompletionPercent).toBe(38);
    expect(summary.avgAccuracyPct).toBe(80);
    // Most recent submitter appears first
    expect(summary.students[0].studentName).toBe('علي محمد');
    expect(summary.students[1].status).toBe('complete');
    expect(summary.students[1].completedCompetition).toBe(true);
    expect(summary.students[1].completedGame).toBe(true);
  });

  it('clamps target class size safely and handles empty submissions cleanly', () => {
    expect(clampClassSize(0)).toBe(25);
    expect(clampClassSize(999)).toBe(200);
    expect(clampClassSize('30')).toBe(30);

    const empty = computeStudentTaskProgress(baseProject, [], 20, 'en');
    expect(empty.uniqueStudentsCount).toBe(0);
    expect(empty.overallCompletionPercent).toBe(0);
    expect(empty.avgAccuracyPct).toBe(0);
  });
});

describe('Selective Lesson Deliverables & Categorized Executed Projects Hub', () => {
  it('supports all 10 exact workspace deliverables, 1-click single output focus from All, and direct tab routing', () => {
    expect(ALL_LESSON_OUTPUTS).toEqual([
      'plan',
      'assistant',
      'interactive',
      'presentation',
      'flashcards',
      'mindmap',
      'competition',
      'game',
      'reel',
      'questions',
    ]);
    expect(isAllOutputsSelected(ALL_LESSON_OUTPUTS)).toBe(true);

    const onlyDeck = toggleRequestedOutput(ALL_LESSON_OUTPUTS, 'presentation');
    expect(onlyDeck).toEqual(['presentation']);
    expect(resolveInitialTabForOutputs(onlyDeck)).toBe('presentation');

    expect(toggleRequestedOutput(onlyDeck, 'presentation')).toEqual(['presentation']);

    const deckAndReel = toggleRequestedOutput(onlyDeck, 'reel');
    expect(deckAndReel).toEqual(['presentation', 'reel']);
    expect(resolveInitialTabForOutputs(deckAndReel)).toBe('hub');

    expect(toggleRequestedOutput(deckAndReel, 'all')).toEqual(ALL_LESSON_OUTPUTS);
    expect(resolveInitialTabForOutputs(['plan'])).toBe('plan');
    expect(resolveInitialTabForOutputs(['assistant'])).toBe('assistant');
    expect(resolveInitialTabForOutputs(['interactive'])).toBe('interactive');
    expect(resolveInitialTabForOutputs(['presentation'])).toBe('presentation');
    expect(resolveInitialTabForOutputs(['flashcards'])).toBe('flashcards');
    expect(resolveInitialTabForOutputs(['mindmap'])).toBe('mindmap');
    expect(resolveInitialTabForOutputs(['competition'])).toBe('competition');
    expect(resolveInitialTabForOutputs(['game'])).toBe('game');
    expect(resolveInitialTabForOutputs(['reel'])).toBe('reel');
    expect(resolveInitialTabForOutputs(['questions'])).toBe('questions');
  });

  it('categorizes partial and full executed projects cleanly across headings and skips archived projects', () => {
    const planOnlyProject = {
      id: 'proj_plan_only',
      ownerId: 'u1',
      title: 'درس التوحيد',
      subject: 'التربية الدينية',
      stage: 'المرحلة المتوسطة',
      grade: 'الصف السابع',
      semester: 'الفصل الأول',
      durationMinutes: 40,
      studentLevel: 'متوسط',
      language: 'ar' as const,
      lessonType: 'عقيدة',
      requestedSlides: 12,
      interactivityLevel: 'متوسط',
      teachingStyle: 'التعلم النشط',
      status: 'ready' as const,
      isShared: false,
      revisionCount: 1,
      createdAt: '2026-10-01T10:00:00Z',
      updatedAt: '2026-10-01T10:00:00Z',
      isLightweightIndex: true,
      indexSummary: {
        hasLessonPlan: true,
        planRowsCount: 5,
        hasInteractive: false,
        stagesCount: 0,
        slidesCount: 0,
        questionsCount: 0,
        hasCompetition: false,
        competitionCount: 0,
        hasGame: false,
        hasReel: false,
        reelScenesCount: 0,
        conceptsCount: 0,
        quotesCount: 0,
      },
    };

    const gameAndDeckProject = {
      ...planOnlyProject,
      id: 'proj_deck_game',
      title: 'درس الصدق والأمانة',
      indexSummary: {
        hasLessonPlan: false,
        planRowsCount: 0,
        hasInteractive: false,
        stagesCount: 0,
        slidesCount: 14,
        questionsCount: 8,
        hasCompetition: true,
        competitionCount: 6,
        hasGame: true,
        hasReel: false,
        reelScenesCount: 0,
        conceptsCount: 4,
        quotesCount: 2,
      },
    };

    const archivedProject = {
      ...planOnlyProject,
      id: 'proj_archived',
      status: 'archived' as const,
    };

    const groups = categorizeExecutedProjects(
      [planOnlyProject, gameAndDeckProject, archivedProject] as unknown as Parameters<
        typeof categorizeExecutedProjects
      >[0],
      'ar'
    );

    const byId = new Map(groups.map((g) => [g.id, g]));
    expect(byId.get('plan')?.items.map((i) => i.project.id)).toEqual(['proj_plan_only']);
    expect(byId.get('presentation')?.items.map((i) => i.project.id)).toEqual(['proj_deck_game']);
    expect(byId.get('competition')?.items.map((i) => i.project.id)).toEqual(['proj_deck_game']);
    expect(byId.get('questions')?.items.map((i) => i.project.id)).toEqual(['proj_deck_game']);
    expect(byId.get('game')?.items.map((i) => i.project.id)).toEqual(['proj_deck_game']);
    expect(byId.get('reel')?.items).toHaveLength(0);
  });
});

describe('Instant Open in Workspace Navigation & Active State Guard', () => {
  it('resolves the richest in-memory project immediately without waiting on cloud hydration', () => {
    const lightStub = {
      id: 'proj_1',
      title: 'درس الوضوء',
      isLightweightIndex: true,
    } as unknown as Parameters<typeof resolveInstantWorkspaceProject>[0];

    const fullInMemory = {
      id: 'proj_1',
      title: 'درس الوضوء',
      isLightweightIndex: false,
      lessonPlan: { objectives: [] },
    } as unknown as Parameters<typeof resolveInstantWorkspaceProject>[0];

    const fromMemory = resolveInstantWorkspaceProject(lightStub, [fullInMemory]);
    expect(fromMemory.instantProject).toBe(fullInMemory);
    expect(fromMemory.needsBackgroundHydration).toBe(false);

    const previewFallback = {
      id: 'proj_1',
      title: 'درس الوضوء (معاينة)',
      isLightweightIndex: false,
    } as unknown as Parameters<typeof resolveInstantWorkspaceProject>[0];

    const fromFallback = resolveInstantWorkspaceProject(lightStub, [], previewFallback);
    expect(fromFallback.instantProject).toBe(previewFallback);
    expect(fromFallback.needsBackgroundHydration).toBe(true);

    const fromStubOnly = resolveInstantWorkspaceProject(lightStub, []);
    expect(fromStubOnly.instantProject).toBe(lightStub);
    expect(fromStubOnly.needsBackgroundHydration).toBe(true);
  });

  it('cancels stale async hydrations when switching lessons rapidly or leaving workspace', () => {
    const guard = createWorkspaceOpenGuard();
    const tokenA = guard.begin('lesson_A');
    expect(guard.isCurrent(tokenA, 'lesson_A')).toBe(true);

    const tokenB = guard.begin('lesson_B');
    expect(guard.isCurrent(tokenA, 'lesson_A')).toBe(false);
    expect(guard.isCurrent(tokenB, 'lesson_B')).toBe(true);
    expect(guard.isCurrent(tokenB, 'lesson_A')).toBe(false);

    guard.cancel();
    expect(guard.isCurrent(tokenB, 'lesson_B')).toBe(false);
  });
});

describe('Advanced Comprehensive Presentation Rules', () => {
  it('preserves full explanatory lesson sentences and advanced infographic layouts without truncating at 10 words', () => {
    const richBullet =
      'التوحيد الأفعالي يعني أن الله سبحانه وتعالى هو المؤثّر الحقيقي والفاعل المستقل في هذا الكون دون شريك له.';
    const normalized = normalizeBullets6x6([richBullet]);
    expect(normalized).toEqual([richBullet]);

    const enforced = enforcePresentationPedagogicalRules(
      [
        {
          id: 's1',
          slideNumber: 1,
          layout: 'cover',
          slideRole: 'cover',
          title: 'مراتب التوحيد',
          bullets: [],
          speakerNotes: 'مقدمة الدرس.',
          origin: 'source',
        },
        {
          id: 's2',
          slideNumber: 2,
          layout: 'evidence_pillars',
          slideRole: 'content',
          title: 'أركان وأدلة التوحيد الأفعالي',
          bullets: [richBullet, 'الأدلة القرآنية تؤكد أن جميع الأسباب الطبيعية تعمل بإذن الله ومشيئته وتدبيره الحكيم.'],
          speakerNotes: 'اشرح الأدلة القرآنية مع ربطها بأمثلة واقعية من حياة الطلبة.',
          origin: 'source',
        },
        {
          id: 's3',
          slideNumber: 3,
          layout: 'comparison_vs',
          slideRole: 'content',
          title: 'مقارنة بين التوحيد الذاتي والتوحيد الصفاتي',
          bullets: ['التوحيد الذاتي يثبت أن ذات الله واحدة لا شريك لها ولا تركيب فيها مطلقًا.'],
          speakerNotes: 'قارن بين المرتبتين باستخدام جدول واضح على السبورة.',
          origin: 'source',
        },
      ],
      { title: 'مراتب التوحيد', subject: 'التربية الدينية', grade: 'الصف العاشر', language: 'ar' }
    );

    const pillarsSlide = enforced.slides.find((s) => s.id === 's2');
    const compareSlide = enforced.slides.find((s) => s.id === 's3');
    expect(pillarsSlide?.layout).toBe('evidence_pillars');
    expect(pillarsSlide?.slideRole).toBe('content');
    expect(pillarsSlide?.bullets[0]).toBe(richBullet);
    expect(compareSlide?.layout).toBe('comparison_vs');
    expect(enforced.compliance.rule6x6Passed).toBe(true);
    // Ensure content slides do NOT trigger spurious dummy answer slides
    const s2Idx = enforced.slides.findIndex((s) => s.id === 's2');
    expect(enforced.slides[s2Idx + 1]?.id).toBe('s3');
  });
});

describe('DurableJobStore: Disk Persistence, TTL Expiry & Path Traversal Guard', () => {
  it('persists jobs across restarts, prunes expired entries, and rejects unsafe traversal keys', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-teacher-test-jobs-'));
    try {
      interface SampleJob {
        status: string;
        progress: number;
        updatedAt: number;
      }

      const store1 = new DurableJobStore<SampleJob>({
        namespace: 'unit_test_ns',
        ttlMs: 60_000,
        maxEntries: 5,
        rootDir: tmpRoot,
      });

      const now = Date.now();
      store1.set('job_valid_001', { status: 'running', progress: 45, updatedAt: now });
      store1.set('job_expired_002', { status: 'done', progress: 100, updatedAt: now - 120_000 });
      // Unsafe key should not write outside confined baseDir
      store1.set('../escape_attempt', { status: 'bad', progress: 0, updatedAt: now });

      // Simulate process restart by instantiating a fresh DurableJobStore on the same directory
      const store2 = new DurableJobStore<SampleJob>({
        namespace: 'unit_test_ns',
        ttlMs: 60_000,
        maxEntries: 5,
        rootDir: tmpRoot,
      });

      expect(store2.get('job_valid_001')).toMatchObject({ status: 'running', progress: 45 });
      expect(store2.get('job_expired_002')).toBeUndefined();
      expect(fs.existsSync(path.join(tmpRoot, 'escape_attempt.json'))).toBe(false);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});

describe('Unified Export Kit & SCORM 1.2 / LMS Exporter', () => {
  it('sanitizes filenames, escapes untrusted HTML, enforces Twelver salutation, and supports dyslexia-friendly print HTML', () => {
    expect(sanitizeUnifiedExportFilename('درس: الصدق / <اختبار>?*')).toBe('درس-الصدق-اختبار');
    expect(escapeExportHtml('<img src=x onerror="alert(1)">')).toBe(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'
    );
    expect(normalizeExportText('قال النبي محمد صلى الله عليه وسلم')).toBe(
      'قال النبي محمد صلى الله عليه وآله وسلم'
    );

    const html = buildUnifiedPrintableHtml({
      title: 'ورقة <متمايزة>',
      lang: 'ar',
      bodyHtml: '<p>محتوى تعليمي</p>',
      dyslexiaFriendly: true,
    });
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('&lt;متمايزة&gt;');
    expect(html).toContain('line-height: 2.05');
  });

  it('builds a valid SCORM 1.2 manifest, zip package, and Google Classroom / Teams assignment bundle', async () => {
    const manifest = buildScorm12ManifestXml({
      identifier: 'lesson-42',
      title: 'درس <الصدق>',
      description: 'شرح قيمة الصدق',
    });
    expect(manifest).toContain('<schemaversion>1.2</schemaversion>');
    expect(manifest).toContain('href="index.html"');
    expect(manifest).toContain('&lt;الصدق&gt;');

    const sampleProject = {
      id: 'proj_scorm_1',
      title: 'قيمة الصدق في سيرة النبي صلى الله عليه وسلم',
      subject: 'التربية الإسلامية',
      grade: 'الصف السابع',
      language: 'ar',
      lessonPlan: {
        objectives: [{ id: 'o1', text: 'أن يوضّح الطالب أثر الصدق في المجتمع' }],
        homework: { optional: false, task: 'كتابة فقرة عن موقف صادق', estimatedMinutes: 10 },
      },
      presentation: {
        slides: [
          { id: 's1', slideNumber: 1, layout: 'cover', title: 'قيمة الصدق', bullets: ['الصدق طمأنينة'] },
        ],
      },
      questionBank: [
        {
          id: 'q1',
          question: 'ما ثمرة الصدق في المجتمع؟',
          options: ['انتشار الثقة', 'ضعف الروابط'],
          answer: 'انتشار الثقة',
        },
      ],
    } as unknown as LessonProject;

    const pkg = await buildScorm12ZipPackage({
      project: sampleProject,
      teacherName: 'أ. علي',
      schoolName: 'ثانوية المصطفى',
    });
    expect(pkg.filename).toContain('SCORM-1.2.zip');
    expect(pkg.quizCount).toBe(1);

    const zip = await JSZip.loadAsync(await pkg.blob.arrayBuffer());
    expect(zip.file('imsmanifest.xml')).toBeTruthy();
    expect(zip.file('scorm_api.js')).toBeTruthy();
    const indexHtml = await zip.file('index.html')!.async('string');
    expect(indexHtml).toContain('صلى الله عليه وآله وسلم');
    expect(indexHtml).toContain('scorm_api.js');

    const lms = buildLmsAssignmentBundle({
      project: sampleProject,
      shareUrl: 'https://example.edu/lesson/1',
      teacherName: 'أ. علي',
    });
    expect(lms.googleClassroomShareUrl).toContain('classroom.google.com/share');
    expect(lms.teamsShareUrl).toContain('teams.microsoft.com/share');
    expect(lms.assignmentCopyText).toContain('كتابة فقرة عن موقف صادق');
    expect(lms.assignmentCopyText).toContain('صلى الله عليه وآله وسلم');
  });
});








