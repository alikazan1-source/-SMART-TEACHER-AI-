import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  Filter,
  FolderOpen,
  Loader2,
  RotateCcw,
  Search,
} from 'lucide-react';
import type { AppLanguage, LessonFolder, LessonProject, QuestionBankItem } from '../types/lesson';
import {
  BLOOM_LEVELS_META,
  BloomLevelKey,
  computeBloomDistribution,
  computeDifficultyDistribution,
  type DifficultyLevelKey,
  exportQuestionsToCsv,
  exportQuestionsToExcel,
  FlattenedQuestionItem,
  flattenProjectQuestions,
  getBloomLabel,
  getDifficultyLabel,
  getQuestionTypeLabel,
} from '../services/questionBankExporter';
import { BloomDistributionChart } from './BloomDistributionChart';
import { DifficultyFilterBar } from './DifficultyFilterBar';
import { ExamBuilderModal } from './ExamBuilderModal';
import { QuestionDifficultySelector } from './QuestionDifficultySelector';

type LibraryNavTab = 'library' | 'presentations' | 'interactive' | 'questions';

interface QuestionBankHubProps {
  projects: LessonProject[];
  folders?: LessonFolder[];
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  onHydrateProjects?: (targets: LessonProject[]) => Promise<LessonProject[]>;
  onUpdateQuestionDifficulty?: (
    projectId: string,
    questionId: string | undefined,
    questionText: string,
    difficulty: DifficultyLevelKey
  ) => void;
  onNavigateTab: (tab: LibraryNavTab) => void;
  onCreateNewProject: () => void;
  onOpenProjectQuestions: (project: LessonProject) => void;
}

export const QuestionBankHub: React.FC<QuestionBankHubProps> = ({
  projects,
  folders = [],
  lang,
  teacherName = '',
  schoolName = '',
  schoolLogoUrl = '',
  onHydrateProjects,
  onUpdateQuestionDifficulty,
  onNavigateTab,
  onCreateNewProject,
  onOpenProjectQuestions,
}) => {
  const isRtl = lang === 'ar';
  const [bloomFilter, setBloomFilter] = useState<'all' | BloomLevelKey>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | DifficultyLevelKey>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | QuestionBankItem['type']>('all');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [exportScope, setExportScope] = useState<'all' | 'filtered'>('all');
  const [exportToast, setExportToast] = useState('');
  const [examBuilderOpen, setExamBuilderOpen] = useState(false);
  const [hydratingQuestions, setHydratingQuestions] = useState(false);
  const hydratedIdsAttemptedRef = useRef<Set<string>>(new Set());

  // Auto-hydrate lightweight index projects that contain saved questions (uses 0-read IndexedDB cache when available)
  useEffect(() => {
    if (!onHydrateProjects) return;
    const scoped =
      folderFilter !== 'all'
        ? projects.filter((p) => p.folderId === folderFilter)
        : projects;
    const pending = scoped.filter(
      (p) =>
        p.isLightweightIndex &&
        (p.indexSummary?.questionsCount || 0) > 0 &&
        !hydratedIdsAttemptedRef.current.has(p.id)
    );
    if (pending.length === 0) return;

    const batch = pending.slice(0, 12);
    batch.forEach((p) => hydratedIdsAttemptedRef.current.add(p.id));
    setHydratingQuestions(true);
    void onHydrateProjects(batch).finally(() => setHydratingQuestions(false));
  }, [projects, folderFilter, onHydrateProjects]);

  const folderNameMap = useMemo(() => new Map(folders.map((f) => [f.id, f.name])), [folders]);

  const scopedProjectsByFolder = useMemo(() => {
    if (folderFilter === 'all') return projects;
    if (folderFilter === '__unfiled__') return projects.filter((p) => !p.folderId);
    return projects.filter((p) => p.folderId === folderFilter);
  }, [projects, folderFilter]);

  // Flatten all saved questions across all hydrated projects (filtered by folder when active)
  const allItems = useMemo(
    () => flattenProjectQuestions(scopedProjectsByFolder),
    [scopedProjectsByFolder]
  );

  const totalIndexedQuestionsEstimate = useMemo(
    () =>
      projects.reduce(
        (sum, p) =>
          sum +
          (p.questionBank?.length ??
            (p.isLightweightIndex ? p.indexSummary?.questionsCount || 0 : 0)),
        0
      ),
    [projects]
  );

  const projectsWithQuestions = useMemo(
    () =>
      scopedProjectsByFolder.filter(
        (p) =>
          (p.questionBank || []).length > 0 ||
          (p.isLightweightIndex && (p.indexSummary?.questionsCount || 0) > 0)
      ),
    [scopedProjectsByFolder]
  );

  // Base set filtered by project, type, and search query
  const itemsBaseScope = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allItems.filter((entry) => {
      if (projectFilter !== 'all' && entry.projectId !== projectFilter) return false;
      if (typeFilter !== 'all' && entry.question.type !== typeFilter) return false;
      if (q) {
        const haystack = [
          entry.question.question,
          entry.question.answer,
          entry.question.explanation,
          entry.projectTitle,
          entry.subject,
          entry.grade,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allItems, projectFilter, typeFilter, searchQuery]);

  // Set before Bloom filter (includes difficulty filter so Bloom chart reflects chosen difficulty)
  const itemsBeforeBloom = useMemo(() => {
    if (difficultyFilter === 'all') return itemsBaseScope;
    return itemsBaseScope.filter((entry) => entry.difficultyKey === difficultyFilter);
  }, [itemsBaseScope, difficultyFilter]);

  // Counts per difficulty level within active project/type/search/Bloom scope
  const difficultyCountsMap = useMemo(() => {
    const scoped =
      bloomFilter === 'all'
        ? itemsBaseScope
        : itemsBaseScope.filter((entry) => entry.bloomKey === bloomFilter);
    const dist = computeDifficultyDistribution(scoped.map((i) => i.question));
    const map: Record<DifficultyLevelKey, number> = {
      easy: 0,
      medium: 0,
      hard: 0,
    };
    dist.forEach((d) => {
      map[d.key] = d.count;
    });
    return map;
  }, [itemsBaseScope, bloomFilter]);

  const bloomCountsMap = useMemo(() => {
    const dist = computeBloomDistribution(itemsBeforeBloom.map((i) => i.question));
    const map: Record<BloomLevelKey, number> = {
      remember: 0,
      understand: 0,
      apply: 0,
      analyze: 0,
      evaluate: 0,
      create: 0,
    };
    dist.forEach((d) => {
      map[d.key] = d.count;
    });
    return map;
  }, [itemsBeforeBloom]);

  const filteredItems = useMemo(() => {
    if (bloomFilter === 'all') return itemsBeforeBloom;
    return itemsBeforeBloom.filter((entry) => entry.bloomKey === bloomFilter);
  }, [itemsBeforeBloom, bloomFilter]);

  const hasActiveFilters =
    bloomFilter !== 'all' ||
    difficultyFilter !== 'all' ||
    typeFilter !== 'all' ||
    folderFilter !== 'all' ||
    projectFilter !== 'all' ||
    searchQuery.trim().length > 0;

  // Group filtered items back by project while preserving project order
  const groupedByProject = useMemo(() => {
    const map = new Map<string, { project: LessonProject; items: FlattenedQuestionItem[] }>();
    const projectLookup = new Map(projects.map((p) => [p.id, p]));
    for (const item of filteredItems) {
      const proj = projectLookup.get(item.projectId);
      if (!proj) continue;
      const bucket = map.get(item.projectId);
      if (bucket) {
        bucket.items.push(item);
      } else {
        map.set(item.projectId, { project: proj, items: [item] });
      }
    }
    return Array.from(map.values());
  }, [filteredItems, projects]);

  const handleBulkExport = async (format: 'csv' | 'xlsx') => {
    const targetItems =
      exportScope === 'filtered' && hasActiveFilters ? filteredItems : allItems;
    if (targetItems.length === 0) return;

    const fileBase =
      exportScope === 'filtered' && hasActiveFilters
        ? 'question_bank_filtered'
        : 'question_bank_all_projects';

    if (format === 'csv') {
      exportQuestionsToCsv(targetItems, lang, fileBase);
      setExportToast(
        isRtl
          ? `تم تصدير ${targetItems.length} سؤالاً بنجاح بصيغة CSV متوافقة مع اللغة العربية.`
          : `Exported ${targetItems.length} questions to CSV.`
      );
    } else {
      await exportQuestionsToExcel(targetItems, lang, fileBase);
      setExportToast(
        isRtl
          ? `تم تصدير ${targetItems.length} سؤالاً مع ورقة ملخص بلوم بصيغة Excel (.xlsx).`
          : `Exported ${targetItems.length} questions with Bloom summary to Excel (.xlsx).`
      );
    }

    window.setTimeout(() => setExportToast(''), 4000);
  };

  const resetAllFilters = () => {
    setBloomFilter('all');
    setDifficultyFilter('all');
    setTypeFilter('all');
    setFolderFilter('all');
    setProjectFilter('all');
    setSearchQuery('');
    setExportScope('all');
  };

  const exportTargetCount =
    exportScope === 'filtered' && hasActiveFilters ? filteredItems.length : allItems.length;

  return (
    <div className="lesson-reading-surface space-y-6">
      {/* Header + Library Section Tabs + Bulk Export Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0B1F3A] dark:text-slate-100">
            {isRtl ? 'بنك الأسئلة' : 'Question Bank'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-num">
            {isRtl
              ? `إجمالي الأسئلة المحفوظة عبر ${projectsWithQuestions.length} مشروع: ${allItems.length} سؤال`
              : `Saved questions across ${projectsWithQuestions.length} projects: ${allItems.length} total`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Library View Switcher */}
          <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(
              [
                { id: 'library', label: isRtl ? 'الكل' : 'All' },
                { id: 'presentations', label: isRtl ? 'العروض' : 'Decks' },
                { id: 'interactive', label: isRtl ? 'التفاعلي' : 'Interactive' },
                { id: 'questions', label: isRtl ? 'بنك الأسئلة' : 'Questions' },
              ] as { id: LibraryNavTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigateTab(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  tab.id === 'questions'
                    ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {hydratingQuestions && (
        <div className="px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-[#C6A253]/50 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 flex items-center gap-2.5">
          <Loader2 className="w-4 h-4 animate-spin text-[#A58032] shrink-0" />
          <span>
            {isRtl
              ? 'جارٍ تجميع أسئلة الدروس الموحّدة في البنك...'
              : 'Loading unified questions from your lessons...'}
          </span>
        </div>
      )}

      {allItems.length === 0 && totalIndexedQuestionsEstimate === 0 && !hydratingQuestions ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
            {isRtl ? 'بنك الأسئلة فارغ حاليًا' : 'Your Question Bank is Empty'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isRtl
              ? 'أنشئ مشروع درس جديد ليتم بناء بنك أسئلة مصنف تلقائيًا وفق مستويات بلوم.'
              : "Create a lesson project to generate a Bloom's Taxonomy question bank automatically."}
          </p>
          <button
            type="button"
            onClick={onCreateNewProject}
            className="px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E]"
          >
            {isRtl ? 'إنشاء مشروع جديد' : 'New Project'}
          </button>
        </div>
      ) : (
        <>
          {/* Unified Multi-Lesson Exam Builder & Bulk Export Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl
                  ? 'بنك الأسئلة الموحّد وتوليد الاختبارات الشهرية والفصلية'
                  : 'Unified Question Bank & Monthly / Term Exam Generator'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'اختر 3 أو 4 دروس من مجلد واحد لتوليد اختبار شهري أو فصلي متوازن مع نموذج الإجابة وتوزيع الدرجات بصيغة Word وPDF.'
                  : 'Pick 3–4 lessons from a folder to assemble a balanced monthly or term exam with Answer Key & Marks Distribution in Word & PDF.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={allItems.length === 0 && totalIndexedQuestionsEstimate === 0}
                onClick={() => setExamBuilderOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#D8BA75] disabled:opacity-50 transition-colors whitespace-nowrap shadow-xs"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>
                  {folderFilter !== 'all' && folderNameMap.get(folderFilter)
                    ? isRtl
                      ? `توليد اختبار من مجلد «${folderNameMap.get(folderFilter)}» (Word + PDF)`
                      : `Build Exam from "${folderNameMap.get(folderFilter)}" (Word + PDF)`
                    : isRtl
                    ? 'توليد اختبار شهري / فصلي (Word + PDF)'
                    : 'Monthly / Term Exam (Word + PDF)'}
                </span>
              </button>

              {hasActiveFilters && (
                <select
                  value={exportScope}
                  onChange={(e) => setExportScope(e.target.value as 'all' | 'filtered')}
                  aria-label={isRtl ? 'نطاق التصدير' : 'Export scope'}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
                >
                  <option value="all">
                    {isRtl
                      ? `كل المشاريع (${allItems.length})`
                      : `All Projects (${allItems.length})`}
                  </option>
                  <option value="filtered">
                    {isRtl
                      ? `النتائج المصفاة فقط (${filteredItems.length})`
                      : `Filtered Only (${filteredItems.length})`}
                  </option>
                </select>
              )}

              <button
                type="button"
                disabled={exportTargetCount === 0}
                onClick={() => handleBulkExport('csv')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#A58032]" />
                <span>
                  {isRtl
                    ? `تصدير CSV (${exportTargetCount})`
                    : `Export CSV (${exportTargetCount})`}
                </span>
              </button>

              <button
                type="button"
                disabled={exportTargetCount === 0}
                onClick={() => handleBulkExport('xlsx')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#D8BA75]" />
                <span>
                  {isRtl
                    ? `تصدير Excel (.xlsx)`
                    : `Export Excel (.xlsx)`}
                </span>
              </button>
            </div>
          </div>

          {exportToast && (
            <div className="px-4 py-3 rounded-xl bg-[#F8F3E6] dark:bg-amber-950/30 border border-[#C6A253]/50 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
              <span>{exportToast}</span>
            </div>
          )}

          {/* Visual Summary: Horizontal Bar Chart of Bloom's Taxonomy Distribution */}
          <BloomDistributionChart
            questions={itemsBeforeBloom.map((i) => i.question)}
            lang={lang}
            selectedLevel={bloomFilter}
            onSelectLevel={setBloomFilter}
          />

          {/* Filter & Search Toolbar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            {/* Row 1: Differentiated Difficulty Level Selector (Easy / Medium / Advanced) */}
            <div className="pb-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <DifficultyFilterBar
                value={difficultyFilter}
                onChange={setDifficultyFilter}
                counts={difficultyCountsMap}
                lang={lang}
              />
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-[#A58032] hover:text-[#0B1F3A] dark:hover:text-white whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'إعادة ضبط التصفية' : 'Reset Filters'}</span>
                </button>
              )}
            </div>

            {/* Row 2: Bloom Level, Question Type, Folder, Project & Search */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 shrink-0">
                  <Filter className="w-3.5 h-3.5 text-[#A58032]" />
                  <span>{isRtl ? 'تصفية:' : 'Filter:'}</span>
                </div>

                {/* Bloom's Taxonomy Filter Dropdown */}
                <select
                  value={bloomFilter}
                  onChange={(e) => setBloomFilter(e.target.value as 'all' | BloomLevelKey)}
                  aria-label={isRtl ? 'تصفية حسب مستوى بلوم' : "Filter by Bloom's Taxonomy level"}
                  className="px-3 py-2 rounded-lg border border-[#C6A253]/60 bg-[#FFFDF8] dark:bg-slate-950 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="all">
                    {isRtl
                      ? `كل مستويات بلوم (${itemsBeforeBloom.length})`
                      : `All Bloom Levels (${itemsBeforeBloom.length})`}
                  </option>
                  {BLOOM_LEVELS_META.map((lvl) => (
                    <option key={lvl.key} value={lvl.key}>
                      {isRtl
                        ? `${lvl.labelAr} (${bloomCountsMap[lvl.key]})`
                        : `${lvl.labelEn} (${bloomCountsMap[lvl.key]})`}
                    </option>
                  ))}
                </select>

                {/* Question Type Dropdown */}
                <select
                  value={typeFilter}
                  onChange={(e) =>
                    setTypeFilter(e.target.value as 'all' | QuestionBankItem['type'])
                  }
                  aria-label={isRtl ? 'تصفية حسب نوع السؤال' : 'Filter by question type'}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="all">{isRtl ? 'كل الأنواع' : 'All Types'}</option>
                  <option value="mcq">{isRtl ? 'اختيار من متعدد' : 'Multiple Choice'}</option>
                  <option value="true_false">{isRtl ? 'صح وخطأ' : 'True / False'}</option>
                  <option value="fill_blank">{isRtl ? 'إكمال الفراغ' : 'Fill in the Blank'}</option>
                  <option value="short_answer">{isRtl ? 'مقالي قصير' : 'Short Answer'}</option>
                </select>

                {/* Folder Dropdown */}
                {folders.length > 0 && (
                  <div className="inline-flex items-center gap-1">
                    <FolderOpen className="w-3.5 h-3.5 text-[#A58032] shrink-0" />
                    <select
                      value={folderFilter}
                      onChange={(e) => {
                        setFolderFilter(e.target.value);
                        setProjectFilter('all');
                      }}
                      aria-label={isRtl ? 'تصفية حسب المجلد' : 'Filter by folder'}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 max-w-[190px] truncate focus:outline-none focus:border-[#0B1F3A]"
                    >
                      <option value="all">{isRtl ? 'كل المجلدات' : 'All Folders'}</option>
                      {folders.map((f) => {
                        const count = projects.filter((p) => p.folderId === f.id).length;
                        return (
                          <option key={f.id} value={f.id}>
                            {f.name} ({count})
                          </option>
                        );
                      })}
                      <option value="__unfiled__">
                        {isRtl ? 'دروس بدون مجلد' : 'Unfiled Lessons'}
                      </option>
                    </select>
                  </div>
                )}

                {/* Project Dropdown */}
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  aria-label={isRtl ? 'تصفية حسب الدرس' : 'Filter by lesson project'}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-300 max-w-[220px] truncate focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="all">{isRtl ? 'كل المشاريع' : 'All Projects'}</option>
                  {projectsWithQuestions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>

              {/* Search Input */}
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isRtl ? 'بحث في نص السؤال أو الإجابة...' : 'Search questions or answers...'}
                  className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-[#0B1F3A] dark:text-slate-100 text-xs focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>
            </div>
          </div>

          {/* Filtered Question List Grouped by Project */}
          {groupedByProject.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl
                  ? 'لا توجد أسئلة مطابقة لمعايير التصفية الحالية'
                  : 'No questions match the current filters'}
              </p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E]"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#D8BA75]" />
                <span>{isRtl ? 'عرض جميع الأسئلة' : 'Show All Questions'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedByProject.map(({ project, items }) => (
                <section
                  key={project.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
                >
                  <div className="px-6 py-4 bg-[#F7F9FC] dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100 truncate">
                        {project.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {[project.subject, project.grade, project.semester]
                          .filter(Boolean)
                          .join(' · ')}{' '}
                        ·{' '}
                        <span className="font-mono-num font-bold text-[#A58032]">
                          {items.length} {isRtl ? 'أسئلة' : 'questions'}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenProjectQuestions(project)}
                      className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:text-[#A58032] whitespace-nowrap"
                    >
                      {isRtl ? 'فتح داخل المشروع ←' : 'Open in Project →'}
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100 dark:divide-slate-800 px-6">
                    {items.map((entry, idx) => {
                      const q = entry.question;
                      return (
                        <div key={`${project.id}_${q.id || idx}`} className="py-4 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-[#0B1F3A] dark:text-slate-100">
                                {getBloomLabel(entry.bloomKey, lang)}
                              </span>
                              <span>·</span>
                              <span>{getQuestionTypeLabel(q.type, lang)}</span>
                              {!onUpdateQuestionDifficulty && (
                                <>
                                  <span>·</span>
                                  <span>{getDifficultyLabel(q.difficulty, lang)}</span>
                                </>
                              )}
                              <span>·</span>
                              <span>
                                {q.origin === 'source'
                                  ? isRtl
                                    ? 'من المصدر'
                                    : 'Source'
                                  : isRtl
                                  ? 'مقترح ذكي'
                                  : 'AI'}
                              </span>
                              {q.pageRef && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono-num">{q.pageRef}</span>
                                </>
                              )}
                            </div>
                            {onUpdateQuestionDifficulty && (
                              <QuestionDifficultySelector
                                value={q.difficulty}
                                onChange={(next) =>
                                  onUpdateQuestionDifficulty(project.id, q.id, q.question, next)
                                }
                                lang={lang}
                                size="xs"
                              />
                            )}
                          </div>

                          <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 leading-relaxed">
                            <span className="font-mono-num text-[#A58032] me-1.5">
                              {idx + 1}.
                            </span>
                            {q.question}
                          </p>

                          {q.options && q.options.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300 pt-1">
                              {q.options.map((opt, oi) => (
                                <div
                                  key={oi}
                                  className="px-3 py-1.5 rounded-md bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                                >
                                  {opt}
                                </div>
                              ))}
                            </div>
                          )}

                          <p className="text-xs text-emerald-800 dark:text-emerald-200 font-semibold pt-1">
                            {isRtl ? 'الإجابة النموذجية: ' : 'Model Answer: '}
                            {q.answer}
                          </p>
                          {q.explanation && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                              {q.explanation}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      <ExamBuilderModal
        open={examBuilderOpen}
        projects={projects}
        folders={folders}
        lang={lang}
        teacherName={teacherName}
        schoolName={schoolName}
        schoolLogoUrl={schoolLogoUrl}
        initialProjectId={projectFilter !== 'all' ? projectFilter : undefined}
        initialFolderId={folderFilter !== 'all' && folderFilter !== '__unfiled__' ? folderFilter : undefined}
        onHydrateProjects={onHydrateProjects}
        onUpdateQuestionDifficulty={onUpdateQuestionDifficulty}
        onClose={() => setExamBuilderOpen(false)}
        onNotify={(msg) => {
          setExportToast(msg);
          window.setTimeout(() => setExportToast(''), 4000);
        }}
      />
    </div>
  );
};
