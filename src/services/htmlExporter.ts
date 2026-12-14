import type { LessonProject } from '../types/lesson';
import { EMBED_PROVIDER_META, isSafeHttpsEmbedUrl } from './embedService';

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function sanitizeHexColor(hex: string | undefined, fallback: string): string {
  const val = (hex || '').trim();
  return /^#[0-9A-Fa-f]{6}$/.test(val) ? val : fallback;
}

function sanitizeFontFamily(font: string | undefined): string {
  const allowed = new Set(['Cairo', 'Tajawal', 'Plus Jakarta Sans', 'Arial']);
  return font && allowed.has(font) ? font : 'Tajawal';
}

/**
 * Generates a complete, standalone, self-contained HTML file of the Interactive Lesson
 * using the teacher's approved lesson content and visual design tokens.
 * Works 100% offline in any modern browser or classroom smartboard.
 */
export function buildStandaloneInteractiveHtml(project: LessonProject): string {
  const isRtl = project.language !== 'en';
  const lesson = project.interactiveLesson;
  const design = project.designConfig;
  const primary = sanitizeHexColor(design?.primaryColor, '#0B1F3A');
  const accent = sanitizeHexColor(design?.accentColor, '#C6A253');
  const bg = sanitizeHexColor(design?.backgroundColor, '#F7F9FC');
  const ink = sanitizeHexColor(design?.textColor, '#0B1F3A');
  const fontFamily = sanitizeFontFamily(design?.fontFamily);

  const safeEmbeddedResources = (lesson?.embeddedResources || [])
    .filter((item) => isSafeHttpsEmbedUrl(item.embedUrl))
    .map((item) => {
      const meta = EMBED_PROVIDER_META[item.provider] || EMBED_PROVIDER_META.custom;
      return {
        id: item.id,
        title: item.title,
        description: item.description || '',
        embedUrl: item.embedUrl,
        providerLabel: isRtl ? meta.labelAr : meta.labelEn,
        aspectRatio: item.aspectRatio || meta.defaultAspect,
        placement: item.placement || 'dedicated',
        targetStageId: item.targetStageId || '',
      };
    });

  const safeLessonPayload = lesson
    ? { ...lesson, embeddedResources: safeEmbeddedResources }
    : {
        openingScreen: {
          headline: project.title,
          subtitle: [project.subject, project.grade].filter(Boolean).join(' · '),
          hookQuestion: project.lessonPlan?.warmUp?.hook || '',
          estimatedMinutes: project.durationMinutes,
        },
        stages: (project.lessonPlan?.contentStages || []).map((st) => ({
          id: st.id,
          title: st.title,
          body: st.summary,
          keyTakeaway: st.keyPoints?.[0] || st.summary,
          visualDiagramType: 'process_flow',
          visualItems: st.keyPoints || [],
          pageRef: st.pageRef,
          origin: st.origin,
        })),
        flashcards: [],
        revealCards: [],
        conceptMap: { centerNode: project.title, branches: [] },
        mcqQuestions: [],
        trueFalseQuestions: [],
        fillBlankQuestions: [],
        orderingActivity: { id: 'ord', prompt: '', correctOrder: [], origin: 'source' },
        dragMatchActivity: { id: 'dm', prompt: '', pairs: [], origin: 'source' },
        competitionChallenge: { title: '', teamAName: 'A', teamBName: 'B', rounds: [] },
        embeddedResources: [],
        passingScore: 70,
      };

  const safeDataJson = JSON.stringify({
    title: project.title,
    subject: project.subject,
    grade: project.grade,
    stage: project.stage,
    durationMinutes: project.durationMinutes,
    language: project.language,
    objectives: project.lessonPlan?.objectives || [],
    warmUpHook: project.lessonPlan?.warmUp?.hook || lesson?.openingScreen?.hookQuestion || '',
    lesson: safeLessonPayload,
  })
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

  return `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(project.title)} — SMART TEACHER AI</title>
  <style>
    :root {
      --primary: ${primary};
      --accent: ${accent};
      --bg: ${bg};
      --surface: #ffffff;
      --ink: ${ink};
      --muted: #52647C;
      --border: #E2E8F0;
      --ok: #15803D;
      --bad: #B91C1C;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: '${fontFamily}', 'Tajawal', 'Cairo', 'Segoe UI', system-ui, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.65;
    }
    header {
      background: var(--primary);
      color: #fff;
      padding: 16px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 14px;
      position: sticky;
      top: 0;
      z-index: 20;
    }
    .brand { font-weight: 800; font-size: 16px; }
    .meta { font-size: 13px; color: #D4E0EE; }
    .progress-bar { height: 5px; background: rgba(255,255,255,0.2); width: 100%; }
    .progress-fill { height: 100%; background: var(--accent); transition: width 0.25s ease; }
    .step-strip {
      background: #fff;
      border-bottom: 1px solid var(--border);
      padding: 8px 18px;
      display: flex;
      gap: 6px;
      overflow-x: auto;
    }
    .step-tab {
      border: 1px solid transparent;
      background: transparent;
      color: var(--muted);
      padding: 6px 12px;
      border-radius: 6px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 700;
      white-space: nowrap;
      cursor: pointer;
    }
    .step-tab.active { background: var(--primary); color: #fff; }
    main { max-width: 980px; margin: 24px auto; padding: 0 20px 88px; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 26px;
      margin-bottom: 20px;
    }
    h1, h2, h3 { margin-top: 0; color: var(--primary); }
    .gold-label { color: var(--accent); font-weight: 700; font-size: 13px; margin-bottom: 6px; display: block; }
    .btn {
      border: none;
      border-radius: 8px;
      padding: 10px 18px;
      font-weight: 700;
      cursor: pointer;
      font-family: inherit;
      font-size: 13.5px;
      transition: opacity 0.15s, background 0.15s;
    }
    .btn:hover:not(:disabled) { opacity: 0.92; }
    .btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .btn-primary { background: var(--primary); color: #fff; }
    .btn-gold { background: var(--accent); color: #0B1F3A; }
    .btn-outline { background: #fff; border: 1px solid var(--border); color: var(--ink); }
    .btn-selected { background: var(--primary); border: 1px solid var(--primary); color: #fff; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; }
    .flashcard {
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 20px;
      cursor: pointer;
      min-height: 120px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      background: #FAFBFD;
      transition: background 0.2s;
    }
    .flashcard.flipped { background: var(--primary); color: #fff; }
    .option-btn {
      display: block;
      width: 100%;
      text-align: start;
      padding: 12px 16px;
      margin-bottom: 10px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: #fff;
      cursor: pointer;
      font-family: inherit;
      font-size: 14.5px;
      color: var(--ink);
    }
    .option-btn.correct { border-color: var(--ok); background: #DCFCE7; color: #14532D; font-weight: 700; }
    .option-btn.wrong { border-color: var(--bad); background: #FEE2E2; color: #7F1D1D; }
    .nav-bar {
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      background: #fff;
      border-top: 1px solid var(--border);
      padding: 12px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      z-index: 20;
    }
    .score-box { font-weight: 700; color: var(--primary); font-size: 13px; }
    .concept-center {
      background: var(--primary);
      color: #fff;
      text-align: center;
      padding: 14px;
      border-radius: 10px;
      font-weight: 700;
      margin-bottom: 16px;
    }
    .branch-box { border: 1px solid var(--border); border-radius: 10px; padding: 14px; background: #FAFBFD; }
    .order-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 12px 14px;
      border: 1px solid var(--border);
      border-radius: 8px;
      margin-bottom: 8px;
      background: #fff;
    }
    .team-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 18px; }
    .team-card {
      border: 2px solid var(--border);
      border-radius: 10px;
      padding: 16px;
      text-align: center;
      cursor: pointer;
      background: #FAFBFD;
    }
    .team-card.active { border-color: var(--accent); background: #F8F3E6; }
    .team-score { font-size: 28px; font-weight: 800; color: var(--primary); }
    input[type="text"] {
      width: 100%;
      padding: 10px 14px;
      border: 1px solid var(--border);
      border-radius: 8px;
      font-family: inherit;
      font-size: 14.5px;
      margin: 10px 0;
    }
    .feedback { margin-top: 10px; padding: 12px; border-radius: 8px; font-size: 13.5px; }
    .feedback.ok { background: #DCFCE7; color: #14532D; }
    .feedback.bad { background: #FEE2E2; color: #7F1D1D; }
    .embed-box { border: 1px solid var(--border); border-radius: 12px; overflow: hidden; margin-bottom: 18px; background: #fff; }
    .embed-head { padding: 14px 18px; background: #F7F9FC; border-bottom: 1px solid var(--border); }
    .embed-frame-16-9 { width: 100%; aspect-ratio: 16 / 9; border: 0; display: block; background: #fff; }
    .embed-frame-tall { width: 100%; height: 560px; border: 0; display: block; background: #fff; }
  </style>
</head>
<body>
  <header>
    <div>
      <div class="brand" id="hdr-title"></div>
      <div class="meta" id="hdr-meta"></div>
    </div>
    <div style="display:flex;gap:10px;align-items:center;">
      <span class="meta" id="hdr-score"></span>
      <button class="btn btn-gold" onclick="toggleFS()">${isRtl ? 'وضع السبورة الذكية' : 'Smartboard Mode'}</button>
    </div>
  </header>
  <div class="progress-bar"><div class="progress-fill" id="progress"></div></div>
  <nav class="step-strip" id="step-strip"></nav>

  <main id="stage-root"></main>

  <div class="nav-bar">
    <button class="btn btn-outline" id="btn-prev" onclick="prevStep()">${isRtl ? 'السابق' : 'Previous'}</button>
    <div class="score-box" id="step-counter"></div>
    <div style="display:flex;gap:8px;">
      <button class="btn btn-outline" onclick="resetLesson()">${isRtl ? 'إعادة المحاولة' : 'Restart'}</button>
      <button class="btn btn-primary" id="btn-next" onclick="nextStep()">${isRtl ? 'التالي' : 'Next'}</button>
    </div>
  </div>

  <script>
    const DATA = ${safeDataJson};
    const RTL = DATA.language !== 'en';
    const L = DATA.lesson;
    let step = 0;
    let score = 0;
    let totalChecks = 0;
    const answered = {};
    let selectedLeftIdx = null;
    const matchedPairs = {};
    let activeTeam = 'A';
    const teamScores = { A: 0, B: 0 };
    let compRoundIdx = 0;
    let compAnswered = false;

    const screens = [
      { id: 'opening', label: RTL ? 'الافتتاح والأهداف' : 'Opening & Objectives' },
      ...(L.stages || []).map((s, i) => ({ id: 'stage_' + i, type: 'stage', stageIdx: i, label: s.title, data: s })),
      { id: 'concept_cards', label: RTL ? 'خريطة المفاهيم والبطاقات' : 'Concept Map & Cards' },
      ...((L.embeddedResources && L.embeddedResources.length > 0)
        ? [{ id: 'embeds', label: RTL ? 'الروابط التفاعلية (' + L.embeddedResources.length + ')' : 'Embedded Media (' + L.embeddedResources.length + ')' }]
        : []),
      { id: 'quiz_mcq', label: RTL ? 'اختيار من متعدد وصح وخطأ' : 'MCQ & True/False' },
      { id: 'activities', label: RTL ? 'إكمال الفراغ والترتيب والمطابقة' : 'Fill, Order & Match' },
      ...((L.competitionChallenge && L.competitionChallenge.rounds && L.competitionChallenge.rounds.length > 0)
        ? [{ id: 'competition', label: RTL ? 'المسابقة الجماعية' : 'Team Competition' }]
        : []),
      { id: 'summary', label: RTL ? 'النتيجة النهائية' : 'Final Results' }
    ];

    document.getElementById('hdr-title').textContent = DATA.title;
    document.getElementById('hdr-meta').textContent = [DATA.subject, DATA.grade, DATA.durationMinutes + (RTL ? ' دقيقة' : ' min')].filter(Boolean).join(' · ');

    function esc(s) {
      return String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    function toggleFS() {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
      else document.exitFullscreen?.();
    }

    function updateChrome() {
      const pct = Math.round(((step + 1) / screens.length) * 100);
      document.getElementById('progress').style.width = pct + '%';
      document.getElementById('step-counter').textContent = (step + 1) + ' / ' + screens.length;
      document.getElementById('hdr-score').textContent = (RTL ? 'النقاط: ' : 'Score: ') + score;
      document.getElementById('btn-prev').disabled = step === 0;
      document.getElementById('btn-next').disabled = step === screens.length - 1;
      const strip = document.getElementById('step-strip');
      strip.innerHTML = screens.map((sc, idx) =>
        '<button class="step-tab ' + (idx === step ? 'active' : '') + '" onclick="goStep(' + idx + ')">' + (idx + 1) + '. ' + esc(sc.label) + '</button>'
      ).join('');
    }

    window.goStep = function(idx) {
      if (idx >= 0 && idx < screens.length) {
        step = idx;
        render();
        window.scrollTo(0, 0);
      }
    };

    function render() {
      updateChrome();
      const root = document.getElementById('stage-root');
      const cur = screens[step];

      function renderEmbedCard(item) {
        if (!item || typeof item.embedUrl !== 'string' || !/^https:\\/\\/[^"'<>\\s]+$/i.test(item.embedUrl)) return '';
        const frameClass = item.aspectRatio === '16:9' ? 'embed-frame-16-9' : 'embed-frame-tall';
        return '<div class="embed-box">' +
          '<div class="embed-head">' +
          '<span class="gold-label" style="margin-bottom:2px;">' + esc(item.providerLabel || '') + '</span>' +
          '<div style="font-weight:800;color:var(--primary);font-size:15px;">' + esc(item.title) + '</div>' +
          (item.description ? '<div style="font-size:13px;color:var(--muted);margin-top:4px;">' + esc(item.description) + '</div>' : '') +
          '</div>' +
          '<iframe class="' + frameClass + '" src="' + esc(item.embedUrl) + '" title="' + esc(item.title) + '" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"></iframe>' +
          '</div>';
      }

      if (cur.id === 'opening') {
        const objs = (DATA.objectives || []).map(o => '<li>' + esc(o.text) + (o.pageRef ? ' <small style="color:#A58032;">(' + esc(o.pageRef) + ')</small>' : '') + '</li>').join('');
        const openingEmbedsHtml = (L.embeddedResources || []).filter(r => r.placement === 'opening').map(renderEmbedCard).join('');
        root.innerHTML =
          '<div class="card">' +
          '<span class="gold-label">' + (RTL ? 'الدرس التفاعلي المستقل · SMART TEACHER AI' : 'Standalone Interactive Lesson · SMART TEACHER AI') + '</span>' +
          '<h1>' + esc(L.openingScreen?.headline || DATA.title) + '</h1>' +
          '<p>' + esc(L.openingScreen?.subtitle || '') + '</p>' +
          '<div style="background:#F8F3E6;padding:16px;border-radius:10px;margin:18px 0;border:1px solid rgba(198,162,83,0.4);"><strong>' + (RTL ? 'سؤال التمهيد: ' : 'Opening Question: ') + '</strong>' + esc(DATA.warmUpHook || L.openingScreen?.hookQuestion || '') + '</div>' +
          '<h3>' + (RTL ? 'أهداف التعلم المعتمدة' : 'Approved Learning Objectives') + '</h3><ul>' + objs + '</ul>' +
          (openingEmbedsHtml ? '<div style="margin-top:20px;">' + openingEmbedsHtml + '</div>' : '') +
          '</div>';
      } else if (cur.type === 'stage') {
        const s = cur.data;
        const items = (s.visualItems || []).map((v, idx) => '<div class="branch-box"><strong>' + (idx + 1) + '.</strong> ' + esc(v) + '</div>').join('');
        const stageKey = 'stage_' + cur.stageIdx;
        const stageEmbedsHtml = (L.embeddedResources || [])
          .filter(r => r.placement === 'stage' && (r.targetStageId === s.id || r.targetStageId === stageKey))
          .map(renderEmbedCard)
          .join('');
        root.innerHTML =
          '<div class="card">' +
          '<span class="gold-label">' + (RTL ? 'مرحلة تعلم' : 'Learning Stage') + (s.pageRef ? ' · ' + esc(s.pageRef) : '') + '</span>' +
          '<h2>' + esc(s.title) + '</h2>' +
          '<p style="font-size:16px;">' + esc(s.body) + '</p>' +
          '<div class="grid-2" style="margin:18px 0;">' + items + '</div>' +
          '<div style="background:var(--primary);color:#fff;padding:14px 18px;border-radius:10px;"><strong>' + (RTL ? 'الخلاصة المركزة: ' : 'Key Takeaway: ') + '</strong>' + esc(s.keyTakeaway) + '</div>' +
          (stageEmbedsHtml ? '<div style="margin-top:20px;">' + stageEmbedsHtml + '</div>' : '') +
          '</div>';
      } else if (cur.id === 'concept_cards') {
        const branches = (L.conceptMap?.branches || []).map(b =>
          '<div class="branch-box"><strong>' + esc(b.title) + '</strong><ul>' + (b.children || []).map(c => '<li>' + esc(c) + '</li>').join('') + '</ul></div>'
        ).join('');
        const cards = (L.flashcards || []).map((fc, idx) =>
          '<div class="flashcard" id="fc_' + idx + '" onclick="flipCard(' + idx + ')"><strong>' + esc(fc.front) + '</strong><div style="font-size:13px;margin-top:8px;opacity:0.75;">' + (RTL ? 'انقر لكشف التعريف' : 'Click to flip') + '</div></div>'
        ).join('');
        const reveals = (L.revealCards || []).map((rc, idx) =>
          '<div class="branch-box" style="margin-bottom:10px;"><div><strong>' + esc(rc.prompt) + '</strong></div>' +
          '<button class="btn btn-outline" style="margin-top:8px;" onclick="document.getElementById(\\'rev_' + idx + '\\').style.display=\\'block\\'">' + (RTL ? 'اكشف الإجابة تدريجيًا' : 'Reveal Answer') + '</button>' +
          '<div id="rev_' + idx + '" style="display:none;margin-top:10px;color:#15803D;font-weight:600;">' + esc(rc.answer) + '</div></div>'
        ).join('');
        root.innerHTML =
          '<div class="card"><h2>' + (RTL ? 'خريطة المفاهيم' : 'Concept Map') + '</h2>' +
          '<div class="concept-center">' + esc(L.conceptMap?.centerNode || DATA.title) + '</div>' +
          '<div class="grid-2">' + branches + '</div></div>' +
          '<div class="card"><h2>' + (RTL ? 'بطاقات تفاعلية' : 'Interactive Flashcards') + '</h2><div class="grid-2">' + cards + '</div></div>' +
          '<div class="card"><h2>' + (RTL ? 'كشف الإجابات التدريجي' : 'Progressive Answer Reveal') + '</h2>' + reveals + '</div>';
      } else if (cur.id === 'embeds') {
        const cardsHtml = (L.embeddedResources || []).map(renderEmbedCard).join('');
        root.innerHTML =
          '<div class="card"><span class="gold-label">' + (RTL ? 'وسائط وأنشطة تفاعلية مضمّنة' : 'Embedded Interactive Media') + '</span>' +
          '<h2>' + (RTL ? 'الروابط التفاعلية داخل الدرس' : 'Interactive Links Inside the Lesson') + '</h2>' +
          cardsHtml + '</div>';
      } else if (cur.id === 'quiz_mcq') {
        let html = '<div class="card"><h2>' + (RTL ? 'أسئلة الاختيار من متعدد' : 'Multiple Choice') + '</h2>';
        (L.mcqQuestions || []).forEach((q, qi) => {
          html += '<div style="margin-bottom:20px;"><p><strong>' + (qi + 1) + '. ' + esc(q.question) + '</strong></p>';
          (q.options || []).forEach((opt, oi) => {
            html += '<button class="option-btn" id="mcq_' + qi + '_' + oi + '" onclick="checkMcq(' + qi + ',' + oi + ')">' + esc(opt) + '</button>';
          });
          html += '<div id="mcq_fb_' + qi + '"></div></div>';
        });
        html += '</div><div class="card"><h2>' + (RTL ? 'صح أم خطأ' : 'True or False') + '</h2>';
        (L.trueFalseQuestions || []).forEach((q, qi) => {
          html += '<div style="margin-bottom:18px;"><p><strong>' + esc(q.statement) + '</strong></p>' +
            '<div style="display:flex;gap:10px;">' +
            '<button class="btn btn-outline" onclick="checkTf(' + qi + ',true)">' + (RTL ? 'صحيح' : 'True') + '</button>' +
            '<button class="btn btn-outline" onclick="checkTf(' + qi + ',false)">' + (RTL ? 'خطأ' : 'False') + '</button>' +
            '</div><div id="tf_fb_' + qi + '"></div></div>';
        });
        html += '</div>';
        root.innerHTML = html;
      } else if (cur.id === 'activities') {
        let html = '<div class="card"><h2>' + (RTL ? 'أكمل الفراغ' : 'Fill in the Blank') + '</h2>';
        (L.fillBlankQuestions || []).forEach((q, qi) => {
          html += '<div style="margin-bottom:16px;"><p><strong>' + esc(q.sentenceWithBlank) + '</strong></p>' +
            '<input type="text" id="fb_in_' + qi + '" placeholder="' + esc(q.hint) + '" />' +
            '<button class="btn btn-primary" onclick="checkFb(' + qi + ')">' + (RTL ? 'تحقق' : 'Check') + '</button>' +
            '<div id="fb_res_' + qi + '"></div></div>';
        });
        html += '</div>';
        if (L.orderingActivity?.correctOrder?.length) {
          if (!window._orderItems) {
            window._orderItems = [...L.orderingActivity.correctOrder].reverse();
          }
          html += '<div class="card"><h2>' + (RTL ? 'رتّب الخطوات' : 'Order the Steps') + '</h2><p>' + esc(L.orderingActivity.prompt) + '</p><div id="order-list"></div>' +
            '<button class="btn btn-primary" onclick="checkOrder()">' + (RTL ? 'تحقق من الترتيب' : 'Verify Order') + '</button><div id="order-fb"></div></div>';
        }
        if (L.dragMatchActivity?.pairs?.length) {
          if (!window._shuffledRights) {
            window._shuffledRights = [...L.dragMatchActivity.pairs].map(p => p.right).sort((a, b) => a.localeCompare(b));
          }
          html += '<div class="card"><h2>' + (RTL ? 'طابق المفاهيم' : 'Match Concepts') + '</h2><p>' + esc(L.dragMatchActivity.prompt) + '</p><div id="match-board"></div>' +
            '<button class="btn btn-primary" style="margin-top:12px;" onclick="checkMatch()">' + (RTL ? 'تحقق من المطابقة' : 'Verify Matches') + '</button><div id="match-fb"></div></div>';
        }
        root.innerHTML = html;
        if (window._orderItems) renderOrderList();
        if (L.dragMatchActivity?.pairs?.length) renderMatchBoard();
      } else if (cur.id === 'competition') {
        const comp = L.competitionChallenge;
        const round = comp.rounds[compRoundIdx] || comp.rounds[0];
        let html = '<div class="card"><span class="gold-label">' + (RTL ? 'مسابقة صفية تفاعلية' : 'Classroom Team Challenge') + '</span>' +
          '<h2>' + esc(comp.title) + '</h2>' +
          '<div class="team-grid">' +
          '<div class="team-card ' + (activeTeam === 'A' ? 'active' : '') + '" onclick="selectTeam(\\'A\\')">' +
          '<div><strong>' + esc(comp.teamAName) + '</strong></div><div class="team-score" id="team-score-A">' + teamScores.A + '</div></div>' +
          '<div class="team-card ' + (activeTeam === 'B' ? 'active' : '') + '" onclick="selectTeam(\\'B\\')">' +
          '<div><strong>' + esc(comp.teamBName) + '</strong></div><div class="team-score" id="team-score-B">' + teamScores.B + '</div></div>' +
          '</div>';
        if (round) {
          html += '<div class="branch-box"><p><strong>' + (RTL ? 'الجولة ' : 'Round ') + (compRoundIdx + 1) + ' / ' + comp.rounds.length + ' (' + round.points + ' ' + (RTL ? 'نقطة' : 'pts') + '): ' + esc(round.question) + '</strong></p>';
          (round.options || []).forEach((opt, oi) => {
            html += '<button class="option-btn" id="comp_opt_' + oi + '" onclick="answerComp(' + oi + ')">' + esc(opt) + '</button>';
          });
          html += '<div id="comp-fb"></div>';
          if (compRoundIdx < comp.rounds.length - 1) {
            html += '<button class="btn btn-outline" style="margin-top:10px;" onclick="nextCompRound()">' + (RTL ? 'الجولة التالية' : 'Next Round') + '</button>';
          }
          html += '</div>';
        }
        html += '</div>';
        root.innerHTML = html;
      } else {
        const pct = totalChecks > 0 ? Math.round((score / (totalChecks * 10)) * 100) : 100;
        root.innerHTML =
          '<div class="card" style="text-align:center;">' +
          '<span class="gold-label">' + (RTL ? 'اكتمل الدرس التفاعلي بنجاح' : 'Interactive Lesson Complete') + '</span>' +
          '<h1>' + (RTL ? 'النتيجة النهائية: ' : 'Final Score: ') + score + ' ' + (RTL ? 'نقطة' : 'pts') + '</h1>' +
          '<p>' + (RTL ? 'نسبة الإتقان التقريبية: ' : 'Mastery Rate: ') + Math.min(100, pct) + '%</p>' +
          '<button class="btn btn-primary" onclick="resetLesson()">' + (RTL ? 'إعادة تشغيل الدرس من البداية' : 'Restart Lesson') + '</button>' +
          '</div>';
      }
    }

    window.flipCard = function(idx) {
      const el = document.getElementById('fc_' + idx);
      const fc = L.flashcards[idx];
      if (!el || !fc) return;
      const flipped = el.classList.toggle('flipped');
      el.innerHTML = flipped ? '<div>' + esc(fc.back) + '</div>' : '<strong>' + esc(fc.front) + '</strong>';
    };

    window.checkMcq = function(qi, oi) {
      const q = L.mcqQuestions[qi];
      const key = 'mcq_' + qi;
      const isOk = oi === q.correctIndex;
      if (!answered[key]) { answered[key] = true; totalChecks++; if (isOk) score += 10; updateChrome(); }
      const btn = document.getElementById('mcq_' + qi + '_' + oi);
      if (btn) btn.className = 'option-btn ' + (isOk ? 'correct' : 'wrong');
      document.getElementById('mcq_fb_' + qi).innerHTML = '<div class="feedback ' + (isOk ? 'ok' : 'bad') + '">' + esc(q.feedback) + '</div>';
    };

    window.checkTf = function(qi, val) {
      const q = L.trueFalseQuestions[qi];
      const key = 'tf_' + qi;
      const isOk = val === q.isTrue;
      if (!answered[key]) { answered[key] = true; totalChecks++; if (isOk) score += 10; updateChrome(); }
      document.getElementById('tf_fb_' + qi).innerHTML = '<div class="feedback ' + (isOk ? 'ok' : 'bad') + '">' + esc(q.explanation) + '</div>';
    };

    window.checkFb = function(qi) {
      const q = L.fillBlankQuestions[qi];
      const val = (document.getElementById('fb_in_' + qi)?.value || '').trim().toLowerCase();
      const target = (q.correctAnswer || '').trim().toLowerCase();
      const isOk = Boolean(val && (val === target || val.includes(target)));
      const key = 'fb_' + qi;
      if (!answered[key]) { answered[key] = true; totalChecks++; if (isOk) score += 10; updateChrome(); }
      document.getElementById('fb_res_' + qi).innerHTML = '<div class="feedback ' + (isOk ? 'ok' : 'bad') + '">' +
        (isOk ? (RTL ? 'إجابة صحيحة!' : 'Correct!') : (RTL ? 'الإجابة النموذجية: ' : 'Expected: ') + esc(q.correctAnswer)) + '</div>';
    };

    window.renderOrderList = function() {
      const container = document.getElementById('order-list');
      if (!container) return;
      container.innerHTML = window._orderItems.map((item, idx) =>
        '<div class="order-item"><span>' + (idx + 1) + '. ' + esc(item) + '</span>' +
        '<div style="display:flex;gap:6px;">' +
        '<button class="btn btn-outline" onclick="moveOrder(' + idx + ',-1)">↑</button>' +
        '<button class="btn btn-outline" onclick="moveOrder(' + idx + ',1)">↓</button></div></div>'
      ).join('');
    };

    window.moveOrder = function(idx, delta) {
      const next = idx + delta;
      if (next < 0 || next >= window._orderItems.length) return;
      const tmp = window._orderItems[idx];
      window._orderItems[idx] = window._orderItems[next];
      window._orderItems[next] = tmp;
      renderOrderList();
    };

    window.checkOrder = function() {
      const isOk = JSON.stringify(window._orderItems) === JSON.stringify(L.orderingActivity.correctOrder);
      if (!answered.order) { answered.order = true; totalChecks++; if (isOk) score += 10; updateChrome(); }
      document.getElementById('order-fb').innerHTML = '<div class="feedback ' + (isOk ? 'ok' : 'bad') + '">' +
        (isOk ? (RTL ? 'ترتيب ممتاز وصحيح بالكامل!' : 'Perfect sequence!') : (RTL ? 'حاول إعادة ترتيب الخطوات بالترتيب المنطقي الصحيح.' : 'Try adjusting the sequence.')) + '</div>';
    };

    window.renderMatchBoard = function() {
      const board = document.getElementById('match-board');
      if (!board) return;
      const pairs = L.dragMatchActivity.pairs || [];
      let leftHtml = '<div>';
      pairs.forEach((p, idx) => {
        const linked = matchedPairs[idx] !== undefined ? ' ← ' + esc(window._shuffledRights[matchedPairs[idx]]) : '';
        leftHtml += '<button class="option-btn ' + (selectedLeftIdx === idx ? 'btn-selected' : '') + '" onclick="pickLeft(' + idx + ')"><strong>' + esc(p.left) + '</strong><span style="font-size:12px;color:var(--accent);">' + linked + '</span></button>';
      });
      leftHtml += '</div><div>';
      (window._shuffledRights || []).forEach((rText, rIdx) => {
        leftHtml += '<button class="option-btn" onclick="pickRight(' + rIdx + ')">' + esc(rText) + '</button>';
      });
      leftHtml += '</div>';
      board.innerHTML = '<div class="grid-2">' + leftHtml + '</div>';
    };

    window.pickLeft = function(idx) { selectedLeftIdx = idx; renderMatchBoard(); };
    window.pickRight = function(rIdx) {
      if (selectedLeftIdx === null) return;
      matchedPairs[selectedLeftIdx] = rIdx;
      selectedLeftIdx = null;
      renderMatchBoard();
    };
    window.checkMatch = function() {
      const pairs = L.dragMatchActivity.pairs || [];
      const isOk = pairs.every((p, idx) => window._shuffledRights[matchedPairs[idx]] === p.right);
      if (!answered.match) { answered.match = true; totalChecks++; if (isOk) score += 10; updateChrome(); }
      document.getElementById('match-fb').innerHTML = '<div class="feedback ' + (isOk ? 'ok' : 'bad') + '">' +
        (isOk ? (RTL ? 'مطابقة ممتازة وصحيحة بالكامل!' : 'All pairs matched correctly!') : (RTL ? 'بعض المطابقات تحتاج مراجعة؛ انقر على العنصر ثم المقابل الصحيح.' : 'Some pairs need adjustment.')) + '</div>';
    };

    window.selectTeam = function(team) { activeTeam = team; render(); };
    window.answerComp = function(oi) {
      if (compAnswered) return;
      const round = L.competitionChallenge.rounds[compRoundIdx];
      if (!round) return;
      compAnswered = true;
      const isOk = oi === round.correctIndex;
      if (isOk) {
        teamScores[activeTeam] += round.points || 20;
        const scoreEl = document.getElementById('team-score-' + activeTeam);
        if (scoreEl) scoreEl.textContent = String(teamScores[activeTeam]);
      }
      const btn = document.getElementById('comp_opt_' + oi);
      if (btn) btn.className = 'option-btn ' + (isOk ? 'correct' : 'wrong');
      document.getElementById('comp-fb').innerHTML = '<div class="feedback ' + (isOk ? 'ok' : 'bad') + '">' +
        (isOk ? (RTL ? 'نقاط مضافة للفريق النشط!' : 'Points awarded!') : (RTL ? 'إجابة غير صحيحة؛ تنتقل الفرصة للفريق الآخر.' : 'Incorrect; switch teams!')) + '</div>';
      updateChrome();
    };
    window.nextCompRound = function() {
      if (compRoundIdx < L.competitionChallenge.rounds.length - 1) {
        compRoundIdx++;
        compAnswered = false;
        activeTeam = activeTeam === 'A' ? 'B' : 'A';
        render();
      }
    };

    window.prevStep = function() { if (step > 0) { step--; render(); window.scrollTo(0, 0); } };
    window.nextStep = function() { if (step < screens.length - 1) { step++; render(); window.scrollTo(0, 0); } };
    window.resetLesson = function() {
      step = 0; score = 0; totalChecks = 0;
      selectedLeftIdx = null; compRoundIdx = 0; compAnswered = false;
      teamScores.A = 0; teamScores.B = 0;
      Object.keys(answered).forEach(k => delete answered[k]);
      Object.keys(matchedPairs).forEach(k => delete matchedPairs[k]);
      window._orderItems = null;
      render();
    };

    document.addEventListener('keydown', function(e) {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.key === 'ArrowLeft') { RTL ? nextStep() : prevStep(); }
      if (e.key === 'ArrowRight') { RTL ? prevStep() : nextStep(); }
    });

    render();
  </script>
</body>
</html>`;
}

export function downloadStandaloneHtml(project: LessonProject) {
  const html = buildStandaloneInteractiveHtml(project);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (project.title || 'Interactive_Lesson').replace(/[^\w\u0600-\u06FF-]+/g, '_').slice(0, 60);
  a.href = url;
  a.download = `${safeName}_interactive.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
