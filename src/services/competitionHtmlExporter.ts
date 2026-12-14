import type { ElectronicCompetition, LessonProject } from '../types/lesson';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Generates a fully self-contained, zero-dependency offline HTML5 Electronic Competition
 * supporting all 4 formats (Quiz Arena, Jeopardy Grid, Knowledge Ladder, Team Relay),
 * all 7 modern educational assessment question types, countdown timer, lifelines,
 * multi-team scoreboard, and Bloom's Mastery Analytics.
 */
export function buildStandaloneCompetitionHtml(
  project: LessonProject,
  competition: ElectronicCompetition
): string {
  const isRtl = project.language !== 'en';
  const dir = isRtl ? 'rtl' : 'ltr';
  const lang = isRtl ? 'ar' : 'en';
  const primary = project.designConfig?.primaryColor || '#0B1F3A';
  const accent = project.designConfig?.accentColor || '#C6A253';

  const payload = {
    lang,
    isRtl,
    subject: project.subject || '',
    grade: project.grade || '',
    lessonTitle: project.title || '',
    competition,
  };

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(competition.title)}</title>
<style>
  :root {
    --primary: ${escapeHtml(primary)};
    --accent: ${escapeHtml(accent)};
    --bg: #F6F7FA;
    --surface: #FFFFFF;
    --border: #E2E8F0;
    --text: #0F172A;
    --muted: #64748B;
    --ok: #059669;
    --ok-bg: #ECFDF5;
    --err: #DC2626;
    --err-bg: #FEF2F2;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: 'Cairo', 'Tajawal', 'Segoe UI', Tahoma, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.6;
  }
  .shell {
    max-width: 1120px;
    margin: 0 auto;
    padding: 20px 16px 48px;
  }
  .topbar {
    background: var(--primary);
    color: #fff;
    border-bottom: 3px solid var(--accent);
    border-radius: 14px;
    padding: 18px 22px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    margin-bottom: 18px;
  }
  .topbar h1 { margin: 0; font-size: 21px; font-weight: 800; }
  .topbar p { margin: 3px 0 0; font-size: 13px; color: rgba(255,255,255,0.82); }
  .meta-line { font-size: 12px; color: #E8CF8E; font-weight: 700; }
  .scoreboard {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 10px;
    margin-bottom: 18px;
  }
  .team-card {
    background: var(--surface);
    border: 2px solid var(--border);
    border-radius: 12px;
    padding: 12px 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    transition: transform 0.15s ease, border-color 0.15s ease;
  }
  .team-card.active {
    border-color: var(--accent);
    background: #FFFDF7;
    transform: translateY(-2px);
  }
  .team-name { font-weight: 800; font-size: 14px; color: var(--primary); }
  .team-sub { font-size: 11px; color: var(--muted); }
  .team-score { font-size: 24px; font-weight: 900; font-variant-numeric: tabular-nums; color: var(--primary); }
  .stage-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 24px;
    box-shadow: 0 2px 12px rgba(15, 23, 42, 0.04);
  }
  .q-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 18px;
  }
  .q-meta { font-size: 12px; color: var(--muted); font-weight: 700; }
  .q-meta strong { color: var(--primary); }
  .timer-box {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 900;
    font-variant-numeric: tabular-nums;
    padding: 6px 12px;
    border-radius: 8px;
    background: #F1F5F9;
    color: var(--primary);
  }
  .timer-box.urgent { background: var(--err-bg); color: var(--err); }
  .scenario-box {
    background: #F8FAFC;
    border: 1px solid #CBD5E1;
    border-radius: 10px;
    padding: 14px 16px;
    font-size: 14px;
    color: #334155;
    margin-bottom: 14px;
  }
  .prompt {
    font-size: 20px;
    font-weight: 800;
    color: var(--primary);
    margin: 0 0 18px;
  }
  .options-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 12px;
  }
  .opt-btn {
    text-align: start;
    padding: 15px 16px;
    border-radius: 12px;
    border: 2px solid var(--border);
    background: #fff;
    font-family: inherit;
    font-size: 15px;
    font-weight: 700;
    color: var(--text);
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 10px;
    transition: all 0.15s ease;
  }
  .opt-btn:hover:not(:disabled) { border-color: var(--primary); background: #F8FAFC; }
  .opt-btn.selected { border-color: var(--primary); background: #EFF6FF; }
  .opt-btn.correct { border-color: var(--ok); background: var(--ok-bg); color: #065F46; }
  .opt-btn.wrong { border-color: var(--err); background: var(--err-bg); color: #991B1B; }
  .opt-btn.eliminated { opacity: 0.25; text-decoration: line-through; pointer-events: none; }
  .opt-key {
    width: 28px; height: 28px; border-radius: 6px;
    background: #F1F5F9; color: var(--primary);
    display: inline-flex; align-items: center; justify-content: center;
    font-size: 13px; font-weight: 800; flex-shrink: 0;
  }
  .seq-row, .match-row, .cat-row {
    display: flex; align-items: center; justify-content: space-between;
    gap: 10px; padding: 12px 14px; border: 1px solid var(--border);
    border-radius: 10px; background: #fff; margin-bottom: 8px;
  }
  .btn {
    border: none; border-radius: 9px; padding: 10px 18px;
    font-family: inherit; font-size: 13px; font-weight: 800;
    cursor: pointer; transition: opacity 0.15s ease;
  }
  .btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .btn-primary { background: var(--primary); color: #fff; }
  .btn-gold { background: var(--accent); color: #0B1F3A; }
  .btn-outline { background: #fff; color: var(--primary); border: 1px solid #CBD5E1; }
  .lifelines {
    display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px;
  }
  .hint-box {
    background: #FFFDF5; border: 1px solid #E5C97B; border-radius: 10px;
    padding: 11px 14px; font-size: 13px; color: #713F12; margin-bottom: 14px;
  }
  .feedback {
    margin-top: 18px; padding: 16px; border-radius: 12px; border: 1px solid var(--border);
  }
  .feedback.ok { background: var(--ok-bg); border-color: #A7F3D0; color: #065F46; }
  .feedback.err { background: var(--err-bg); border-color: #FECACA; color: #991B1B; }
  .jeopardy-grid {
    display: grid; gap: 12px;
  }
  .jeopardy-head {
    background: var(--primary); color: #fff; text-align: center;
    padding: 12px 8px; border-radius: 10px; font-weight: 800; font-size: 14px;
  }
  .jeopardy-cell {
    background: #FFFDF7; border: 2px solid var(--accent); color: var(--primary);
    border-radius: 10px; padding: 18px 8px; font-size: 22px; font-weight: 900;
    font-variant-numeric: tabular-nums; cursor: pointer; text-align: center;
  }
  .jeopardy-cell.used {
    background: #F1F5F9; border-color: #E2E8F0; color: #94A3B8; cursor: default;
  }
  .actions-bar {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 10px; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--border);
  }
  select.inline-select {
    padding: 7px 10px; border-radius: 8px; border: 1px solid #CBD5E1;
    font-family: inherit; font-size: 13px; font-weight: 700; background: #fff;
  }
  .bar-track {
    height: 10px; background: #E2E8F0; border-radius: 5px; overflow: hidden; margin-top: 4px;
  }
  .bar-fill { height: 100%; background: var(--primary); }
</style>
</head>
<body>
<div class="shell" id="app"></div>
<script>
const DATA = ${safeJsonForScript(payload)};
const COMP = DATA.competition;
const RTL = DATA.isRtl;
const QUESTIONS = COMP.questions || [];

const BLOOM_AR = { remember:'التذكّر', understand:'الفهم', apply:'التطبيق', analyze:'التحليل', evaluate:'التقويم', create:'الابتكار' };
const BLOOM_EN = { remember:'Remember', understand:'Understand', apply:'Apply', analyze:'Analyze', evaluate:'Evaluate', create:'Create' };
const TYPE_AR = { single_choice:'اختيار من متعدد', multi_select:'متعدد الإجابات', true_false_justify:'صواب أم خطأ + تعليل', case_scenario:'موقف حياتي', sequencing:'الترتيب المنطقي', matching:'المزاوجة المفاهيمية', categorization:'التصنيف المفاهيمي' };
const TYPE_EN = { single_choice:'Single Choice', multi_select:'Multi-Select', true_false_justify:'True/False + Justify', case_scenario:'Case Scenario', sequencing:'Sequencing', matching:'Matching', categorization:'Categorization' };

let state = {
  screen: 'intro', // intro | board | question | summary
  currentIndex: 0,
  answeredIds: {},
  teamScores: (COMP.playMode === 'teams' ? COMP.teams : [{ id: 'solo', name: RTL ? 'المتسابق' : 'Player', color: '#0B1F3A' }]).map(t => ({ ...t, score: 0, streak: 0, correct: 0 })),
  activeTeamIdx: 0,
  timeLeft: COMP.defaultTimePerQuestion || 30,
  timerId: null,
  revealed: false,
  lastCorrect: false,
  lastEarned: 0,
  usedLifelines: { fifty: false, hint: false, double: false },
  doubleActive: false,
  eliminatedOpts: [],
  showHint: false,
  selectedMulti: [],
  selectedSingle: null,
  seqOrder: [],
  matchAnswers: {},
  catAnswers: {},
  bloomStats: {}
};

function esc(s) {
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function stopTimer() {
  if (state.timerId) { clearInterval(state.timerId); state.timerId = null; }
}

function startTimer(seconds) {
  stopTimer();
  state.timeLeft = seconds || 30;
  state.timerId = setInterval(() => {
    if (state.revealed || state.screen !== 'question') { stopTimer(); return; }
    state.timeLeft = Math.max(0, state.timeLeft - 1);
    const el = document.getElementById('timer-val');
    if (el) el.textContent = state.timeLeft + (RTL ? ' ث' : 's');
    const box = document.getElementById('timer-box');
    if (box && state.timeLeft <= 7) box.classList.add('urgent');
    if (state.timeLeft <= 0) {
      stopTimer();
      gradeCurrentQuestion(true);
    }
  }, 1000);
}

function openQuestion(idx) {
  const q = QUESTIONS[idx];
  if (!q) { state.screen = 'summary'; render(); return; }
  state.screen = 'question';
  state.currentIndex = idx;
  state.revealed = false;
  state.lastCorrect = false;
  state.lastEarned = 0;
  state.doubleActive = false;
  state.eliminatedOpts = [];
  state.showHint = false;
  state.selectedMulti = [];
  state.selectedSingle = null;
  state.seqOrder = q.type === 'sequencing' && Array.isArray(q.sequenceItems) ? shuffle(q.sequenceItems) : [];
  state.matchAnswers = {};
  state.catAnswers = {};
  startTimer(q.timeLimitSeconds || COMP.defaultTimePerQuestion || 30);
  render();
}

function startCompetition() {
  state.answeredIds = {};
  state.activeTeamIdx = 0;
  state.usedLifelines = { fifty: false, hint: false, double: false };
  state.bloomStats = {};
  state.teamScores.forEach(t => { t.score = 0; t.streak = 0; t.correct = 0; });
  if (COMP.format === 'jeopardy_grid') {
    state.screen = 'board';
    render();
  } else {
    openQuestion(0);
  }
}

function gradeCurrentQuestion(timedOut) {
  if (state.revealed) return;
  stopTimer();
  const q = QUESTIONS[state.currentIndex];
  let isCorrect = false;

  if (!timedOut) {
    if (q.type === 'single_choice' || q.type === 'case_scenario') {
      isCorrect = state.selectedSingle === q.correctIndex;
    } else if (q.type === 'multi_select') {
      const expected = (q.correctIndices || []).slice().sort().join(',');
      const actual = state.selectedMulti.slice().sort().join(',');
      isCorrect = expected.length > 0 && expected === actual;
    } else if (q.type === 'true_false_justify') {
      isCorrect = state.selectedSingle === (q.isTrue ? 1 : 0);
    } else if (q.type === 'sequencing') {
      isCorrect = JSON.stringify(state.seqOrder) === JSON.stringify(q.sequenceItems || []);
    } else if (q.type === 'matching') {
      const pairs = q.matchingPairs || [];
      isCorrect = pairs.length > 0 && pairs.every((p, i) => state.matchAnswers[i] === p.right);
    } else if (q.type === 'categorization') {
      const items = q.categorizationItems || [];
      isCorrect = items.length > 0 && items.every((it, i) => Number(state.catAnswers[i]) === it.categoryIndex);
    }
  }

  const team = state.teamScores[state.activeTeamIdx];
  let earned = 0;
  if (isCorrect) {
    const base = q.points || 100;
    const speedBonus = COMP.enableSpeedBonus ? Math.round((state.timeLeft / Math.max(1, q.timeLimitSeconds || 30)) * 50) : 0;
    const mult = state.doubleActive ? 2 : 1;
    earned = (base + speedBonus) * mult;
    team.score += earned;
    team.streak += 1;
    team.correct += 1;
  } else {
    team.streak = 0;
  }

  const b = q.bloomLevel || 'understand';
  if (!state.bloomStats[b]) state.bloomStats[b] = { total: 0, correct: 0 };
  state.bloomStats[b].total += 1;
  if (isCorrect) state.bloomStats[b].correct += 1;

  state.answeredIds[q.id] = isCorrect ? 'correct' : 'wrong';
  state.revealed = true;
  state.lastCorrect = isCorrect;
  state.lastEarned = earned;
  render();
}

function nextStep() {
  if (state.teamScores.length > 1) {
    state.activeTeamIdx = (state.activeTeamIdx + 1) % state.teamScores.length;
  }
  const doneCount = Object.keys(state.answeredIds).length;
  if (doneCount >= QUESTIONS.length) {
    state.screen = 'summary';
    render();
    return;
  }
  if (COMP.format === 'jeopardy_grid') {
    state.screen = 'board';
    render();
  } else {
    openQuestion(state.currentIndex + 1);
  }
}

function useLifeline(kind) {
  if (state.revealed || state.usedLifelines[kind]) return;
  const q = QUESTIONS[state.currentIndex];
  if (kind === 'fifty' && (q.type === 'single_choice' || q.type === 'case_scenario') && (q.options || []).length >= 4) {
    const wrongs = q.options.map((_, i) => i).filter(i => i !== q.correctIndex);
    state.eliminatedOpts = shuffle(wrongs).slice(0, 2);
    state.usedLifelines.fifty = true;
    render();
  } else if (kind === 'hint') {
    state.showHint = true;
    state.usedLifelines.hint = true;
    render();
  } else if (kind === 'double') {
    state.doubleActive = true;
    state.usedLifelines.double = true;
    render();
  }
}

function renderScoreboard() {
  return '<div class="scoreboard">' + state.teamScores.map((t, i) => {
    const active = i === state.activeTeamIdx && state.screen !== 'summary';
    return '<div class="team-card ' + (active ? 'active' : '') + '">' +
      '<div><div class="team-name">' + esc(t.name) + '</div>' +
      '<div class="team-sub">' + (active ? (RTL ? 'الدور الحالي' : 'Active Turn') : (RTL ? 'إجابات صحيحة: ' + t.correct : 'Correct: ' + t.correct)) + '</div></div>' +
      '<div class="team-score">' + t.score + '</div></div>';
  }).join('') + '</div>';
}

function render() {
  const root = document.getElementById('app');
  const header = '<div class="topbar"><div>' +
    '<div class="meta-line">' + esc([DATA.subject, DATA.grade].filter(Boolean).join(' · ')) + '</div>' +
    '<h1>' + esc(COMP.title) + '</h1><p>' + esc(COMP.subtitle) + '</p></div>' +
    '<div style="display:flex;gap:8px;align-items:center">' +
    '<button class="btn btn-gold" onclick="startCompetition()">' + (RTL ? 'إعادة البدء' : 'Restart') + '</button></div></div>';

  if (state.screen === 'intro') {
    root.innerHTML = header +
      '<div class="stage-card" style="text-align:center;padding:38px 24px">' +
      '<h2 style="margin:0 0 8px;color:var(--primary)">' + (RTL ? 'جاهزون لبدء المسابقة الإلكترونية؟' : 'Ready to Start the Electronic Competition?') + '</h2>' +
      '<p style="color:var(--muted);max-width:640px;margin:0 auto 20px">' + esc(COMP.pedagogicalNote || COMP.subtitle) + '</p>' +
      '<p style="font-weight:800;color:var(--primary);margin-bottom:24px">' +
      QUESTIONS.length + ' ' + (RTL ? 'أسئلة تفاعلية حديثة' : 'Modern Interactive Questions') + ' · ' +
      state.teamScores.length + ' ' + (RTL ? 'متنافس/فريق' : 'Team(s)') + '</p>' +
      '<button class="btn btn-primary" style="font-size:16px;padding:13px 28px" onclick="startCompetition()">' + (RTL ? 'ابدأ المسابقة الآن' : 'Start Competition Now') + '</button></div>';
    return;
  }

  if (state.screen === 'board') {
    const cats = Array.from(new Set(QUESTIONS.map(q => q.category || (RTL ? 'محور عام' : 'General'))));
    const cols = Math.min(4, Math.max(1, cats.length));
    let gridHtml = '<div class="jeopardy-grid" style="grid-template-columns:repeat(' + cols + ', minmax(140px, 1fr))">';
    cats.forEach(cat => {
      const catQs = QUESTIONS.map((q, idx) => ({ q, idx })).filter(x => (x.q.category || (RTL ? 'محور عام' : 'General')) === cat);
      gridHtml += '<div style="display:flex;flex-direction:column;gap:10px"><div class="jeopardy-head">' + esc(cat) + '</div>' +
        catQs.map(({ q, idx }) => {
          const used = Boolean(state.answeredIds[q.id]);
          return '<button class="jeopardy-cell ' + (used ? 'used' : '') + '" ' + (used ? 'disabled' : 'onclick="openQuestion(' + idx + ')"') + '>' +
            (used ? '✓' : q.points) + '</button>';
        }).join('') + '</div>';
    });
    gridHtml += '</div>';
    root.innerHTML = header + renderScoreboard() + '<div class="stage-card">' +
      '<p style="margin:0 0 14px;font-weight:800;color:var(--primary)">' +
      (RTL ? 'اختر سؤالًا من لوحة التحدي لـ ' : 'Pick a challenge cell for ') + esc(state.teamScores[state.activeTeamIdx].name) + ':</p>' +
      gridHtml + '</div>';
    return;
  }

  if (state.screen === 'summary') {
    const ranked = state.teamScores.slice().sort((a, b) => b.score - a.score);
    const bloomEntries = Object.entries(state.bloomStats);
    root.innerHTML = header + '<div class="stage-card">' +
      '<h2 style="margin:0 0 14px;color:var(--primary)">' + (RTL ? 'النتائج النهائية وتحليل التقييم التربوي' : 'Final Standings & Pedagogical Analytics') + '</h2>' +
      '<div class="scoreboard">' + ranked.map((t, i) =>
        '<div class="team-card ' + (i === 0 ? 'active' : '') + '"><div><div class="team-name">' + (i + 1) + '. ' + esc(t.name) + '</div>' +
        '<div class="team-sub">' + (RTL ? 'إجابات صحيحة: ' : 'Correct: ') + t.correct + '</div></div><div class="team-score">' + t.score + '</div></div>'
      ).join('') + '</div>' +
      '<h3 style="margin:20px 0 10px;font-size:15px;color:var(--primary)">' + (RTL ? 'مؤشر الإتقان حسب مستويات بلوم' : 'Bloom Taxonomy Mastery') + '</h3>' +
      bloomEntries.map(([k, v]) => {
        const pct = Math.round((v.correct / Math.max(1, v.total)) * 100);
        return '<div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700">' +
          '<span>' + esc(RTL ? (BLOOM_AR[k] || k) : (BLOOM_EN[k] || k)) + '</span><span>' + pct + '% (' + v.correct + '/' + v.total + ')</span></div>' +
          '<div class="bar-track"><div class="bar-fill" style="width:' + pct + '%"></div></div></div>';
      }).join('') +
      '<div class="actions-bar"><button class="btn btn-primary" onclick="startCompetition()">' + (RTL ? 'تشغيل المسابقة من جديد' : 'Play Again') + '</button></div></div>';
    return;
  }

  const q = QUESTIONS[state.currentIndex];
  const bloomText = RTL ? (BLOOM_AR[q.bloomLevel] || q.bloomLevel) : (BLOOM_EN[q.bloomLevel] || q.bloomLevel);
  const typeText = RTL ? (TYPE_AR[q.type] || q.type) : (TYPE_EN[q.type] || q.type);
  let bodyHtml = '';

  if (q.scenarioContext) {
    bodyHtml += '<div class="scenario-box">' + esc(q.scenarioContext) + '</div>';
  }
  bodyHtml += '<h2 class="prompt">' + esc(q.prompt) + '</h2>';

  if (COMP.enableLifelines && !state.revealed) {
    bodyHtml += '<div class="lifelines">';
    if ((q.type === 'single_choice' || q.type === 'case_scenario') && (q.options || []).length >= 4) {
      bodyHtml += '<button class="btn btn-outline" ' + (state.usedLifelines.fifty ? 'disabled' : '') + ' onclick="useLifeline(\\'fifty\\')">50:50</button>';
    }
    if (q.hint) {
      bodyHtml += '<button class="btn btn-outline" ' + (state.usedLifelines.hint ? 'disabled' : '') + ' onclick="useLifeline(\\'hint\\')">' + (RTL ? 'تلميح تربوي' : 'Hint') + '</button>';
    }
    bodyHtml += '<button class="btn btn-outline" ' + (state.usedLifelines.double ? 'disabled' : '') + ' onclick="useLifeline(\\'double\\')">' + (RTL ? 'مضاعفة النقاط ×2' : 'Double ×2') + '</button></div>';
  }

  if (state.showHint && q.hint) {
    bodyHtml += '<div class="hint-box"><strong>' + (RTL ? 'تلميح: ' : 'Hint: ') + '</strong>' + esc(q.hint) + '</div>';
  }

  if (q.type === 'single_choice' || q.type === 'case_scenario') {
    const letters = RTL ? ['أ','ب','ج','د','هـ'] : ['A','B','C','D','E'];
    bodyHtml += '<div class="options-grid">' + (q.options || []).map((opt, idx) => {
      let cls = 'opt-btn';
      if (state.eliminatedOpts.includes(idx)) cls += ' eliminated';
      if (state.revealed) {
        if (idx === q.correctIndex) cls += ' correct';
        else if (idx === state.selectedSingle) cls += ' wrong';
      } else if (idx === state.selectedSingle) cls += ' selected';
      return '<button class="' + cls + '" ' + (state.revealed ? 'disabled' : 'onclick="state.selectedSingle=' + idx + ';gradeCurrentQuestion(false)"') + '>' +
        '<span class="opt-key">' + (letters[idx] || (idx+1)) + '</span><span>' + esc(opt) + '</span></button>';
    }).join('') + '</div>';
  } else if (q.type === 'multi_select') {
    bodyHtml += '<div class="options-grid">' + (q.options || []).map((opt, idx) => {
      const checked = state.selectedMulti.includes(idx);
      const isRight = (q.correctIndices || []).includes(idx);
      let cls = 'opt-btn';
      if (state.revealed) {
        if (isRight) cls += ' correct';
        else if (checked) cls += ' wrong';
      } else if (checked) cls += ' selected';
      return '<button class="' + cls + '" ' + (state.revealed ? 'disabled' : 'onclick="toggleMulti(' + idx + ')"') + '>' +
        '<span class="opt-key">' + (checked ? '✓' : '+') + '</span><span>' + esc(opt) + '</span></button>';
    }).join('') + '</div>';
  } else if (q.type === 'true_false_justify') {
    const choices = [{ val: 1, label: RTL ? 'العبارة صحيحة ✓' : 'True ✓' }, { val: 0, label: RTL ? 'العبارة خاطئة ✗' : 'False ✗' }];
    const expected = q.isTrue ? 1 : 0;
    bodyHtml += '<div class="options-grid">' + choices.map(c => {
      let cls = 'opt-btn';
      if (state.revealed) {
        if (c.val === expected) cls += ' correct';
        else if (c.val === state.selectedSingle) cls += ' wrong';
      }
      return '<button class="' + cls + '" ' + (state.revealed ? 'disabled' : 'onclick="state.selectedSingle=' + c.val + ';gradeCurrentQuestion(false)"') + '>' + esc(c.label) + '</button>';
    }).join('') + '</div>';
  } else if (q.type === 'sequencing') {
    bodyHtml += state.seqOrder.map((item, idx) =>
      '<div class="seq-row"><div><strong>' + (idx + 1) + '.</strong> ' + esc(item) + '</div>' +
      (!state.revealed ? '<div style="display:flex;gap:6px">' +
        '<button class="btn btn-outline" style="padding:4px 10px" ' + (idx === 0 ? 'disabled' : 'onclick="moveSeq(' + idx + ',-1)"') + '>↑</button>' +
        '<button class="btn btn-outline" style="padding:4px 10px" ' + (idx === state.seqOrder.length - 1 ? 'disabled' : 'onclick="moveSeq(' + idx + ',1)"') + '>↓</button></div>' : '') +
      '</div>'
    ).join('');
  } else if (q.type === 'matching') {
    const pairs = q.matchingPairs || [];
    const rights = pairs.map(p => p.right);
    bodyHtml += pairs.map((p, idx) =>
      '<div class="match-row"><strong>' + esc(p.left) + '</strong>' +
      '<select class="inline-select" ' + (state.revealed ? 'disabled' : 'onchange="state.matchAnswers[' + idx + ']=this.value"') + '>' +
      '<option value="">' + (RTL ? 'اختر المطابق...' : 'Select match...') + '</option>' +
      rights.map(r => '<option value="' + esc(r) + '" ' + (state.matchAnswers[idx] === r ? 'selected' : '') + '>' + esc(r) + '</option>').join('') +
      '</select></div>'
    ).join('');
  } else if (q.type === 'categorization') {
    const cats = q.categories || [];
    const items = q.categorizationItems || [];
    bodyHtml += items.map((it, idx) =>
      '<div class="cat-row"><strong>' + esc(it.text) + '</strong>' +
      '<select class="inline-select" ' + (state.revealed ? 'disabled' : 'onchange="state.catAnswers[' + idx + ']=this.value"') + '>' +
      '<option value="">' + (RTL ? 'اختر الفئة...' : 'Choose category...') + '</option>' +
      cats.map((c, ci) => '<option value="' + ci + '" ' + (String(state.catAnswers[idx]) === String(ci) ? 'selected' : '') + '>' + esc(c) + '</option>').join('') +
      '</select></div>'
    ).join('');
  }

  let feedbackHtml = '';
  if (state.revealed) {
    feedbackHtml = '<div class="feedback ' + (state.lastCorrect ? 'ok' : 'err') + '">' +
      '<div style="font-weight:900;margin-bottom:6px">' +
      (state.lastCorrect ? (RTL ? 'إجابة صحيحة! +' + state.lastEarned + ' نقطة' : 'Correct! +' + state.lastEarned + ' pts') : (RTL ? 'إجابة غير دقيقة — تعلّم من التغذية الراجعة:' : 'Not quite — Review the feedback:')) +
      '</div>' +
      (q.justification ? '<p style="margin:0 0 6px"><strong>' + (RTL ? 'التعليل: ' : 'Justification: ') + '</strong>' + esc(q.justification) + '</p>' : '') +
      '<p style="margin:0">' + esc(q.pedagogicalFeedback) + '</p></div>';
  }

  const needsManualSubmit = ['multi_select', 'sequencing', 'matching', 'categorization'].includes(q.type);

  root.innerHTML = header + renderScoreboard() + '<div class="stage-card">' +
    '<div class="q-header">' +
    '<div class="q-meta"><strong>' + (RTL ? 'السؤال ' : 'Question ') + (Object.keys(state.answeredIds).length + (state.revealed ? 0 : 1)) + '/' + QUESTIONS.length + '</strong> · ' +
    esc(typeText) + ' · ' + esc(bloomText) + ' · ' + q.points + (RTL ? ' نقطة' : ' pts') + '</div>' +
    '<div class="timer-box" id="timer-box"><span id="timer-val">' + state.timeLeft + (RTL ? ' ث' : 's') + '</span></div></div>' +
    bodyHtml + feedbackHtml +
    '<div class="actions-bar"><div></div><div style="display:flex;gap:8px">' +
    (!state.revealed && needsManualSubmit ? '<button class="btn btn-gold" onclick="gradeCurrentQuestion(false)">' + (RTL ? 'اعتماد الإجابة' : 'Submit Answer') + '</button>' : '') +
    (state.revealed ? '<button class="btn btn-primary" onclick="nextStep()">' + (RTL ? 'التالي' : 'Continue') + '</button>' : '') +
    '</div></div></div>';
}

window.toggleMulti = function(idx) {
  const pos = state.selectedMulti.indexOf(idx);
  if (pos >= 0) state.selectedMulti.splice(pos, 1);
  else state.selectedMulti.push(idx);
  render();
};
window.moveSeq = function(idx, delta) {
  const target = idx + delta;
  if (target < 0 || target >= state.seqOrder.length) return;
  const tmp = state.seqOrder[idx];
  state.seqOrder[idx] = state.seqOrder[target];
  state.seqOrder[target] = tmp;
  render();
};

render();
</script>
</body>
</html>`;
}

export function downloadStandaloneCompetitionHtml(
  project: LessonProject,
  competition: ElectronicCompetition
): void {
  const html = buildStandaloneCompetitionHtml(project, competition);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (competition.title || project.title || 'competition')
    .replace(/[^\w\u0600-\u06FF-]+/g, '_')
    .slice(0, 60);
  a.href = url;
  a.download = `${safeName}_مسابقة_إلكترونية.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
