import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calculator,
  Check,
  ClipboardCheck,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  ImagePlus,
  Layers,
  Loader2,
  Printer,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
  Stamp,
  Trash2,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonFolder, LessonProject, QuestionBankItem } from '../types/lesson';
import {
  BLOOM_LEVELS_META,
  BloomLevelKey,
  type DifficultyLevelKey,
  FlattenedQuestionItem,
  flattenProjectQuestions,
  getBloomLabel,
  getQuestionTypeLabel,
} from '../services/questionBankExporter';
import { QuestionDifficultySelector } from './QuestionDifficultySelector';
import {
  OFFICIAL_ASSOCIATION_LOGO_PATH,
  toArabicDigits,
} from '../services/competitionPdfExporter';
import {
  assembleBalancedMultiLessonExam,
  autoScaleExamSelections,
  buildExamPrintHtml,
  computeLessonMarksDistribution,
  defaultExamSubBreakdown,
  downloadExamPdf,
  ExamFormVariant,
  ExamHeaderConfig,
  ExamQuestionSelection,
  ExamVersionMode,
  printExamHtml,
} from '../services/examPdfExporter';
import {
  DOCUMENT_EXPORT_TEMPLATES,
  loadSavedDocumentExportTemplate,
  saveDocumentExportTemplate,
  type DocumentExportTemplateId,
} from '../services/documentExportTemplates';
import {
  loadSavedPdfWatermarkConfig,
  resolvePdfWatermarkText,
  savePdfWatermarkConfig,
  type PdfWatermarkConfig,
  type PdfWatermarkSource,
  type PdfWatermarkStrength,
} from '../services/pdfWatermarkService';

type ExamPresetId = 'quiz' | 'monthly' | 'term';

const EXAM_PRESETS: Record<
  ExamPresetId,
  {
    labelAr: string;
    labelEn: string;
    titleAr: string;
    titleEn: string;
    keyTitleAr: string;
    keyTitleEn: string;
    defaultQuestions: number;
    defaultMarks: number;
    durationAr: string;
    durationEn: string;
  }
> = {
  quiz: {
    labelAr: 'اختبار جزئي',
    labelEn: 'Quiz',
    titleAr: 'الاختبار الجزئي',
    titleEn: 'Quiz Assessment',
    keyTitleAr: 'أسس تصحيح الاختبار الجزئي والباريم',
    keyTitleEn: 'Quiz Answer Key & Barème',
    defaultQuestions: 8,
    defaultMarks: 20,
    durationAr: '٣٠ دقيقة',
    durationEn: '30 minutes',
  },
  monthly: {
    labelAr: 'اختبار شهري',
    labelEn: 'Monthly Exam',
    titleAr: 'الاختبار الشهري',
    titleEn: 'Monthly Exam',
    keyTitleAr: 'أسس تصحيح الاختبار الشهري وتوزيع الدرجات',
    keyTitleEn: 'Monthly Exam Answer Key & Grade Distribution',
    defaultQuestions: 12,
    defaultMarks: 30,
    durationAr: '٤٥ دقيقة',
    durationEn: '45 minutes',
  },
  term: {
    labelAr: 'اختبار فصلي',
    labelEn: 'Term Exam',
    titleAr: 'الاختبار الفصلي',
    titleEn: 'Term Examination',
    keyTitleAr: 'أسس تصحيح الاختبار الفصلي وتوزيع الدرجات',
    keyTitleEn: 'Term Exam Answer Key & Grade Distribution',
    defaultQuestions: 16,
    defaultMarks: 40,
    durationAr: '٦٠ دقيقة',
    durationEn: '60 minutes',
  },
};

function getProjectQuestionCount(project: LessonProject): number {
  const loadedCount = (project.questionBank || []).length;
  if (loadedCount > 0) return loadedCount;
  return project.indexSummary?.questionsCount || 0;
}

interface ExamBuilderModalProps {
  open: boolean;
  projects: LessonProject[];
  folders?: LessonFolder[];
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  initialProjectId?: string;
  initialFolderId?: string;
  onHydrateProjects?: (targets: LessonProject[]) => Promise<LessonProject[]>;
  onUpdateQuestionDifficulty?: (
    projectId: string,
    questionId: string | undefined,
    questionText: string,
    difficulty: DifficultyLevelKey
  ) => void;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

function makeQuestionUid(entry: FlattenedQuestionItem, idx: number): string {
  return `${entry.projectId}__${entry.question.id || idx}`;
}

export const ExamBuilderModal: React.FC<ExamBuilderModalProps> = ({
  open,
  projects,
  folders = [],
  lang,
  teacherName = '',
  schoolName = '',
  schoolLogoUrl = '',
  initialProjectId,
  initialFolderId,
  onHydrateProjects,
  onUpdateQuestionDifficulty,
  onClose,
  onNotify,
}) => {
  const isRtl = lang === 'ar';

  const allPool = useMemo(
    () =>
      flattenProjectQuestions(projects).map((item, idx) => ({
        uid: makeQuestionUid(item, idx),
        item,
      })),
    [projects]
  );

  const projectsWithQuestions = useMemo(
    () => projects.filter((p) => (p.questionBank || []).length > 0),
    [projects]
  );

  // Left panel tabs: multi-lesson monthly/term studio vs manual questions/barème vs official header & Word template
  const [configTab, setConfigTab] = useState<'multi' | 'questions' | 'header'>('multi');
  const [previewMode, setPreviewMode] = useState<ExamVersionMode>('both');
  const [formVariant, setFormVariant] = useState<ExamFormVariant>('A');
  const [formBSeed, setFormBSeed] = useState<number>(2026);

  // Multi-lesson monthly/term exam studio state
  const [selectedFolderId, setSelectedFolderId] = useState<string>(initialFolderId || 'all');
  const [selectedLessonIds, setSelectedLessonIds] = useState<string[]>([]);
  const [examPreset, setExamPreset] = useState<ExamPresetId>('monthly');
  const [targetTotalMarks, setTargetTotalMarks] = useState<number>(30);
  const [targetQuestionCount, setTargetQuestionCount] = useState<number>(12);
  const [hydratingLessons, setHydratingLessons] = useState(false);

  // Picker filters
  const [projectFilter, setProjectFilter] = useState<string>(initialProjectId || 'all');
  const [bloomFilter, setBloomFilter] = useState<'all' | BloomLevelKey>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | QuestionBankItem['type']>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Selected questions with individual marks & sub-breakdown
  const [selections, setSelections] = useState<ExamQuestionSelection[]>([]);
  const [difficultyOverrides, setDifficultyOverrides] = useState<Record<string, DifficultyLevelKey>>({});
  const [watermark, setWatermark] = useState<PdfWatermarkConfig>(() =>
    loadSavedPdfWatermarkConfig()
  );
  const [wordTemplateId, setWordTemplateId] = useState<DocumentExportTemplateId>(() =>
    loadSavedDocumentExportTemplate()
  );
  const [busyExport, setBusyExport] = useState<'pdf' | 'word' | 'print' | null>(null);

  const updateWatermark = (patch: Partial<PdfWatermarkConfig>) => {
    setWatermark((prev) => {
      const next: PdfWatermarkConfig = { ...prev, ...patch };
      savePdfWatermarkConfig(next);
      return next;
    });
  };

  const handleSelectWordTemplate = (id: DocumentExportTemplateId) => {
    setWordTemplateId(id);
    saveDocumentExportTemplate(id);
  };

  const primaryLogoInputRef = useRef<HTMLInputElement | null>(null);
  const secondaryLogoInputRef = useRef<HTMLInputElement | null>(null);

  const firstProject = useMemo(
    () =>
      projectsWithQuestions.find((p) => p.id === initialProjectId) ||
      projectsWithQuestions[0],
    [projectsWithQuestions, initialProjectId]
  );

  const defaultDateStr = useMemo(() => {
    const now = new Date();
    return isRtl
      ? `${toArabicDigits(now.getDate())} - ${toArabicDigits(now.getMonth() + 1)} - ${toArabicDigits(now.getFullYear())}`
      : now.toISOString().slice(0, 10);
  }, [isRtl]);

  const defaultSubject =
    firstProject?.subject?.trim() || (isRtl ? 'التربية الدينية' : 'Religious Education');

  const [headerConfig, setHeaderConfig] = useState<ExamHeaderConfig>({
    associationName: 'جمعية التعليم الديني الإسلامي',
    departmentName: 'دائرة التربية الدينية في بيروت',
    schoolName: schoolName || '',
    examTitle: isRtl
      ? `الاختبار الجزئي في ${defaultSubject}`
      : `Assessment Exam — ${defaultSubject}`,
    examTitleAnswerKey: isRtl
      ? `أسس تصحيح الاختبار الجزئي والباريم في ${defaultSubject}`
      : `Answer Key & Marking Scheme (Barème) — ${defaultSubject}`,
    topicTitle: firstProject?.title || (isRtl ? 'اختبار شامل' : 'Unit Assessment'),
    subject: defaultSubject,
    grade: firstProject?.grade || '',
    semester: firstProject?.semester || (isRtl ? 'الفصل الدراسي الأول' : 'First Term'),
    date: defaultDateStr,
    examDuration: isRtl ? '٣٠ دقيقة' : '30 minutes',
    teacherName: teacherName || '',
    instructions: '',
    showBloomInKey: true,
    showAssociationLogo: true,
    associationLogoUrl: OFFICIAL_ASSOCIATION_LOGO_PATH,
    secondarySchoolLogoUrl: schoolLogoUrl || '',
    showBaremeSummaryTable: true,
  });

  // Lessons visible inside the chosen folder for multi-lesson monthly/term exam picking
  const folderScopedLessons = useMemo(() => {
    const filtered = projects.filter((p) => {
      if (selectedFolderId === 'all') return true;
      if (selectedFolderId === '__unfiled__') return !p.folderId;
      return p.folderId === selectedFolderId;
    });
    // Sort lessons that have questions first so teachers see ready lessons at the top
    return [...filtered].sort((a, b) => getProjectQuestionCount(b) - getProjectQuestionCount(a));
  }, [projects, selectedFolderId]);

  const unfiledCount = useMemo(
    () => projects.filter((p) => !p.folderId).length,
    [projects]
  );

  // Pre-seed initial balanced selection when modal opens
  useEffect(() => {
    if (!open) return;
    setWatermark(loadSavedPdfWatermarkConfig());
    setWordTemplateId(loadSavedDocumentExportTemplate());
    setProjectFilter(initialProjectId || 'all');

    const startFolder = initialFolderId && initialFolderId !== 'all' ? initialFolderId : 'all';
    setSelectedFolderId(startFolder);

    // Choose default tab: open Multi-Lesson Monthly/Term studio when multiple lessons exist (unless locked to 1 lesson)
    const shouldStartMulti = !initialProjectId && (projects.length >= 2 || startFolder !== 'all');
    setConfigTab(shouldStartMulti ? 'multi' : 'questions');

    const folderCandidates = projects.filter((p) => {
      if (startFolder === 'all') return true;
      if (startFolder === '__unfiled__') return !p.folderId;
      return p.folderId === startFolder;
    });
    const sortedCandidates = [...folderCandidates].sort(
      (a, b) => getProjectQuestionCount(b) - getProjectQuestionCount(a)
    );
    const defaultLessonIds = initialProjectId
      ? [initialProjectId]
      : sortedCandidates
          .filter((p) => getProjectQuestionCount(p) > 0)
          .slice(0, 4)
          .map((p) => p.id);
    const effectiveLessonIds =
      defaultLessonIds.length > 0
        ? defaultLessonIds
        : sortedCandidates.slice(0, 4).map((p) => p.id);
    setSelectedLessonIds(effectiveLessonIds);

    const effectivePreset: ExamPresetId =
      effectiveLessonIds.length >= 2 ? 'monthly' : 'quiz';
    const presetMeta = EXAM_PRESETS[effectivePreset];
    setExamPreset(effectivePreset);
    setTargetTotalMarks(presetMeta.defaultMarks);
    setTargetQuestionCount(presetMeta.defaultQuestions);

    const pickedSet = new Set(effectiveLessonIds);
    const sourcePool = initialProjectId
      ? allPool.filter((p) => p.item.projectId === initialProjectId)
      : pickedSet.size > 0
      ? allPool.filter((p) => pickedSet.has(p.item.projectId))
      : allPool;

    const initialAssembled = assembleBalancedMultiLessonExam(
      sourcePool.length > 0 ? sourcePool : allPool,
      {
        targetQuestionCount: presetMeta.defaultQuestions,
        targetTotalMarks: presetMeta.defaultMarks,
        lang,
      }
    );
    setSelections(initialAssembled);

    const selectedProjectsList = projects.filter((p) => pickedSet.has(p.id));
    const refProj =
      projectsWithQuestions.find((p) => p.id === initialProjectId) ||
      selectedProjectsList[0] ||
      projectsWithQuestions[0];
    const nextSubject =
      refProj?.subject?.trim() || (isRtl ? 'التربية الدينية' : 'Religious Education');
    const activeFolderObj = folders.find((f) => f.id === startFolder);
    const nextTopic =
      selectedProjectsList.length > 1
        ? activeFolderObj
          ? isRtl
            ? `${activeFolderObj.name} (${toArabicDigits(selectedProjectsList.length)} دروس)`
            : `${activeFolderObj.name} (${selectedProjectsList.length} lessons)`
          : selectedProjectsList
              .slice(0, 3)
              .map((p) => p.title)
              .join(isRtl ? ' · ' : ' · ')
        : refProj?.title || (isRtl ? 'اختبار شامل' : 'Unit Assessment');

    setHeaderConfig((prev) => ({
      ...prev,
      schoolName: prev.schoolName || schoolName || '',
      secondarySchoolLogoUrl: prev.secondarySchoolLogoUrl || schoolLogoUrl || '',
      teacherName: teacherName || prev.teacherName,
      subject: nextSubject,
      grade: refProj?.grade || prev.grade,
      semester: refProj?.semester || prev.semester,
      topicTitle: nextTopic,
      examDuration: isRtl ? presetMeta.durationAr : presetMeta.durationEn,
      examTitle: isRtl
        ? `${presetMeta.titleAr} في ${nextSubject}`
        : `${presetMeta.titleEn} — ${nextSubject}`,
      examTitleAnswerKey: isRtl
        ? `${presetMeta.keyTitleAr} في ${nextSubject}`
        : `${presetMeta.keyTitleEn} — ${nextSubject}`,
    }));
  }, [open, initialProjectId, initialFolderId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyExport) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busyExport, onClose]);

  const selectedUidSet = useMemo(
    () => new Set(selections.map((s) => s.uid)),
    [selections]
  );

  const filteredPool = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPool.filter(({ item }) => {
      if (projectFilter !== 'all' && item.projectId !== projectFilter) return false;
      if (bloomFilter !== 'all' && item.bloomKey !== bloomFilter) return false;
      if (typeFilter !== 'all' && item.question.type !== typeFilter) return false;
      if (q) {
        const hay = `${item.question.question} ${item.question.answer} ${item.projectTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allPool, projectFilter, bloomFilter, typeFilter, searchQuery]);

  const totalPoints = useMemo(
    () =>
      Math.round(
        selections.reduce((sum, s) => sum + (Number(s.points) || 0), 0) * 4
      ) / 4,
    [selections]
  );

  const lessonDistribution = useMemo(
    () => computeLessonMarksDistribution(selections),
    [selections]
  );

  const effectiveHeaderConfig = useMemo<ExamHeaderConfig>(
    () => ({
      ...headerConfig,
      watermark,
    }),
    [headerConfig, watermark]
  );

  const resolvedWatermarkText = useMemo(
    () =>
      resolvePdfWatermarkText(watermark, {
        schoolName: headerConfig.schoolName || headerConfig.associationName,
        teacherName: headerConfig.teacherName,
        lang,
      }),
    [watermark, headerConfig.schoolName, headerConfig.associationName, headerConfig.teacherName, lang]
  );

  const previewHtml = useMemo(() => {
    if (!open || selections.length === 0) return '';
    return buildExamPrintHtml(
      effectiveHeaderConfig,
      selections,
      previewMode,
      lang,
      undefined,
      undefined,
      formVariant,
      formBSeed
    );
  }, [open, effectiveHeaderConfig, selections, previewMode, lang, formVariant, formBSeed]);

  if (!open) return null;

  const toggleQuestion = (uid: string, item: FlattenedQuestionItem) => {
    if (selectedUidSet.has(uid)) {
      setSelections((prev) => prev.filter((s) => s.uid !== uid));
    } else {
      const overrideDiff = difficultyOverrides[uid];
      const effectiveItem: FlattenedQuestionItem = overrideDiff
        ? {
            ...item,
            difficultyKey: overrideDiff,
            question: { ...item.question, difficulty: overrideDiff },
          }
        : item;
      const defaultPts = effectiveItem.question.type === 'short_answer' ? 3 : 2;
      setSelections((prev) => [
        ...prev,
        {
          uid,
          item: effectiveItem,
          points: defaultPts,
          subBreakdown: defaultExamSubBreakdown(effectiveItem, defaultPts, lang),
        },
      ]);
    }
  };

  const handleAutoPickBalanced = () => {
    const candidates = filteredPool.length > 0 ? filteredPool : allPool;
    const byBloom = new Map<BloomLevelKey, typeof candidates>();
    candidates.forEach((c) => {
      const arr = byBloom.get(c.item.bloomKey) || [];
      arr.push(c);
      byBloom.set(c.item.bloomKey, arr);
    });
    const picked: ExamQuestionSelection[] = [];
    const targetCount = Math.min(10, candidates.length);
    let round = 0;
    while (picked.length < targetCount && round < 20) {
      let addedInRound = false;
      for (const lvl of BLOOM_LEVELS_META) {
        const bucket = byBloom.get(lvl.key);
        if (bucket && bucket[round]) {
          const entry = bucket[round];
          picked.push({
            uid: entry.uid,
            item: entry.item,
            points: entry.item.question.type === 'short_answer' ? 3 : 2,
          });
          addedInRound = true;
          if (picked.length >= targetCount) break;
        }
      }
      if (!addedInRound) break;
      round += 1;
    }
    setSelections(autoScaleExamSelections(picked, 20, lang));
  };

  const handleAutoScaleTotal = (target: number) => {
    setSelections((prev) => autoScaleExamSelections(prev, target, lang));
  };

  const updatePoints = (uid: string, pts: number) => {
    const nextPts = Math.max(0.5, Math.min(50, pts));
    setSelections((prev) =>
      prev.map((s) =>
        s.uid === uid
          ? {
              ...s,
              points: nextPts,
              subBreakdown: defaultExamSubBreakdown(s.item, nextPts, lang),
            }
          : s
      )
    );
  };

  const updateSubBreakdown = (uid: string, text: string) => {
    setSelections((prev) =>
      prev.map((s) => (s.uid === uid ? { ...s, subBreakdown: text } : s))
    );
  };

  const updateQuestionDifficulty = (
    uid: string,
    item: FlattenedQuestionItem,
    nextDiff: DifficultyLevelKey
  ) => {
    setDifficultyOverrides((prev) => ({ ...prev, [uid]: nextDiff }));
    setSelections((prev) =>
      prev.map((s) =>
        s.uid === uid
          ? {
              ...s,
              item: {
                ...s.item,
                difficultyKey: nextDiff,
                question: { ...s.item.question, difficulty: nextDiff },
              },
            }
          : s
      )
    );
    onUpdateQuestionDifficulty?.(item.projectId, item.question.id, item.question.question, nextDiff);
  };

  const moveSelection = (idx: number, delta: -1 | 1) => {
    const next = idx + delta;
    if (next < 0 || next >= selections.length) return;
    setSelections((prev) => {
      const copy = [...prev];
      const tmp = copy[idx];
      copy[idx] = copy[next];
      copy[next] = tmp;
      return copy;
    });
  };

  const handleLogoFileChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    slot: 'primary' | 'secondary'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      setHeaderConfig((prev) =>
        slot === 'primary'
          ? { ...prev, associationLogoUrl: dataUrl, showAssociationLogo: true }
          : { ...prev, secondarySchoolLogoUrl: dataUrl }
      );
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSelectFolderInStudio = (nextFolderId: string) => {
    setSelectedFolderId(nextFolderId);
    const matching = projects.filter((p) => {
      if (nextFolderId === 'all') return true;
      if (nextFolderId === '__unfiled__') return !p.folderId;
      return p.folderId === nextFolderId;
    });
    const sorted = [...matching].sort(
      (a, b) => getProjectQuestionCount(b) - getProjectQuestionCount(a)
    );
    const withQ = sorted.filter((p) => getProjectQuestionCount(p) > 0);
    const picked = (withQ.length > 0 ? withQ : sorted).slice(0, 4).map((p) => p.id);
    setSelectedLessonIds(picked);
  };

  const toggleStudioLesson = (projectId: string) => {
    setSelectedLessonIds((prev) =>
      prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId]
    );
  };

  const handleSelectPreset = (preset: ExamPresetId) => {
    setExamPreset(preset);
    const meta = EXAM_PRESETS[preset];
    setTargetTotalMarks(meta.defaultMarks);
    setTargetQuestionCount(meta.defaultQuestions);
  };

  const handleGenerateMultiLessonExam = async () => {
    if (selectedLessonIds.length === 0) return;
    setHydratingLessons(true);
    try {
      const selectedIdSet = new Set(selectedLessonIds);
      let chosenProjects = projects.filter((p) => selectedIdSet.has(p.id));
      const needsHydration = chosenProjects.filter(
        (p) => p.isLightweightIndex && (p.questionBank || []).length === 0
      );

      if (needsHydration.length > 0 && onHydrateProjects) {
        const hydrated = await onHydrateProjects(needsHydration);
        const hydratedById = new Map(hydrated.map((p) => [p.id, p]));
        chosenProjects = chosenProjects.map((p) => hydratedById.get(p.id) || p);
      }

      const candidatePool = flattenProjectQuestions(chosenProjects).map((item, idx) => ({
        uid: makeQuestionUid(item, idx),
        item,
      }));

      if (candidatePool.length === 0) {
        onNotify?.(
          isRtl
            ? 'لا تحتوي الدروس المختارة على أسئلة في بنك الأسئلة بعد. افتح الدرس وولّد أسئلته أولًا.'
            : 'The selected lessons have no questions in their question bank yet.'
        );
        return;
      }

      const assembled = assembleBalancedMultiLessonExam(candidatePool, {
        targetQuestionCount,
        targetTotalMarks,
        lang,
      });
      setSelections(assembled);

      const presetMeta = EXAM_PRESETS[examPreset];
      const refProj = chosenProjects[0];
      const nextSubject =
        refProj?.subject?.trim() || headerConfig.subject || (isRtl ? 'التربية الدينية' : 'Religious Education');
      const folderObj = folders.find((f) => f.id === selectedFolderId);
      const uniqueGrades = Array.from(
        new Set(chosenProjects.map((p) => (p.grade || '').trim()).filter(Boolean))
      );
      const topicBanner =
        chosenProjects.length > 1
          ? folderObj
            ? isRtl
              ? `${folderObj.name} — ${chosenProjects.map((p) => p.title).slice(0, 4).join(' · ')}`
              : `${folderObj.name} — ${chosenProjects.map((p) => p.title).slice(0, 4).join(' · ')}`
            : chosenProjects
                .map((p) => p.title)
                .slice(0, 4)
                .join(' · ')
          : refProj?.title || headerConfig.topicTitle;

      setHeaderConfig((prev) => ({
        ...prev,
        subject: nextSubject,
        grade: uniqueGrades.length === 1 ? uniqueGrades[0] : uniqueGrades.slice(0, 2).join(' / ') || prev.grade,
        semester: refProj?.semester || prev.semester,
        topicTitle: topicBanner,
        examDuration: isRtl ? presetMeta.durationAr : presetMeta.durationEn,
        examTitle: isRtl
          ? `${presetMeta.titleAr} في ${nextSubject}`
          : `${presetMeta.titleEn} — ${nextSubject}`,
        examTitleAnswerKey: isRtl
          ? `${presetMeta.keyTitleAr} في ${nextSubject}`
          : `${presetMeta.keyTitleEn} — ${nextSubject}`,
      }));

      const coveredCount = computeLessonMarksDistribution(assembled).length;
      onNotify?.(
        isRtl
          ? `تم توليد ${presetMeta.labelAr} متوازن من ${coveredCount} دروس (${assembled.length} سؤالًا · ${targetTotalMarks} درجة) مع نموذج الإجابة وتوزيع الدرجات.`
          : `Generated a balanced ${presetMeta.labelEn} across ${coveredCount} lessons (${assembled.length} Qs · /${targetTotalMarks}).`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر تحميل أسئلة بعض الدروس المختارة؛ حاول مجددًا.'
          : 'Failed to load questions from selected lessons.'
      );
    } finally {
      setHydratingLessons(false);
    }
  };

  const handleExportWord = async () => {
    if (selections.length === 0) return;
    setBusyExport('word');
    try {
      const { downloadExamWordDocx } = await import('../services/examWordExporter');
      await downloadExamWordDocx(
        effectiveHeaderConfig,
        selections,
        previewMode,
        lang,
        wordTemplateId,
        formVariant,
        formBSeed
      );
      const formLabelNote =
        formVariant === 'A_AND_B'
          ? isRtl
            ? ' (نموذج أ + نموذج ب)'
            : ' (Forms A & B)'
          : formVariant === 'B'
          ? isRtl
            ? ' (نموذج ب)'
            : ' (Form B)'
          : '';
      onNotify?.(
        previewMode === 'both'
          ? isRtl
            ? `تم تنزيل ملف Word (.docx)${formLabelNote} متضمنًا ورقة الطالب ونموذج الإجابة وتوزيع الدرجات بنجاح.`
            : `Downloaded Word (.docx) Exam${formLabelNote} with Student Copy, Answer Key & Grade Distribution.`
          : previewMode === 'student'
          ? isRtl
            ? `تم تنزيل ورقة الطالب${formLabelNote} بصيغة Word (.docx).`
            : `Downloaded Student Exam Sheet${formLabelNote} (.docx).`
          : isRtl
          ? `تم تنزيل نموذج الإجابة وتوزيع الدرجات${formLabelNote} بصيغة Word (.docx).`
          : `Downloaded Answer Key & Barème${formLabelNote} (.docx).`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر إنشاء ملف Word؛ حاول مجددًا.'
          : 'Failed to export exam Word file.'
      );
    } finally {
      setBusyExport(null);
    }
  };

  const handleExportPdf = async () => {
    if (selections.length === 0) return;
    setBusyExport('pdf');
    try {
      await downloadExamPdf(
        effectiveHeaderConfig,
        selections,
        previewMode,
        lang,
        formVariant,
        formBSeed
      );
      const formLabelNote =
        formVariant === 'A_AND_B'
          ? isRtl
            ? ' (نموذج أ + نموذج ب)'
            : ' (Forms A & B)'
          : formVariant === 'B'
          ? isRtl
            ? ' (نموذج ب)'
            : ' (Form B)'
          : '';
      onNotify?.(
        previewMode === 'both'
          ? isRtl
            ? `تم تصدير وتنزيل الاختبار الرسمي${formLabelNote} (نسخة الطالب + أسس التصحيح والباريم) بصيغة PDF بنجاح.`
            : `Downloaded Official Exam PDF${formLabelNote} (Student Copy + Answer Key & Barème).`
          : previewMode === 'student'
          ? isRtl
            ? `تم تنزيل ورقة الاختبار الرسمية للطالب${formLabelNote} بصيغة PDF.`
            : `Downloaded Official Student Exam PDF${formLabelNote}.`
          : isRtl
          ? `تم تنزيل أسس التصحيح والباريم للمعلّم${formLabelNote} بصيغة PDF.`
          : `Downloaded Official Answer Key & Barème PDF${formLabelNote}.`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر إنشاء ملف PDF؛ يمكنك استخدام زر «طباعة فورية» لحفظه كملف PDF.'
          : 'Failed to export exam PDF.'
      );
    } finally {
      setBusyExport(null);
    }
  };

  const handlePrint = async () => {
    if (selections.length === 0) return;
    setBusyExport('print');
    try {
      await printExamHtml(
        effectiveHeaderConfig,
        selections,
        previewMode,
        lang,
        formVariant,
        formBSeed
      );
    } finally {
      setBusyExport(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1F3A]/65 dark:bg-slate-950/80 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4 no-print"
      onClick={() => {
        if (!busyExport) onClose();
      }}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="exam-builder-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-7xl h-[93vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Modal Header — Official Association Forest Green & Gold */}
        <div className="bg-[#14532D] text-white px-5 py-3.5 border-b-2 border-[#C6A253] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={headerConfig.associationLogoUrl || OFFICIAL_ASSOCIATION_LOGO_PATH}
              alt={headerConfig.associationName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg bg-white p-0.5 object-contain shrink-0"
            />
            <div className="min-w-0">
              <h2 id="exam-builder-title" className="text-sm sm:text-base font-extrabold truncate">
                {isRtl
                  ? 'منشئ الاختبار الشهري والفصلي (Word وPDF)'
                  : 'Monthly & Term Exam Builder (Word & PDF)'}
              </h2>
              <p className="text-[11px] text-emerald-100 mt-0.5 truncate font-mono-num">
                {headerConfig.associationName} ·{' '}
                {isRtl
                  ? `${lessonDistribution.length} دروس · ${selections.length} أسئلة · ${totalPoints} علامة`
                  : `${lessonDistribution.length} lessons · ${selections.length} Qs · ${totalPoints} marks`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={selections.length === 0 || busyExport !== null}
              onClick={() => void handlePrint()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/15 border border-white/25 text-white text-xs font-bold hover:bg-white/25 disabled:opacity-50 whitespace-nowrap"
            >
              {busyExport === 'print' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5 text-[#E5C97B]" />
              )}
              <span>{isRtl ? 'طباعة' : 'Print'}</span>
            </button>

            <button
              type="button"
              disabled={selections.length === 0 || busyExport !== null}
              onClick={() => void handleExportWord()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-[#0B1F3A] text-xs font-extrabold hover:bg-emerald-50 disabled:opacity-50 whitespace-nowrap"
            >
              {busyExport === 'word' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#14532D]" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#14532D]" />
              )}
              <span>
                {busyExport === 'word'
                  ? isRtl
                    ? 'جارٍ إنشاء Word...'
                    : 'Building Word...'
                  : isRtl
                  ? 'تنزيل Word (.docx)'
                  : 'Download Word'}
              </span>
            </button>

            <button
              type="button"
              disabled={selections.length === 0 || busyExport !== null}
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#D8BA75] disabled:opacity-50 whitespace-nowrap"
            >
              {busyExport === 'pdf' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {busyExport === 'pdf'
                  ? isRtl
                    ? 'جارٍ إنشاء PDF...'
                    : 'Building PDF...'
                  : isRtl
                  ? 'تنزيل PDF'
                  : 'Download PDF'}
              </span>
            </button>

            <button
              type="button"
              disabled={busyExport !== null}
              onClick={onClose}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white disabled:opacity-50"
              aria-label={isRtl ? 'إغلاق' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Two-Pane Body */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
          {/* LEFT PANE: Multi-Lesson Studio + Question Picker + Official Header & Template */}
          <div className="lg:col-span-5 border-e border-slate-200 dark:border-slate-700 flex flex-col min-h-0 bg-white dark:bg-slate-900">
            {/* Config Sub-Tabs */}
            <div className="px-3.5 py-2.5 bg-[#F7F9FC] dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setConfigTab('multi')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                    configTab === 'multi'
                      ? 'bg-white dark:bg-slate-700 text-[#14532D] dark:text-emerald-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'اختبار فصلي' : 'Multi-Lesson'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfigTab('questions')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                    configTab === 'questions'
                      ? 'bg-white dark:bg-slate-700 text-[#14532D] dark:text-emerald-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    {isRtl ? `الأسئلة (${selections.length})` : `Items (${selections.length})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfigTab('header')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                    configTab === 'header'
                      ? 'bg-white dark:bg-slate-700 text-[#14532D] dark:text-emerald-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'الترويسة والقالب' : 'Header & Style'}</span>
                </button>
              </div>

              {configTab === 'questions' && (
                <button
                  type="button"
                  onClick={handleAutoPickBalanced}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#C6A253] bg-[#FFFDF8] dark:bg-amber-950/35 text-[11px] font-bold text-[#0B1F3A] dark:text-[#F5E0A3] hover:bg-[#F8F3E6] dark:hover:bg-amber-900/40 whitespace-nowrap"
                >
                  <Sparkles className="w-3 h-3 text-[#A58032] dark:text-[#E5C97B]" />
                  <span>{isRtl ? 'اختيار متوازن' : 'Auto-Balance'}</span>
                </button>
              )}
            </div>

            {configTab === 'multi' ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs bg-[#F7F9FC] dark:bg-slate-900">
                {/* Step 1: Choose Folder & 3-4 Lessons */}
                <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400 flex items-center gap-1.5">
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>
                        {isRtl
                          ? '١. اختر المجلد ثم الدروس المشمولة (٣ أو ٤ دروس)'
                          : '1. Choose Folder & Covered Lessons'}
                      </span>
                    </p>
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                      {isRtl
                        ? `${selectedLessonIds.length} محدّدة`
                        : `${selectedLessonIds.length} selected`}
                    </span>
                  </div>

                  <select
                    value={selectedFolderId}
                    onChange={(e) => handleSelectFolderInStudio(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D]"
                  >
                    <option value="all">
                      {isRtl
                        ? `كل المجلدات والدروس (${projects.length})`
                        : `All Folders & Lessons (${projects.length})`}
                    </option>
                    {folders.map((folder) => {
                      const count = projects.filter((p) => p.folderId === folder.id).length;
                      return (
                        <option key={folder.id} value={folder.id}>
                          {folder.name} ({count})
                        </option>
                      );
                    })}
                    {unfiledCount > 0 && (
                      <option value="__unfiled__">
                        {isRtl
                          ? `دروس غير مصنّفة في مجلد (${unfiledCount})`
                          : `Unfiled Lessons (${unfiledCount})`}
                      </option>
                    )}
                  </select>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedLessonIds(
                            folderScopedLessons
                              .filter((p) => getProjectQuestionCount(p) > 0)
                              .slice(0, 4)
                              .map((p) => p.id)
                          )
                        }
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-600 bg-[#F7F9FC] dark:bg-slate-900 text-[#14532D] dark:text-emerald-300 font-bold hover:border-[#14532D] whitespace-nowrap"
                      >
                        {isRtl ? 'تحديد أول ٤ دروس' : 'Pick Top 4'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedLessonIds(
                            folderScopedLessons
                              .filter((p) => getProjectQuestionCount(p) > 0)
                              .map((p) => p.id)
                          )
                        }
                        className="px-2 py-1 rounded border border-slate-200 dark:border-slate-600 bg-[#F7F9FC] dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold hover:border-slate-400 whitespace-nowrap"
                      >
                        {isRtl ? 'تحديد الكل' : 'Select All'}
                      </button>
                    </div>
                    {selectedLessonIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedLessonIds([])}
                        className="text-red-700 dark:text-rose-400 font-semibold hover:underline"
                      >
                        {isRtl ? 'إلغاء التحديد' : 'Clear'}
                      </button>
                    )}
                  </div>

                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/80 border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900">
                    {folderScopedLessons.length === 0 ? (
                      <p className="p-4 text-center text-slate-500 dark:text-slate-400">
                        {isRtl
                          ? 'لا توجد دروس داخل هذا المجلد.'
                          : 'No lessons found in this folder.'}
                      </p>
                    ) : (
                      folderScopedLessons.map((proj) => {
                        const checked = selectedLessonIds.includes(proj.id);
                        const qCount = getProjectQuestionCount(proj);
                        return (
                          <label
                            key={proj.id}
                            className={`flex items-center justify-between gap-2.5 px-3 py-2 cursor-pointer transition-colors ${
                              checked
                                ? 'bg-[#EDF7F0]/70 dark:bg-emerald-950/30'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleStudioLesson(proj.id)}
                                className="accent-[#14532D] dark:accent-emerald-500 w-3.5 h-3.5 shrink-0"
                              />
                              <span className="min-w-0">
                                <span className="block font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                                  {proj.title}
                                </span>
                                <span className="block text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                                  {[proj.subject, proj.grade].filter(Boolean).join(' · ') ||
                                    (isRtl ? 'درس محفوظ' : 'Saved lesson')}
                                </span>
                              </span>
                            </span>
                            <span
                              className={`text-[11px] font-bold tabular-nums shrink-0 ${
                                qCount > 0
                                  ? 'text-[#14532D] dark:text-emerald-300'
                                  : 'text-slate-400 dark:text-slate-500'
                              }`}
                            >
                              {isRtl ? `${qCount} سؤال` : `${qCount} Qs`}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Step 2: Exam Type, Marks & Question Count */}
                <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-3">
                  <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400">
                    {isRtl
                      ? '٢. نوع الاختبار وتوزيع الدرجات المتوازن'
                      : '2. Exam Type, Marks & Question Count'}
                  </p>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(['quiz', 'monthly', 'term'] as ExamPresetId[]).map((presetKey) => {
                      const preset = EXAM_PRESETS[presetKey];
                      const active = examPreset === presetKey;
                      return (
                        <button
                          key={presetKey}
                          type="button"
                          onClick={() => handleSelectPreset(presetKey)}
                          className={`px-2 py-2 rounded-lg border text-center transition-colors ${
                            active
                              ? 'border-[#14532D] bg-[#14532D] text-white font-extrabold'
                              : 'border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-200 font-bold hover:border-[#C6A253]'
                          }`}
                        >
                          <span className="block text-xs">
                            {isRtl ? preset.labelAr : preset.labelEn}
                          </span>
                          <span
                            className={`block text-[10px] mt-0.5 tabular-nums ${
                              active ? 'text-emerald-100' : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            /{preset.defaultMarks} · {preset.defaultQuestions}{' '}
                            {isRtl ? 'سؤال' : 'Qs'}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'الدرجة الكلّية' : 'Total Marks'}
                      </label>
                      <div className="flex flex-wrap gap-1">
                        {[20, 30, 40, 50, 100].map((mark) => (
                          <button
                            key={mark}
                            type="button"
                            onClick={() => setTargetTotalMarks(mark)}
                            className={`px-2 py-1 rounded border text-[11px] font-extrabold tabular-nums transition-colors ${
                              targetTotalMarks === mark
                                ? 'bg-[#14532D] text-white border-[#14532D]'
                                : 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-200 border-slate-200 dark:border-slate-600 hover:border-[#14532D]'
                            }`}
                          >
                            /{mark}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'عدد الأسئلة المطلوب' : 'Question Count'}
                      </label>
                      <select
                        value={targetQuestionCount}
                        onChange={(e) => setTargetQuestionCount(Number(e.target.value) || 12)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums text-[#0B1F3A] dark:text-slate-100"
                      >
                        {[6, 8, 10, 12, 14, 16, 20, 24].map((cnt) => (
                          <option key={cnt} value={cnt}>
                            {isRtl ? `${cnt} سؤالًا متوازنًا` : `${cnt} balanced questions`}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={selectedLessonIds.length === 0 || hydratingLessons}
                    onClick={() => void handleGenerateMultiLessonExam()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#0F4223] text-white text-xs font-extrabold transition-colors disabled:opacity-50"
                  >
                    {hydratingLessons ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#E5C97B]" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-[#E5C97B]" />
                    )}
                    <span>
                      {hydratingLessons
                        ? isRtl
                          ? 'جارٍ تجميع أسئلة الدروس وموازنة الاختبار...'
                          : 'Loading lesson banks & balancing exam...'
                        : isRtl
                        ? `توليد ${EXAM_PRESETS[examPreset].labelAr} متوازن من الدروس المختارة`
                        : `Generate Balanced ${EXAM_PRESETS[examPreset].labelEn}`}
                    </span>
                  </button>
                </div>

                {/* Live Per-Lesson Grade Distribution Breakdown */}
                {lessonDistribution.length > 0 && (
                  <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-[#EDF7F0] dark:bg-emerald-950/35 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#14532D] dark:text-emerald-300">
                        {isRtl
                          ? 'توزيع الدرجات والوزن النسبي حسب الدروس'
                          : 'Per-Lesson Grade Distribution'}
                      </span>
                      <span className="text-[11px] font-extrabold tabular-nums text-[#A61C1C] dark:text-rose-400">
                        {totalPoints} {isRtl ? 'درجة' : 'pts'}
                      </span>
                    </div>
                    <table className="w-full text-[11px] border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/50">
                          <th className="py-1.5 px-3 text-start font-bold">
                            {isRtl ? 'الدرس' : 'Lesson'}
                          </th>
                          <th className="py-1.5 px-2 text-center font-bold">
                            {isRtl ? 'الأسئلة' : 'Qs'}
                          </th>
                          <th className="py-1.5 px-2 text-center font-bold">
                            {isRtl ? 'الدرجة' : 'Marks'}
                          </th>
                          <th className="py-1.5 px-3 text-center font-bold">
                            {isRtl ? 'الوزن' : 'Weight'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-700/70">
                        {lessonDistribution.map((row) => (
                          <tr key={row.projectId}>
                            <td className="py-1.5 px-3 font-bold text-[#0B1F3A] dark:text-slate-100 truncate max-w-[155px]">
                              {row.projectTitle}
                            </td>
                            <td className="py-1.5 px-2 text-center tabular-nums text-slate-700 dark:text-slate-300">
                              {row.questionCount}
                            </td>
                            <td className="py-1.5 px-2 text-center tabular-nums font-extrabold text-[#14532D] dark:text-emerald-300">
                              {row.marks}
                            </td>
                            <td className="py-1.5 px-3 text-center tabular-nums text-slate-600 dark:text-slate-400">
                              {row.weightPct}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : configTab === 'header' ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-3.5 text-xs bg-[#F7F9FC] dark:bg-slate-900">
                {/* Word (.docx) Export Template Picker */}
                <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2.5">
                  <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400">
                    {isRtl ? 'قالب تنسيق ملف Word (.docx)' : 'Word (.docx) Visual Template'}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {DOCUMENT_EXPORT_TEMPLATES.map((tpl) => {
                      const active = wordTemplateId === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => handleSelectWordTemplate(tpl.id)}
                          className={`text-start p-2 rounded-lg border transition-colors ${
                            active
                              ? 'border-[#14532D] bg-[#EDF7F0]/70 dark:bg-emerald-950/40'
                              : 'border-slate-200 dark:border-slate-700 hover:border-[#C6A253]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: tpl.colors.primary }}
                            />
                            <span className="font-bold text-[11px] text-[#0B1F3A] dark:text-slate-100 truncate">
                              {isRtl ? tpl.nameAr : tpl.nameEn}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Official Logos Card */}
                <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-3">
                  <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400">
                    {isRtl ? 'شعار الجمعية والشعار المدرسي' : 'Official Logos'}
                  </p>

                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={headerConfig.associationLogoUrl || OFFICIAL_ASSOCIATION_LOGO_PATH}
                        alt={headerConfig.associationName}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-lg border border-slate-200 dark:border-slate-600 bg-white p-1 object-contain shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                          {isRtl ? 'شعار جمعية التعليم الديني' : 'Association Logo'}
                        </p>
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={headerConfig.showAssociationLogo}
                            onChange={(e) =>
                              setHeaderConfig((prev) => ({
                                ...prev,
                                showAssociationLogo: e.target.checked,
                              }))
                            }
                            className="accent-[#14532D] dark:accent-emerald-500"
                          />
                          <span>{isRtl ? 'إظهار في الترويسة' : 'Show in header'}</span>
                        </label>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => primaryLogoInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                      >
                        {isRtl ? 'تغيير' : 'Replace'}
                      </button>
                      {headerConfig.associationLogoUrl !== OFFICIAL_ASSOCIATION_LOGO_PATH && (
                        <button
                          type="button"
                          onClick={() =>
                            setHeaderConfig((prev) => ({
                              ...prev,
                              associationLogoUrl: OFFICIAL_ASSOCIATION_LOGO_PATH,
                              showAssociationLogo: true,
                            }))
                          }
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-300 hover:text-[#14532D] dark:hover:text-emerald-300"
                          title={isRtl ? 'استعادة الشعار المعتمد' : 'Restore default logo'}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      ref={primaryLogoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleLogoFileChange(e, 'primary')}
                      className="hidden"
                    />
                  </div>

                  {/* Optional Secondary School Logo */}
                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {headerConfig.secondarySchoolLogoUrl ? (
                        <img
                          src={headerConfig.secondarySchoolLogoUrl}
                          alt="School logo"
                          className="w-9 h-9 rounded border border-slate-200 dark:border-slate-600 object-contain bg-white p-0.5 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded border border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center text-slate-400 shrink-0">
                          <ImagePlus className="w-4 h-4" />
                        </div>
                      )}
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                        {isRtl ? 'شعار المدرسة (الجهة اليسرى - اختياري)' : 'School Logo (Optional)'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => secondaryLogoInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-600 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                      >
                        {headerConfig.secondarySchoolLogoUrl
                          ? isRtl
                            ? 'تغيير'
                            : 'Change'
                          : isRtl
                          ? 'رفع شعار'
                          : 'Upload'}
                      </button>
                      {headerConfig.secondarySchoolLogoUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setHeaderConfig((prev) => ({ ...prev, secondarySchoolLogoUrl: '' }))
                          }
                          className="p-1 rounded text-slate-400 hover:text-red-500"
                          title={isRtl ? 'إزالة' : 'Remove'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      ref={secondaryLogoInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleLogoFileChange(e, 'secondary')}
                      className="hidden"
                    />
                  </div>
                </div>

                {/* PDF Watermark Card */}
                <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2.5">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100 select-none">
                    <input
                      type="checkbox"
                      checked={watermark.enabled}
                      onChange={(e) => updateWatermark({ enabled: e.target.checked })}
                      className="accent-[#14532D] dark:accent-[#C6A253] w-3.5 h-3.5 rounded"
                    />
                    <Stamp className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
                    <span>{isRtl ? 'علامة مائية على صفحات الاختبار PDF' : 'Stamp Exam PDF Watermark'}</span>
                  </label>

                  {watermark.enabled && (
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                        {(
                          [
                            { id: 'school', labelAr: 'اسم المدرسة', labelEn: 'School' },
                            { id: 'teacher', labelAr: 'اسم المعلم', labelEn: 'Teacher' },
                            { id: 'both', labelAr: 'الاثنان معًا', labelEn: 'Both' },
                          ] as { id: PdfWatermarkSource; labelAr: string; labelEn: string }[]
                        ).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => updateWatermark({ source: item.id, customText: '' })}
                            className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                              watermark.source === item.id && !(watermark.customText || '').trim()
                                ? 'bg-[#14532D] text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:text-[#14532D] dark:hover:text-emerald-300'
                            }`}
                          >
                            {isRtl ? item.labelAr : item.labelEn}
                          </button>
                        ))}
                      </div>

                      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                        {(
                          [
                            { id: 'subtle', labelAr: 'خفيفة', labelEn: 'Light' },
                            { id: 'medium', labelAr: 'متوسطة', labelEn: 'Medium' },
                            { id: 'bold', labelAr: 'واضحة', labelEn: 'Strong' },
                          ] as { id: PdfWatermarkStrength; labelAr: string; labelEn: string }[]
                        ).map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => updateWatermark({ strength: s.id })}
                            className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                              (watermark.strength || 'subtle') === s.id
                                ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                                : 'text-slate-500 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white'
                            }`}
                          >
                            {isRtl ? s.labelAr : s.labelEn}
                          </button>
                        ))}
                      </div>

                      <input
                        type="text"
                        value={watermark.customText || ''}
                        onChange={(e) => updateWatermark({ customText: e.target.value.slice(0, 90) })}
                        placeholder={
                          resolvedWatermarkText ||
                          (isRtl ? 'نص مخصص للعلامة المائية...' : 'Custom watermark text...')
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#C6A253]"
                      />
                    </div>
                  )}
                </div>

                {/* Official Header Text Details */}
                <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-3">
                  <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400">
                    {isRtl ? 'بيانات الترويسة الرسمية' : 'Official Header Details'}
                  </p>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl ? 'الجهة / المؤسسة' : 'Association / Organization'}
                    </label>
                    <input
                      type="text"
                      value={headerConfig.associationName}
                      onChange={(e) =>
                        setHeaderConfig({ ...headerConfig, associationName: e.target.value })
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 font-bold text-[#14532D] dark:text-emerald-300 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'الدائرة / الفرع' : 'Department'}
                      </label>
                      <input
                        type="text"
                        value={headerConfig.departmentName}
                        onChange={(e) =>
                          setHeaderConfig({ ...headerConfig, departmentName: e.target.value })
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 font-semibold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'اسم المدرسة / الثانوية (اختياري)' : 'School Name (Optional)'}
                      </label>
                      <input
                        type="text"
                        value={headerConfig.schoolName}
                        onChange={(e) =>
                          setHeaderConfig({ ...headerConfig, schoolName: e.target.value })
                        }
                        placeholder={isRtl ? 'مثال: ثانوية المهدي (عج) - الحدث' : 'e.g., School Name'}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl ? 'عنوان ورقة الطالب' : 'Student Sheet Title'}
                    </label>
                    <input
                      type="text"
                      value={headerConfig.examTitle}
                      onChange={(e) =>
                        setHeaderConfig({ ...headerConfig, examTitle: e.target.value })
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl ? 'عنوان مفتاح التصحيح والباريم' : 'Answer Key & Barème Title'}
                    </label>
                    <input
                      type="text"
                      value={headerConfig.examTitleAnswerKey}
                      onChange={(e) =>
                        setHeaderConfig({ ...headerConfig, examTitleAnswerKey: e.target.value })
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl ? 'الموضوع' : 'Topic Banner'}
                    </label>
                    <input
                      type="text"
                      value={headerConfig.topicTitle}
                      onChange={(e) =>
                        setHeaderConfig({ ...headerConfig, topicTitle: e.target.value })
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 font-bold text-[#14532D] dark:text-emerald-300 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'الصف الدراسي' : 'Grade'}
                      </label>
                      <input
                        type="text"
                        value={headerConfig.grade}
                        onChange={(e) =>
                          setHeaderConfig({ ...headerConfig, grade: e.target.value })
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'الفصل الدراسي' : 'Semester'}
                      </label>
                      <input
                        type="text"
                        value={headerConfig.semester}
                        onChange={(e) =>
                          setHeaderConfig({ ...headerConfig, semester: e.target.value })
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'المدّة' : 'Duration'}
                      </label>
                      <input
                        type="text"
                        value={headerConfig.examDuration}
                        onChange={(e) =>
                          setHeaderConfig({ ...headerConfig, examDuration: e.target.value })
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'التاريخ' : 'Date'}
                      </label>
                      <input
                        type="text"
                        value={headerConfig.date}
                        onChange={(e) =>
                          setHeaderConfig({ ...headerConfig, date: e.target.value })
                        }
                        placeholder=".... - .... - ......"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono-num focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl ? 'توجيهات للطلبة (اختياري)' : 'Student Instructions (Optional)'}
                    </label>
                    <textarea
                      rows={2}
                      value={headerConfig.instructions}
                      onChange={(e) =>
                        setHeaderConfig({ ...headerConfig, instructions: e.target.value })
                      }
                      placeholder={
                        isRtl
                          ? 'اتركه فارغًا للمطابقة الكاملة للنموذج الرسمي أو أضف توجيهًا مختصرًا...'
                          : 'Optional short instructions shown on Student Copy...'
                      }
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                    />
                  </div>

                  <div className="space-y-2 pt-1">
                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={headerConfig.showBaremeSummaryTable}
                        onChange={(e) =>
                          setHeaderConfig({
                            ...headerConfig,
                            showBaremeSummaryTable: e.target.checked,
                          })
                        }
                        className="accent-[#14532D] dark:accent-emerald-500"
                      />
                      <span>
                        {isRtl
                          ? 'إدراج جدول ملخّص باريم العلامة وتوزيع بلوم في مفتاح التصحيح'
                          : "Include Barème & Bloom's Summary Table on Answer Key"}
                      </span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={headerConfig.showBloomInKey}
                        onChange={(e) =>
                          setHeaderConfig({
                            ...headerConfig,
                            showBloomInKey: e.target.checked,
                          })
                        }
                        className="accent-[#14532D] dark:accent-emerald-500"
                      />
                      <span>
                        {isRtl
                          ? 'إظهار اسم الدرس ومستوى بلوم أسفل كل بند في مفتاح التصحيح'
                          : "Show source lesson & Bloom's level per item in Answer Key"}
                      </span>
                    </label>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0">
                {/* Multi-lesson Question Filters */}
                <div className="p-3 border-b border-slate-200 dark:border-slate-700 space-y-2 bg-white dark:bg-slate-900 shrink-0">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute top-1/2 -translate-y-1/2 start-3" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={isRtl ? 'بحث في أسئلة جميع الدروس...' : 'Search across all lessons...'}
                      className="w-full ps-8 pe-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <select
                      value={projectFilter}
                      onChange={(e) => setProjectFilter(e.target.value)}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-[#0B1F3A] dark:text-slate-100 truncate"
                    >
                      <option value="all">{isRtl ? 'كل الدروس' : 'All Lessons'}</option>
                      {projectsWithQuestions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                    <select
                      value={bloomFilter}
                      onChange={(e) => setBloomFilter(e.target.value as 'all' | BloomLevelKey)}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-[#0B1F3A] dark:text-slate-100"
                    >
                      <option value="all">{isRtl ? 'كل بلوم' : 'All Bloom'}</option>
                      {BLOOM_LEVELS_META.map((b) => (
                        <option key={b.key} value={b.key}>
                          {isRtl ? b.labelAr : b.labelEn}
                        </option>
                      ))}
                    </select>
                    <select
                      value={typeFilter}
                      onChange={(e) => setTypeFilter(e.target.value as 'all' | QuestionBankItem['type'])}
                      className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-[#0B1F3A] dark:text-slate-100"
                    >
                      <option value="all">{isRtl ? 'كل الأنواع' : 'All Types'}</option>
                      <option value="true_false">{isRtl ? 'صح وخطأ' : 'T/F'}</option>
                      <option value="mcq">{isRtl ? 'اختيار متعدد' : 'MCQ'}</option>
                      <option value="fill_blank">{isRtl ? 'فراغ' : 'Fill'}</option>
                      <option value="short_answer">{isRtl ? 'مقالي' : 'Short'}</option>
                    </select>
                  </div>
                </div>

                {/* Selected Questions & Official Barème Distribution Strip */}
                {selections.length > 0 && (
                  <div className="p-3 bg-[#F6FBF8] dark:bg-emerald-950/25 border-b border-[#C5DDD0] dark:border-emerald-900/60 max-h-56 overflow-y-auto space-y-2 shrink-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-extrabold text-[#14532D] dark:text-emerald-300">
                        {isRtl
                          ? `الباريم وتوزيع العلامات (${selections.length} أسئلة · المجموع ${totalPoints})`
                          : `Barème (${selections.length} Qs · Total ${totalPoints})`}
                      </span>
                      <div className="flex items-center gap-1">
                        {[10, 20, 30, 40].map((target) => (
                          <button
                            key={target}
                            type="button"
                            onClick={() => handleAutoScaleTotal(target)}
                            className={`px-2 py-0.5 rounded border text-[10.5px] font-extrabold font-mono-num transition-colors ${
                              totalPoints === target
                                ? 'bg-[#14532D] text-white border-[#14532D]'
                                : 'bg-white dark:bg-slate-800 text-[#14532D] dark:text-emerald-300 border-slate-200 dark:border-slate-600 hover:border-[#14532D] dark:hover:border-emerald-400'
                            }`}
                          >
                            /{target}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setSelections([])}
                          className="ms-1 text-red-700 dark:text-rose-400 hover:underline font-semibold"
                        >
                          {isRtl ? 'مسح' : 'Clear'}
                        </button>
                      </div>
                    </div>

                    {selections.map((sel, idx) => (
                      <div
                        key={sel.uid}
                        className="px-2.5 py-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex-1 truncate">
                            <span className="font-mono-num font-bold text-[#14532D] dark:text-emerald-400 me-1">
                              {idx + 1}.
                            </span>
                            <span className="font-semibold text-[#0B1F3A] dark:text-slate-100">
                              {sel.item.question.question}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <input
                              type="number"
                              min={0.5}
                              max={50}
                              step={0.5}
                              value={sel.points}
                              onChange={(e) => updatePoints(sel.uid, Number(e.target.value) || 0.5)}
                              aria-label={isRtl ? 'علامة السؤال' : 'Question marks'}
                              className="w-12 px-1.5 py-0.5 rounded border border-[#14532D]/40 dark:border-emerald-600/60 bg-white dark:bg-slate-900 text-center font-mono-num font-extrabold text-[#A61C1C] dark:text-rose-400"
                            />
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveSelection(idx, -1)}
                              className="p-0.5 text-slate-400 hover:text-[#14532D] dark:hover:text-emerald-300 disabled:opacity-30"
                              aria-label="Move up"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === selections.length - 1}
                              onClick={() => moveSelection(idx, 1)}
                              className="p-0.5 text-slate-400 hover:text-[#14532D] dark:hover:text-emerald-300 disabled:opacity-30"
                              aria-label="Move down"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelections((prev) => prev.filter((s) => s.uid !== sel.uid))}
                              className="p-0.5 text-slate-400 hover:text-red-500"
                              aria-label="Remove"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <QuestionDifficultySelector
                            value={difficultyOverrides[sel.uid] || sel.item.question.difficulty}
                            onChange={(next) => updateQuestionDifficulty(sel.uid, sel.item, next)}
                            lang={lang}
                            size="xs"
                          />
                          <input
                            type="text"
                            value={sel.subBreakdown ?? ''}
                            onChange={(e) => updateSubBreakdown(sel.uid, e.target.value)}
                            placeholder={
                              isRtl
                                ? 'تفصيل الباريم (مثال: علامتان لكل بند...)'
                                : 'Sub-mark breakdown...'
                            }
                            className="flex-1 min-w-[140px] px-2 py-1 rounded border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-[10.5px] text-slate-600 dark:text-slate-300 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Question Pool Checklist */}
                <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-white dark:bg-slate-900">
                  {filteredPool.length === 0 ? (
                    <p className="text-center text-xs text-slate-500 dark:text-slate-400 py-8">
                      {isRtl ? 'لا توجد أسئلة مطابقة لهذا الفلتر.' : 'No matching questions found.'}
                    </p>
                  ) : (
                    filteredPool.map(({ uid, item }) => {
                      const isPicked = selectedUidSet.has(uid);
                      const effectiveDifficulty =
                        difficultyOverrides[uid] || item.question.difficulty;
                      return (
                        <div
                          key={uid}
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleQuestion(uid, item)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleQuestion(uid, item);
                            }
                          }}
                          className={`w-full text-start p-3 rounded-lg border transition-colors space-y-1.5 cursor-pointer ${
                            isPicked
                              ? 'border-[#14532D] dark:border-emerald-500 bg-[#EDF7F0]/55 dark:bg-emerald-950/35'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:border-[#C6A253]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 leading-snug">
                              {item.question.question}
                            </p>
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center shrink-0 mt-0.5 border ${
                                isPicked
                                  ? 'bg-[#14532D] border-[#14532D] text-white'
                                  : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                              }`}
                            >
                              {isPicked && <Check className="w-3 h-3" />}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              {item.projectTitle} · {getBloomLabel(item.bloomKey, lang)} ·{' '}
                              {getQuestionTypeLabel(item.question.type, lang)}
                            </p>
                            <QuestionDifficultySelector
                              value={effectiveDifficulty}
                              onChange={(next) => updateQuestionDifficulty(uid, item, next)}
                              lang={lang}
                              size="xs"
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT PANE: Official Dual-Version Live A4 Preview */}
          <div className="lg:col-span-7 flex flex-col min-h-0 bg-slate-200/80 dark:bg-slate-950">
            {/* Version Switcher Strip */}
            <div className="px-4 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    {
                      id: 'both',
                      label: isRtl ? 'النسختان معًا' : 'Both Copies',
                      icon: <ClipboardCheck className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'student',
                      label: isRtl ? 'نسخة الطالب' : 'Student Copy',
                      icon: <FileText className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'answer_key',
                      label: isRtl ? 'التصحيح والباريم' : 'Answer Key & Barème',
                      icon: <FileCheck2 className="w-3.5 h-3.5" />,
                    },
                  ] as { id: ExamVersionMode; label: string; icon: React.ReactNode }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPreviewMode(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                      previewMode === tab.id
                        ? 'bg-[#14532D] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-[#14532D] dark:hover:text-emerald-300'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>

              {/* Equivalent Exam Form Selector (Form A / Form B / Forms A + B) */}
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {(
                    [
                      { id: 'A', label: isRtl ? 'نموذج أ' : 'Form A' },
                      { id: 'B', label: isRtl ? 'نموذج ب' : 'Form B' },
                      { id: 'A_AND_B', label: isRtl ? 'نموذجان أ + ب' : 'Forms A + B' },
                    ] as { id: ExamFormVariant; label: string }[]
                  ).map((fv) => (
                    <button
                      key={fv.id}
                      type="button"
                      onClick={() => setFormVariant(fv.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                        formVariant === fv.id
                          ? 'bg-[#0B1F3A] text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                      }`}
                    >
                      {fv.label}
                    </button>
                  ))}
                </div>
                {formVariant !== 'A' && (
                  <button
                    type="button"
                    onClick={() => setFormBSeed((s) => s + 37)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253] transition-colors whitespace-nowrap"
                    title={
                      isRtl
                        ? 'إعادة خلط ترتيب الأسئلة والخيارات في نموذج ب مع الحفاظ على تكافؤ الدرجات'
                        : 'Reshuffle Form B question & option order while preserving mark parity'
                    }
                  >
                    <Shuffle className="w-3 h-3 text-[#A58032]" />
                    <span>{isRtl ? 'خلط ب' : 'Shuffle B'}</span>
                  </button>
                )}
              </div>

              <span className="text-[11px] font-mono-num font-extrabold text-[#A61C1C] dark:text-rose-400">
                {isRtl ? `العلامة الكلّية: ${totalPoints}` : `Total: ${totalPoints} pts`}
              </span>
            </div>

            {/* Live A4 Paper Sheet */}
            <div className="flex-1 overflow-auto p-3 sm:p-5 flex justify-center">
              {selections.length === 0 ? (
                <div className="my-auto text-center space-y-2 max-w-sm">
                  <ClipboardCheck className="w-8 h-8 text-[#14532D] dark:text-emerald-400 mx-auto" />
                  <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl
                      ? 'اختر أسئلة من القائمة لإنشاء ورقة الاختبار الرسمية'
                      : 'Select questions from the left to build your official exam'}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {isRtl
                      ? 'تُنظّم الأسئلة تلقائيًا وفق نموذج جمعية التعليم الديني الإسلامي مع باريم العلامات ونسخة الطالب ومفتاح التصحيح.'
                      : 'Questions are formatted automatically with the official Association header, Barème marks, Student Copy, and Answer Key.'}
                  </p>
                </div>
              ) : (
                <div className="w-full max-w-[800px] bg-white border border-slate-300 dark:border-slate-700 rounded-lg shadow-lg overflow-hidden flex flex-col min-h-[600px]">
                  <iframe
                    title={isRtl ? 'معاينة الاختبار الرسمي PDF' : 'Official Exam Paper Preview'}
                    srcDoc={previewHtml}
                    sandbox=""
                    className="w-full flex-1 border-0 bg-white"
                    style={{ minHeight: '620px' }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
