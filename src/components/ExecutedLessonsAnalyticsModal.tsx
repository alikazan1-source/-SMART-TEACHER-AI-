import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  Copy,
  Download,
  FileQuestion,
  Layers,
  Loader2,
  PieChart,
  Search,
  Sparkles,
  Tag,
  Target,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import type { WorkspaceTab } from './ProjectWorkspace';
import {
  computeExecutedLessonsAnalytics,
  isLessonSummaryOnly,
  type BloomTierKey,
  type ConceptTagStat,
  type DifficultyLevelKey,
  type ObjectiveDomainKey,
} from '../utils/lessonAnalyticsAggregator';

export interface ExecutedLessonsAnalyticsModalProps {
  open: boolean;
  projects: LessonProject[];
  lang: AppLanguage;
  onClose: () => void;
  onHydrateProjects?: (targets: LessonProject[]) => Promise<LessonProject[]>;
  onOpenProject?: (project: LessonProject, tab?: WorkspaceTab) => void;
}

type AnalyticsTabId = 'overview' | 'objectives' | 'difficulty' | 'concepts';

interface DonutSegment {
  key: string;
  label: string;
  value: number;
  percentage: number;
  color: string;
}

const DOMAIN_META: Record<
  ObjectiveDomainKey,
  { ar: string; en: string; color: string; barClass: string; badgeClass: string }
> = {
  cognitive: {
    ar: 'معرفي',
    en: 'Cognitive',
    color: '#0B1F3A',
    barClass: 'bg-[#0B1F3A] dark:bg-sky-400',
    badgeClass: 'text-[#0B1F3A] dark:text-sky-300',
  },
  skill: {
    ar: 'مهاري / تطبيقي',
    en: 'Skill-Based',
    color: '#0F766E',
    barClass: 'bg-teal-600 dark:bg-teal-400',
    badgeClass: 'text-teal-700 dark:text-teal-300',
  },
  affective: {
    ar: 'وجداني / قيمي',
    en: 'Affective',
    color: '#C6A253',
    barClass: 'bg-[#C6A253] dark:bg-[#D8BA75]',
    badgeClass: 'text-[#9E782B] dark:text-[#D8BA75]',
  },
  general: {
    ar: 'مستخرج / عام',
    en: 'Extracted / General',
    color: '#64748B',
    barClass: 'bg-slate-500 dark:bg-slate-400',
    badgeClass: 'text-slate-600 dark:text-slate-300',
  },
};

const DIFFICULTY_META: Record<
  DifficultyLevelKey,
  { ar: string; en: string; color: string; barClass: string; softClass: string; textClass: string }
> = {
  easy: {
    ar: 'سهل',
    en: 'Easy',
    color: '#10B981',
    barClass: 'bg-emerald-500',
    softClass: 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70',
    textClass: 'text-emerald-700 dark:text-emerald-300',
  },
  medium: {
    ar: 'متوسط',
    en: 'Medium',
    color: '#D97706',
    barClass: 'bg-amber-500',
    softClass: 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70',
    textClass: 'text-amber-700 dark:text-amber-300',
  },
  hard: {
    ar: 'صعب / متقدم',
    en: 'Hard / Challenge',
    color: '#E11D48',
    barClass: 'bg-rose-500',
    softClass: 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70',
    textClass: 'text-rose-700 dark:text-rose-300',
  },
};

const BLOOM_META: Record<BloomTierKey, { ar: string; en: string; color: string }> = {
  remember: { ar: 'التذكّر', en: 'Remember', color: '#64748B' },
  understand: { ar: 'الفهم والاستيعاب', en: 'Understand', color: '#2563EB' },
  apply: { ar: 'التطبيق', en: 'Apply', color: '#0D9488' },
  analyze: { ar: 'التحليل', en: 'Analyze', color: '#C6A253' },
  evaluate: { ar: 'التقويم والحكم', en: 'Evaluate', color: '#7C3AED' },
  create: { ar: 'الإبداع والتركيب', en: 'Create', color: '#E11D48' },
};

const QTYPE_LABEL: Record<
  'mcq' | 'true_false' | 'fill_blank' | 'short_answer' | 'competition',
  { ar: string; en: string }
> = {
  mcq: { ar: 'اختيار من متعدد', en: 'Multiple Choice' },
  true_false: { ar: 'صح أو خطأ', en: 'True / False' },
  fill_blank: { ar: 'أكمل الفراغ', en: 'Fill in the Blank' },
  short_answer: { ar: 'إجابة قصيرة / مقالي', en: 'Short Answer' },
  competition: { ar: 'أسئلة المسابقات', en: 'Competition Rounds' },
};

const SvgDonutChart: React.FC<{
  segments: DonutSegment[];
  centerValue: string | number;
  centerLabel: string;
  size?: number;
}> = ({ segments, centerValue, centerLabel, size = 148 }) => {
  const strokeWidth = 20;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = segments.reduce((sum, s) => sum + s.value, 0);

  let cumulativeOffset = 0;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-100 dark:text-slate-800"
        />
        {total > 0 &&
          segments
            .filter((seg) => seg.value > 0)
            .map((seg) => {
              const fraction = seg.value / total;
              const dashLen = Math.max(0, fraction * circumference - 2);
              const dashArray = `${dashLen} ${circumference}`;
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += fraction * circumference;
              return (
                <circle
                  key={seg.key}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={dashArray}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                  className="transition-all duration-500"
                >
                  <title>{`${seg.label}: ${seg.value} (${seg.percentage}%)`}</title>
                </circle>
              );
            })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3 pointer-events-none">
        <span className="text-xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white leading-none">
          {centerValue}
        </span>
        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-1 leading-tight">
          {centerLabel}
        </span>
      </div>
    </div>
  );
};

export const ExecutedLessonsAnalyticsModal: React.FC<ExecutedLessonsAnalyticsModalProps> = ({
  open,
  projects,
  lang,
  onClose,
  onHydrateProjects,
  onOpenProject,
}) => {
  const isRtl = lang === 'ar';
  const [activeTab, setActiveTab] = useState<AnalyticsTabId>('overview');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [conceptSearch, setConceptSearch] = useState<string>('');
  const [selectedConceptKey, setSelectedConceptKey] = useState<string | null>(null);
  const [hydrating, setHydrating] = useState(false);
  const [hydratedMap, setHydratedMap] = useState<Record<string, LessonProject>>({});
  const [copiedSummary, setCopiedSummary] = useState(false);
  const hydratedAttemptedRef = useRef<Set<string>>(new Set());

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Automatically hydrate any summary-only executed lessons when opened so analytics are complete
  useEffect(() => {
    if (!open || !onHydrateProjects) return;
    const pending = projects.filter(
      (p) =>
        isLessonSummaryOnly(p) &&
        !hydratedMap[p.id] &&
        !hydratedAttemptedRef.current.has(p.id)
    );
    if (pending.length === 0) return;

    pending.forEach((p) => hydratedAttemptedRef.current.add(p.id));
    let cancelled = false;
    setHydrating(true);

    onHydrateProjects(pending)
      .then((hydratedList) => {
        if (cancelled) return;
        setHydratedMap((prev) => {
          const next = { ...prev };
          for (const item of hydratedList) {
            if (item?.id) next[item.id] = item;
          }
          return next;
        });
      })
      .catch(() => {
        // Keep available metrics intact on network hiccup
      })
      .finally(() => {
        if (!cancelled) setHydrating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, projects, onHydrateProjects, hydratedMap]);

  const mergedProjects = useMemo(() => {
    return projects.map((p) => hydratedMap[p.id] || p);
  }, [projects, hydratedMap]);

  const projectById = useMemo(() => {
    const map = new Map<string, LessonProject>();
    for (const p of mergedProjects) {
      map.set(p.id, p);
    }
    return map;
  }, [mergedProjects]);

  const analytics = useMemo(
    () => computeExecutedLessonsAnalytics(mergedProjects, subjectFilter),
    [mergedProjects, subjectFilter]
  );

  const filteredConceptTags = useMemo(() => {
    const q = conceptSearch.trim().toLowerCase();
    if (!q) return analytics.conceptTags;
    return analytics.conceptTags.filter(
      (tag) =>
        tag.label.toLowerCase().includes(q) ||
        (tag.sampleDefinition || '').toLowerCase().includes(q) ||
        tag.lessons.some((l) => l.title.toLowerCase().includes(q))
    );
  }, [analytics.conceptTags, conceptSearch]);

  const selectedConcept: ConceptTagStat | null = useMemo(() => {
    if (selectedConceptKey) {
      const match = analytics.conceptTags.find((c) => c.normalizedKey === selectedConceptKey);
      if (match) return match;
    }
    return filteredConceptTags[0] || null;
  }, [analytics.conceptTags, filteredConceptTags, selectedConceptKey]);

  if (!open) return null;

  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;

  const objectiveDonutSegments: DonutSegment[] = analytics.objectiveDomains.map((d) => ({
    key: d.key,
    label: isRtl ? DOMAIN_META[d.key].ar : DOMAIN_META[d.key].en,
    value: d.count,
    percentage: d.percentage,
    color: DOMAIN_META[d.key].color,
  }));

  const difficultyDonutSegments: DonutSegment[] = analytics.difficultyDistribution.map((d) => ({
    key: d.key,
    label: isRtl ? DIFFICULTY_META[d.key].ar : DIFFICULTY_META[d.key].en,
    value: d.count,
    percentage: d.percentage,
    color: DIFFICULTY_META[d.key].color,
  }));

  const easyPct =
    analytics.difficultyDistribution.find((d) => d.key === 'easy')?.percentage ?? 0;
  const hardPct =
    analytics.difficultyDistribution.find((d) => d.key === 'hard')?.percentage ?? 0;

  const difficultyInsight = (() => {
    if (analytics.totalQuestions === 0) {
      return isRtl
        ? 'لم تُسجَّل أسئلة تقويمية في الدروس المحددة بعد. أنشئ بنك أسئلة أو مسابقة إلكترونية لتحليل مستويات الصعوبة.'
        : 'No assessment questions recorded yet. Generate a question bank or electronic competition to analyze difficulty balance.';
    }
    if (hardPct < 15) {
      return isRtl
        ? `نسبة الأسئلة الصعبة (${hardPct}%) منخفضة نسبيًا — يُنصح بإضافة أسئلة تحليل وتقويم (مستويات عليا) لتنمية التفكير النقدي.`
        : `Challenge questions are relatively low (${hardPct}%) — consider adding higher-order Analysis & Evaluation items to stretch advanced learners.`;
    }
    if (easyPct > 55) {
      return isRtl
        ? `تميل الأسئلة نحو المستوى السهل (${easyPct}%) — يمكنك رفع نسبة الأسئلة المتوسطة والتطبيقية لمزيد من التوازن التقويمي.`
        : `Questions lean heavily toward Easy (${easyPct}%) — increasing Medium/Application items will strengthen formative balance.`;
    }
    return isRtl
      ? 'توزيع مستويات الصعوبة متوازن تربويًا ويجمع بين التدرج المعرفي وأسئلة التحدي.'
      : 'Question difficulty distribution is well balanced across foundational recall, application, and higher-order challenge items.';
  })();

  const maxBloomCount = Math.max(1, ...analytics.bloomDistribution.map((b) => b.count));
  const maxConceptCount = Math.max(1, ...(analytics.conceptTags[0] ? [analytics.conceptTags[0].count] : [1]));
  const maxMatrixVal = Math.max(
    1,
    ...(Object.values(analytics.bloomDifficultyMatrix).flatMap((row) => [
      row.easy,
      row.medium,
      row.hard,
    ]))
  );

  const handleCopySummary = async () => {
    const lines = [
      isRtl
        ? `تقرير التحليلات التفصيلية للدروس المنفذة (${analytics.totalLessons} درس)`
        : `Executed Lessons Detailed Analytics Report (${analytics.totalLessons} lessons)`,
      '',
      isRtl
        ? `• الأهداف التعليمية: ${analytics.totalObjectives} (بمعدل ${analytics.avgObjectivesPerLesson} لكل درس)`
        : `• Learning Objectives: ${analytics.totalObjectives} (avg ${analytics.avgObjectivesPerLesson}/lesson)`,
      ...analytics.objectiveDomains.map(
        (d) =>
          `  - ${isRtl ? DOMAIN_META[d.key].ar : DOMAIN_META[d.key].en}: ${d.count} (${d.percentage}%)`
      ),
      '',
      isRtl
        ? `• أسئلة التقويم: ${analytics.totalQuestions} (بمعدل ${analytics.avgQuestionsPerLesson} لكل درس)`
        : `• Assessment Questions: ${analytics.totalQuestions} (avg ${analytics.avgQuestionsPerLesson}/lesson)`,
      ...analytics.difficultyDistribution.map(
        (d) =>
          `  - ${isRtl ? DIFFICULTY_META[d.key].ar : DIFFICULTY_META[d.key].en}: ${d.count} (${d.percentage}%)`
      ),
      '',
      isRtl
        ? `• وسوم المفاهيم الفريدة: ${analytics.uniqueConceptCount} (${analytics.totalConceptMentions} ورود إجمالي)`
        : `• Unique Concept Tags: ${analytics.uniqueConceptCount} (${analytics.totalConceptMentions} total mentions)`,
      ...analytics.conceptTags
        .slice(0, 10)
        .map((c) => `  - ${c.label}: ${c.count}× (${c.lessonCount} ${isRtl ? 'درس' : 'lesson(s)'})`),
    ];

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Lesson Title',
      'Subject',
      'Grade',
      'Objectives Total',
      'Cognitive',
      'Skill',
      'Affective',
      'Questions Total',
      'Easy',
      'Medium',
      'Hard',
      'Concepts Count',
    ];
    const esc = (v: string | number | undefined) =>
      `"${String(v ?? '').replace(/"/g, '""')}"`;

    const rows = analytics.perLessonRows.map((r) =>
      [
        esc(r.title),
        esc(r.subject),
        esc(r.grade),
        r.objectivesCount,
        r.cognitiveCount,
        r.skillCount,
        r.affectiveCount,
        r.questionsCount,
        r.easyCount,
        r.mediumCount,
        r.hardCount,
        r.conceptsCount,
      ].join(',')
    );

    const csv = `\uFEFF${headers.join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Lesson_Analytics_Breakdown_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const handleJumpToLesson = (lessonId: string, tab: WorkspaceTab = 'hub') => {
    const match = projectById.get(lessonId);
    if (!match || !onOpenProject) return;
    onClose();
    onOpenProject(match, tab);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="executed-analytics-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-[#0B1F3A] text-white flex flex-wrap items-start justify-between gap-4 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <PieChart className="w-5 h-5 text-[#D8BA75] shrink-0" />
              <h2 id="executed-analytics-modal-title" className="text-base sm:text-lg font-extrabold">
                {isRtl
                  ? 'التحليلات التفصيلية للدروس المنفذة'
                  : 'Detailed Executed Lessons Analytics'}
              </h2>
              {hydrating && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#E5C67E]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{isRtl ? 'جارٍ مزامنة تفاصيل الدروس...' : 'Syncing lesson details...'}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {isRtl
                ? 'توزيع الأهداف التعليمية (المجالات ومستويات بلوم)، مستويات صعوبة الأسئلة، ووسوم المفاهيم المتكررة عبر جميع دروسك المنفذة.'
                : 'Distribution of learning objectives (domains & Bloom levels), question difficulty tiers, and recurring concept tags across all executed lessons.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {analytics.subjects.length > 1 && (
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                aria-label={isRtl ? 'تصفية حسب المادة' : 'Filter by subject'}
                className="px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 text-white text-xs font-bold focus:outline-none focus:border-[#D8BA75] [&>option]:text-[#0B1F3A]"
              >
                <option value="all">{isRtl ? 'جميع المواد' : 'All Subjects'}</option>
                {analytics.subjects.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={isRtl ? 'إغلاق' : 'Close'}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Top KPI Strip & View Tabs */}
        <div className="border-b border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/70 shrink-0">
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:rtl:divide-x-reverse divide-slate-200/80 dark:divide-slate-800">
            <div className="px-5 py-3.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {isRtl ? 'الدروس المنفذة' : 'Executed Lessons'}
                </p>
                <p className="text-xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-0.5">
                  {analytics.totalLessons}
                </p>
              </div>
              <BookOpen className="w-4 h-4 text-[#0B1F3A] dark:text-sky-400 shrink-0" />
            </div>

            <div className="px-5 py-3.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {isRtl ? 'الأهداف التعليمية' : 'Learning Objectives'}
                </p>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white">
                    {analytics.totalObjectives}
                  </span>
                  <span className="text-[10.5px] font-semibold font-mono-num text-slate-500 dark:text-slate-400">
                    ({analytics.avgObjectivesPerLesson}/{isRtl ? 'درس' : 'lesson'})
                  </span>
                </div>
              </div>
              <Target className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            </div>

            <div className="px-5 py-3.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {isRtl ? 'أسئلة التقويم والمسابقات' : 'Assessment Questions'}
                </p>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white">
                    {analytics.totalQuestions}
                  </span>
                  <span className="text-[10.5px] font-semibold font-mono-num text-slate-500 dark:text-slate-400">
                    ({analytics.avgQuestionsPerLesson}/{isRtl ? 'درس' : 'lesson'})
                  </span>
                </div>
              </div>
              <FileQuestion className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            </div>

            <div className="px-5 py-3.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {isRtl ? 'وسوم المفاهيم الفريدة' : 'Unique Concept Tags'}
                </p>
                <div className="flex items-baseline gap-1.5 mt-0.5">
                  <span className="text-xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white">
                    {analytics.uniqueConceptCount}
                  </span>
                  <span className="text-[10.5px] font-semibold font-mono-num text-slate-500 dark:text-slate-400">
                    ({analytics.totalConceptMentions} {isRtl ? 'ورود' : 'tags'})
                  </span>
                </div>
              </div>
              <Tag className="w-4 h-4 text-[#9E782B] dark:text-[#D8BA75] shrink-0" />
            </div>
          </div>

          {/* Section Switcher Tabs */}
          <div className="px-5 py-2.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'overview', ar: 'نظرة شاملة', en: 'Overview', icon: BarChart3 },
                { id: 'objectives', ar: 'الأهداف التعليمية', en: 'Learning Objectives', icon: Target },
                { id: 'difficulty', ar: 'صعوبة الأسئلة', en: 'Question Difficulty', icon: Layers },
                { id: 'concepts', ar: 'وسوم المفاهيم', en: 'Concept Tags', icon: Tag },
              ] as { id: AnalyticsTabId; ar: string; en: string; icon: React.ComponentType<{ className?: string }> }[]
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0B1F3A] text-white shadow-xs'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-[#C6A253]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#D8BA75]' : 'text-[#9E782B] dark:text-[#D8BA75]'}`} />
                  <span>{isRtl ? tab.ar : tab.en}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {analytics.totalLessons === 0 ? (
            <div className="p-10 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
              <PieChart className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'لا توجد دروس منفذة للتحليل بعد' : 'No Executed Lessons to Analyze Yet'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'ابدأ بإنشاء درسك الأول لتظهر هنا تحليلات الأهداف ومستويات الأسئلة ووسوم المفاهيم.'
                  : 'Create your first lesson to see learning objectives, difficulty tiers, and concept tag analytics here.'}
              </p>
            </div>
          ) : activeTab === 'overview' ? (
            <div className="space-y-5">
              {/* Row 1: Objectives Donut + Difficulty Donut */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Learning Objectives Distribution Card */}
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                        {isRtl ? 'توزيع الأهداف التعليمية حسب المجال' : 'Learning Objectives by Domain'}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {isRtl
                          ? `مغطّاة في ${analytics.lessonsWithObjectives} من أصل ${analytics.totalLessons} درس`
                          : `Covered across ${analytics.lessonsWithObjectives} of ${analytics.totalLessons} lessons`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('objectives')}
                      className="text-[11px] font-bold text-[#9E782B] dark:text-[#D8BA75] hover:underline cursor-pointer"
                    >
                      {isRtl ? 'التفاصيل' : 'Details'}
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-5">
                    <SvgDonutChart
                      segments={objectiveDonutSegments}
                      centerValue={analytics.totalObjectives}
                      centerLabel={isRtl ? 'هدف تعليمي' : 'Objectives'}
                    />
                    <div className="flex-1 w-full space-y-3">
                      {analytics.objectiveDomains.map((d) => {
                        const meta = DOMAIN_META[d.key];
                        return (
                          <div key={d.key} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="inline-flex items-center gap-2 font-bold text-[#0B1F3A] dark:text-slate-200">
                                <span
                                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                                  style={{ backgroundColor: meta.color }}
                                />
                                <span>{isRtl ? meta.ar : meta.en}</span>
                              </span>
                              <span className="font-mono-num font-bold text-slate-600 dark:text-slate-300">
                                {d.count} ({d.percentage}%)
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: `${Math.max(d.count > 0 ? 4 : 0, d.percentage)}%`,
                                  backgroundColor: meta.color,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </section>

                {/* Question Difficulty Levels Distribution Card */}
                <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                        {isRtl ? 'توزيع مستويات صعوبة الأسئلة' : 'Question Difficulty Distribution'}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {isRtl
                          ? `بنك الأسئلة والمسابقات عبر ${analytics.lessonsWithQuestions} درس`
                          : `Question banks & competitions across ${analytics.lessonsWithQuestions} lessons`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('difficulty')}
                      className="text-[11px] font-bold text-[#9E782B] dark:text-[#D8BA75] hover:underline cursor-pointer"
                    >
                      {isRtl ? 'المصفوفة' : 'Matrix'}
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-5">
                    <SvgDonutChart
                      segments={difficultyDonutSegments}
                      centerValue={analytics.totalQuestions}
                      centerLabel={isRtl ? 'سؤال تقويمي' : 'Questions'}
                    />
                    <div className="flex-1 w-full space-y-3">
                      {analytics.difficultyDistribution.map((d) => {
                        const meta = DIFFICULTY_META[d.key];
                        return (
                          <div key={d.key} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="inline-flex items-center gap-2 font-bold text-[#0B1F3A] dark:text-slate-200">
                                <span
                                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                                  style={{ backgroundColor: meta.color }}
                                />
                                <span>{isRtl ? meta.ar : meta.en}</span>
                              </span>
                              <span className="font-mono-num font-bold text-slate-600 dark:text-slate-300">
                                {d.count} ({d.percentage}%)
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: `${Math.max(d.count > 0 ? 4 : 0, d.percentage)}%`,
                                  backgroundColor: meta.color,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <p className="text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-300 bg-[#F7F9FC] dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 rounded-xl px-3.5 py-2.5 flex items-start gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-[#9E782B] dark:text-[#D8BA75] shrink-0 mt-0.5" />
                    <span>{difficultyInsight}</span>
                  </p>
                </section>
              </div>

              {/* Row 2: Bloom Cognitive Ladder + Top Concept Tags */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Bloom's Taxonomy Ladder */}
                <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-5 space-y-3.5">
                  <div>
                    <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                      {isRtl ? 'مستويات بلوم المعرفية' : "Bloom's Taxonomy Levels"}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {isRtl
                        ? `${analytics.totalBloomTagged} عنصر مصنّف من الأهداف والأسئلة`
                        : `${analytics.totalBloomTagged} Bloom-tagged objectives & questions`}
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    {analytics.bloomDistribution.map((b) => {
                      const meta = BLOOM_META[b.key];
                      const barPct = Math.round((b.count / maxBloomCount) * 100);
                      return (
                        <div key={b.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-[#0B1F3A] dark:text-slate-200">
                              {isRtl ? meta.ar : meta.en}
                            </span>
                            <span className="font-mono-num text-[11px] font-bold text-slate-500 dark:text-slate-400">
                              {b.count} · {b.percentage}%
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${b.count > 0 ? Math.max(5, barPct) : 0}%`,
                                backgroundColor: meta.color,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Top Concept Tags Distribution */}
                <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                        {isRtl ? 'أبرز وسوم المفاهيم عبر الدروس المنفذة' : 'Top Concept Tags Across Lessons'}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {isRtl
                          ? 'انقر على أي وسم لاستعراض الدروس المرتبطة به مباشرة'
                          : 'Click any concept tag to inspect matching executed lessons'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('concepts')}
                      className="text-[11px] font-bold text-[#9E782B] dark:text-[#D8BA75] hover:underline cursor-pointer"
                    >
                      {isRtl
                        ? `كل المفاهيم (${analytics.uniqueConceptCount})`
                        : `All (${analytics.uniqueConceptCount})`}
                    </button>
                  </div>

                  {analytics.conceptTags.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                      {isRtl
                        ? 'لا توجد مفاهيم مستخرجة بعد في الدروس المحددة.'
                        : 'No extracted concept tags found in the current lesson selection.'}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {analytics.conceptTags.slice(0, 18).map((tag) => {
                        const weightRatio = tag.count / maxConceptCount;
                        const isProminent = weightRatio >= 0.65;
                        return (
                          <button
                            key={tag.normalizedKey}
                            type="button"
                            onClick={() => {
                              setSelectedConceptKey(tag.normalizedKey);
                              setActiveTab('concepts');
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${
                              isProminent
                                ? 'border-[#C6A253] bg-[#FAF5E8] dark:bg-amber-950/35 text-[#0B1F3A] dark:text-amber-100 font-extrabold hover:border-[#9E782B]'
                                : 'border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold hover:border-[#C6A253]'
                            }`}
                          >
                            <span className="max-w-[190px] truncate">{tag.label}</span>
                            <span className="font-mono-num text-[10.5px] font-extrabold text-[#9E782B] dark:text-[#D8BA75]">
                              {tag.count}×
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            </div>
          ) : activeTab === 'objectives' ? (
            <div className="space-y-5">
              {/* Domain Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {(['cognitive', 'skill', 'affective'] as ObjectiveDomainKey[]).map((key) => {
                  const found = analytics.objectiveDomains.find((d) => d.key === key) || {
                    key,
                    count: 0,
                    percentage: 0,
                  };
                  const meta = DOMAIN_META[key];
                  return (
                    <div
                      key={key}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/60 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                          {isRtl ? meta.ar : meta.en}
                        </span>
                        <span className={`text-xs font-mono-num font-extrabold ${meta.badgeClass}`}>
                          {found.percentage}%
                        </span>
                      </div>
                      <p className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white">
                        {found.count}
                      </p>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${found.percentage}%`, backgroundColor: meta.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Per-Lesson Objectives Table */}
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-3 bg-[#F7F9FC] dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl
                      ? 'توزيع الأهداف التعليمية لكل درس منفّذ'
                      : 'Learning Objectives Breakdown by Lesson'}
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900">
                        <th className="py-2.5 px-4 text-start font-bold">
                          {isRtl ? 'الدرس' : 'Lesson'}
                        </th>
                        <th className="py-2.5 px-3 text-center font-bold">
                          {isRtl ? 'المعرفي' : 'Cognitive'}
                        </th>
                        <th className="py-2.5 px-3 text-center font-bold">
                          {isRtl ? 'المهاري' : 'Skill'}
                        </th>
                        <th className="py-2.5 px-3 text-center font-bold">
                          {isRtl ? 'الوجداني' : 'Affective'}
                        </th>
                        <th className="py-2.5 px-3 text-center font-bold">
                          {isRtl ? 'الإجمالي' : 'Total'}
                        </th>
                        {onOpenProject && <th className="py-2.5 px-3 text-end font-bold" />}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {analytics.perLessonRows.map((row) => (
                        <tr
                          key={row.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-2.5 px-4 max-w-[260px]">
                            <p className="font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                              {row.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {[row.subject, row.grade].filter(Boolean).join(' · ')}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono-num font-bold text-[#0B1F3A] dark:text-sky-300">
                            {row.cognitiveCount}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono-num font-bold text-teal-700 dark:text-teal-300">
                            {row.skillCount}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono-num font-bold text-[#9E782B] dark:text-[#D8BA75]">
                            {row.affectiveCount}
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono-num font-extrabold text-[#0B1F3A] dark:text-white">
                            {row.objectivesCount}
                          </td>
                          {onOpenProject && (
                            <td className="py-2.5 px-3 text-end">
                              <button
                                type="button"
                                onClick={() => handleJumpToLesson(row.id, 'plan')}
                                className="inline-flex items-center gap-1 font-bold text-[11px] text-[#0B1F3A] dark:text-[#D8BA75] hover:underline cursor-pointer whitespace-nowrap"
                              >
                                <span>{isRtl ? 'فتح الخطة' : 'Open Plan'}</span>
                                <ArrowIcon className="w-3 h-3" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          ) : activeTab === 'difficulty' ? (
            <div className="space-y-5">
              {/* Easy / Medium / Hard Cards + Stacked Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {analytics.difficultyDistribution.map((d) => {
                  const meta = DIFFICULTY_META[d.key];
                  return (
                    <div
                      key={d.key}
                      className={`rounded-xl border p-4 space-y-1.5 ${meta.softClass}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-extrabold ${meta.textClass}`}>
                          {isRtl ? meta.ar : meta.en}
                        </span>
                        <span className={`text-xs font-mono-num font-extrabold ${meta.textClass}`}>
                          {d.percentage}%
                        </span>
                      </div>
                      <p className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white">
                        {d.count}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Question Types + Bloom x Difficulty Matrix */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Question Types */}
                <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-4 space-y-3">
                  <h3 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl ? 'توزيع أنماط الأسئلة' : 'Question Format Breakdown'}
                  </h3>
                  {analytics.questionTypes.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      {isRtl ? 'لا توجد أسئلة مسجلة بعد.' : 'No questions recorded yet.'}
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {analytics.questionTypes.map((qt) => (
                        <div key={qt.type} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-700 dark:text-slate-200">
                              {isRtl ? QTYPE_LABEL[qt.type].ar : QTYPE_LABEL[qt.type].en}
                            </span>
                            <span className="font-mono-num font-bold text-slate-500 dark:text-slate-400">
                              {qt.count} ({qt.percentage}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--brand-primary)] dark:bg-[var(--brand-accent)]"
                              style={{ width: `${Math.max(4, qt.percentage)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Bloom x Difficulty Intensity Matrix */}
                <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-4 space-y-3">
                  <h3 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl
                      ? 'مصفوفة بلوم × مستوى الصعوبة'
                      : "Bloom's Level × Difficulty Matrix"}
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                          <th className="py-2 px-2 text-start font-bold">
                            {isRtl ? 'المستوى المعرفي' : 'Bloom Tier'}
                          </th>
                          {(['easy', 'medium', 'hard'] as DifficultyLevelKey[]).map((diff) => (
                            <th key={diff} className="py-2 px-2 text-center font-bold">
                              {isRtl ? DIFFICULTY_META[diff].ar : DIFFICULTY_META[diff].en}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {(['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'] as BloomTierKey[]).map(
                          (tier) => {
                            const row = analytics.bloomDifficultyMatrix[tier];
                            return (
                              <tr key={tier}>
                                <td className="py-2 px-2 font-bold text-[#0B1F3A] dark:text-slate-200">
                                  {isRtl ? BLOOM_META[tier].ar : BLOOM_META[tier].en}
                                </td>
                                {(['easy', 'medium', 'hard'] as DifficultyLevelKey[]).map((diff) => {
                                  const val = row[diff];
                                  const alpha =
                                    val === 0 ? 0 : Math.min(0.85, 0.16 + (val / maxMatrixVal) * 0.65);
                                  return (
                                    <td key={diff} className="py-1.5 px-1.5 text-center">
                                      <span
                                        className={`inline-flex items-center justify-center min-w-[34px] px-2 py-1 rounded-md font-mono-num font-bold ${
                                          val > 0
                                            ? 'text-[#0B1F3A] dark:text-white'
                                            : 'text-slate-300 dark:text-slate-600'
                                        }`}
                                        style={
                                          val > 0
                                            ? {
                                                backgroundColor:
                                                  diff === 'easy'
                                                    ? `rgba(16, 185, 129, ${alpha * 0.35})`
                                                    : diff === 'medium'
                                                    ? `rgba(217, 119, 6, ${alpha * 0.35})`
                                                    : `rgba(225, 29, 72, ${alpha * 0.35})`,
                                              }
                                            : undefined
                                        }
                                      >
                                        {val}
                                      </span>
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          }
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              {/* Per-Lesson Difficulty Breakdown */}
              <section className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-3 bg-[#F7F9FC] dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl ? 'مستويات الصعوبة حسب الدرس' : 'Difficulty Balance per Lesson'}
                  </h3>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {analytics.perLessonRows.map((row) => {
                    const qTotal = Math.max(1, row.questionsCount);
                    const eW = row.questionsCount > 0 ? (row.easyCount / qTotal) * 100 : 0;
                    const mW = row.questionsCount > 0 ? (row.mediumCount / qTotal) * 100 : 0;
                    const hW = row.questionsCount > 0 ? (row.hardCount / qTotal) * 100 : 0;
                    return (
                      <div
                        key={row.id}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                            {row.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.questionsCount} {isRtl ? 'سؤال' : 'questions'} ·{' '}
                            <span className="font-mono-num text-emerald-700 dark:text-emerald-400">
                              {row.easyCount} {isRtl ? 'سهل' : 'E'}
                            </span>{' '}
                            /{' '}
                            <span className="font-mono-num text-amber-700 dark:text-amber-400">
                              {row.mediumCount} {isRtl ? 'متوسط' : 'M'}
                            </span>{' '}
                            /{' '}
                            <span className="font-mono-num text-rose-700 dark:text-rose-400">
                              {row.hardCount} {isRtl ? 'صعب' : 'H'}
                            </span>
                          </p>
                        </div>

                        <div className="w-36 sm:w-44 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex shrink-0">
                          {eW > 0 && <div className="h-full bg-emerald-500" style={{ width: `${eW}%` }} />}
                          {mW > 0 && <div className="h-full bg-amber-500" style={{ width: `${mW}%` }} />}
                          {hW > 0 && <div className="h-full bg-rose-500" style={{ width: `${hW}%` }} />}
                        </div>

                        {onOpenProject && (
                          <button
                            type="button"
                            onClick={() => handleJumpToLesson(row.id, 'questions')}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B1F3A] dark:text-[#D8BA75] hover:underline cursor-pointer shrink-0"
                          >
                            <span>{isRtl ? 'الأسئلة' : 'Questions'}</span>
                            <ArrowIcon className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          ) : (
            /* Concept Tags Explorer Tab */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Searchable Tag Cloud & Frequency List */}
              <div className="lg:col-span-7 space-y-3.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <input
                    type="text"
                    value={conceptSearch}
                    onChange={(e) => setConceptSearch(e.target.value)}
                    placeholder={
                      isRtl
                        ? 'ابحث في وسوم المفاهيم والمصطلحات...'
                        : 'Search concept tags & terminology...'
                    }
                    className="w-full ps-9 pe-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
                  />
                </div>

                {filteredConceptTags.length === 0 ? (
                  <div className="p-8 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                    {isRtl
                      ? 'لا توجد وسوم مفاهيم مطابقة للبحث.'
                      : 'No concept tags match your search.'}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 max-h-[380px] overflow-y-auto pe-1">
                    {filteredConceptTags.map((tag) => {
                      const isSelected = selectedConcept?.normalizedKey === tag.normalizedKey;
                      const prominence = tag.count / maxConceptCount;
                      return (
                        <button
                          key={tag.normalizedKey}
                          type="button"
                          onClick={() => setSelectedConceptKey(tag.normalizedKey)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white font-extrabold shadow-xs'
                              : prominence >= 0.6
                              ? 'bg-[#FAF5E8] dark:bg-amber-950/35 border-[#C6A253]/80 text-[#0B1F3A] dark:text-amber-100 font-bold hover:border-[#9E782B]'
                              : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 font-semibold hover:border-[#C6A253]'
                          }`}
                        >
                          <span className="max-w-[200px] truncate">{tag.label}</span>
                          <span
                            className={`font-mono-num text-[10.5px] font-extrabold ${
                              isSelected
                                ? 'text-[#D8BA75]'
                                : 'text-[#9E782B] dark:text-[#D8BA75]'
                            }`}
                          >
                            {tag.count}×
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Right: Selected Concept Drill-Down Panel */}
              <div className="lg:col-span-5">
                {selectedConcept ? (
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/60 p-4 space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-extrabold text-[#0B1F3A] dark:text-white leading-snug">
                          {selectedConcept.label}
                        </h3>
                        <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono-num font-extrabold text-[#9E782B] dark:text-[#D8BA75] shrink-0">
                          {selectedConcept.count}×
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {isRtl
                          ? `ورد في ${selectedConcept.lessonCount} درس منفّذ (${selectedConcept.percentage}% من إجمالي الوسوم)`
                          : `Appears in ${selectedConcept.lessonCount} executed lesson(s) (${selectedConcept.percentage}% of all concept mentions)`}
                      </p>
                      {selectedConcept.sampleDefinition && (
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-3 mt-2">
                          {selectedConcept.sampleDefinition}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                        {isRtl ? 'الدروس التي تتناول هذا المفهوم:' : 'Lessons Covering This Concept:'}
                      </p>
                      <div className="space-y-1.5 max-h-56 overflow-y-auto">
                        {selectedConcept.lessons.map((lesson) => (
                          <div
                            key={lesson.id}
                            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                                {lesson.title}
                              </p>
                              {lesson.subject && (
                                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                                  {lesson.subject}
                                </p>
                              )}
                            </div>
                            {onOpenProject && (
                              <button
                                type="button"
                                onClick={() => handleJumpToLesson(lesson.id, 'mindmap')}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B1F3A] dark:text-[#D8BA75] hover:underline shrink-0 cursor-pointer"
                              >
                                <span>{isRtl ? 'فتح' : 'Open'}</span>
                                <ArrowIcon className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
                    {isRtl
                      ? 'اختر أي وسم مفهوم لعرض الدروس المرتبطة به.'
                      : 'Select a concept tag to view its linked lessons.'}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white cursor-pointer"
          >
            {isRtl ? 'إغلاق' : 'Close'}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={analytics.totalLessons === 0}
              onClick={() => void handleCopySummary()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {copiedSummary ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              )}
              <span>
                {copiedSummary
                  ? isRtl
                    ? 'تم النسخ'
                    : 'Copied'
                  : isRtl
                  ? 'نسخ ملخص التحليلات'
                  : 'Copy Summary'}
              </span>
            </button>

            <button
              type="button"
              disabled={analytics.totalLessons === 0}
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-extrabold hover:bg-[var(--brand-primary-hover)] disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
              <span>{isRtl ? 'تصدير التقرير (CSV)' : 'Export CSV Report'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
