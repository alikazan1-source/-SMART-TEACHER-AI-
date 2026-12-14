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
import { detectRevisionConflict } from '../src/services/syncOutboxService';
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



