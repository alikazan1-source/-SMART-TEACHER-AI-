import JSZip from 'jszip';
import type { LessonProject } from '../types/lesson';
import {
  buildUnifiedExportBranding,
  escapeExportHtml,
  normalizeExportText,
  sanitizeExportFilename,
  triggerBlobDownload,
} from './exporters/unifiedExportKit';

export interface ScormPackageBuildResult {
  blob: Blob;
  filename: string;
  manifestXml: string;
  quizCount: number;
}

/**
 * Generates valid SCORM 1.2 imsmanifest.xml so Moodle, Canvas, Blackboard,
 * Schoology, and TalentLMS can import and track lesson completion & quiz scores.
 */
export function buildScorm12ManifestXml(params: {
  identifier: string;
  title: string;
  description: string;
}): string {
  const safeId = params.identifier.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'SMART_LESSON_1';
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="MANIFEST_${safeId}" version="1.2"
  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"
  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd">
  <metadata>
    <schema>ADL SCORM</schema>
    <schemaversion>1.2</schemaversion>
  </metadata>
  <organizations default="ORG_${safeId}">
    <organization identifier="ORG_${safeId}">
      <title>${escapeExportHtml(params.title)}</title>
      <item identifier="ITEM_${safeId}" identifierref="RES_${safeId}" isvisible="true">
        <title>${escapeExportHtml(params.title)}</title>
        <adlcp:masteryscore>70</adlcp:masteryscore>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="RES_${safeId}" type="webcontent" adlcp:scormtype="sco" href="index.html">
      <file href="index.html" />
      <file href="scorm_api.js" />
    </resource>
  </resources>
</manifest>`;
}

const SCORM_API_JS = `/* Lightweight SCORM 1.2 LMS Runtime Wrapper */
(function (global) {
  function findApi(win) {
    var attempts = 0;
    while (win && !win.API && win.parent && win.parent !== win && attempts < 10) {
      attempts++;
      win = win.parent;
    }
    return win && win.API ? win.API : null;
  }

  var api = findApi(window) || (window.opener ? findApi(window.opener) : null);
  var initialized = false;

  global.SmartScorm = {
    init: function () {
      if (api && !initialized) {
        api.LMSInitialize('');
        api.LMSSetValue('cmi.core.lesson_status', 'incomplete');
        api.LMSCommit('');
        initialized = true;
      }
    },
    reportScore: function (raw, max) {
      if (!api) return;
      if (!initialized) this.init();
      var pct = max > 0 ? Math.round((raw / max) * 100) : 100;
      api.LMSSetValue('cmi.core.score.min', '0');
      api.LMSSetValue('cmi.core.score.max', '100');
      api.LMSSetValue('cmi.core.score.raw', String(pct));
      api.LMSSetValue('cmi.core.lesson_status', pct >= 70 ? 'passed' : 'completed');
      api.LMSCommit('');
    },
    finish: function () {
      if (api && initialized) {
        api.LMSFinish('');
        initialized = false;
      }
    }
  };

  window.addEventListener('load', function () { global.SmartScorm.init(); });
  window.addEventListener('beforeunload', function () { global.SmartScorm.finish(); });
})(window);
`;

function buildScormLessonHtml(project: LessonProject, teacherName: string, schoolName?: string): {
  html: string;
  quizCount: number;
} {
  const branding = buildUnifiedExportBranding({ project, teacherName, schoolName });
  const isAr = branding.language === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';

  const objectives = (project.lessonPlan?.objectives || []).map((o) => normalizeExportText(o.text)).filter(Boolean);
  const slides = (project.presentation?.slides || []).slice(0, 14);
  const mcqItems = (project.questionBank || [])
    .filter((q) => Array.isArray(q.options) && q.options.length >= 2)
    .slice(0, 10)
    .map((q, idx) => ({
      id: idx,
      prompt: normalizeExportText(q.question),
      options: (q.options || []).map((opt) => normalizeExportText(opt)),
      answer: normalizeExportText(q.answer),
    }));

  const slidesHtml = slides
    .map(
      (s, i) => `
      <section class="card">
        <div class="kicker">${isAr ? `المحور ${i + 1}` : `Section ${i + 1}`}</div>
        <h2>${escapeExportHtml(normalizeExportText(s.title))}</h2>
        ${
          Array.isArray(s.bullets) && s.bullets.length
            ? `<ul>${s.bullets.map((b) => `<li>${escapeExportHtml(normalizeExportText(b))}</li>`).join('')}</ul>`
            : ''
        }
      </section>`
    )
    .join('');

  const safeQuizJson = JSON.stringify(mcqItems).replace(/</g, '\\u003c');

  const html = `<!DOCTYPE html>
<html lang="${branding.language}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeExportHtml(branding.lessonTitle)}</title>
  <script src="scorm_api.js"></script>
  <style>
    body { font-family: Tahoma, 'Segoe UI', Arial, sans-serif; margin: 0; background: #F8FAFC; color: #0B1F3A; line-height: 1.7; }
    .wrap { max-width: 860px; margin: 0 auto; padding: 24px 16px 64px; }
    .hero { background: #0B1F3A; color: #FFFFFF; border-radius: 14px; padding: 24px; margin-bottom: 20px; }
    .hero h1 { margin: 0 0 8px; font-size: 24px; }
    .hero p { margin: 0; font-size: 13px; color: #CBD5E1; }
    .card { background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 18px 20px; margin-bottom: 14px; }
    .kicker { font-size: 12px; font-weight: 700; color: #9A7B2C; margin-bottom: 4px; }
    h2 { margin: 0 0 10px; font-size: 18px; }
    .q-box { border-top: 1px solid #E2E8F0; padding-top: 14px; margin-top: 14px; }
    .opt { display: block; padding: 8px 12px; margin: 6px 0; border: 1px solid #CBD5E1; border-radius: 8px; cursor: pointer; }
    .btn { background: #0B1F3A; color: #FFFFFF; border: none; border-radius: 10px; padding: 11px 22px; font-weight: 700; cursor: pointer; font-size: 14px; }
    .result { margin-top: 14px; padding: 12px 16px; border-radius: 10px; background: #ECFDF5; color: #065F46; font-weight: 700; display: none; }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="hero">
      <h1>${escapeExportHtml(branding.lessonTitle)}</h1>
      <p>${escapeExportHtml([branding.subject, branding.grade, branding.teacherName, branding.schoolName].filter(Boolean).join(' · '))}</p>
    </header>
    ${
      objectives.length
        ? `<section class="card"><div class="kicker">${isAr ? 'أهداف الدرس' : 'Learning Objectives'}</div><ul>${objectives
            .map((o) => `<li>${escapeExportHtml(o)}</li>`)
            .join('')}</ul></section>`
        : ''
    }
    ${slidesHtml}
    ${
      mcqItems.length
        ? `<section class="card" id="quiz-root">
            <div class="kicker">${isAr ? 'التقويم التفاعلي (SCORM)' : 'Interactive SCORM Quiz'}</div>
            <h2>${isAr ? 'اختبر فهمك وسجّل نتيجتك في المنصة' : 'Check Your Understanding'}</h2>
            <div id="quiz-items"></div>
            <button type="button" class="btn" id="submit-quiz">${isAr ? 'اعتماد الإجابات وإرسال الدرجة' : 'Submit Answers'}</button>
            <div id="quiz-result" class="result"></div>
          </section>`
        : `<section class="card">
            <button type="button" class="btn" onclick="window.SmartScorm && window.SmartScorm.reportScore(100,100); alert('${isAr ? 'تم تسجيل إتمام الدرس في المنصة.' : 'Lesson marked complete.'}');">
              ${isAr ? 'تأكيد إتمام الدرس في المنصة' : 'Mark Lesson Complete'}
            </button>
          </section>`
    }
  </div>
  <script>
    (function () {
      var items = ${safeQuizJson};
      var root = document.getElementById('quiz-items');
      if (!root || !items.length) return;
      items.forEach(function (q, idx) {
        var box = document.createElement('div');
        box.className = 'q-box';
        var title = document.createElement('p');
        title.style.fontWeight = '700';
        title.textContent = (idx + 1) + '. ' + q.prompt;
        box.appendChild(title);
        q.options.forEach(function (opt) {
          var label = document.createElement('label');
          label.className = 'opt';
          var input = document.createElement('input');
          input.type = 'radio';
          input.name = 'q_' + idx;
          input.value = opt;
          label.appendChild(input);
          label.appendChild(document.createTextNode(' ' + opt));
          box.appendChild(label);
        });
        root.appendChild(box);
      });
      var btn = document.getElementById('submit-quiz');
      if (btn) {
        btn.addEventListener('click', function () {
          var correct = 0;
          items.forEach(function (q, idx) {
            var checked = document.querySelector('input[name="q_' + idx + '"]:checked');
            if (checked && checked.value.trim() === q.answer.trim()) correct++;
          });
          var pct = Math.round((correct / items.length) * 100);
          var out = document.getElementById('quiz-result');
          if (out) {
            out.style.display = 'block';
            out.textContent = '${isAr ? 'نتيجتك: ' : 'Your Score: '}' + correct + ' / ' + items.length + ' (' + pct + '%)';
          }
          if (window.SmartScorm) {
            window.SmartScorm.reportScore(correct, items.length);
          }
        });
      }
    })();
  </script>
</body>
</html>`;

  return { html, quizCount: mcqItems.length };
}

export async function buildScorm12ZipPackage(params: {
  project: LessonProject;
  teacherName: string;
  schoolName?: string;
}): Promise<ScormPackageBuildResult> {
  const zip = new JSZip();
  const title = normalizeExportText(params.project.title);
  const manifestXml = buildScorm12ManifestXml({
    identifier: params.project.id || 'lesson',
    title,
    description: params.project.analysis?.summary || title,
  });
  const { html, quizCount } = buildScormLessonHtml(
    params.project,
    params.teacherName,
    params.schoolName
  );

  zip.file('imsmanifest.xml', manifestXml);
  zip.file('scorm_api.js', SCORM_API_JS);
  zip.file('index.html', html);

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const filename = `${sanitizeExportFilename(title)}-SCORM-1.2.zip`;
  return { blob, filename, manifestXml, quizCount };
}

export async function downloadScorm12Package(params: {
  project: LessonProject;
  teacherName: string;
  schoolName?: string;
}): Promise<ScormPackageBuildResult> {
  const result = await buildScorm12ZipPackage(params);
  triggerBlobDownload(result.blob, result.filename);
  return result;
}

/**
 * Generates ready-to-publish assignment text & share URLs for Google Classroom and Microsoft Teams.
 */
export function buildLmsAssignmentBundle(params: {
  project: LessonProject;
  shareUrl?: string;
  teacherName?: string;
}): {
  googleClassroomShareUrl: string;
  teamsShareUrl: string;
  assignmentCopyText: string;
} {
  const isAr = params.project.language !== 'en';
  const title = normalizeExportText(params.project.title);
  const objectives = (params.project.lessonPlan?.objectives || [])
    .slice(0, 4)
    .map((o, idx) => `${idx + 1}. ${normalizeExportText(o.text)}`)
    .join('\n');
  const rawHw = params.project.lessonPlan?.homework;
  const hwText =
    typeof rawHw === 'string'
      ? rawHw
      : rawHw && typeof rawHw === 'object' && 'task' in rawHw
        ? String((rawHw as { task?: string }).task || '')
        : '';
  const hw = normalizeExportText(hwText);
  const targetUrl = params.shareUrl || (typeof window !== 'undefined' ? window.location.origin : '');

  const assignmentCopyText = isAr
    ? `مهمة درس: ${title}\nالمادة: ${params.project.subject}${params.project.grade ? ` — ${params.project.grade}` : ''}\n\nالأهداف التعليمية:\n${objectives || 'راجع محاور الدرس التفاعلي.'}\n${hw ? `\nالمطلوب / الواجب:\n${hw}\n` : ''}${params.shareUrl ? `\nرابط الدرس والاختبار التفاعلي:\n${params.shareUrl}\n` : ''}\nإعداد: ${params.teacherName || 'المعلّم'}`
    : `Lesson Assignment: ${title}\nSubject: ${params.project.subject}${params.project.grade ? ` — ${params.project.grade}` : ''}\n\nLearning Objectives:\n${objectives || 'Review the interactive lesson.'}\n${hw ? `\nTask / Homework:\n${hw}\n` : ''}${params.shareUrl ? `\nInteractive Lesson Link:\n${params.shareUrl}\n` : ''}`;

  const googleClassroomShareUrl = `https://classroom.google.com/share?url=${encodeURIComponent(
    targetUrl
  )}&title=${encodeURIComponent(title)}&body=${encodeURIComponent(assignmentCopyText.slice(0, 600))}`;

  const teamsShareUrl = `https://teams.microsoft.com/share?href=${encodeURIComponent(
    targetUrl
  )}&msgText=${encodeURIComponent(assignmentCopyText.slice(0, 600))}`;

  return {
    googleClassroomShareUrl,
    teamsShareUrl,
    assignmentCopyText,
  };
}
