import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  RotateCw,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import type { AppLanguage, LessonProject, SharedSubmission } from '../types/lesson';
import {
  loadFlashcardProgress,
  saveFlashcardProgress,
  type StudyFlashcardItem,
} from '../utils/flashcardDeckBuilder';

export interface WeakTopicInsight {
  label: string;
  missCount: number;
  missRatePct: number;
  priority: 'high' | 'medium';
  matchedAnswer?: string;
}

export function analyzeClassWeakTopics(
  submissions: SharedSubmission[],
  project?: LessonProject
): {
  weakTopics: WeakTopicInsight[];
  masteryTiers: { mastered: number; developing: number; needsSupport: number };
  avgAccuracy: number;
  submissionsWithDiagnostics: number;
} {
  const total = submissions.length;
  if (total === 0) {
    return {
      weakTopics: [],
      masteryTiers: { mastered: 0, developing: 0, needsSupport: 0 },
      avgAccuracy: 0,
      submissionsWithDiagnostics: 0,
    };
  }

  let mastered = 0;
  let developing = 0;
  let needsSupport = 0;
  let accSum = 0;
  let submissionsWithDiagnostics = 0;
  const missMap = new Map<string, number>();

  for (const sub of submissions) {
    const acc = Number(sub.accuracyPct) || 0;
    accSum += acc;
    if (acc >= 85) mastered += 1;
    else if (acc >= 60) developing += 1;
    else needsSupport += 1;

    if (Array.isArray(sub.missedItems) && sub.missedItems.length > 0) {
      submissionsWithDiagnostics += 1;
      const seenInSub = new Set<string>();
      for (const rawItem of sub.missedItems) {
        const cleaned = String(rawItem || '').trim().slice(0, 140);
        if (!cleaned || seenInSub.has(cleaned)) continue;
        seenInSub.add(cleaned);
        missMap.set(cleaned, (missMap.get(cleaned) || 0) + 1);
      }
    }
  }

  const questionLookup = new Map<string, string>();
  if (project) {
    for (const q of project.questionBank || []) {
      const promptKey = (q.question || '').trim().slice(0, 140);
      if (promptKey && q.answer) {
        questionLookup.set(promptKey, q.answer);
      }
    }
    for (const cq of project.electronicCompetition?.questions || []) {
      const promptKey = (cq.prompt || '').trim().slice(0, 140);
      if (promptKey && cq.pedagogicalFeedback) {
        questionLookup.set(promptKey, cq.pedagogicalFeedback);
      }
    }
    for (const c of project.analysis?.concepts || []) {
      if (c.term && c.definition) {
        questionLookup.set(c.term.trim().slice(0, 140), c.definition);
      }
    }
  }

  const denominator = Math.max(1, submissionsWithDiagnostics || total);
  const weakTopics: WeakTopicInsight[] = Array.from(missMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([label, missCount]) => {
      const missRatePct = Math.min(100, Math.round((missCount / denominator) * 100));
      let matchedAnswer = questionLookup.get(label);
      if (!matchedAnswer) {
        for (const [key, val] of questionLookup.entries()) {
          if (key.includes(label.slice(0, 32)) || label.includes(key.slice(0, 32))) {
            matchedAnswer = val;
            break;
          }
        }
      }
      return {
        label,
        missCount,
        missRatePct,
        priority: missRatePct >= 40 || missCount >= 3 ? 'high' : 'medium',
        matchedAnswer,
      };
    });

  return {
    weakTopics,
    masteryTiers: { mastered, developing, needsSupport },
    avgAccuracy: Math.round(accSum / total),
    submissionsWithDiagnostics,
  };
}

interface ClassroomDiagnosticsPanelProps {
  project: LessonProject;
  submissions: SharedSubmission[];
  lang: AppLanguage;
  onOpenFlashcards?: () => void;
  onNotify?: (message: string) => void;
}

export const ClassroomDiagnosticsPanel: React.FC<ClassroomDiagnosticsPanelProps> = ({
  project,
  submissions,
  lang,
  onOpenFlashcards,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const [generatedCount, setGeneratedCount] = useState<number | null>(null);

  const analysis = useMemo(
    () => analyzeClassWeakTopics(submissions, project),
    [submissions, project]
  );

  if (submissions.length === 0) return null;

  const totalSubs = submissions.length;
  const masteredPct = Math.round((analysis.masteryTiers.mastered / totalSubs) * 100);
  const developingPct = Math.round((analysis.masteryTiers.developing / totalSubs) * 100);
  const supportPct = Math.max(0, 100 - masteredPct - developingPct);

  const handleGenerateRemedialFlashcards = () => {
    const existingProgress = loadFlashcardProgress(project.id);
    const existingTerms = new Set(
      existingProgress.customCards.map((c) => c.term.trim().toLowerCase())
    );

    const targets =
      analysis.weakTopics.length > 0
        ? analysis.weakTopics.slice(0, 6)
        : (project.questionBank || []).slice(0, 4).map((q) => ({
            label: (q.question || '').slice(0, 130),
            missCount: 1,
            missRatePct: 50,
            priority: 'medium' as const,
            matchedAnswer: q.answer,
          }));

    const newCards: StudyFlashcardItem[] = [];
    targets.forEach((topic, idx) => {
      const normalized = topic.label.trim().toLowerCase();
      if (!normalized || existingTerms.has(normalized)) return;
      existingTerms.add(normalized);
      newCards.push({
        id: `remedial_${Date.now()}_${idx}`,
        category: 'quiz_prep',
        term: topic.label,
        definition:
          topic.matchedAnswer ||
          (isRtl
            ? `مراجعة علاجية مركّزة: راجع هذا المفهوم من ملخص درس «${project.title}» وتأكد من فهم الدليل والتطبيق العملي.`
            : `Targeted remedial review: revisit this concept from "${project.title}" and confirm the core evidence and application.`),
        hint: isRtl
          ? `أخطأ فيه ${topic.missCount} من الطلبة (${topic.missRatePct}%)`
          : `Missed by ${topic.missCount} students (${topic.missRatePct}%)`,
        isCustom: true,
      });
    });

    if (newCards.length > 0) {
      const nextConfidence = { ...existingProgress.confidenceById };
      for (const card of newCards) {
        nextConfidence[card.id] = 'hard';
      }
      saveFlashcardProgress(project.id, {
        ...existingProgress,
        customCards: [...newCards, ...existingProgress.customCards],
        confidenceById: nextConfidence,
      });
    }

    setGeneratedCount(newCards.length > 0 ? newCards.length : targets.length);
    onNotify?.(
      isRtl
        ? `تمت إضافة ${newCards.length || targets.length} بطاقة مراجعة علاجية لأكثر نقاط الضعف شيوعًا في الصف.`
        : `Added ${newCards.length || targets.length} targeted remedial flashcards for top classroom weak spots.`
    );
    if (onOpenFlashcards) {
      onOpenFlashcards();
    }
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="bg-[#F7F9FC] dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#A58032] shrink-0" />
            <h4 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl
                ? 'خريطة تشخيص نقاط القوة والضعف للصف'
                : 'Classroom Mastery & Weak-Topic Diagnostics'}
            </h4>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isRtl
              ? 'توزيع مستويات إتقان الطلبة وأكثر الأسئلة والمفاهيم التي تحتاج إلى مراجعة علاجية قبل الاختبار.'
              : 'Distribution of student mastery levels and the most frequently missed items needing targeted review.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateRemedialFlashcards}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#E5C97B]" />
          <span>
            {isRtl
              ? 'ولّد بطاقات مراجعة علاجية للأخطاء الشائعة'
              : 'Generate Remedial Flashcards'}
          </span>
        </button>
      </div>

      {/* Mastery Tiers Distribution Bar */}
      <div className="space-y-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 tabular-nums">
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {isRtl
                  ? `متقن (85%+): ${analysis.masteryTiers.mastered} (${masteredPct}%)`
                  : `Mastered (85%+): ${analysis.masteryTiers.mastered} (${masteredPct}%)`}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-400">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>
                {isRtl
                  ? `قيد التطور (60–84%): ${analysis.masteryTiers.developing} (${developingPct}%)`
                  : `Developing (60–84%): ${analysis.masteryTiers.developing} (${developingPct}%)`}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold text-rose-700 dark:text-rose-400">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                {isRtl
                  ? `يحتاج دعمًا (<60%): ${analysis.masteryTiers.needsSupport} (${supportPct}%)`
                  : `Needs Support (<60%): ${analysis.masteryTiers.needsSupport} (${supportPct}%)`}
              </span>
            </span>
          </div>
          <span className="text-xs font-extrabold tabular-nums text-[#0B1F3A] dark:text-slate-200">
            {isRtl ? `متوسط الصف: ${analysis.avgAccuracy}%` : `Class Avg: ${analysis.avgAccuracy}%`}
          </span>
        </div>

        <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
          {masteredPct > 0 && (
            <div className="bg-emerald-600 h-full" style={{ width: `${masteredPct}%` }} />
          )}
          {developingPct > 0 && (
            <div className="bg-amber-500 h-full" style={{ width: `${developingPct}%` }} />
          )}
          {supportPct > 0 && (
            <div className="bg-rose-600 h-full" style={{ width: `${supportPct}%` }} />
          )}
        </div>
      </div>

      {/* Top Missed Questions / Concepts */}
      {analysis.weakTopics.length > 0 ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-rose-600" />
              <span>
                {isRtl
                  ? `أكثر الأسئلة والمفاهيم التي أخطأ فيها الطلبة (${analysis.weakTopics.length})`
                  : `Most Frequently Missed Questions & Concepts (${analysis.weakTopics.length})`}
              </span>
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              {isRtl
                ? `مبني على ${analysis.submissionsWithDiagnostics} مشاركة مفصّلة`
                : `Based on ${analysis.submissionsWithDiagnostics} detailed submissions`}
            </span>
          </div>

          <div className="divide-y divide-slate-200/80 dark:divide-slate-800 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            {analysis.weakTopics.map((topic, idx) => (
              <div key={`${topic.label}_${idx}`} className="p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 leading-relaxed flex-1 min-w-0">
                    <span className="font-mono-num text-slate-400 me-1.5">{idx + 1}.</span>
                    {topic.label}
                  </p>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] font-bold tabular-nums">
                    <span
                      className={
                        topic.priority === 'high'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }
                    >
                      {topic.priority === 'high'
                        ? isRtl
                          ? 'أولوية علاجية عالية'
                          : 'High Priority'
                        : isRtl
                        ? 'للمراجعة السريعة'
                        : 'Needs Review'}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="text-slate-600 dark:text-slate-300">
                      {isRtl
                        ? `${topic.missCount} أخطاء (${topic.missRatePct}%)`
                        : `${topic.missCount} misses (${topic.missRatePct}%)`}
                    </span>
                  </div>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full ${
                      topic.priority === 'high' ? 'bg-rose-600' : 'bg-amber-500'
                    }`}
                    style={{ width: `${Math.max(10, topic.missRatePct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span>
            {isRtl
              ? 'ستظهر هنا الأسئلة التي يخطئ فيها الطلبة تلقائيًا فور إرسالهم نتائج جديدة من المسابقة أو اللعبة التفاعلية.'
              : 'Specific missed questions will appear here automatically as students submit new game or competition attempts.'}
          </span>
          {onOpenFlashcards && (
            <button
              type="button"
              onClick={onOpenFlashcards}
              className="inline-flex items-center gap-1 font-bold text-[#14532D] dark:text-emerald-400 hover:underline whitespace-nowrap"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>{isRtl ? 'فتح بطاقات المراجعة' : 'Open Flashcards'}</span>
            </button>
          )}
        </div>
      )}

      {generatedCount !== null && (
        <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            {isRtl
              ? `تم تجهيز ${generatedCount} بطاقة علاجية بنجاح داخل استوديو بطاقات المراجعة.`
              : `${generatedCount} remedial flashcards are ready inside Flashcard Review Studio.`}
          </span>
        </p>
      )}
    </div>
  );
};
