import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CheckCircle2,
  Download,
  PlusCircle,
  Printer,
  RefreshCw,
  Sparkles,
  Users,
} from 'lucide-react';
import type {
  AppLanguage,
  LessonProject,
  QuestionBankItem,
  SharedSubmission,
} from '../types/lesson';
import { stripAdaptedTitleSuffix } from '../utils/officialPrepHelper';

interface StudentAnalyticsRemedialPanelProps {
  project: LessonProject;
  submissions: SharedSubmission[];
  loading: boolean;
  lang: AppLanguage;
  isDemoMode: boolean;
  onRefresh: () => void;
  onAddRemedialQuestions: (questions: QuestionBankItem[]) => void;
}

interface RemedialDraftItem {
  id: string;
  question: string;
  hint: string;
  answer: string;
  focusArea: string;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function neutralizeCsvCell(value: string | number): string {
  const s = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const StudentAnalyticsRemedialPanel: React.FC<StudentAnalyticsRemedialPanelProps> = ({
  project,
  submissions,
  loading,
  lang,
  isDemoMode,
  onRefresh,
  onAddRemedialQuestions,
}) => {
  const isRtl = lang === 'ar';
  const [sortBy, setSortBy] = useState<'accuracy' | 'score' | 'name'>('accuracy');
  const [useDemoSampleData, setUseDemoSampleData] = useState(false);
  const [remedialAdded, setRemedialAdded] = useState(false);

  const demoPreviewSubmissions = useMemo<SharedSubmission[]>(() => {
    const cleanTitle = stripAdaptedTitleSuffix(project.title) || project.title;
    return [
      {
        id: 'demo_sub_1',
        shareToken: 'demo',
        projectId: project.id,
        studentName: isRtl ? 'محمد حسن' : 'Mohammed Hassan',
        activityType: 'competition',
        activityTitle: cleanTitle,
        score: 95,
        totalItems: 5,
        elapsedSeconds: 82,
        accuracyPct: 100,
      },
      {
        id: 'demo_sub_2',
        shareToken: 'demo',
        projectId: project.id,
        studentName: isRtl ? 'فاطمة علي' : 'Fatima Ali',
        activityType: 'competition',
        activityTitle: cleanTitle,
        score: 80,
        totalItems: 5,
        elapsedSeconds: 96,
        accuracyPct: 80,
      },
      {
        id: 'demo_sub_3',
        shareToken: 'demo',
        projectId: project.id,
        studentName: isRtl ? 'يوسف كريم' : 'Yusuf Karim',
        activityType: 'game',
        activityTitle: cleanTitle,
        score: 55,
        totalItems: 5,
        elapsedSeconds: 118,
        accuracyPct: 60,
      },
      {
        id: 'demo_sub_4',
        shareToken: 'demo',
        projectId: project.id,
        studentName: isRtl ? 'زينب مهدي' : 'Zainab Mahdi',
        activityType: 'competition',
        activityTitle: cleanTitle,
        score: 40,
        totalItems: 5,
        elapsedSeconds: 134,
        accuracyPct: 40,
      },
    ];
  }, [project.id, project.title, isRtl]);

  const effectiveSubmissions = useMemo(() => {
    if (submissions.length > 0) return submissions;
    return useDemoSampleData ? demoPreviewSubmissions : [];
  }, [submissions, useDemoSampleData, demoPreviewSubmissions]);

  const stats = useMemo(() => {
    const count = effectiveSubmissions.length;
    if (count === 0) {
      return {
        count: 0,
        avgAccuracy: 0,
        masteryCount: 0,
        proficientCount: 0,
        needsSupportCount: 0,
        topScore: 0,
        lowScorers: [] as SharedSubmission[],
      };
    }
    const avgAccuracy = Math.round(
      effectiveSubmissions.reduce((acc, s) => acc + (Number(s.accuracyPct) || 0), 0) / count
    );
    const masteryCount = effectiveSubmissions.filter((s) => (s.accuracyPct || 0) >= 80).length;
    const proficientCount = effectiveSubmissions.filter(
      (s) => (s.accuracyPct || 0) >= 60 && (s.accuracyPct || 0) < 80
    ).length;
    const needsSupportCount = effectiveSubmissions.filter((s) => (s.accuracyPct || 0) < 60).length;
    const topScore = Math.max(...effectiveSubmissions.map((s) => Number(s.score) || 0));
    const lowScorers = effectiveSubmissions.filter((s) => (s.accuracyPct || 0) < 70);
    return {
      count,
      avgAccuracy,
      masteryCount,
      proficientCount,
      needsSupportCount,
      topScore,
      lowScorers,
    };
  }, [effectiveSubmissions]);

  const sortedSubmissions = useMemo(() => {
    return [...effectiveSubmissions].sort((a, b) => {
      if (sortBy === 'accuracy') return (a.accuracyPct || 0) - (b.accuracyPct || 0);
      if (sortBy === 'score') return (b.score || 0) - (a.score || 0);
      return (a.studentName || '').localeCompare(b.studentName || '');
    });
  }, [effectiveSubmissions, sortBy]);

  // Build targeted remedial questions from lesson objectives & higher-difficulty / core question bank items
  const remedialItems = useMemo<RemedialDraftItem[]>(() => {
    const items: RemedialDraftItem[] = [];
    const bank = project.questionBank || [];
    const objectives = project.lessonPlan?.objectives || [];

    // Prioritize challenging or core conceptual questions as guided remedial practice
    const prioritizedBank = [...bank].sort((a, b) => {
      const aHard = a.difficulty === 'hard' || a.difficulty === 'medium' ? 0 : 1;
      const bHard = b.difficulty === 'hard' || b.difficulty === 'medium' ? 0 : 1;
      return aHard - bHard;
    });

    prioritizedBank.slice(0, 3).forEach((q, idx) => {
      items.push({
        id: `rem_q_${idx}_${q.id || idx}`,
        question: q.question,
        hint: isRtl
          ? `تلميح إرشادي: راجع المفهوم الأساسي المرتبط بـ (${q.bloomLevel || project.subject}) ثم أجب بخطوتين.`
          : `Guided hint: Review the core concept (${q.bloomLevel || project.subject}) before answering.`,
        answer: q.answer,
        focusArea: q.bloomLevel || (isRtl ? 'تعزيز الفهم' : 'Core Mastery'),
      });
    });

    // Complement with objective-based reinforcement prompts up to 4 items
    objectives.slice(0, Math.max(1, 4 - items.length)).forEach((obj, idx) => {
      if (items.length >= 4) return;
      items.push({
        id: `rem_obj_${idx}`,
        question: isRtl
          ? `اشرح بأسلوبك مع مثال تطبيقي: ${obj.text}`
          : `Explain in your own words with an example: ${obj.text}`,
        hint: isRtl
          ? 'اذكر الفكرة الرئيسة أولًا ثم اربطها بمثال من الدرس.'
          : 'State the main idea first, then connect it to an example from the lesson.',
        answer: isRtl
          ? `إجابة نموذجية تستوفي هدف الدرس: ${obj.text}`
          : `Model answer addressing objective: ${obj.text}`,
        focusArea:
          obj.domain === 'cognitive'
            ? isRtl
              ? 'هدف معرفي'
              : 'Cognitive Objective'
            : obj.domain === 'skill'
            ? isRtl
              ? 'هدف مهاري'
              : 'Skill Objective'
            : obj.domain === 'affective'
            ? isRtl
              ? 'هدف وجداني'
              : 'Affective Objective'
            : isRtl
            ? 'هدف تعليمي'
            : 'Lesson Objective',
      });
    });

    return items;
  }, [project, isRtl]);

  const handleExportGradebookCsv = () => {
    if (effectiveSubmissions.length === 0) return;
    const headers = isRtl
      ? ['اسم الطالب', 'نوع النشاط', 'الإجابات الصحيحة', 'إجمالي الأسئلة', 'النقاط', 'نسبة الدقة (%)', 'التصنيف']
      : ['Student Name', 'Activity', 'Correct', 'Total', 'Score', 'Accuracy (%)', 'Status'];

    const rows = sortedSubmissions.map((sub) => {
      const pct = Number(sub.accuracyPct) || 0;
      const band =
        pct >= 80
          ? isRtl
            ? 'متقن'
            : 'Mastered'
          : pct >= 60
          ? isRtl
            ? 'متوسط'
            : 'Developing'
          : isRtl
          ? 'يحتاج دعمًا علاجيًا'
          : 'Needs Support';
      const totalItems = Math.max(1, Number(sub.totalItems) || 5);
      const correctCount = Math.round((pct / 100) * totalItems);
      return [
        sub.studentName,
        sub.activityTitle || sub.activityType,
        correctCount,
        totalItems,
        sub.score,
        pct,
        band,
      ]
        .map(neutralizeCsvCell)
        .join(',');
    });

    const csv = `\uFEFF${headers.map(neutralizeCsvCell).join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeTitle = (stripAdaptedTitleSuffix(project.title) || 'Lesson')
      .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_')
      .slice(0, 42);
    a.href = url;
    a.download = `Student_Grades_${safeTitle}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const handlePrintRemedialWorksheet = () => {
    if (remedialItems.length === 0) return;
    const cleanTitle = stripAdaptedTitleSuffix(project.title) || project.title;
    const html = `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(isRtl ? `ورقة عمل علاجية — ${cleanTitle}` : `Remedial Worksheet — ${cleanTitle}`)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: "IBM Plex Sans Arabic", "Tajawal", Arial, sans-serif; color: #0B1F3A; margin: 0; }
    .hdr { background: #0B1F3A; color: #fff; padding: 16px 20px; border-radius: 10px; border-bottom: 4px solid #C6A253; }
    .hdr h1 { margin: 4px 0 0; font-size: 18pt; }
    .hdr p { margin: 0; font-size: 10pt; color: #E5C87B; font-weight: 700; }
    .meta { display: flex; justify-content: space-between; margin: 14px 0 18px; font-size: 10pt; border-bottom: 1px solid #CBD5E1; padding-bottom: 10px; }
    .card { border: 1px solid #CBD5E1; border-radius: 10px; padding: 14px 16px; margin-bottom: 14px; page-break-inside: avoid; }
    .q-title { font-weight: 800; font-size: 11.5pt; margin: 0 0 6px; }
    .hint { font-size: 9.5pt; color: #475569; background: #F8FAFC; padding: 6px 10px; border-radius: 6px; margin: 0 0 12px; }
    .lines { border-bottom: 1px dashed #94A3B8; height: 24px; margin-bottom: 6px; }
  </style>
</head>
<body>
  <div class="hdr">
    <p>${escapeHtml(isRtl ? 'نشاط علاجي وتعزيزي موجه' : 'Targeted Remedial Practice Sheet')} · ${escapeHtml(project.subject)}</p>
    <h1>${escapeHtml(cleanTitle)}</h1>
  </div>
  <div class="meta">
    <span>${escapeHtml(isRtl ? 'اسم الطالب: ........................................' : 'Student Name: ....................................')}</span>
    <span>${escapeHtml(isRtl ? 'الصف:' : 'Grade:')} ${escapeHtml(project.grade || '........')}</span>
  </div>
  ${remedialItems
    .map(
      (item, idx) => `
    <div class="card">
      <p class="q-title">${idx + 1}. ${escapeHtml(item.question)}</p>
      <p class="hint">${escapeHtml(item.hint)}</p>
      <div class="lines"></div>
      <div class="lines"></div>
    </div>
  `
    )
    .join('')}
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      document.body.removeChild(iframe);
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 800);
      }
    }, 280);
  };

  const handleInsertRemedialIntoBank = () => {
    if (remedialItems.length === 0) return;
    const newQuestions: QuestionBankItem[] = remedialItems.map((item, idx) => ({
      id: `remedial_${Date.now()}_${idx}`,
      type: 'short_answer',
      bloomLevel: 'apply',
      difficulty: 'easy',
      question: `[${isRtl ? 'سؤال علاجي' : 'Remedial'}] ${item.question}`,
      answer: item.answer,
      explanation: item.hint,
      origin: 'ai_suggestion',
    }));
    onAddRemedialQuestions(newQuestions);
    setRemedialAdded(true);
    window.setTimeout(() => setRemedialAdded(false), 3500);
  };

  const masteryPct = stats.count > 0 ? Math.round((stats.masteryCount / stats.count) * 100) : 0;
  const proficientPct =
    stats.count > 0 ? Math.round((stats.proficientCount / stats.count) * 100) : 0;
  const supportPct =
    stats.count > 0 ? Math.max(0, 100 - masteryPct - proficientPct) : 0;

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 transition-colors">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
            <h3 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-white">
              {isRtl
                ? 'تحليل أداء الطلاب والنشاط العلاجي التلقائي'
                : 'Student Performance Analytics & Remedial Generator'}
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isRtl
              ? 'رصد دقيق لنتائج الطلاب في المسابقات والألعاب، تحديد الطلاب المحتاجين للدعم، وتوليد ورقة عمل علاجية بضغطة زر.'
              : 'Track quiz & game mastery, identify students needing support, export gradebooks, and generate remedial practice in one click.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isDemoMode && (
            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{isRtl ? 'تحديث النتائج' : 'Refresh Results'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={effectiveSubmissions.length === 0}
            onClick={handleExportGradebookCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold disabled:opacity-45 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isRtl ? 'تصدير كشف الدرجات (Excel/CSV)' : 'Export Gradebook CSV'}</span>
          </button>
        </div>
      </div>

      {effectiveSubmissions.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950/50 text-center space-y-3">
          <Users className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="space-y-1 max-w-md mx-auto">
            <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">
              {isRtl
                ? 'لا توجد مشاركات مسجّلة للطلاب في هذا الدرس بعد'
                : 'No student submissions recorded for this lesson yet'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isRtl
                ? 'شارك رمز QR للدرس أو المسابقة مع طلابك وستظهر هنا تحليلات الأداء تلقائيًا، أو يمكنك معاينة نموذج تحليلات الآن.'
                : 'Share the lesson or quiz QR code with students to collect live results, or preview with sample classroom data.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setUseDemoSampleData(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)]"
          >
            <Sparkles className="w-3.5 h-3.5 text-[var(--brand-accent-strong)]" />
            <span>{isRtl ? 'معاينة لوحة التحليلات ببيانات تجريبية' : 'Preview with Sample Data'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {submissions.length === 0 && useDemoSampleData && (
            <div className="px-3.5 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
              <span>
                {isRtl
                  ? 'تعرض هذه اللوحة بيانات معاينة تجريبية لتوضيح شكل التقرير — ستُستبدل تلقائيًا بنتائج طلابك الحقيقية فور مشاركتهم.'
                  : 'Showing preview sample data — automatically replaced once real student submissions arrive.'}
              </span>
              <button
                type="button"
                onClick={() => setUseDemoSampleData(false)}
                className="font-bold underline shrink-0"
              >
                {isRtl ? 'إخفاء المعاينة' : 'Hide'}
              </button>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/60">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isRtl ? 'إجمالي المشاركين' : 'Participants'}
              </p>
              <p className="text-2xl font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white mt-0.5">
                {stats.count}
              </p>
            </div>
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/60">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isRtl ? 'متوسط الإتقان' : 'Average Accuracy'}
              </p>
              <p className="text-2xl font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white mt-0.5">
                {stats.avgAccuracy}%
              </p>
            </div>
            <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/25">
              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                {isRtl ? 'متقنون (≥ 80%)' : 'Mastered (≥ 80%)'}
              </p>
              <p className="text-2xl font-extrabold font-mono-num tabular-nums text-emerald-800 dark:text-emerald-300 mt-0.5">
                {stats.masteryCount}
              </p>
            </div>
            <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25">
              <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                {isRtl ? 'يحتاجون دعمًا (< 60%)' : 'Need Support (< 60%)'}
              </p>
              <p className="text-2xl font-extrabold font-mono-num tabular-nums text-amber-900 dark:text-amber-200 mt-0.5">
                {stats.needsSupportCount}
              </p>
            </div>
          </div>

          {/* Mastery Distribution Bar */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#0B1F3A] dark:text-slate-200">
                {isRtl ? 'توزيع مستويات الإتقان الصفي' : 'Class Mastery Distribution'}
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-mono-num tabular-nums">
                {isRtl
                  ? `متقن ${masteryPct}% · متوسط ${proficientPct}% · يحتاج دعمًا ${supportPct}%`
                  : `Mastered ${masteryPct}% · Developing ${proficientPct}% · Support ${supportPct}%`}
              </span>
            </div>
            <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
              {masteryPct > 0 && (
                <div className="bg-emerald-600 h-full transition-all" style={{ width: `${masteryPct}%` }} />
              )}
              {proficientPct > 0 && (
                <div className="bg-amber-400 h-full transition-all" style={{ width: `${proficientPct}%` }} />
              )}
              {supportPct > 0 && (
                <div className="bg-rose-500 h-full transition-all" style={{ width: `${supportPct}%` }} />
              )}
            </div>
          </div>

          {/* Sortable Student Roster Table */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'تفاصيل أداء الطلاب' : 'Student Performance Breakdown'}
              </p>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px]">
                {(
                  [
                    { id: 'accuracy' as const, ar: 'الأكثر احتياجًا للدعم', en: 'Needs Support First' },
                    { id: 'score' as const, ar: 'الأعلى نقاطًا', en: 'Top Score' },
                    { id: 'name' as const, ar: 'الاسم', en: 'Name' },
                  ]
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSortBy(s.id)}
                    className={`px-2.5 py-1 rounded-md font-bold transition-colors ${
                      sortBy === s.id
                        ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {isRtl ? s.ar : s.en}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#F7F9FC] dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-3 text-start font-bold">{isRtl ? 'الطالب' : 'Student'}</th>
                    <th className="py-2.5 px-3 text-start font-bold">{isRtl ? 'الإجابات' : 'Correct'}</th>
                    <th className="py-2.5 px-3 text-start font-bold">{isRtl ? 'النقاط' : 'Score'}</th>
                    <th className="py-2.5 px-3 text-start font-bold">{isRtl ? 'الدقة' : 'Accuracy'}</th>
                    <th className="py-2.5 px-3 text-start font-bold">{isRtl ? 'التوصية' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sortedSubmissions.map((sub) => {
                    const pct = Number(sub.accuracyPct) || 0;
                    const totalItems = Math.max(1, Number(sub.totalItems) || 5);
                    const correctCount = Math.round((pct / 100) * totalItems);
                    const needsSupport = pct < 60;
                    const mastered = pct >= 80;
                    return (
                      <tr key={sub.id} className="hover:bg-[#F7F9FC] dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-bold text-[#0B1F3A] dark:text-slate-100">
                          {sub.studentName}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num tabular-nums text-slate-600 dark:text-slate-300">
                          {correctCount} / {totalItems}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num tabular-nums font-bold text-[#0B1F3A] dark:text-slate-100">
                          {sub.score}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num tabular-nums font-extrabold">
                          <span
                            className={
                              mastered
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : needsSupport
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {pct}%
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex items-center gap-1 font-bold ${
                              mastered
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : needsSupport
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {mastered ? (
                              <Award className="w-3.5 h-3.5" />
                            ) : needsSupport ? (
                              <AlertTriangle className="w-3.5 h-3.5" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {mastered
                                ? isRtl
                                  ? 'متقن'
                                  : 'Mastered'
                                : needsSupport
                                ? isRtl
                                  ? 'دعم علاجي موصى به'
                                  : 'Remedial Recommended'
                                : isRtl
                                ? 'تعزيز بسيط'
                                : 'Developing'}
                            </span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Targeted Remedial Activity Generator */}
      {remedialItems.length > 0 && (
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                <span>
                  {isRtl
                    ? 'نشاط علاجي جاهز لتعزيز نقاط الضعف'
                    : 'Ready-to-Use Remedial Practice Pack'}
                </span>
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {stats.lowScorers.length > 0
                  ? isRtl
                    ? `مقترح لـ ${stats.lowScorers.length} طالب يحتاجون دعمًا إضافيًا (${stats.lowScorers.map((s) => s.studentName).slice(0, 3).join('، ')}).`
                    : `Recommended for ${stats.lowScorers.length} student(s) needing extra support.`
                  : isRtl
                  ? 'أسئلة علاجية مُبسّطة مع تلميحات إرشادية مشتقة تلقائيًا من أهداف الدرس وبنك الأسئلة.'
                  : 'Guided reinforcement questions with hints automatically built from lesson objectives and question bank.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handlePrintRemedialWorksheet}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] transition-colors"
              >
                <Printer className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                <span>{isRtl ? 'طباعة ورقة عمل علاجية (A4)' : 'Print Remedial Sheet (A4)'}</span>
              </button>

              <button
                type="button"
                onClick={handleInsertRemedialIntoBank}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] transition-colors"
              >
                {remedialAdded ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <PlusCircle className="w-3.5 h-3.5 text-[var(--brand-accent-strong)]" />
                )}
                <span>
                  {remedialAdded
                    ? isRtl
                      ? 'تمت الإضافة لبنك الأسئلة ✓'
                      : 'Added to Question Bank ✓'
                    : isRtl
                    ? 'إضافة لبنك الأسئلة'
                    : 'Add to Question Bank'}
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {remedialItems.map((item, idx) => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/50 space-y-1"
              >
                <p className="text-[11px] font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                  {idx + 1}. {item.focusArea}
                </p>
                <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 leading-relaxed">
                  {item.question}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {item.hint}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
