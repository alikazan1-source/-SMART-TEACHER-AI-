import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookMarked,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  FileText,
  Globe,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  MessageSquareText,
  Palette,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Shapes,
  ShieldCheck,
  Shuffle,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type {
  DesignConfig,
  LessonProject,
  PptxTransitionStyle,
  PresentationSlide,
  SlideChartData,
  SlideChartType,
  SlideVisualDirection,
} from '../types/lesson';
import { DESIGN_TEMPLATES } from '../data/templates';
import {
  apiAutoEnrichDeckMedia,
  apiDownloadPptx,
  apiGenerateDeckVisuals,
  apiGeneratePresentation,
  apiGenerateSlideVisual,
  apiRegenerateItem,
} from '../services/apiClient';
import { syncOutputsFromApprovedLesson } from '../services/outputSync';
import {
  countWords,
  enforcePresentationPedagogicalRules,
  evaluatePresentationCompliance,
  isYoungLearnersLesson,
} from '../services/presentationRules';
import { normalizeSlideChartData } from '../services/slideVisualGenerator';
import {
  findDesignTemplateById,
  getTemplateBackgroundDataUri,
  getTemplateVisualProfile,
  pickNextFreshTemplate,
  recordUsedTemplate,
} from '../services/slideTemplateThemes';
import {
  SLIDE_ICON_LIBRARY,
  findLibraryIconById,
  findLibraryIllustrationById,
  recommendIconIdForSlide,
  renderLibraryIconSvg,
} from '../data/slideVisualLibrary';
import { SlideChartPreview, SlideIconBadgePreview, SlideIllustrationPreview } from './SlideVisualPreview';
import { SlideAssetLibraryModal, type SlideAssetLibraryTab } from './SlideAssetLibraryModal';
import { PresentationQualityModal } from './PresentationQualityModal';
import { PptxExportPaletteModal } from './PptxExportPaletteModal';
import {
  applyPaletteToProjectForPptx,
  extractCurrentDeckColors,
  type PptxPaletteColors,
} from '../data/pptxPaletteArchetypes';
import { IslamicReferenceDrawer } from './IslamicReferenceDrawer';
import { PresentationTemplatePicker, TemplateMiniSlidePreview } from './PresentationTemplatePicker';
import { auditPresentationBeforeExport } from '../services/presentationQualityAudit';
import { exportPresentationToPdf } from '../services/presentationPdfExporter';

interface DesignStudioAndDeckProps {
  project: LessonProject;
  isDemoMode: boolean;
  isOnline: boolean;
  onUpdateProject: (updated: LessonProject, revisionLabel?: string) => void;
  schoolName?: string;
  schoolLogoUrl?: string;
  teacherName?: string;
}

const OFFICIAL_PPTX_LOGO_URL =
  '/assets/aistudio/56936286_2652204891518005_9007905922890072064_n_38ee3e9e.png';
const OFFICIAL_PPTX_ORG_1 = 'جمعية التعليم الديني الإسلامي';
const OFFICIAL_PPTX_ORG_2 = 'دائرة التربية الدينية في بيروت';
const OFFICIAL_PPTX_ORG_FULL = `${OFFICIAL_PPTX_ORG_1} – ${OFFICIAL_PPTX_ORG_2}`;

function isAnswerFeedbackSlide(s?: PresentationSlide): boolean {
  if (!s) return false;
  return (
    s.layout === 'answer_feedback' ||
    s.slideRole === 'answer_feedback' ||
    s.slideRole === 'closing_answer'
  );
}

function getSlideRoleLabel(s: PresentationSlide, isRtl: boolean): { text: string; tone: 'emerald' | 'gold' | 'navy' } {
  if (s.slideRole === 'closing_answer') {
    return {
      text: isRtl ? 'الإجابة النموذجية والتعزيز الإيجابي' : 'Model Answer & Reinforcement',
      tone: 'emerald',
    };
  }
  if (isAnswerFeedbackSlide(s)) {
    return {
      text: isRtl ? 'إجابة نموذجية وتغذية راجعة' : 'Model Answer & Feedback',
      tone: 'emerald',
    };
  }
  if (s.layout === 'warmup' || s.slideRole === 'warmup') {
    return { text: isRtl ? 'تهيئة حافزة' : 'Warm-Up', tone: 'gold' };
  }
  if (s.layout === 'objectives' || s.slideRole === 'objectives') {
    return { text: isRtl ? 'أهداف تعليمية' : 'Objectives', tone: 'navy' };
  }
  if (s.slideRole === 'closing_question' || s.layout === 'assessment') {
    return { text: isRtl ? 'تقويم ختامي تأملي' : 'Closing Reflection', tone: 'gold' };
  }
  if (s.layout === 'activity' || s.slideRole === 'inquiry_activity') {
    return { text: isRtl ? 'استقصاء ونشاط صفي' : 'Inquiry & Activity', tone: 'gold' };
  }
  if (s.layout === 'quiz') {
    return { text: isRtl ? 'سؤال تفكير' : 'Thinking Check', tone: 'gold' };
  }
  if (s.layout === 'summary' || s.slideRole === 'summary') {
    return { text: isRtl ? 'خلاصة الدرس' : 'Summary', tone: 'navy' };
  }
  if (s.layout === 'timeline_infographic') {
    return { text: isRtl ? 'المخطط الزمني' : 'Timeline Infographic', tone: 'emerald' };
  }
  if (s.layout === 'quote_spotlight') {
    return { text: isRtl ? 'بطاقة اقتباس محوري' : 'Quote Spotlight', tone: 'gold' };
  }
  if (s.layout === 'multi_column') {
    return { text: isRtl ? 'أعمدة متعددة' : 'Multi-Column', tone: 'navy' };
  }
  if (s.layout === 'section_divider') {
    return { text: isRtl ? 'فاصل فصل ومحور' : 'Section Divider', tone: 'gold' };
  }
  if (s.layout === 'comparison_vs') {
    return { text: isRtl ? 'مقارنة بصرية (VS)' : 'Comparison VS', tone: 'emerald' };
  }
  if (s.layout === 'kpi_spotlight') {
    return { text: isRtl ? 'بطاقات أرقام ومحاور' : 'KPI Spotlight', tone: 'gold' };
  }
  if (s.layout === 'bloom_ladder') {
    return { text: isRtl ? 'سلّم بلوم المعرفي' : 'Bloom Ladder', tone: 'navy' };
  }
  if (s.layout === 'diagram_flow') {
    return { text: isRtl ? 'مخطط خطوات متسلسلة' : 'Process Flow', tone: 'emerald' };
  }
  if (s.layout === 'cover' || s.slideRole === 'cover') {
    return { text: isRtl ? 'شريحة العنوان' : 'Cover', tone: 'navy' };
  }
  return { text: s.layout, tone: 'navy' };
}

export const DesignStudioAndDeck: React.FC<DesignStudioAndDeckProps> = ({
  project,
  isDemoMode,
  isOnline,
  onUpdateProject,
  schoolName,
  schoolLogoUrl,
  teacherName,
}) => {
  const isRtl = project.language !== 'en';
  const slides = project.presentation?.slides || [];
  const design = project.designConfig;

  const previewTimelinePhases = useMemo(() => {
    const planTl = project.lessonPlan?.timeline || [];
    if (planTl.length >= 2) {
      return planTl.slice(0, 5).map((b, idx) => ({
        id: b.id || `tl_${idx}`,
        label: b.phase || (isRtl ? `المرحلة ${idx + 1}` : `Phase ${idx + 1}`),
        minutes: Math.max(1, Number(b.minutes) || 5),
        summary: [b.teacherRole, b.studentRole].filter(Boolean).join(' · '),
        strategy: b.strategy,
      }));
    }
    const prepRows = project.lessonPlan?.officialPrepForm?.rows || [];
    if (prepRows.length >= 2) {
      return prepRows.slice(0, 5).map((r, idx) => ({
        id: r.id || `prep_${idx}`,
        label: r.bloomLevel || (isRtl ? `الهدف ${idx + 1}` : `Step ${idx + 1}`),
        minutes: Math.max(1, Number(r.minutes) || 5),
        summary: r.objective || r.stepsAndActivities || '',
        strategy: r.method,
      }));
    }
    const total = Math.max(15, Number(project.durationMinutes) || 35);
    const m1 = Math.max(3, Math.round(total * 0.15));
    const m2 = Math.max(5, Math.round(total * 0.35));
    const m3 = Math.max(5, Math.round(total * 0.3));
    const m4 = Math.max(3, total - m1 - m2 - m3);
    return isRtl
      ? [
          { id: 'p1', label: 'التهيئة والأهداف', minutes: m1, summary: 'إثارة الدافعية وربط الدرس بالأهداف.', strategy: 'العصف الذهني' },
          { id: 'p2', label: 'بناء المفاهيم', minutes: m2, summary: 'عرض الأفكار الرئيسة والشواهد.', strategy: 'الحوار والمناقشة' },
          { id: 'p3', label: 'النشاط والتطبيق', minutes: m3, summary: 'تطبيق عملي وأنشطة صفية استقصائية.', strategy: 'التعلم التعاوني' },
          { id: 'p4', label: 'التقويم والخاتمة', minutes: m4, summary: 'الخلاصة والتقويم البنائي.', strategy: 'التقويم البنائي' },
        ]
      : [
          { id: 'p1', label: 'Warm-Up', minutes: m1, summary: 'Spark curiosity and preview objectives.', strategy: 'Hook & Inquiry' },
          { id: 'p2', label: 'Core Concepts', minutes: m2, summary: 'Explore key ideas and examples.', strategy: 'Guided Discovery' },
          { id: 'p3', label: 'Active Practice', minutes: m3, summary: 'Collaborative classroom practice.', strategy: 'Cooperative' },
          { id: 'p4', label: 'Wrap-Up', minutes: m4, summary: 'Summary takeaways and check.', strategy: 'Formative Check' },
        ];
  }, [project.lessonPlan, project.durationMinutes, isRtl]);

  const [selectedSlideIdx, setSelectedSlideIdx] = useState(0);
  const [rightPanel, setRightPanel] = useState<'edit' | 'design'>('edit');
  const [presentMode, setPresentMode] = useState(false);
  const [regenPrompt, setRegenPrompt] = useState('');
  const [regenerating, setRegenerating] = useState(false);
  const [generatingVisual, setGeneratingVisual] = useState(false);
  const [generatingDeckVisuals, setGeneratingDeckVisuals] = useState(false);
  const [rebuildingDeck, setRebuildingDeck] = useState(false);
  const [exportingPptx, setExportingPptx] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [assetLibraryOpen, setAssetLibraryOpen] = useState(false);
  const [assetLibraryTab, setAssetLibraryTab] = useState<SlideAssetLibraryTab>('web_photos');
  const [enrichingExternalMedia, setEnrichingExternalMedia] = useState(false);
  const [qualityModalOpen, setQualityModalOpen] = useState(false);
  const [pptxPaletteModalOpen, setPptxPaletteModalOpen] = useState(false);
  const [templateGalleryOpen, setTemplateGalleryOpen] = useState(false);
  const [stripPreviewSlide, setStripPreviewSlide] = useState<'cover' | 'content'>('cover');
  const [refDrawerOpen, setRefDrawerOpen] = useState(false);
  const [showRehearsalNotes, setShowRehearsalNotes] = useState(false);
  const [rehearsalSeconds, setRehearsalSeconds] = useState(0);
  const [rehearsalRunning, setRehearsalRunning] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');
  const [dragSlideIdx, setDragSlideIdx] = useState<number | null>(null);
  const [dragOverSlideIdx, setDragOverSlideIdx] = useState<number | null>(null);
  const touchSlideDragRef = useRef<{ fromIdx: number; targetIdx: number } | null>(null);
  const imageUploadRef = useRef<HTMLInputElement | null>(null);
  const rehearsalOverlayRef = useRef<HTMLDivElement | null>(null);

  const openRehearsalMode = () => {
    setRehearsalSeconds(0);
    setRehearsalRunning(true);
    setShowRehearsalNotes(false);
    setPresentMode(true);
  };

  const closeRehearsalMode = () => {
    setPresentMode(false);
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  };

  // Rehearsal pacing timer
  useEffect(() => {
    if (!presentMode || !rehearsalRunning) return;
    const timer = window.setInterval(() => {
      setRehearsalSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [presentMode, rehearsalRunning]);

  // Keyboard navigation during Fullscreen Rehearsal Mode
  useEffect(() => {
    if (!presentMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRehearsalMode();
      } else if (e.key === ' ' || e.key === 'Enter' || (isRtl ? e.key === 'ArrowLeft' : e.key === 'ArrowRight')) {
        e.preventDefault();
        setSelectedSlideIdx((i) => Math.min(slides.length - 1, i + 1));
      } else if (isRtl ? e.key === 'ArrowRight' : e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedSlideIdx((i) => Math.max(0, i - 1));
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setShowRehearsalNotes((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [presentMode, slides.length, isRtl]);

  const toggleBrowserFullscreen = () => {
    const el = rehearsalOverlayRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (typeof el.requestFullscreen === 'function') {
      el.requestFullscreen().catch(() => {});
    }
  };

  const formattedRehearsalClock = `${String(Math.floor(rehearsalSeconds / 60)).padStart(2, '0')}:${String(
    rehearsalSeconds % 60
  ).padStart(2, '0')}`;

  const handleRebuildFullDeck = async () => {
    if (isDemoMode) {
      setStatusMsg(
        isRtl
          ? 'سجّل الدخول لإعادة توليد العرض التقديمي الكامل بالذكاء الاصطناعي.'
          : 'Sign in to rebuild the full deck with Gemini.'
      );
      return;
    }
    if (!isOnline) {
      setStatusMsg(isRtl ? 'يتطلب إعادة توليد العرض اتصالًا بالإنترنت.' : 'Internet connection required.');
      return;
    }
    if (!project.analysis) {
      setStatusMsg(isRtl ? 'لا يتوفر تحليل مصدر لهذا المشروع.' : 'No source analysis found for this project.');
      return;
    }
    setRebuildingDeck(true);
    setStatusMsg('');
    try {
      const res = await apiGeneratePresentation(
        {
          title: project.title,
          subject: project.subject,
          stage: project.stage,
          grade: project.grade,
          semester: project.semester,
          durationMinutes: project.durationMinutes,
          studentLevel: project.studentLevel,
          language: project.language,
          lessonType: project.lessonType,
          requestedSlides: Math.max(12, project.requestedSlides || 12),
          interactivityLevel: project.interactivityLevel,
          teachingStyle: project.teachingStyle,
        },
        project.analysis
      );
      updateSlides(
        res.presentation.slides,
        isRtl ? 'توليد العرض التقديمي وفق القواعد البيداغوجية المعتمدة' : 'Rebuilt deck with approved pedagogical rules'
      );
      setSelectedSlideIdx(0);
      setStatusMsg(
        isRtl
          ? `تم توليد ${res.presentation.slides.length} شريحة وفق الهيكلة المعتمدة وقاعدة الشريحة المزدوجة و6×6 والتوجيه البصري.`
          : `Generated ${res.presentation.slides.length} slides following all approved pedagogical rules.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : isRtl ? 'تعذر إعادة توليد العرض.' : 'Deck rebuild failed.');
    } finally {
      setRebuildingDeck(false);
    }
  };

  const handleSyncFromLesson = () => {
    const synced = syncOutputsFromApprovedLesson(project);
    onUpdateProject(synced, isRtl ? 'مزامنة الشرائح من خطة الدرس المعتمدة' : 'Synced slides from approved lesson');
    setSelectedSlideIdx(0);
    setStatusMsg(
      isRtl
        ? 'تمت مزامنة الشرائح والدرس التفاعلي مع محتوى الدرس المعتمد بنجاح.'
        : 'Slides and interactive lesson synced with approved lesson content.'
    );
  };

  const currentSlide = slides[selectedSlideIdx] || slides[0];

  const updateSlides = (nextSlides: PresentationSlide[], revisionLabel?: string) => {
    const renumbered = nextSlides.map((s, idx) => ({ ...s, slideNumber: idx + 1 }));
    onUpdateProject(
      {
        ...project,
        requestedSlides: renumbered.length,
        presentation: { slides: renumbered },
      },
      revisionLabel
    );
  };

  const updateCurrentSlide = (patch: Partial<PresentationSlide>) => {
    if (!currentSlide) return;
    const next = slides.map((s, i) => (i === selectedSlideIdx ? { ...s, ...patch } : s));
    updateSlides(next);
  };

  const updateVisualDirection = (patch: Partial<SlideVisualDirection>) => {
    if (!currentSlide) return;
    const currentVd: SlideVisualDirection = currentSlide.visualDirection || {
      layoutSuggestion: '',
      mediaDescription: '',
      imagePrompt: '',
      colorCoding: '',
    };
    const nextVd = { ...currentVd, ...patch };
    updateCurrentSlide({
      visualDirection: nextVd,
      visualSuggestion: `${nextVd.layoutSuggestion}${nextVd.mediaDescription ? ` — ${nextVd.mediaDescription}` : ''}`,
    });
  };

  const updateDesign = (patch: Partial<DesignConfig>, revisionLabel?: string) => {
    const nextConfig: DesignConfig = { ...design, ...patch };
    if (patch.templateId) {
      recordUsedTemplate(patch.templateId);
    }
    onUpdateProject(
      {
        ...project,
        designConfig: nextConfig,
      },
      revisionLabel
    );
  };

  const activeTemplatePreset = findDesignTemplateById(design.templateId);
  const templateProfile = getTemplateVisualProfile(design);

  const handleShufflePresentationTemplate = () => {
    const fresh = pickNextFreshTemplate([design.templateId]);
    updateDesign(
      fresh.config,
      isRtl ? `تبديل نموذج العرض إلى: ${fresh.nameAr}` : `Switched presentation template to: ${fresh.nameEn}`
    );
    setStatusMsg(
      isRtl
        ? `تم تطبيق نموذج جديد ومختلف: «${fresh.nameAr}» (${fresh.styleTagAr}) على كامل العرض وملف PowerPoint.`
        : `Applied fresh template "${fresh.nameEn}" (${fresh.styleTagEn}) to the deck and PowerPoint export.`
    );
  };

  const moveSlide = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= slides.length) return;
    const copy = [...slides];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    updateSlides(copy, isRtl ? 'إعادة ترتيب الشرائح' : 'Reordered slides');
    setSelectedSlideIdx(target);
  };

  const reorderSlide = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= slides.length ||
      toIdx >= slides.length
    ) {
      return;
    }
    const copy = [...slides];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    updateSlides(
      copy,
      isRtl ? 'إعادة ترتيب الشرائح بالسحب والإفلات' : 'Reordered slides via drag and drop'
    );
    if (selectedSlideIdx === fromIdx) {
      setSelectedSlideIdx(toIdx);
    } else if (fromIdx < selectedSlideIdx && toIdx >= selectedSlideIdx) {
      setSelectedSlideIdx(selectedSlideIdx - 1);
    } else if (fromIdx > selectedSlideIdx && toIdx <= selectedSlideIdx) {
      setSelectedSlideIdx(selectedSlideIdx + 1);
    }
  };

  const handleSlideHandlePointerDown = (e: React.PointerEvent<HTMLSpanElement>, idx: number) => {
    if (e.pointerType === 'mouse' || slides.length < 2) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
    touchSlideDragRef.current = { fromIdx: idx, targetIdx: idx };
    setDragSlideIdx(idx);
    setDragOverSlideIdx(idx);
  };

  const handleSlideHandlePointerMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    const activeDrag = touchSlideDragRef.current;
    if (!activeDrag || e.pointerType === 'mouse') return;
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-slide-drag-idx]');
    if (!hit) return;
    const rawIdx = Number(hit.getAttribute('data-slide-drag-idx'));
    if (!Number.isNaN(rawIdx) && rawIdx >= 0 && rawIdx < slides.length && rawIdx !== activeDrag.targetIdx) {
      activeDrag.targetIdx = rawIdx;
      setDragOverSlideIdx(rawIdx);
    }
  };

  const handleSlideHandlePointerEnd = (e: React.PointerEvent<HTMLSpanElement>) => {
    const activeDrag = touchSlideDragRef.current;
    if (!activeDrag) return;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore pointer release errors
      }
    }
    touchSlideDragRef.current = null;
    if (activeDrag.fromIdx !== activeDrag.targetIdx) {
      reorderSlide(activeDrag.fromIdx, activeDrag.targetIdx);
    }
    setDragSlideIdx(null);
    setDragOverSlideIdx(null);
  };

  const addSlide = () => {
    const newSlide: PresentationSlide = {
      id: `slide_${Date.now()}`,
      slideNumber: slides.length + 1,
      layout: 'content_split',
      slideRole: 'inquiry_activity',
      title: isRtl ? 'شريحة جديدة' : 'New Slide',
      subtitle: isRtl ? 'عنوان فرعي اختياري' : 'Optional subtitle',
      bullets: [isRtl ? 'أضف الفكرة الاستقصائية هنا' : 'Add main inquiry idea here'],
      speakerNotes: '',
      visualDirection: {
        layoutSuggestion: isRtl ? 'تقسيم الشريحة إلى عمودين: المحتوى + النشاط الصفي' : 'Two-column split layout',
        mediaDescription: isRtl ? 'رسم توضيحي تعليمي مبسّط يرتبط بفكرة المحور' : 'Clean educational illustration',
        imagePrompt: 'Clean minimal educational infographic illustration, navy blue and warm gold palette, no text',
        colorCoding: isRtl ? 'إطار ذهبي للنشاط الصفي الاستقصائي' : 'Gold frame for classroom inquiry activity',
      },
      origin: 'ai_suggestion',
    };
    const next = [...slides, newSlide];
    updateSlides(next, isRtl ? 'إضافة شريحة جديدة' : 'Added new slide');
    setSelectedSlideIdx(next.length - 1);
  };

  const addTimelineInfographicSlide = () => {
    const newSlide: PresentationSlide = {
      id: `slide_timeline_${Date.now()}`,
      slideNumber: slides.length + 1,
      layout: 'timeline_infographic',
      slideRole: 'objectives',
      title: isRtl ? 'المخطط الزمني لمسار الحصة' : 'Structured Lesson Timeline',
      subtitle: isRtl
        ? `توزيع زمني تفاعلي على مدار ${project.durationMinutes} دقيقة`
        : `Interactive pacing roadmap across ${project.durationMinutes} minutes`,
      bullets: previewTimelinePhases.map((p) => `${p.label}: ${p.summary}`),
      speakerNotes: isRtl
        ? 'يعرض هذا الإنفوغرافيك توزيع دقائق الحصة ومراحل التعلم بوضوح للطلاب.'
        : 'Displays lesson pacing and phase durations clearly to students.',
      showTimelineStrip: false,
      origin: 'ai_suggestion',
    };
    const insertAt = Math.min(2, slides.length);
    const next = [...slides.slice(0, insertAt), newSlide, ...slides.slice(insertAt)].map((s, idx) => ({
      ...s,
      slideNumber: idx + 1,
    }));
    updateSlides(next, isRtl ? 'إضافة شريحة المخطط الزمني' : 'Added lesson timeline infographic slide');
    setSelectedSlideIdx(insertAt);
    setStatusMsg(
      isRtl
        ? 'تمت إضافة شريحة إنفوغرافيك المخطط الزمني وجاهزة للتصدير في PowerPoint.'
        : 'Added Lesson Timeline Infographic slide ready for PPTX export.'
    );
  };

  const removeSlide = (idx: number) => {
    if (slides.length <= 1) return;
    const next = slides.filter((_, i) => i !== idx);
    updateSlides(next, isRtl ? 'حذف شريحة' : 'Deleted slide');
    setSelectedSlideIdx(Math.max(0, idx - 1));
  };

  const handleCopyImagePrompt = async () => {
    const promptText = currentSlide?.visualDirection?.imagePrompt?.trim();
    if (!promptText) return;
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      setStatusMsg(isRtl ? 'تعذر النسخ التلقائي؛ يمكنك نسخ النص يدويًا.' : 'Could not copy automatically.');
    }
  };

  const handleRegenerateSingleSlide = async () => {
    if (!currentSlide) return;
    if (isDemoMode) {
      setStatusMsg(isRtl ? 'سجّل الدخول لتفعيل إعادة التوليد الفردي عبر Gemini.' : 'Sign in to regenerate slides with Gemini.');
      return;
    }
    if (!isOnline) {
      setStatusMsg(isRtl ? 'يتطلب إعادة التوليد اتصالًا بالإنترنت.' : 'Internet connection required.');
      return;
    }
    setRegenerating(true);
    setStatusMsg('');
    try {
      const res = await apiRegenerateItem<PresentationSlide>({
        elementType: 'slide',
        currentItem: currentSlide,
        instruction: regenPrompt.trim(),
        lessonContext: {
          title: project.title,
          subject: project.subject,
          grade: project.grade,
          language: project.language,
          summary: project.analysis?.summary,
        },
      });
      const next = slides.map((s, i) =>
        i === selectedSlideIdx ? { ...currentSlide, ...res.regeneratedItem, id: currentSlide.id } : s
      );
      updateSlides(next, `${isRtl ? 'إعادة توليد الشريحة' : 'Regenerated slide'} ${selectedSlideIdx + 1}`);
      setRegenPrompt('');
      setStatusMsg(isRtl ? 'تمت إعادة توليد الشريحة بنجاح وحفظ نسخة سابقة.' : 'Slide regenerated and revision saved.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : isRtl ? 'تعذر إعادة التوليد.' : 'Regeneration failed.');
    } finally {
      setRegenerating(false);
    }
  };

  const handleGenerateSlideVisual = async () => {
    if (!currentSlide) return;
    if (isDemoMode) {
      setStatusMsg(
        isRtl
          ? 'سجّل الدخول لتوليد صورة توضيحية مخصصة بالذكاء الاصطناعي من أمر توليد الصورة (Image Prompt).'
          : 'Sign in to generate a custom AI visual from the slide Image Prompt.'
      );
      return;
    }
    if (!isOnline) {
      setStatusMsg(isRtl ? 'يتطلب توليد الصورة التوضيحية اتصالًا بالإنترنت.' : 'Internet connection required.');
      return;
    }
    setGeneratingVisual(true);
    setStatusMsg('');
    try {
      const res = await apiGenerateSlideVisual({
        slide: currentSlide,
        subject: project.subject,
        language: project.language,
        primaryColor: design.primaryColor,
        accentColor: design.accentColor,
        includeChart: !currentSlide.chartData,
        customImagePrompt: currentSlide.visualDirection?.imagePrompt,
      });
      updateCurrentSlide({
        visualAssetId: undefined,
        illustrationSvg: res.illustrationSvg,
        imageDataUrl: undefined,
        illustrationCaption: res.illustrationCaption || currentSlide.illustrationCaption,
        ...(res.chartData && !currentSlide.chartData ? { chartData: res.chartData } : {}),
      });
      setStatusMsg(
        res.chartData && !currentSlide.chartData
          ? isRtl
            ? 'تم توليد رسم توضيحي من أمر الصورة (Image Prompt) ورسم بياني للشريحة وسيُضمّنان في ملف PowerPoint.'
            : 'Generated illustration from Image Prompt and chart for this slide.'
          : isRtl
          ? 'تم توليد الرسم التوضيحي من أمر توليد الصورة (Image Prompt) بنجاح وسيُضمّن في ملف PowerPoint.'
          : 'Generated realistic illustration from Image Prompt for PowerPoint.'
      );
    } catch (err) {
      setStatusMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر توليد الرسم التوضيحي لهذه الشريحة.'
          : 'Could not generate slide illustration.'
      );
    } finally {
      setGeneratingVisual(false);
    }
  };

  const handleGenerateAllDeckVisuals = async () => {
    if (slides.length === 0) return;
    if (isDemoMode) {
      setStatusMsg(
        isRtl
          ? 'سجّل الدخول لتوليد الرسوم التوضيحية التربوية لجميع الشرائح بالذكاء الاصطناعي.'
          : 'Sign in to batch-generate AI illustrations for all slides.'
      );
      return;
    }
    if (!isOnline) {
      setStatusMsg(isRtl ? 'يتطلب توليد الرسوم التوضيحية اتصالًا بالإنترنت.' : 'Internet connection required.');
      return;
    }
    setGeneratingDeckVisuals(true);
    setStatusMsg('');
    try {
      const res = await apiGenerateDeckVisuals({
        slides,
        subject: project.subject,
        grade: project.grade,
        language: project.language,
        primaryColor: design.primaryColor,
        accentColor: design.accentColor,
      });
      updateSlides(
        res.slides,
        isRtl
          ? `توليد الرسوم التوضيحية من أوامر Image Prompt (${res.generatedCount} شريحة)`
          : `Generated AI slide illustrations (${res.generatedCount} slides)`
      );
      setStatusMsg(
        isRtl
          ? `تم استدعاء أداة التوليد وتحديث الرسوم التوضيحية لـ ${res.generatedCount} شريحة وفق أوامر Image Prompt الخاصة بها.`
          : `Generated realistic educational visuals for ${res.generatedCount} slides from their Image Prompts.`
      );
    } catch (err) {
      setStatusMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر توليد الرسوم التوضيحية لجميع الشرائح.'
          : 'Could not generate deck illustrations.'
      );
    } finally {
      setGeneratingDeckVisuals(false);
    }
  };

  const handleUploadSlideImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentSlide) return;
    if (!file.type.startsWith('image/')) {
      setStatusMsg(isRtl ? 'يرجى اختيار ملف صورة صالح (PNG أو JPG أو WebP).' : 'Please select a valid image file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setStatusMsg(
        isRtl
          ? 'حجم الصورة كبير جدًا (الحد الأقصى 2 ميجابايت) للحفاظ عليها كما هي دون تعديل.'
          : 'Image is too large (max 2 MB) to keep unchanged without re-encoding.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string' || !reader.result.startsWith('data:image/')) return;
      updateCurrentSlide({
        visualAssetId: undefined,
        illustrationSvg: undefined,
        imageUrl: undefined,
        imageAttribution: undefined,
        imageDataUrl: reader.result,
        illustrationCaption: currentSlide.illustrationCaption || file.name.replace(/\.[^.]+$/, ''),
      });
      setStatusMsg(
        isRtl
          ? 'تم إرفاق صورتك كما هي تمامًا دون أي تعديل وستظهر مباشرة في الشريحة وملف PowerPoint.'
          : 'Your uploaded slide image was attached verbatim and is ready for PowerPoint export.'
      );
    };
    reader.readAsDataURL(file);
  };

  const openAssetLibrary = (tab: SlideAssetLibraryTab) => {
    setAssetLibraryTab(tab);
    setAssetLibraryOpen(true);
  };

  const handleSelectLibraryIllustration = (assetId: string, renderedSvg: string, caption: string) => {
    updateCurrentSlide({
      visualAssetId: assetId,
      illustrationSvg: renderedSvg,
      imageDataUrl: undefined,
      imageUrl: undefined,
      imageAttribution: undefined,
      illustrationCaption: caption,
    });
    setStatusMsg(
      isRtl
        ? `تم تطبيق الرسم التوضيحي «${caption}» متناغمًا مع ألوان الدرس وسيُضمّن في ملف PowerPoint.`
        : `Applied illustration "${caption}" matched to lesson colors for PowerPoint.`
    );
  };

  const handleSelectExternalPhoto = (photo: { url: string; attribution: string; title: string }) => {
    updateCurrentSlide({
      imageUrl: photo.url,
      imageAttribution: photo.attribution,
      imageDataUrl: undefined,
      illustrationSvg: undefined,
      visualAssetId: undefined,
      illustrationCaption: photo.title,
    });
    setStatusMsg(
      isRtl
        ? `تم تطبيق الصورة الواقعية المناسبة لعنوان وفقرات الشريحة وستُضمّن تلقائيًا عند التصدير إلى PowerPoint.`
        : `Applied realistic photo matched to slide paragraphs and ready for PowerPoint export.`
    );
  };

  const handleSelectExternalIcon = (icon: { id: string; name: string; svg: string }) => {
    updateCurrentSlide({
      externalIconId: icon.id,
      customIconSvg: icon.svg,
    });
    setStatusMsg(
      isRtl
        ? `تم تطبيق الأيقونة الخارجية «${icon.name}» على عنوان الشريحة وستظهر بدقة عالية في PowerPoint.`
        : `Applied external icon "${icon.name}" to slide header and PowerPoint export.`
    );
  };

  const handleSelectLibraryIcon = (iconId: string | undefined) => {
    updateCurrentSlide({
      iconId,
      externalIconId: undefined,
      customIconSvg: undefined,
    });
    const iconMeta = findLibraryIconById(iconId);
    setStatusMsg(
      iconMeta
        ? isRtl
          ? `تم إضافة أيقونة SVG «${iconMeta.nameAr}» لعنوان الشريحة وستظهر بدقة عالية في PowerPoint.`
          : `Applied SVG icon "${iconMeta.nameEn}" to slide header and PowerPoint export.`
        : isRtl
        ? 'تمت إزالة الأيقونة من هذه الشريحة.'
        : 'Removed icon from this slide.'
    );
  };

  const handleAutoAssignDeckIcons = () => {
    const nextSlides = slides.map((s) => ({
      ...s,
      iconId: recommendIconIdForSlide(s, project.subject),
      externalIconId: undefined,
      customIconSvg: undefined,
    }));
    updateSlides(
      nextSlides,
      isRtl ? 'توزيع أيقونات SVG متناسقة على جميع الشرائح' : 'Auto-assigned matching SVG icons across deck'
    );
    setStatusMsg(
      isRtl
        ? `تم توزيع أيقونات SVG احترافية متناغمة مع الهوية البصرية على جميع الشرائح (${nextSlides.length} شريحة).`
        : `Assigned theme-matched SVG icons to all ${nextSlides.length} slides.`
    );
  };

  const handleAutoEnrichDeckExternal = async () => {
    if (!slides.length || enrichingExternalMedia) return;
    if (!isOnline) {
      setStatusMsg(
        isRtl
          ? 'يلزم الاتصال بالإنترنت لجلب الصور والأيقونات الخارجية.'
          : 'Internet connection is required to fetch external photos and icons.'
      );
      return;
    }
    setEnrichingExternalMedia(true);
    setStatusMsg(
      isRtl
        ? 'جارٍ تحليل عناوين وفقرات كل شريحة بالذكاء الاصطناعي لاقتراح صور واقعية ومناسبة للدرس...'
        : 'Analyzing every slide title & paragraph to match realistic photographs...'
    );
    try {
      const res = await apiAutoEnrichDeckMedia({
        lessonTitle: project.title,
        subject: project.subject,
        overwriteExisting: true,
        slides,
      });
      if (res.slides?.length) {
        updateSlides(
          res.slides,
          isRtl
            ? 'اقتراح صور واقعية وأيقونات مناسبة لعناوين وفقرات الشرائح'
            : 'Matched realistic photos & icons to slide titles and paragraphs'
        );
        setStatusMsg(
          isRtl
            ? `تم تحديث العرض بنجاح بـ ${res.matchedPhotosCount} صورة فوتوغرافية واقعية و${res.matchedIconsCount} أيقونة متطابقة مع عناوين وفقرات الدرس (مع حفظ صورك المرفوعة كما هي).`
            : `Updated deck with ${res.matchedPhotosCount} realistic paragraph-matched photos and ${res.matchedIconsCount} icons.`
        );
      }
    } catch (err) {
      setStatusMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر جلب الصور والأيقونات الخارجية حاليًا.'
          : 'Could not fetch external visuals right now.'
      );
    } finally {
      setEnrichingExternalMedia(false);
    }
  };

  const handleAddStarterChart = () => {
    if (!currentSlide) return;
    const labels = (currentSlide.bullets || [])
      .slice(0, 4)
      .map((b, i) => {
        const short = b.split(/[:،.\-–]/)[0]?.trim() || b;
        return short.split(/\s+/).slice(0, 3).join(' ') || (isRtl ? `عنصر ${i + 1}` : `Item ${i + 1}`);
      });
    const safeLabels =
      labels.length >= 2
        ? labels
        : isRtl
        ? ['المحور الأول', 'المحور الثاني', 'المحور الثالث']
        : ['Concept 1', 'Concept 2', 'Concept 3'];
    const defaultValues = safeLabels.map((_, idx) => 20 + idx * 15);
    const starter: SlideChartData = {
      type: 'bar',
      title: isRtl ? `رسم بياني: ${currentSlide.title.slice(0, 36)}` : `Chart: ${currentSlide.title.slice(0, 36)}`,
      labels: safeLabels,
      values: defaultValues,
      seriesName: isRtl ? 'القيمة' : 'Value',
      unit: '%',
    };
    updateCurrentSlide({ chartData: starter });
  };

  const handleChartRowsChange = (rawLines: string) => {
    if (!currentSlide?.chartData) return;
    const labels: string[] = [];
    const values: number[] = [];
    rawLines
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 6)
      .forEach((line) => {
        const sepIdx = line.lastIndexOf(':');
        if (sepIdx > 0) {
          const lbl = line.slice(0, sepIdx).trim();
          const num = Number(line.slice(sepIdx + 1).trim());
          if (lbl && Number.isFinite(num) && num >= 0) {
            labels.push(lbl);
            values.push(num);
          }
        }
      });
    if (labels.length >= 2) {
      updateCurrentSlide({
        chartData: {
          ...currentSlide.chartData,
          labels,
          values,
        },
      });
    }
  };

  const handleDownloadPptx = async (paletteOverride?: PptxPaletteColors, saveToDeck?: boolean) => {
    setExportingPptx(true);
    setStatusMsg('');
    try {
      const chosenPalette = paletteOverride || extractCurrentDeckColors(project.designConfig);
      if (paletteOverride && saveToDeck) {
        updateDesign(
          {
            primaryColor: chosenPalette.primaryColor,
            accentColor: chosenPalette.accentColor,
            backgroundColor: chosenPalette.backgroundColor,
            textColor: chosenPalette.textColor,
          },
          isRtl ? 'تحديث لوحة ألوان العرض قبل تصدير PowerPoint' : 'Updated slide palette before PPTX export'
        );
      }
      const exportProject = applyPaletteToProjectForPptx(project, chosenPalette, {
        schoolLogoDataUrl: schoolLogoUrl || project.designConfig.schoolLogoDataUrl,
        schoolNameOverride: project.designConfig.schoolNameOverride || schoolName,
        teacherNameOverride: project.designConfig.teacherNameOverride || teacherName,
      });
      await apiDownloadPptx(exportProject);
      setPptxPaletteModalOpen(false);
      setStatusMsg(
        isRtl
          ? 'تم إنشاء وتنزيل عرض PowerPoint الاحترافي (PPTX) بلوحة الألوان المختارة مع القوالب الرئيسية والانتقالات الأصلية.'
          : 'Professional PowerPoint (.pptx) downloaded with your chosen color palette, Slide Masters, and slide transitions.'
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : isRtl ? 'تعذر التصدير.' : 'PPTX export failed.');
    } finally {
      setExportingPptx(false);
    }
  };

  const handleExportPresentationPdf = () => {
    setStatusMsg('');
    try {
      exportPresentationToPdf(project, {
        schoolName: design.schoolNameOverride || schoolName,
        schoolLogoUrl: schoolLogoUrl || design.schoolLogoDataUrl,
        teacherName: design.teacherNameOverride || teacherName,
      });
      setStatusMsg(
        isRtl
          ? 'تم فتح معاينة تصدير PDF للعرض بنسبة 16:9 وبخطوط عربية ثابتة جاهزة للعرض على أي جهاز.'
          : 'Opened 1:1 16:9 Presentation PDF export with locked Arabic fonts.'
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : isRtl ? 'تعذر تصدير PDF.' : 'PDF export failed.');
    }
  };

  const isCover = currentSlide?.layout === 'cover' || selectedSlideIdx === 0;
  const isAnswer = isAnswerFeedbackSlide(currentSlide);
  const currentBadge = currentSlide ? getSlideRoleLabel(currentSlide, isRtl) : null;
  const isKidsLesson = isYoungLearnersLesson(project.grade, project.stage);
  const compliance = evaluatePresentationCompliance(slides, {
    grade: project.grade,
    stage: project.stage,
  });
  const activeStrategyLabel =
    project.presentation?.pedagogicalPlan?.teachingStrategy ||
    project.teachingStyle ||
    (isRtl ? 'المناقشة والتعلم التعاوني' : 'Discussion & Cooperative Learning');
  const currentBulletsCount = (currentSlide?.bullets || []).filter((b) => b.trim().length > 0).length;
  const currentMaxWords = Math.max(0, ...(currentSlide?.bullets || []).map((b) => countWords(b)));
  const needsRuleFix =
    !compliance.structureSequencePassed ||
    !compliance.doubleSlidePassed ||
    !compliance.rule6x6Passed ||
    !compliance.visualDirectionPassed ||
    !compliance.closingHomeworkPresent;

  const handleApplyKidsFriendlyTheme = () => {
    const kidsTpl = DESIGN_TEMPLATES.find((t) => t.id === 'vibrant_youth') || DESIGN_TEMPLATES[0];
    updateDesign(
      {
        ...kidsTpl.config,
        fontSize: 'large',
        slideDensity: 'light',
        motionLevel: 'subtle',
        visualTone: 'youthful',
      },
      isRtl ? 'تفعيل نمط الألوان والرسوم الحيوية للأطفال' : 'Applied vibrant young-learners theme'
    );
    setStatusMsg(
      isRtl
        ? 'تم تفعيل نمط الألوان والرسوم الحيوية بخط واضح وكثافة مريحة للعين وحركة هادئة.'
        : 'Applied lively kid-friendly colors, large readable font, spacious layout, and subtle motion.'
    );
  };

  const handleEnforceRulesNow = () => {
    const result = enforcePresentationPedagogicalRules(slides, {
      title: project.title,
      subject: project.subject,
      grade: project.grade,
      stage: project.stage,
      language: project.language,
    });
    updateSlides(
      result.slides,
      isRtl ? 'تطبيق القواعد البيداغوجية الصارمة (التخطيط التربوي + فكرة لكل شريحة + التكليف)' : 'Enforced strict pedagogical rules'
    );
    setStatusMsg(
      result.autoCorrections.length > 0
        ? result.autoCorrections[0]
        : isRtl
        ? 'تم تطبيق معايير التخطيط التربوي وهيكلة الشرائح والتفاعل والتكليف الختامي بنجاح.'
        : 'Pedagogical structure, one-idea rule, and closing homework applied across all slides.'
    );
  };

  const previewFontClass =
    design.fontSize === 'large' ? 'text-base' : design.fontSize === 'compact' ? 'text-xs' : 'text-sm';

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-[#0B1F3A]">
            {isRtl ? 'استوديو التصميم والعرض التقديمي التفاعلي (PowerPoint 16:9)' : 'Design Studio & Interactive 16:9 Deck'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isRtl
              ? `${slides.length} شريحة وفق التعليم النشط وقاعدة الشريحة المزدوجة (6×6) والتوجيه البصري الكامل`
              : `${slides.length} active-inquiry slides with double-slide rule and visual direction`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setRightPanel('edit')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                rightPanel === 'edit' ? 'bg-white text-[#0B1F3A] shadow-sm' : 'text-slate-600'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>{isRtl ? 'محرر الشريحة' : 'Slide Editor'}</span>
            </button>
            <button
              type="button"
              onClick={() => setRightPanel('design')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                rightPanel === 'design' ? 'bg-white text-[#0B1F3A] shadow-sm' : 'text-slate-600'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>{isRtl ? `النماذج (${DESIGN_TEMPLATES.length})` : `Models (${DESIGN_TEMPLATES.length})`}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleShufflePresentationTemplate}
            title={
              isRtl
                ? `النموذج الحالي: ${activeTemplatePreset.nameAr} — اضغط لتبديله بنموذج مختلف كليًا`
                : `Current: ${activeTemplatePreset.nameEn} — Click to switch to a fresh model`
            }
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#C6A253] bg-[#FDF9EF] text-xs font-bold text-[#0B1F3A] hover:bg-[#F8F1DE] transition-colors whitespace-nowrap"
          >
            <Shuffle className="w-3.5 h-3.5 text-[#A58032]" />
            <span>{isRtl ? 'نموذج عرض مختلف' : 'Switch Model'}</span>
          </button>

          {project.analysis && (
            <button
              type="button"
              disabled={rebuildingDeck}
              onClick={handleRebuildFullDeck}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#C6A253] bg-[#FDF9EF] text-xs font-bold text-[#0B1F3A] hover:bg-[#F8F1DE] transition-colors disabled:opacity-60"
            >
              {rebuildingDeck ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A58032]" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-[#A58032]" />
              )}
              <span>{isRtl ? 'إعادة توليد العرض بالقواعد المعتمدة' : 'Rebuild Deck (AI)'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={!currentSlide}
            onClick={() => openAssetLibrary('web_photos')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-[#0B1F3A] hover:border-[#C6A253] hover:bg-[#FDF9EF] transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Camera className="w-3.5 h-3.5 text-[#A58032]" />
            <span>{isRtl ? 'اقتراح صور واقعية للشريحة (AI)' : 'Suggest Realistic Slide Photos'}</span>
          </button>

          <button
            type="button"
            disabled={enrichingExternalMedia || slides.length === 0}
            onClick={() => void handleAutoEnrichDeckExternal()}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-600/40 bg-emerald-50 text-xs font-bold text-emerald-900 hover:bg-emerald-100 transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {enrichingExternalMedia ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
            )}
            <span>
              {enrichingExternalMedia
                ? isRtl
                  ? 'جارٍ اختيار صور واقعية للفقرات...'
                  : 'Matching Realistic Photos...'
                : isRtl
                ? 'اقتراح صور واقعية لكل الشرائح (AI)'
                : 'Match Realistic Photos for All Slides'}
            </span>
          </button>

          {project.lessonPlan && (
            <button
              type="button"
              onClick={handleSyncFromLesson}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#A58032]" />
              <span>{isRtl ? 'مزامنة من الخطة المعتمدة' : 'Sync Approved Plan'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={openRehearsalMode}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#0B1F3A] text-[#0B1F3A] text-xs font-bold hover:bg-[#0B1F3A]/5 transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5 text-[#A58032]" />
            <span>{isRtl ? 'عرض تجريبي' : 'Rehearse Fullscreen'}</span>
          </button>

          <button
            type="button"
            onClick={() => setQualityModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 text-xs font-bold hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50 transition-colors whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
            <span>
              {isRtl ? 'فحص الجودة قبل التصدير' : 'Quality Check'}
              {' · '}
              <span className="font-mono-num">
                {auditPresentationBeforeExport(slides, design).score}%
              </span>
            </span>
          </button>

          <button
            type="button"
            disabled={slides.length === 0}
            onClick={handleExportPresentationPdf}
            title={
              isRtl
                ? 'تصدير نسخة PDF بنسبة 16:9 بخطوط ثابتة لا تتغير على أي حاسوب أو جهاز عرض'
                : 'Export 1:1 16:9 PDF with locked fonts for any classroom computer'
            }
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#C6A253] bg-[#FDF9EF] text-[#0B1F3A] text-xs font-bold hover:bg-[#F8F1DE] transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-[#A58032]" />
            <span>{isRtl ? 'تصدير PDF للعرض (خطوط ثابتة)' : 'Export 1:1 PDF'}</span>
          </button>

          <button
            type="button"
            disabled={exportingPptx}
            onClick={() => setPptxPaletteModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {exportingPptx ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#D8BA75]" />
            ) : (
              <Download className="w-4 h-4 text-[#D8BA75]" />
            )}
            <span>{isRtl ? 'تنزيل PowerPoint (PPTX)' : 'Download PPTX'}</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-[#F8F3E6] border border-[#C6A253]/40 text-xs font-semibold text-[#0B1F3A]">
          {statusMsg}
        </div>
      )}

      {/* Pedagogical Planning & Rules Verification Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-[#0B1F3A] dark:text-white">
              <ShieldCheck className="w-4 h-4 text-[#A58032]" />
              <span>{isRtl ? 'معايير التخطيط وهيكلة العرض:' : 'Pedagogical Standards:'}</span>
            </div>

            <div
              className={`flex items-center gap-1.5 font-semibold ${
                compliance.structureSequencePassed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {compliance.structureSequencePassed ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              <span>
                {isRtl
                  ? 'تسلسل الحصة (تمهيد ← أهداف ← شرح ونشاط ← تقويم وختام)'
                  : 'Sequence (Warm-Up -> Objectives -> Active Body -> Closing)'}
              </span>
            </div>

            <div
              className={`flex items-center gap-1.5 font-semibold ${
                compliance.doubleSlidePassed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {compliance.doubleSlidePassed ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              <span>
                {isRtl
                  ? `أسئلة وإجابات مزدوجة (${compliance.pairedInquirySlides}/${compliance.totalInquirySlides})`
                  : `Double-Slide (${compliance.pairedInquirySlides}/${compliance.totalInquirySlides})`}
              </span>
            </div>

            <div
              className={`flex items-center gap-1.5 font-semibold ${
                compliance.rule6x6Passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {compliance.rule6x6Passed ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              <span>
                {isRtl
                  ? `فكرة لكل شريحة ومساحة بيضاء (${compliance.maxBulletsFound}/5 نقاط)`
                  : `One Idea & Whitespace (max ${compliance.maxBulletsFound}/5 bullets)`}
              </span>
            </div>

            <div
              className={`flex items-center gap-1.5 font-semibold ${
                compliance.closingHomeworkPresent ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {compliance.closingHomeworkPresent ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              <span>{isRtl ? 'خاتمة وتكليف بسيط' : 'Closing & Homework'}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isKidsLesson && design.templateId !== 'vibrant_youth' && (
              <button
                type="button"
                onClick={handleApplyKidsFriendlyTheme}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-orange-300 bg-orange-50 text-orange-900 text-xs font-bold hover:bg-orange-100 transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                <span>{isRtl ? 'تفعيل ألوان ورسوم حيوية للأطفال' : 'Apply Kid-Friendly Theme'}</span>
              </button>
            )}
            {needsRuleFix && (
              <button
                type="button"
                onClick={handleEnforceRulesNow}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#D8BA75]" />
                <span>{isRtl ? 'تطبيق المعايير تلقائيًا' : 'Auto-Enforce Standards'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>
              <strong className="text-[#0B1F3A] dark:text-white">
                {isRtl ? 'استراتيجية التدريس:' : 'Teaching Strategy:'}
              </strong>{' '}
              {activeStrategyLabel}
            </span>
            <span className="text-slate-300 dark:text-slate-600">·</span>
            <span>
              <strong className="text-[#0B1F3A] dark:text-white">
                {isRtl ? 'سياسة الحركة:' : 'Transitions:'}
              </strong>{' '}
              {design.motionLevel === 'none'
                ? isRtl
                  ? 'بدون حركات مشتتة'
                  : 'No distracting motion'
                : design.motionLevel === 'subtle'
                ? isRtl
                  ? 'حركة هادئة توضح التسلسل فقط'
                  : 'Subtle sequence-only motion'
                : isRtl
                ? 'ديناميكي (يُفضّل التحويل لهادئ)'
                : 'Dynamic (subtle recommended)'}
            </span>
            {isKidsLesson && (
              <>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                  {isRtl ? 'درس موجّه للأطفال (خط أكبر وألوان حيوية)' : 'Young-learners audience'}
                </span>
              </>
            )}
          </div>
          {design.motionLevel === 'dynamic' && (
            <button
              type="button"
              onClick={() =>
                updateDesign(
                  { motionLevel: 'subtle' },
                  isRtl ? 'ضبط الحركة على المستوى الهادئ' : 'Set motion level to subtle'
                )
              }
              className="text-[11px] font-bold text-[#8A6721] dark:text-[#D8BA75] hover:underline whitespace-nowrap shrink-0"
            >
              {isRtl ? 'ضبط الحركة إلى هادئة' : 'Switch to Subtle Motion'}
            </button>
          )}
        </div>
      </div>

      {/* Direct Visual 16:9 Presentation Template Switcher Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#0B1F3A] text-[#D8BA75] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xs sm:text-sm font-bold text-[#0B1F3A] dark:text-white">
                  {isRtl ? 'نموذج وشكل العرض التقديمي (16:9)' : 'Presentation 16:9 Visual Model'}
                </h3>
                <span className="text-[11px] font-bold text-[#8A6721] dark:text-[#D8BA75]">
                  {isRtl ? activeTemplatePreset.nameAr : activeTemplatePreset.nameEn}
                  {' · '}
                  {isRtl ? activeTemplatePreset.styleTagAr : activeTemplatePreset.styleTagEn}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'اختر أي نموذج مختلف أدناه لتغيير الغلاف وتخطيط الشرائح والألوان وملف PowerPoint (PPTX) فورًا.'
                  : 'Pick any model below to instantly transform the cover, slide architecture, palette, and PPTX export.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Slide Architecture Selector */}
            <select
              aria-label={isRtl ? 'هيكلة وتوزيع الشرائح' : 'Slide Layout Architecture'}
              value={templateProfile.layoutStyle}
              onChange={(e) => {
                const nextLayout = e.target.value as DesignConfig['layoutStyle'];
                updateDesign(
                  { layoutStyle: nextLayout },
                  isRtl ? 'تغيير هيكلة شرائح العرض' : 'Changed slide layout architecture'
                );
                setStatusMsg(
                  isRtl
                    ? 'تم تحديث هيكلة وتوزيع شرائح العرض التقديمي بنجاح.'
                    : 'Updated presentation slide layout architecture.'
                );
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100"
            >
              <option value="editorial_split">{isRtl ? 'تخطيط: تحريري متوازن' : 'Layout: Editorial Split'}</option>
              <option value="centered_arch">{isRtl ? 'تخطيط: غلاف متمركز وإطار' : 'Layout: Centered Arch'}</option>
              <option value="side_ribbon">{isRtl ? 'تخطيط: شريط جانبي منظم' : 'Layout: Side Ribbon'}</option>
              <option value="modern_cards">{isRtl ? 'تخطيط: بطاقات إنفوغرافيك' : 'Layout: Modern Cards'}</option>
              <option value="magazine_bold">{isRtl ? 'تخطيط: مجلة مرقّمة جريئة' : 'Layout: Bold Magazine'}</option>
              <option value="dark_spotlight">{isRtl ? 'تخطيط: ليلي سينمائي داكن' : 'Layout: Dark Spotlight'}</option>
            </select>

            {/* Cover vs Content Mini Preview Switch */}
            <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg text-[11px]">
              <button
                type="button"
                onClick={() => setStripPreviewSlide('cover')}
                className={`px-2 py-1 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  stripPreviewSlide === 'cover'
                    ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {isRtl ? 'الغلاف' : 'Cover'}
              </button>
              <button
                type="button"
                onClick={() => setStripPreviewSlide('content')}
                className={`px-2 py-1 rounded-md font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  stripPreviewSlide === 'content'
                    ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {isRtl ? 'الشرائح' : 'Slides'}
              </button>
            </div>

            <button
              type="button"
              onClick={handleShufflePresentationTemplate}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-bold hover:bg-[#B89242] transition-colors whitespace-nowrap shrink-0"
            >
              <Shuffle className="w-3.5 h-3.5" />
              <span>{isRtl ? 'تبديل لنموذج مختلف' : 'Shuffle Model'}</span>
            </button>

            <button
              type="button"
              onClick={() => setTemplateGalleryOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] transition-colors whitespace-nowrap shrink-0"
            >
              <Palette className="w-3.5 h-3.5 text-[#D8BA75]" />
              <span>{isRtl ? `معرض النماذج (${DESIGN_TEMPLATES.length})` : `All Models (${DESIGN_TEMPLATES.length})`}</span>
            </button>
          </div>
        </div>

        {/* Horizontal Scrollable Visual Thumbnails of All 14 Models */}
        <div className="flex items-stretch gap-3 overflow-x-auto pb-1.5 pt-0.5">
          {DESIGN_TEMPLATES.map((tpl) => {
            const isSelected = tpl.id === design.templateId;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  updateDesign(
                    tpl.config,
                    isRtl ? `تغيير نموذج العرض إلى: ${tpl.nameAr}` : `Changed template to: ${tpl.nameEn}`
                  );
                  setStatusMsg(
                    isRtl
                      ? `تم تطبيق نموذج «${tpl.nameAr}» (${tpl.styleTagAr}) على العرض التقديمي وملف PowerPoint.`
                      : `Applied "${tpl.nameEn}" (${tpl.styleTagEn}) to the deck and PPTX export.`
                  );
                }}
                className={`w-44 shrink-0 rounded-xl border text-start overflow-hidden flex flex-col transition-all ${
                  isSelected
                    ? 'border-[#0B1F3A] dark:border-[#C6A253] ring-2 ring-[#C6A253]/60 bg-[#FAFBFD] dark:bg-slate-800'
                    : 'border-slate-200 dark:border-slate-700 hover:border-[#C6A253] bg-white dark:bg-slate-900'
                }`}
              >
                <div className="relative border-b border-slate-100 dark:border-slate-800">
                  <TemplateMiniSlidePreview
                    template={tpl}
                    previewSlide={stripPreviewSlide}
                    isRtl={isRtl}
                  />
                  {isSelected && (
                    <span className="absolute top-1.5 end-1.5 w-5 h-5 rounded-full bg-[#0B1F3A] text-[#D8BA75] flex items-center justify-center shadow-xs">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <div className="px-2.5 py-2 space-y-0.5">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[11px] font-bold text-[#0B1F3A] dark:text-white truncate">
                      {isRtl ? tpl.nameAr : tpl.nameEn}
                    </p>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-slate-200"
                        style={{ backgroundColor: tpl.config.primaryColor }}
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-slate-200"
                        style={{ backgroundColor: tpl.config.accentColor }}
                      />
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {isRtl ? tpl.styleTagAr : tpl.styleTagEn}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* PowerPoint Layout Enhancements Bar: Multi-Column, Accent Quote Cards & Lesson Timeline Infographics */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={design.includeSlideTimelineRibbon !== false}
                onChange={(e) =>
                  updateDesign(
                    { includeSlideTimelineRibbon: e.target.checked },
                    isRtl ? 'تبديل شريط المخطط الزمني على كل الشرائح' : 'Toggle slide timeline ribbon'
                  )
                }
                className="rounded border-slate-300 text-[#0B1F3A] focus:ring-[#C6A253]"
              />
              <span className="font-bold text-[#0B1F3A] dark:text-slate-100 text-[11px]">
                {isRtl ? 'شريط المخطط الزمني على جميع الشرائح' : 'Timeline Ribbon Across All Slides'}
              </span>
            </label>

            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={design.autoMultiColumn !== false}
                onChange={(e) =>
                  updateDesign(
                    { autoMultiColumn: e.target.checked },
                    isRtl ? 'تبديل الأعمدة المتعددة التلقائية' : 'Toggle auto multi-column layouts'
                  )
                }
                className="rounded border-slate-300 text-[#0B1F3A] focus:ring-[#C6A253]"
              />
              <span className="font-bold text-[#0B1F3A] dark:text-slate-100 text-[11px]">
                {isRtl ? 'توزيع متعدد الأعمدة تلقائيًا' : 'Auto Multi-Column Layouts'}
              </span>
            </label>

            <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isRtl ? 'نمط الاقتباس:' : 'Quote Accent:'}
              </span>
              {(['gold', 'primary', 'emerald'] as const).map((tone) => {
                const activeTone = (design.accentQuoteStyle || 'gold') === tone;
                return (
                  <button
                    key={tone}
                    type="button"
                    onClick={() =>
                      updateDesign(
                        { accentQuoteStyle: tone },
                        isRtl ? 'تغيير لون بطاقة الاقتباس' : 'Updated quote accent style'
                      )
                    }
                    className={`px-2 py-0.5 rounded text-[10.5px] font-bold transition-colors ${
                      activeTone
                        ? 'bg-[#0B1F3A] text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700'
                    }`}
                  >
                    {tone === 'gold'
                      ? isRtl
                        ? 'ذهبي'
                        : 'Gold'
                      : tone === 'primary'
                      ? isRtl
                        ? 'أساسي'
                        : 'Primary'
                      : isRtl
                      ? 'زمردي'
                      : 'Emerald'}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={addTimelineInfographicSlide}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-[11px] font-bold transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isRtl ? 'إضافة شريحة إنفوغرافيك المخطط الزمني' : 'Add Timeline Infographic Slide'}</span>
          </button>
        </div>

        {/* PowerPoint Pro Engine Controls: Native OOXML Transitions, Section Dividers, Auto-Choreography & Dense Auto-Split */}
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#C6A253]/50 bg-[#FDF9EF] dark:bg-slate-800">
            <span className="text-[11px] font-bold text-[#0B1F3A] dark:text-amber-300">
              {isRtl ? 'انتقال الشرائح (PPTX):' : 'Slide Transition:'}
            </span>
            <select
              value={design.pptxTransition || 'fade'}
              onChange={(e) =>
                updateDesign(
                  { pptxTransition: e.target.value as PptxTransitionStyle },
                  isRtl ? 'تعديل حركة الانتقال الأصلية في PowerPoint' : 'Updated native PPTX transition'
                )
              }
              className="bg-transparent text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none cursor-pointer"
            >
              <option value="fade">{isRtl ? 'تلاشي ناعم (Fade)' : 'Smooth Fade'}</option>
              <option value="push_rtl">{isRtl ? 'انزلاق عربي (Push RTL)' : 'Slide Push (RTL)'}</option>
              <option value="wipe_rtl">{isRtl ? 'مسح انسيابي (Wipe)' : 'Clean Wipe'}</option>
              <option value="none">{isRtl ? 'بدون انتقال' : 'None'}</option>
            </select>
          </div>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={design.includeSectionDividers !== false}
              onChange={(e) =>
                updateDesign(
                  { includeSectionDividers: e.target.checked },
                  isRtl ? 'تبديل شرائح فواصل الفصول' : 'Toggle section divider slides'
                )
              }
              className="rounded border-slate-300 text-[#0B1F3A] focus:ring-[#C6A253]"
            />
            <span className="font-bold text-[#0B1F3A] dark:text-slate-100 text-[11px]">
              {isRtl ? 'شرائح فواصل فصول تلقائية' : 'Auto Section Dividers'}
            </span>
          </label>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={design.autoChoreographLayouts !== false}
              onChange={(e) =>
                updateDesign(
                  { autoChoreographLayouts: e.target.checked },
                  isRtl ? 'تبديل تنويع التخطيطات الذكي' : 'Toggle smart layout choreography'
                )
              }
              className="rounded border-slate-300 text-[#0B1F3A] focus:ring-[#C6A253]"
            />
            <span className="font-bold text-[#0B1F3A] dark:text-slate-100 text-[11px]">
              {isRtl ? 'تنويع التخطيطات والإنفوغرافيك تلقائيًا' : 'Smart Layout Choreography'}
            </span>
          </label>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={design.autoSplitDenseSlides !== false}
              onChange={(e) =>
                updateDesign(
                  { autoSplitDenseSlides: e.target.checked },
                  isRtl ? 'تبديل تقسيم الشرائح المزدحمة تلقائيًا' : 'Toggle dense slide auto-split'
                )
              }
              className="rounded border-slate-300 text-[#0B1F3A] focus:ring-[#C6A253]"
            />
            <span className="font-bold text-[#0B1F3A] dark:text-slate-100 text-[11px]">
              {isRtl ? 'تقسيم الشرائح المزدحمة تلقائيًا' : 'Auto-Split Dense Slides'}
            </span>
          </label>
        </div>
      </div>

      {/* Main 3-Zone Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
        {/* Slide Thumbnails Strip — compact horizontal filmstrip on phones, vertical sidebar on desktop */}
        <aside className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2.5 lg:max-h-[820px] lg:overflow-y-auto">
          <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-100 dark:border-slate-800 gap-2">
            <div className="min-w-0">
              <span className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 block">
                {isRtl ? `ترتيب الشرائح (${slides.length})` : `Slides (${slides.length})`}
              </span>
              {slides.length > 1 && (
                <span className="text-[10px] text-slate-400 dark:text-slate-500">
                  {isRtl ? 'اسحب الشريحة لإعادة الترتيب' : 'Drag handle to reorder'}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={addSlide}
              className="flex items-center gap-1 min-h-[34px] lg:min-h-0 px-2 lg:px-0 rounded-lg text-xs font-semibold text-[#A58032] hover:text-[#0B1F3A] dark:hover:text-white shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isRtl ? 'إضافة' : 'Add'}</span>
            </button>
          </div>

          <div className="flex lg:flex-col gap-2 overflow-x-auto lg:overflow-x-visible no-scrollbar pb-1 lg:pb-0 snap-x lg:snap-none">
          {slides.map((s, idx) => {
            const active = idx === selectedSlideIdx;
            const isDragging = dragSlideIdx === idx;
            const isDropTarget = dragSlideIdx !== null && dragOverSlideIdx === idx && dragSlideIdx !== idx;
            const roleInfo = getSlideRoleLabel(s, isRtl);
            const badgeColorClass =
              roleInfo.tone === 'emerald'
                ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                : roleInfo.tone === 'gold'
                ? 'text-[#8C6820] bg-[#FDF8EC] border-[#E8D5A3]'
                : 'text-[#0B1F3A] bg-slate-100 border-slate-200';

            return (
              <div
                key={s.id || idx}
                data-slide-drag-idx={idx}
                draggable={slides.length > 1}
                onDragStart={(e) => {
                  setDragSlideIdx(idx);
                  setDragOverSlideIdx(idx);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(idx));
                }}
                onDragOver={(e) => {
                  if (dragSlideIdx === null) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverSlideIdx !== idx) {
                    setDragOverSlideIdx(idx);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const sourceIdx =
                    dragSlideIdx !== null ? dragSlideIdx : Number(e.dataTransfer.getData('text/plain'));
                  if (!Number.isNaN(sourceIdx) && sourceIdx !== idx) {
                    reorderSlide(sourceIdx, idx);
                  }
                  setDragSlideIdx(null);
                  setDragOverSlideIdx(null);
                }}
                onDragEnd={() => {
                  setDragSlideIdx(null);
                  setDragOverSlideIdx(null);
                }}
                onClick={() => setSelectedSlideIdx(idx)}
                className={`w-44 shrink-0 snap-start lg:w-full p-2.5 lg:p-3 rounded-lg border cursor-pointer transition-all select-none ${
                  isDragging
                    ? 'opacity-50 scale-[0.98] border-dashed border-[#C6A253]'
                    : isDropTarget
                    ? 'border-[#C6A253] bg-amber-50/60 dark:bg-amber-950/20 ring-2 ring-[#C6A253]/70'
                    : active
                    ? roleInfo.tone === 'emerald'
                      ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20'
                      : 'border-[#0B1F3A] bg-[#F7F9FC] dark:bg-slate-800/80 dark:border-[#C6A253]'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1 min-w-0">
                    {slides.length > 1 && (
                      <span
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => handleSlideHandlePointerDown(e, idx)}
                        onPointerMove={handleSlideHandlePointerMove}
                        onPointerUp={handleSlideHandlePointerEnd}
                        onPointerCancel={handleSlideHandlePointerEnd}
                        title={isRtl ? 'اسحب لإعادة ترتيب الشريحة' : 'Drag to reorder slide'}
                        aria-label={isRtl ? 'مقبض سحب الشريحة' : 'Slide drag handle'}
                        className="p-0.5 -ms-1 text-slate-400 hover:text-[#A58032] cursor-grab active:cursor-grabbing touch-none shrink-0"
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </span>
                    )}
                    <span className="text-[11px] font-mono-num font-bold text-[#A58032] shrink-0">
                      {idx + 1 < 10 ? `0${idx + 1}` : idx + 1}
                    </span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border truncate ${badgeColorClass}`}>
                      {roleInfo.text}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveSlide(idx, -1)}
                      className="p-1 text-slate-400 hover:text-[#0B1F3A] disabled:opacity-30"
                      aria-label="Move up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === slides.length - 1}
                      onClick={() => moveSlide(idx, 1)}
                      className="p-1 text-slate-400 hover:text-[#0B1F3A] disabled:opacity-30"
                      aria-label="Move down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    {slides.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeSlide(idx)}
                        className="p-1 text-slate-400 hover:text-red-600"
                        aria-label="Delete slide"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#0B1F3A] line-clamp-2 flex-1">{s.title}</p>
                  <div className="flex items-center gap-1 shrink-0">
                    {normalizeSlideChartData(s.chartData) && (
                      <span
                        title={isRtl ? 'يتضمن رسمًا بيانيًا' : 'Includes chart'}
                        className="p-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200"
                      >
                        <BarChart3 className="w-3 h-3" />
                      </span>
                    )}
                    {(s.imageDataUrl || s.imageUrl) && (
                      <span
                        title={
                          s.imageDataUrl
                            ? isRtl
                              ? 'صورة مرفوعة'
                              : 'Uploaded image'
                            : isRtl
                            ? 'صورة خارجية مطابقة للعنوان'
                            : 'External photo matched to title'
                        }
                        className="p-0.5 rounded bg-amber-50 text-[#A58032] border border-amber-200"
                      >
                        <ImageIcon className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          </div>
        </aside>

        {/* Live 16:9 Slide Canvas Preview + Visual Direction Panel */}
        <section className="lg:col-span-5 space-y-4">
          {currentSlide && (() => {
            const themeBgUri =
              !isAnswer || isCover ? getTemplateBackgroundDataUri(design, isCover, isRtl) : null;
            const lightCover = isCover && templateProfile.isLightCover;
            const darkContent = !isCover && !isAnswer && templateProfile.isDarkContent;
            const coverBg = lightCover ? design.backgroundColor : design.primaryColor;
            const coverTitleColor = lightCover ? design.primaryColor : '#FFFFFF';
            const coverSubColor = lightCover ? design.textColor : '#E2E8F0';
            const slideTextColor = isCover
              ? coverTitleColor
              : darkContent
              ? '#F1F5F9'
              : design.textColor;
            const slideTitleColor = isAnswer
              ? '#0F766E'
              : darkContent
              ? design.primaryColor
              : design.primaryColor;
            const isCenteredCover = templateProfile.coverVariant === 'centered_ceremonial';
            const isFloatingCardCover = templateProfile.coverVariant === 'floating_card';
            const isMagazineCover = templateProfile.coverVariant === 'magazine_hero';
            const isRibbon = templateProfile.layoutStyle === 'side_ribbon';

            return (
            <div
              dir={isRtl ? 'rtl' : 'ltr'}
              className="aspect-[16/9] w-full rounded-xl border border-slate-300 overflow-hidden shadow-sm flex flex-col justify-between relative"
              style={{
                backgroundColor: isCover
                  ? coverBg
                  : isAnswer
                  ? '#F4FBF8'
                  : design.backgroundColor,
                color: slideTextColor,
                fontFamily: design.fontFamily,
              }}
            >
              {/* Decorative Template Theme Background */}
              {themeBgUri && (
                <img
                  src={themeBgUri}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
                />
              )}

              {/* Top Color-Coded Accent Bar (when no custom template chrome handles it) */}
              {!isCover && (!themeBgUri || isAnswer) && (
                <div
                  className="h-2 w-full shrink-0 relative z-10"
                  style={{ backgroundColor: isAnswer ? '#0F766E' : design.primaryColor }}
                />
              )}

              <div
                key={currentSlide.id || selectedSlideIdx}
                className={`flex-1 p-5 sm:p-6 flex flex-col justify-between overflow-hidden relative z-10 ${
                  design.motionLevel === 'none'
                    ? ''
                    : 'transition-opacity duration-200 motion-reduce:transition-none'
                } ${isRibbon ? (isRtl ? 'pr-7 sm:pr-8' : 'pl-7 sm:pl-8') : ''}`}
              >
                {isCover ? (
                  <div className="flex-1 flex flex-col justify-between gap-2 px-1">
                    {/* Official Institutional Header on Cover Slide */}
                    <div
                      className={`flex items-center gap-2.5 pb-2 border-b ${
                        isCenteredCover ? 'justify-center text-center' : ''
                      } ${lightCover ? 'border-slate-300/60' : 'border-white/25'}`}
                    >
                      <img
                        src={OFFICIAL_PPTX_LOGO_URL}
                        alt={OFFICIAL_PPTX_ORG_1}
                        referrerPolicy="no-referrer"
                        className={`w-8 h-8 object-contain shrink-0 ${
                          lightCover ? '' : 'bg-white rounded-md p-0.5'
                        }`}
                      />
                      <div className="min-w-0 leading-tight">
                        <p
                          className="text-[11px] font-extrabold truncate"
                          style={{ color: lightCover ? design.primaryColor : '#FFFFFF' }}
                        >
                          {OFFICIAL_PPTX_ORG_1}
                        </p>
                        <p
                          className="text-[10px] font-bold truncate"
                          style={{ color: lightCover ? design.textColor : design.accentColor }}
                        >
                          {OFFICIAL_PPTX_ORG_2}
                        </p>
                      </div>
                    </div>

                    {isCenteredCover ? (
                      <div className="my-auto flex flex-col items-center text-center px-4 space-y-2.5">
                        <p className="text-[11px] font-bold" style={{ color: design.accentColor }}>
                          {[project.subject, project.grade, project.semester].filter(Boolean).join(' · ')}
                        </p>
                        <h2
                          className="text-xl sm:text-2xl font-extrabold leading-tight max-w-[90%]"
                          style={{ color: coverTitleColor }}
                        >
                          {currentSlide.title}
                        </h2>
                        <div className="flex items-center gap-2">
                          <span className="h-0.5 w-10 rounded-full" style={{ backgroundColor: design.accentColor }} />
                          <span className="w-2 h-2 rotate-45" style={{ backgroundColor: design.accentColor }} />
                          <span className="h-0.5 w-10 rounded-full" style={{ backgroundColor: design.accentColor }} />
                        </div>
                        {currentSlide.subtitle && (
                          <p className="text-xs max-w-[85%]" style={{ color: coverSubColor }}>
                            {currentSlide.subtitle}
                          </p>
                        )}
                      </div>
                    ) : isFloatingCardCover ? (
                      <div className="my-auto rounded-xl border border-slate-200/80 bg-white/92 backdrop-blur-xs p-3.5 shadow-sm grid grid-cols-12 gap-3.5 items-center">
                        <div className="col-span-7 space-y-1.5">
                          <span
                            className="inline-block h-1 w-10 rounded-full"
                            style={{ backgroundColor: design.accentColor }}
                          />
                          <p className="text-[10.5px] font-bold" style={{ color: design.accentColor }}>
                            {[project.subject, project.grade].filter(Boolean).join(' · ')}
                          </p>
                          <h2
                            className="text-base sm:text-lg font-extrabold leading-tight"
                            style={{ color: design.primaryColor }}
                          >
                            {currentSlide.title}
                          </h2>
                          {currentSlide.subtitle && (
                            <p className="text-[11px] text-slate-600 line-clamp-2">{currentSlide.subtitle}</p>
                          )}
                        </div>
                        <div className="col-span-5 h-28 rounded-lg border border-slate-200 bg-slate-50/70 p-1.5 flex items-center justify-center overflow-hidden">
                          <SlideIllustrationPreview
                            slide={currentSlide}
                            subject={project.subject}
                            design={design}
                          />
                        </div>
                      </div>
                    ) : isMagazineCover ? (
                      <div className="my-auto grid grid-cols-12 gap-4 items-end">
                        <div className="col-span-8 space-y-2">
                          <span
                            className="inline-block h-1.5 w-14 rounded-full"
                            style={{ backgroundColor: design.accentColor }}
                          />
                          <h2
                            className="text-xl sm:text-2xl font-black leading-tight"
                            style={{ color: coverTitleColor }}
                          >
                            {currentSlide.title}
                          </h2>
                          {currentSlide.subtitle && (
                            <p className="text-xs leading-snug" style={{ color: coverSubColor }}>
                              {currentSlide.subtitle}
                            </p>
                          )}
                          <p className="text-[10.5px] font-bold pt-1" style={{ color: design.accentColor }}>
                            {[project.subject, project.grade, project.semester].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        <div
                          className={`col-span-4 h-32 rounded-xl border p-1.5 flex items-center justify-center overflow-hidden ${
                            lightCover ? 'border-slate-200 bg-slate-50' : 'border-white/25 bg-white/10'
                          }`}
                        >
                          <SlideIllustrationPreview
                            slide={currentSlide}
                            subject={project.subject}
                            design={design}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="my-auto grid grid-cols-12 gap-4 items-center">
                        <div className="col-span-7 space-y-2">
                          <p className="text-[11px] font-bold" style={{ color: design.accentColor }}>
                            {[
                              project.subject,
                              project.grade,
                              project.semester,
                              currentSlide.pageRef ? (isRtl ? `الكتاب: ${currentSlide.pageRef}` : currentSlide.pageRef) : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          <h2
                            className="text-lg sm:text-xl font-extrabold leading-tight"
                            style={{ color: coverTitleColor }}
                          >
                            {currentSlide.title}
                          </h2>
                          {currentSlide.subtitle && (
                            <p className="text-xs" style={{ color: coverSubColor }}>
                              {currentSlide.subtitle}
                            </p>
                          )}
                        </div>
                        <div
                          className={`col-span-5 h-32 sm:h-36 rounded-lg border p-1.5 flex items-center justify-center overflow-hidden ${
                            lightCover
                              ? 'border-slate-200 bg-white/90 shadow-sm'
                              : 'border-[#C6A253]/60 bg-black/20'
                          }`}
                        >
                          <SlideIllustrationPreview
                            slide={currentSlide}
                            subject={project.subject}
                            design={design}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5 overflow-y-auto pr-0.5">
                    <div
                      className={`pb-2 flex items-start justify-between gap-2 ${
                        templateProfile.headerVariant === 'pill_banner' && !isAnswer
                          ? 'px-3 py-2 rounded-lg border'
                          : darkContent
                          ? 'border-b border-white/15'
                          : 'border-b border-slate-200'
                      }`}
                      style={
                        templateProfile.headerVariant === 'pill_banner' && !isAnswer
                          ? {
                              backgroundColor: darkContent ? 'rgba(255,255,255,0.06)' : `${design.primaryColor}10`,
                              borderColor: darkContent ? 'rgba(255,255,255,0.14)' : `${design.primaryColor}25`,
                            }
                          : undefined
                      }
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <SlideIconBadgePreview
                          iconId={currentSlide.iconId}
                          customIconSvg={currentSlide.customIconSvg}
                          design={design}
                          isAnswer={isAnswer}
                          sizeClass="w-8 h-8"
                          alt={currentSlide.title}
                        />
                        <div className="min-w-0">
                          <h3
                            className="text-sm sm:text-base font-extrabold leading-snug"
                            style={{ color: slideTitleColor }}
                          >
                            {currentSlide.title}
                          </h3>
                          {(currentSlide.subtitle || currentSlide.teachingStrategy) && (
                            <p
                              className="text-[11px] font-semibold mt-0.5"
                              style={{ color: isAnswer ? '#0D9488' : design.accentColor }}
                            >
                              {[
                                currentSlide.subtitle,
                                currentSlide.teachingStrategy &&
                                !(currentSlide.subtitle || '').includes(currentSlide.teachingStrategy)
                                  ? isRtl
                                    ? `استراتيجية: ${currentSlide.teachingStrategy}`
                                    : `Strategy: ${currentSlide.teachingStrategy}`
                                  : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                      </div>
                      {currentBadge && (
                        <span
                          className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded border ${
                            currentBadge.tone === 'emerald'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : currentBadge.tone === 'gold'
                              ? 'bg-[#C6A253] text-[#0B1F3A] border-[#B48E3D]'
                              : darkContent
                              ? 'bg-white/10 text-white border-white/20'
                              : 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          }`}
                        >
                          {currentBadge.text}
                        </span>
                      )}
                    </div>

                    {/* Custom Accent Quote Card or Ornamental Quranic / Hadith Citation Frame */}
                    {(currentSlide.quoteCard?.text?.trim() || currentSlide.sacredCitation?.trim()) &&
                      currentSlide.layout !== 'quote_spotlight' && (() => {
                        const qText = currentSlide.quoteCard?.text?.trim() || currentSlide.sacredCitation?.trim() || '';
                        const qAttr = currentSlide.quoteCard?.attribution?.trim();
                        const qStyle = currentSlide.quoteCard?.accentStyle || design.accentQuoteStyle || 'gold';
                        const borderCol =
                          qStyle === 'emerald'
                            ? '#0F766E'
                            : qStyle === 'primary'
                            ? design.primaryColor
                            : design.accentColor;
                        const bgCol =
                          qStyle === 'emerald'
                            ? darkContent
                              ? 'rgba(15,118,110,0.22)'
                              : '#ECFDF5'
                            : qStyle === 'primary'
                            ? darkContent
                              ? 'rgba(30,58,95,0.45)'
                              : '#EEF3FA'
                            : darkContent
                            ? 'rgba(245,196,81,0.12)'
                            : '#FDF9EF';
                        const txtCol =
                          qStyle === 'emerald'
                            ? darkContent
                              ? '#D1FAE5'
                              : '#064E3B'
                            : darkContent
                            ? '#FDE68A'
                            : design.primaryColor;
                        return (
                          <div
                            className="px-3 py-1.5 rounded-lg text-center text-[11px] font-bold leading-relaxed border border-s-4"
                            style={{
                              backgroundColor: bgCol,
                              borderColor: borderCol,
                              color: txtCol,
                            }}
                          >
                            <div>
                              <span className="opacity-70 mx-1">{isRtl ? '«' : '“'}</span>
                              {qText}
                              <span className="opacity-70 mx-1">{isRtl ? '»' : '”'}</span>
                            </div>
                            {qAttr && (
                              <div className="text-[10px] font-semibold opacity-80 mt-0.5 text-end">
                                — {qAttr}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                    {currentSlide.layout === 'timeline_infographic' ? (
                      /* Live Preview of Full-Slide Structured Lesson Timeline Infographic */
                      <div className="space-y-2.5 py-1">
                        {/* Proportional Time Allocation Bar */}
                        <div className="flex items-center gap-1.5">
                          <span
                            className="px-2 py-0.5 rounded text-[10px] font-mono-num font-bold text-white shrink-0"
                            style={{ backgroundColor: design.primaryColor }}
                          >
                            {previewTimelinePhases.reduce((s, p) => s + p.minutes, 0)} {isRtl ? 'د' : 'm'}
                          </span>
                          <div className="flex-1 flex items-center gap-1 h-4">
                            {previewTimelinePhases.map((ph, idx) => {
                              const segColors = [design.primaryColor, design.accentColor, '#0F766E', '#2563EB', '#9A6B16'];
                              return (
                                <div
                                  key={ph.id}
                                  style={{
                                    flexGrow: Math.max(1, ph.minutes),
                                    backgroundColor: segColors[idx % segColors.length],
                                  }}
                                  className="h-full rounded text-[9px] font-mono-num font-bold text-white flex items-center justify-center truncate px-1"
                                >
                                  {ph.minutes}{isRtl ? 'د' : 'm'}
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Horizontal Milestone Track + Phase Cards */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {previewTimelinePhases.slice(0, 4).map((ph, idx) => {
                            const colColors = [design.primaryColor, design.accentColor, '#0F766E', '#2563EB'];
                            const colColor = colColors[idx % colColors.length];
                            return (
                              <div
                                key={ph.id}
                                className={`rounded-lg border p-2 flex flex-col gap-1 ${
                                  darkContent ? 'bg-white/8 text-slate-100' : 'bg-white/95 text-slate-800 shadow-2xs'
                                }`}
                                style={{ borderColor: colColor, borderTopWidth: '3px' }}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span
                                    className="w-4 h-4 rounded-full text-[9px] font-mono-num font-extrabold text-white flex items-center justify-center"
                                    style={{ backgroundColor: colColor }}
                                  >
                                    {idx + 1}
                                  </span>
                                  <span className="text-[9.5px] font-mono-num font-bold opacity-80">
                                    {ph.minutes} {isRtl ? 'د' : 'm'}
                                  </span>
                                </div>
                                <p className="text-[10.5px] font-extrabold leading-tight line-clamp-1">
                                  {ph.label}
                                </p>
                                <p className="text-[9.5px] opacity-80 leading-snug line-clamp-2">
                                  {ph.summary}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : currentSlide.layout === 'quote_spotlight' ? (
                      /* Live Preview of Dedicated Editorial Accent Quote Spotlight */
                      <div className="space-y-2.5 py-1">
                        {(() => {
                          const qText =
                            currentSlide.quoteCard?.text?.trim() ||
                            currentSlide.sacredCitation?.trim() ||
                            currentSlide.callout ||
                            currentSlide.bullets?.[0] ||
                            currentSlide.title;
                          const qAttr = currentSlide.quoteCard?.attribution?.trim() || project.subject;
                          const qStyle = currentSlide.quoteCard?.accentStyle || design.accentQuoteStyle || 'gold';
                          const borderCol =
                            qStyle === 'emerald'
                              ? '#0F766E'
                              : qStyle === 'primary'
                              ? design.primaryColor
                              : design.accentColor;
                          return (
                            <div
                              className="p-3.5 rounded-xl border-2 border-s-8 text-center space-y-1"
                              style={{
                                backgroundColor: darkContent ? 'rgba(245,196,81,0.12)' : '#FDF9EF',
                                borderColor: borderCol,
                                color: darkContent ? '#FEF3C7' : design.primaryColor,
                              }}
                            >
                              <p className="text-sm font-extrabold leading-relaxed">
                                {isRtl ? `« ${qText} »` : `“${qText}”`}
                              </p>
                              {qAttr && (
                                <p className="text-[10px] font-bold opacity-75 text-end">— {qAttr}</p>
                              )}
                            </div>
                          );
                        })()}
                        {(currentSlide.bullets || []).length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {(currentSlide.bullets || []).slice(0, 3).map((b, idx) => (
                              <div
                                key={idx}
                                className={`rounded-lg border p-2 text-[10.5px] leading-snug ${
                                  darkContent ? 'bg-white/8 border-white/15 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
                                }`}
                                style={{ borderTopColor: idx % 2 === 0 ? design.primaryColor : design.accentColor, borderTopWidth: '3px' }}
                              >
                                {b}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : currentSlide.layout === 'multi_column' || currentSlide.columnCount === 2 || currentSlide.columnCount === 3 ? (
                      /* Live Preview of 2- or 3-Column Structured Editorial Cards */
                      <div
                        className={`grid gap-2 py-1 ${
                          (currentSlide.columnCount || ((currentSlide.bullets || []).length === 3 || (currentSlide.bullets || []).length === 6 ? 3 : 2)) === 3
                            ? 'grid-cols-3'
                            : 'grid-cols-2'
                        }`}
                      >
                        {(currentSlide.bullets || []).slice(0, 6).map((raw, idx) => {
                          const match = raw.match(/^([^:–—-]{3,42})\s*[:–—]\s+(.+)$/s);
                          const heading = match ? match[1].trim() : null;
                          const body = match ? match[2].trim() : raw;
                          const colAccents = [design.primaryColor, design.accentColor, '#0F766E'];
                          const colAccent = colAccents[idx % colAccents.length];
                          return (
                            <div
                              key={idx}
                              className={`rounded-lg border p-2.5 flex flex-col gap-1 ${
                                darkContent ? 'bg-white/8 border-white/15 text-slate-100' : 'bg-white/95 border-slate-200 text-slate-800 shadow-2xs'
                              }`}
                              style={{ borderTopColor: colAccent, borderTopWidth: '3px' }}
                            >
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="w-4 h-4 rounded-full text-[9px] font-mono-num font-extrabold text-white flex items-center justify-center shrink-0"
                                  style={{ backgroundColor: colAccent }}
                                >
                                  0{idx + 1}
                                </span>
                                <span className="text-[10.5px] font-extrabold truncate">
                                  {heading || (isRtl ? `المحور ${idx + 1}` : `Point ${idx + 1}`)}
                                </span>
                              </div>
                              <p className="text-[10.5px] leading-snug opacity-90">{body}</p>
                            </div>
                          );
                        })}
                      </div>
                    ) : currentSlide.tableData?.headers?.length ? (
                      <>
                        <div className="overflow-x-auto">
                          <table className="w-full text-[11px] border-collapse border border-slate-200">
                            <thead>
                              <tr style={{ backgroundColor: design.primaryColor, color: darkContent ? '#0B1324' : '#FFFFFF' }}>
                                {currentSlide.tableData.headers.map((h, i) => (
                                  <th key={i} className="p-1.5 text-start font-bold border border-slate-200/40">
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {currentSlide.tableData.rows.map((r, ri) => (
                                <tr
                                  key={ri}
                                  className={
                                    darkContent
                                      ? ri % 2 === 0
                                        ? 'bg-white/5 text-slate-100'
                                        : 'bg-white/10 text-slate-100'
                                      : ri % 2 === 0
                                      ? 'bg-slate-50'
                                      : 'bg-white'
                                  }
                                >
                                  {r.map((cell, ci) => (
                                    <td key={ci} className="p-1.5 border border-slate-200/30">
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <ul className={`space-y-1 list-disc list-inside ${previewFontClass}`}>
                          {(currentSlide.bullets || []).slice(0, 6).map((b, i) => (
                            <li key={i} className="leading-snug">
                              {b}
                            </li>
                          ))}
                        </ul>
                      </>
                    ) : currentSlide.layout === 'section_divider' ? (
                      /* Section Divider Live Preview */
                      <div
                        className="rounded-xl p-5 text-white flex flex-col justify-center min-h-[170px] relative overflow-hidden"
                        style={{
                          background: `linear-gradient(135deg, ${design.primaryColor} 0%, #09182D 100%)`,
                        }}
                      >
                        <div
                          className="absolute inset-y-0 start-0 w-2"
                          style={{ backgroundColor: design.accentColor }}
                        />
                        <span
                          className="text-[10px] font-extrabold uppercase tracking-wider mb-1"
                          style={{ color: design.accentColor }}
                        >
                          {isRtl ? 'فاصل محور تعليمي' : 'Lesson Section Divider'}
                        </span>
                        <p className="text-lg font-extrabold leading-snug">{currentSlide.title}</p>
                        {currentSlide.subtitle && (
                          <p className="text-xs text-slate-200 mt-1">{currentSlide.subtitle}</p>
                        )}
                      </div>
                    ) : currentSlide.layout === 'comparison_vs' ? (
                      /* Comparison VS Live Preview */
                      <div className="grid grid-cols-[1fr_auto_1fr] gap-2 items-stretch py-1">
                        {(() => {
                          const list = (currentSlide.bullets || []).filter((b) => b.trim());
                          const mid = Math.max(1, Math.ceil(list.length / 2));
                          const leftCol = list.slice(0, mid);
                          const rightCol = list.slice(mid);
                          return (
                            <>
                              <div
                                className={`rounded-xl border-2 p-2.5 space-y-1 ${
                                  darkContent ? 'bg-white/8 text-slate-100' : 'bg-white text-slate-800'
                                }`}
                                style={{ borderColor: design.primaryColor }}
                              >
                                <div
                                  className="text-[10px] font-extrabold text-white px-2 py-0.5 rounded text-center"
                                  style={{ backgroundColor: design.primaryColor }}
                                >
                                  {isRtl ? 'الجانب الأول' : 'Side A'}
                                </div>
                                <ul className="text-[11px] space-y-1 list-disc list-inside">
                                  {leftCol.map((item, i) => (
                                    <li key={i}>{item}</li>
                                  ))}
                                </ul>
                              </div>
                              <div
                                className="self-center w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-extrabold text-[#0B1F3A] shadow"
                                style={{ backgroundColor: design.accentColor }}
                              >
                                VS
                              </div>
                              <div
                                className={`rounded-xl border-2 p-2.5 space-y-1 ${
                                  darkContent ? 'bg-white/8 text-slate-100' : 'bg-white text-slate-800'
                                }`}
                                style={{ borderColor: design.accentColor }}
                              >
                                <div
                                  className="text-[10px] font-extrabold text-[#0B1F3A] px-2 py-0.5 rounded text-center"
                                  style={{ backgroundColor: design.accentColor }}
                                >
                                  {isRtl ? 'الجانب الثاني' : 'Side B'}
                                </div>
                                <ul className="text-[11px] space-y-1 list-disc list-inside">
                                  {(rightCol.length > 0 ? rightCol : [isRtl ? 'أضف نقاط المقارنة' : 'Add comparison points']).map(
                                    (item, i) => (
                                      <li key={i}>{item}</li>
                                    )
                                  )}
                                </ul>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    ) : currentSlide.layout === 'kpi_spotlight' ? (
                      /* KPI Spotlight Cards Live Preview */
                      <div className="grid grid-cols-3 gap-2 py-1">
                        {(currentSlide.bullets || []).slice(0, 3).map((item, idx) => {
                          const parts = item.split(/[:–-]/);
                          const metric = parts.length > 1 && parts[0].trim().length <= 14 ? parts[0].trim() : `0${idx + 1}`;
                          const desc = parts.length > 1 && parts[0].trim().length <= 14 ? parts.slice(1).join(' ').trim() : item;
                          return (
                            <div
                              key={idx}
                              className={`rounded-xl border p-3 text-center flex flex-col justify-center gap-1 ${
                                darkContent ? 'bg-white/8 text-slate-100 border-white/15' : 'bg-white text-slate-800 border-slate-200'
                              }`}
                              style={{ borderTopWidth: 4, borderTopColor: idx % 2 === 0 ? design.primaryColor : design.accentColor }}
                            >
                              <span
                                className="text-lg font-extrabold font-mono-num"
                                style={{ color: idx % 2 === 0 ? design.accentColor : design.primaryColor }}
                              >
                                {metric}
                              </span>
                              <span className="text-[10.5px] font-semibold leading-snug">{desc}</span>
                            </div>
                          );
                        })}
                      </div>
                    ) : currentSlide.layout === 'bloom_ladder' ? (
                      /* Bloom Cognitive Ladder Live Preview */
                      <div className="space-y-1.5 py-1">
                        {(currentSlide.bullets || []).slice(0, 5).map((step, idx) => {
                          const colors = ['#0F766E', '#0284C7', '#1D4ED8', '#7C3AED', '#B45309'];
                          const col = colors[idx % colors.length];
                          return (
                            <div
                              key={idx}
                              className={`rounded-lg border px-2.5 py-1.5 flex items-center gap-2 ${
                                darkContent ? 'bg-white/8 text-slate-100' : 'bg-white text-slate-800'
                              }`}
                              style={{ borderColor: col, marginInlineStart: `${idx * 14}px` }}
                            >
                              <span
                                className="w-5 h-5 rounded text-[10px] font-extrabold text-white flex items-center justify-center shrink-0"
                                style={{ backgroundColor: col }}
                              >
                                {idx + 1}
                              </span>
                              <span className="text-[11px] font-semibold truncate">{step}</span>
                            </div>
                          );
                        })}
                      </div>
                    ) : currentSlide.layout === 'pedagogical_arc' ? (
                      /* Pedagogical Sequence Arc Live Preview */
                      <div className="py-1.5 space-y-2">
                        <div className="relative flex items-center justify-between px-4">
                          <div
                            className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-1 rounded-full opacity-75"
                            style={{ backgroundColor: design.accentColor }}
                          />
                          {(currentSlide.bullets || []).slice(0, 5).map((_, idx) => {
                            const colors = [design.primaryColor, '#0F766E', design.accentColor, '#0284C7', '#7C3AED'];
                            return (
                              <span
                                key={idx}
                                className="relative z-10 w-6 h-6 rounded-full text-[10px] font-mono-num font-extrabold text-white flex items-center justify-center ring-2 ring-white shadow-xs"
                                style={{ backgroundColor: colors[idx % colors.length] }}
                              >
                                0{idx + 1}
                              </span>
                            );
                          })}
                        </div>
                        <div
                          className="grid gap-1.5"
                          style={{
                            gridTemplateColumns: `repeat(${Math.max(2, Math.min(5, (currentSlide.bullets || []).length))}, minmax(0, 1fr))`,
                          }}
                        >
                          {(currentSlide.bullets || []).slice(0, 5).map((item, idx) => {
                            const colors = [design.primaryColor, '#0F766E', design.accentColor, '#0284C7', '#7C3AED'];
                            const col = colors[idx % colors.length];
                            const defaultAr = ['التهيئة', 'الاستكشاف', 'البناء', 'التطبيق', 'التقويم'];
                            const defaultEn = ['Hook', 'Explore', 'Build', 'Apply', 'Assess'];
                            const parts = item.split(/[:–—]/);
                            const head =
                              parts.length > 1 && parts[0].trim().length <= 24
                                ? parts[0].trim()
                                : (isRtl ? defaultAr : defaultEn)[idx % 5];
                            const body =
                              parts.length > 1 && parts[0].trim().length <= 24
                                ? parts.slice(1).join(' ').trim()
                                : item;
                            return (
                              <div
                                key={idx}
                                className={`rounded-xl border overflow-hidden flex flex-col ${
                                  darkContent ? 'bg-white/8 text-slate-100' : 'bg-white text-slate-800 shadow-2xs'
                                }`}
                                style={{ borderColor: col }}
                              >
                                <div
                                  className="px-1.5 py-1 text-[10px] font-extrabold text-white text-center truncate"
                                  style={{ backgroundColor: col }}
                                >
                                  {head}
                                </div>
                                <div className="p-2 text-[10px] font-semibold leading-snug line-clamp-4">
                                  {body}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : currentSlide.layout === 'evidence_pillars' ? (
                      /* Architectural Evidence & Pillars Live Preview */
                      <div className="space-y-1.5 py-1">
                        <div
                          className="rounded-lg px-3 py-1.5 text-center text-[11px] font-extrabold text-white border"
                          style={{ backgroundColor: design.primaryColor, borderColor: design.accentColor }}
                        >
                          {currentSlide.keyIdea ||
                            currentSlide.subtitle ||
                            (isRtl ? 'الأركان والشواهد الأساسية للدرس' : 'Core Pillars & Verified Evidence')}
                        </div>
                        <div
                          className="grid gap-2"
                          style={{
                            gridTemplateColumns: `repeat(${Math.max(2, Math.min(4, (currentSlide.bullets || []).length))}, minmax(0, 1fr))`,
                          }}
                        >
                          {(currentSlide.bullets || []).slice(0, 4).map((item, idx) => {
                            const tones = [design.primaryColor, '#14532D', design.accentColor, '#0F4C5C'];
                            const tone = tones[idx % tones.length];
                            const parts = item.split(/[:–—]/);
                            const head =
                              parts.length > 1 && parts[0].trim().length <= 26
                                ? parts[0].trim()
                                : isRtl
                                ? `الركن ${idx + 1}`
                                : `Pillar ${idx + 1}`;
                            const body =
                              parts.length > 1 && parts[0].trim().length <= 26
                                ? parts.slice(1).join(' ').trim()
                                : item;
                            return (
                              <div
                                key={idx}
                                className={`rounded-xl border overflow-hidden flex flex-col ${
                                  darkContent ? 'bg-white/8 text-slate-100' : 'bg-white text-slate-800 shadow-2xs'
                                }`}
                                style={{ borderColor: tone }}
                              >
                                <div className="h-1.5 w-full" style={{ backgroundColor: design.accentColor }} />
                                <div className="p-2 space-y-1 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span
                                      className="w-4 h-4 rounded-full text-[9px] font-mono-num font-extrabold text-white flex items-center justify-center shrink-0"
                                      style={{ backgroundColor: tone }}
                                    >
                                      {idx + 1}
                                    </span>
                                    <span
                                      className="text-[10.5px] font-extrabold truncate"
                                      style={{ color: darkContent ? '#FFFFFF' : tone }}
                                    >
                                      {head}
                                    </span>
                                  </div>
                                  <p className="text-[10px] leading-snug opacity-90 line-clamp-4">{body}</p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <div
                          className="rounded-md py-1 text-center text-[10px] font-extrabold text-[#0B1F3A]"
                          style={{ backgroundColor: design.accentColor }}
                        >
                          {isRtl ? 'القاعدة التربوية والمنهجية الجامعة' : 'Unifying Pedagogical Foundation'}
                        </div>
                      </div>
                    ) : currentSlide.layout === 'cause_effect' ? (
                      /* Cause -> Impact Pedagogical Flow Live Preview */
                      <div className="space-y-1.5 py-1">
                        <div className="grid grid-cols-[1fr_34px_1fr] gap-2 items-center text-[10.5px] font-extrabold text-white text-center">
                          <div className="rounded-lg py-1 px-2" style={{ backgroundColor: design.primaryColor }}>
                            {isRtl ? 'السبب / المنطلق التربوي' : 'Cause / Root Principle'}
                          </div>
                          <div />
                          <div className="rounded-lg py-1 px-2 bg-[#0F766E]">
                            {isRtl ? 'الأثر والنتيجة في الحياة' : 'Impact & Outcome'}
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          {(currentSlide.bullets || []).slice(0, 4).map((raw, idx) => {
                            const arrowParts = raw.split(/\s*(?:←|→|=>|->|؛)\s*/).filter(Boolean);
                            const colonParts = raw.split(/[:–—]/);
                            const cause =
                              arrowParts.length >= 2
                                ? arrowParts[0].trim()
                                : colonParts.length > 1
                                ? colonParts[0].trim()
                                : isRtl
                                ? `السبب ${idx + 1}`
                                : `Cause ${idx + 1}`;
                            const effect =
                              arrowParts.length >= 2
                                ? arrowParts.slice(1).join(' — ').trim()
                                : colonParts.length > 1
                                ? colonParts.slice(1).join(' ').trim()
                                : raw;
                            return (
                              <div key={idx} className="grid grid-cols-[1fr_34px_1fr] gap-2 items-center">
                                <div
                                  className={`rounded-lg border px-2.5 py-1.5 text-[10.5px] font-bold ${
                                    darkContent ? 'bg-white/8 text-slate-100' : 'bg-white text-slate-800'
                                  }`}
                                  style={{ borderColor: design.primaryColor }}
                                >
                                  {cause}
                                </div>
                                <div
                                  className="h-6 rounded-full flex items-center justify-center text-xs font-extrabold text-[#0B1F3A]"
                                  style={{ backgroundColor: design.accentColor }}
                                >
                                  {isRtl ? '◀' : '▶'}
                                </div>
                                <div
                                  className={`rounded-lg border px-2.5 py-1.5 text-[10.5px] font-semibold ${
                                    darkContent
                                      ? 'bg-emerald-950/50 text-emerald-100 border-emerald-600'
                                      : 'bg-emerald-50 text-emerald-950 border-emerald-600'
                                  }`}
                                >
                                  {effect}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : currentSlide.layout === 'diagram_flow' &&
                      !normalizeSlideChartData(currentSlide.chartData) &&
                      (currentSlide.bullets || []).length >= 2 ? (
                      /* Visual Sequential Diagram Shapes Preview (mirrors PPTX native shapes) */
                      <div className="flex items-stretch gap-1.5 py-2">
                        {(currentSlide.bullets || []).slice(0, 4).map((stepText, idx, arr) => {
                          const stepAccent = isKidsLesson
                            ? ['#4338CA', '#EA580C', '#0D9488', '#D97706'][idx % 4]
                            : idx % 2 === 0
                            ? design.primaryColor
                            : design.accentColor;
                          return (
                            <React.Fragment key={idx}>
                              <div
                                className={`flex-1 rounded-xl border p-2.5 flex flex-col items-center text-center gap-1.5 ${
                                  darkContent ? 'bg-white/8 text-slate-100' : 'bg-white/95 text-slate-800 shadow-2xs'
                                }`}
                                style={{ borderColor: stepAccent }}
                              >
                                <span
                                  className="w-6 h-6 rounded-full text-[11px] font-mono-num font-extrabold flex items-center justify-center text-white shrink-0"
                                  style={{ backgroundColor: stepAccent }}
                                >
                                  {idx + 1}
                                </span>
                                <span className="text-[11px] font-semibold leading-snug">{stepText}</span>
                              </div>
                              {idx < arr.length - 1 && (
                                <div
                                  className="flex items-center justify-center font-extrabold text-sm shrink-0"
                                  style={{ color: design.accentColor }}
                                >
                                  {isRtl ? '←' : '→'}
                                </div>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    ) : (
                      /* Visual Split Grid adapted to each template's bulletVariant & dark/light tone */
                      <div className="grid grid-cols-12 gap-3 items-stretch">
                        <div className="col-span-7 space-y-2">
                          {isAnswer ? (
                            <ul
                              className={`space-y-1.5 list-disc list-inside ${previewFontClass} bg-emerald-50/90 border border-emerald-200 rounded-lg p-2.5 text-emerald-950`}
                            >
                              {(currentSlide.bullets || []).slice(0, 5).map((b, i) => (
                                <li key={i} className="leading-snug">
                                  {b}
                                </li>
                              ))}
                            </ul>
                          ) : templateProfile.bulletVariant === 'framed_cards' ? (
                            <div className="space-y-1.5">
                              {(currentSlide.bullets || []).slice(0, 5).map((b, i) => (
                                <div
                                  key={i}
                                  className={`px-2.5 py-1.5 rounded-lg border text-xs leading-snug flex items-start gap-2 ${
                                    darkContent
                                      ? 'bg-white/8 border-white/15 text-slate-100'
                                      : 'bg-white/90 border-slate-200/90 shadow-2xs'
                                  }`}
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0"
                                    style={{ backgroundColor: design.accentColor }}
                                  />
                                  <span>{b}</span>
                                </div>
                              ))}
                            </div>
                          ) : templateProfile.bulletVariant === 'numbered_steps' ? (
                            <div className="space-y-1.5">
                              {(currentSlide.bullets || []).slice(0, 5).map((b, i) => (
                                <div key={i} className="flex items-start gap-2 text-xs leading-snug">
                                  <span
                                    className="w-5 h-5 rounded-md text-[10px] font-mono-num font-extrabold flex items-center justify-center shrink-0 text-white"
                                    style={{ backgroundColor: i === 0 ? design.accentColor : design.primaryColor }}
                                  >
                                    {i + 1}
                                  </span>
                                  <span className="pt-0.5">{b}</span>
                                </div>
                              ))}
                            </div>
                          ) : templateProfile.bulletVariant === 'ribbon_rows' ? (
                            <div className="divide-y divide-slate-200/70">
                              {(currentSlide.bullets || []).slice(0, 5).map((b, i) => (
                                <div key={i} className="py-1.5 first:pt-0 text-xs leading-snug flex items-start gap-2">
                                  <span
                                    className="w-2 h-2 rotate-45 mt-1 shrink-0"
                                    style={{ backgroundColor: design.accentColor }}
                                  />
                                  <span>{b}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <ul className={`space-y-1.5 list-disc list-inside ${previewFontClass}`}>
                              {(currentSlide.bullets || []).slice(0, 5).map((b, i) => (
                                <li key={i} className="leading-snug">
                                  {b}
                                </li>
                              ))}
                            </ul>
                          )}

                          {/* Quick Interactive Thinking Choices (A/B/C/D) */}
                          {(currentSlide.quickCheckOptions || []).filter(Boolean).length >= 2 && (
                            <div className="grid grid-cols-2 gap-1.5 pt-1">
                              {(currentSlide.quickCheckOptions || [])
                                .filter(Boolean)
                                .slice(0, 4)
                                .map((opt, idx) => (
                                  <div
                                    key={idx}
                                    className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 ${
                                      darkContent
                                        ? 'bg-white/8 border-white/20 text-slate-100'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                    }`}
                                  >
                                    <span
                                      className="w-4 h-4 rounded-full text-[9px] font-bold text-white flex items-center justify-center shrink-0"
                                      style={{ backgroundColor: design.primaryColor }}
                                    >
                                      {(isRtl ? ['أ', 'ب', 'ج', 'د'] : ['A', 'B', 'C', 'D'])[idx]}
                                    </span>
                                    <span className="truncate">{opt}</span>
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                        <div className="col-span-5 flex flex-col justify-center min-h-[115px]">
                          {normalizeSlideChartData(currentSlide.chartData) ? (
                            <SlideChartPreview
                              chart={currentSlide.chartData!}
                              design={design}
                              compact
                              isRtl={isRtl}
                            />
                          ) : (
                            <div
                              className={`rounded-lg border p-1.5 flex flex-col items-center justify-center overflow-hidden ${
                                isAnswer
                                  ? 'bg-white border-emerald-200'
                                  : darkContent
                                  ? 'bg-white/8 border-white/15'
                                  : 'bg-white border-slate-200'
                              }`}
                            >
                              <div className="w-full h-28 flex items-center justify-center overflow-hidden">
                                <SlideIllustrationPreview
                                  slide={currentSlide}
                                  subject={project.subject}
                                  design={design}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {currentSlide.homeworkTask?.trim() && (
                      <div
                        className="px-3 py-1.5 rounded-lg text-[11px] font-semibold border"
                        style={{
                          backgroundColor: '#1E3A5F',
                          borderColor: design.accentColor,
                          color: '#FFFFFF',
                        }}
                      >
                        <span style={{ color: design.accentColor }}>
                          {isRtl ? 'تكليف بسيط لتثبيت المعلومة: ' : 'Simple Homework Task: '}
                        </span>
                        {currentSlide.homeworkTask}
                      </div>
                    )}

                    {currentSlide.formativeQuestion?.trim() && !currentSlide.homeworkTask?.trim() && (
                      <div
                        className="px-3 py-1.5 rounded-lg text-[11px] font-semibold border"
                        style={{
                          backgroundColor: darkContent ? 'rgba(56,189,248,0.16)' : design.primaryColor,
                          borderColor: design.accentColor,
                          color: '#FFFFFF',
                        }}
                      >
                        <span style={{ color: design.accentColor }}>
                          {isRtl ? 'تقويم بنائي سريع: ' : 'Quick Formative Check: '}
                        </span>
                        {currentSlide.formativeQuestion}
                      </div>
                    )}

                    {currentSlide.callout && !currentSlide.formativeQuestion && !currentSlide.homeworkTask && (
                      <div
                        className="px-3 py-1.5 rounded-lg text-[11px] font-semibold text-white"
                        style={{
                          backgroundColor: isAnswer
                            ? '#0F766E'
                            : darkContent
                            ? 'rgba(245,196,81,0.18)'
                            : design.primaryColor,
                        }}
                      >
                        {currentSlide.callout}
                      </div>
                    )}
                  </div>
                )}

                {/* Across-All-Slides Structured Lesson Timeline Infographic Ribbon Preview */}
                {!isCover &&
                  design.includeSlideTimelineRibbon !== false &&
                  currentSlide.showTimelineStrip !== false &&
                  currentSlide.layout !== 'timeline_infographic' &&
                  previewTimelinePhases.length >= 2 && (() => {
                    const phaseCount = previewTimelinePhases.length;
                    const activeIdx =
                      currentSlide.layout === 'warmup' || currentSlide.layout === 'objectives'
                        ? 0
                        : currentSlide.layout === 'summary' || currentSlide.layout === 'assessment'
                        ? phaseCount - 1
                        : Math.min(
                            phaseCount - 1,
                            Math.max(0, Math.floor(((selectedSlideIdx - 1) / Math.max(1, slides.length - 2)) * phaseCount))
                          );
                    return (
                      <div
                        className={`mt-1.5 px-2 py-1 rounded-md border flex items-center gap-1.5 text-[9px] shrink-0 overflow-hidden ${
                          darkContent
                            ? 'bg-white/6 border-white/15 text-slate-300'
                            : 'bg-slate-50/90 border-slate-200 text-slate-600'
                        }`}
                      >
                        <span
                          className="px-1.5 py-0.5 rounded font-bold text-white shrink-0"
                          style={{ backgroundColor: design.primaryColor }}
                        >
                          {isRtl ? 'المسار' : 'Timeline'}
                        </span>
                        <div className="flex-1 flex items-center gap-1 min-w-0">
                          {previewTimelinePhases.map((ph, pIdx) => {
                            const active = pIdx === activeIdx;
                            return (
                              <div
                                key={ph.id}
                                className={`flex-1 min-w-0 flex items-center gap-1 px-1 py-0.5 rounded truncate ${
                                  active
                                    ? darkContent
                                      ? 'bg-amber-400/20 text-amber-200 font-extrabold'
                                      : 'bg-amber-50 text-[#0B1F3A] font-extrabold border border-[#C6A253]/60'
                                    : 'opacity-75'
                                }`}
                              >
                                <span
                                  className="w-3 h-3 rounded-full text-[8px] font-mono-num font-bold flex items-center justify-center shrink-0"
                                  style={{
                                    backgroundColor: active
                                      ? design.accentColor
                                      : pIdx < activeIdx
                                      ? design.primaryColor
                                      : '#CBD5E1',
                                    color: active ? '#0B1F3A' : '#FFFFFF',
                                  }}
                                >
                                  {pIdx + 1}
                                </span>
                                <span className="truncate">
                                  {ph.label} ({ph.minutes}{isRtl ? 'د' : 'm'})
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                {/* Slide Footer with Official Association Logo & Name */}
                <div
                  className={`pt-2 mt-2 border-t text-[10px] flex items-center justify-between gap-2 shrink-0 ${
                    (isCover && !lightCover) || darkContent
                      ? 'border-white/20 text-white/80'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {!isCover && (
                      <img
                        src={OFFICIAL_PPTX_LOGO_URL}
                        alt={OFFICIAL_PPTX_ORG_1}
                        referrerPolicy="no-referrer"
                        className={`w-4 h-4 object-contain shrink-0 ${darkContent ? 'bg-white rounded-xs p-0.5' : ''}`}
                      />
                    )}
                    <span className="truncate font-semibold">
                      {OFFICIAL_PPTX_ORG_FULL} · {project.subject}
                      {currentSlide.pageRef ? ` · ${currentSlide.pageRef}` : ''}
                    </span>
                  </div>
                  <span className="font-mono-num font-bold shrink-0">
                    {selectedSlideIdx + 1} / {slides.length}
                  </span>
                </div>
              </div>
            </div>
            );
          })()}

          {/* Mandatory [التوجيه البصري] Card */}
          {currentSlide && (
            <div className="bg-white border border-[#C6A253]/50 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0B1F3A]">
                  <Eye className="w-3.5 h-3.5 text-[#A58032]" />
                  <span>{isRtl ? '[التوجيه البصري] للشريحة الحالية' : '[Visual Direction]'}</span>
                </div>
                <span className="text-[10px] font-semibold text-slate-500">
                  {isRtl ? 'يُضمّن تلقائيًا في ملاحظات PowerPoint' : 'Embedded in PPTX notes'}
                </span>
              </div>

              <div className="space-y-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#0B1F3A] mb-1">
                    {isRtl ? 'التخطيط البصري (Layout)' : 'Visual Layout'}
                  </label>
                  <input
                    type="text"
                    value={currentSlide.visualDirection?.layoutSuggestion || ''}
                    onChange={(e) => updateVisualDirection({ layoutSuggestion: e.target.value })}
                    placeholder={isRtl ? 'مثل: تقسيم لعمودين، خط زمني، مخطط انسيابي...' : 'e.g. Two columns, timeline...'}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#0B1F3A] mb-1">
                    {isRtl ? 'الوسائط المقترحة (صور / إنفوغرافيك / أيقونات)' : 'Suggested Media'}
                  </label>
                  <textarea
                    rows={2}
                    value={currentSlide.visualDirection?.mediaDescription || currentSlide.visualSuggestion || ''}
                    onChange={(e) => updateVisualDirection({ mediaDescription: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700"
                  />
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="text-[11px] font-bold text-[#0B1F3A]">
                      {isRtl ? 'أمر توليد الصورة (Image Prompt - بالإنجليزية)' : 'AI Image Prompt (English)'}
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleGenerateSlideVisual}
                        disabled={generatingVisual || !currentSlide.visualDirection?.imagePrompt?.trim()}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0B1F3A] text-white text-[11px] font-bold hover:bg-[#132C4E] transition-colors disabled:opacity-50"
                      >
                        {generatingVisual ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[#D8BA75]" />
                        ) : (
                          <Sparkles className="w-3 h-3 text-[#D8BA75]" />
                        )}
                        <span>
                          {generatingVisual
                            ? isRtl
                              ? 'جارٍ التوليد...'
                              : 'Generating...'
                            : isRtl
                            ? 'توليد الرسم من هذا الأمر'
                            : 'Generate Visual'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyImagePrompt}
                        disabled={!currentSlide.visualDirection?.imagePrompt}
                        className="flex items-center gap-1 text-[11px] font-semibold text-[#A58032] hover:text-[#0B1F3A] disabled:opacity-40"
                      >
                        {copiedPrompt ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedPrompt ? (isRtl ? 'تم النسخ' : 'Copied') : isRtl ? 'نسخ الأمر' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                  <textarea
                    dir="ltr"
                    rows={3}
                    value={currentSlide.visualDirection?.imagePrompt || ''}
                    onChange={(e) => updateVisualDirection({ imagePrompt: e.target.value })}
                    placeholder="Clean educational illustration prompt in English..."
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-700"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#0B1F3A] mb-1">
                    {isRtl ? 'التمييز اللوني والإطارات (Color Coding)' : 'Color Coding'}
                  </label>
                  <input
                    type="text"
                    value={currentSlide.visualDirection?.colorCoding || ''}
                    onChange={(e) => updateVisualDirection({ colorCoding: e.target.value })}
                    placeholder={
                      isRtl
                        ? 'مثال: إطار ذهبي للنشاط، أخضر زمردي للإجابة النموذجية، إطار زخرفي للنص الشرعي'
                        : 'e.g. Gold frame for activity, emerald for model answer'
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-700"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Speaker Notes Box */}
          {currentSlide && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <p className="text-xs font-bold text-[#0B1F3A]">
                {isRtl ? 'ملاحظات المعلّم لإدارة النقاش الصفي' : 'Teacher Speaker Notes'}
              </p>
              <textarea
                rows={3}
                value={currentSlide.speakerNotes || ''}
                onChange={(e) => updateCurrentSlide({ speakerNotes: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-700"
              />
            </div>
          )}
        </section>

        {/* Right Panel: Slide Editor OR Design Studio Controls */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {rightPanel === 'edit' && currentSlide ? (
            <>
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-[#0B1F3A]">
                  {isRtl ? `تحرير الشريحة ${selectedSlideIdx + 1}` : `Edit Slide ${selectedSlideIdx + 1}`}
                </h3>
                <span className="text-[11px] text-slate-500">
                  {currentSlide.origin === 'source'
                    ? isRtl
                      ? 'من المصدر'
                      : 'Source'
                    : isRtl
                    ? 'مقترح ذكي'
                    : 'AI Suggested'}
                </span>
              </div>

              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {isRtl ? 'عنوان الشريحة' : 'Slide Title'}
                  </label>
                  <input
                    type="text"
                    value={currentSlide.title}
                    onChange={(e) => updateCurrentSlide({ title: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {isRtl ? 'العنوان الفرعي' : 'Subtitle'}
                  </label>
                  <input
                    type="text"
                    value={currentSlide.subtitle || ''}
                    onChange={(e) => updateCurrentSlide({ subtitle: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {isRtl ? 'تخطيط الشريحة' : 'Slide Layout'}
                    </label>
                    <select
                      value={currentSlide.layout}
                      onChange={(e) => updateCurrentSlide({ layout: e.target.value as PresentationSlide['layout'] })}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                    >
                      <option value="cover">{isRtl ? 'غلاف رئيس' : 'Cover'}</option>
                      <option value="warmup">{isRtl ? 'تهيئة حافزة' : 'Warm-Up'}</option>
                      <option value="objectives">{isRtl ? 'أهداف متدرجة' : 'Objectives Grid'}</option>
                      <option value="content_split">{isRtl ? 'محتوى ثنائي العمود' : 'Split Content'}</option>
                      <option value="multi_column">{isRtl ? 'تخطيط متعدد الأعمدة (2–3 أعمدة)' : 'Multi-Column Cards (2–3 Cols)'}</option>
                      <option value="quote_spotlight">{isRtl ? 'بطاقة اقتباس وشاهد محوري' : 'Accent Quote Spotlight'}</option>
                      <option value="timeline_infographic">{isRtl ? 'إنفوغرافيك المخطط الزمني للحصة' : 'Lesson Timeline Infographic'}</option>
                      <option value="cards_grid">{isRtl ? 'شبكة بطاقات' : 'Cards Grid'}</option>
                      <option value="diagram_flow">{isRtl ? 'مخطط خطوات متسلسلة (إنفوغرافيك)' : 'Process Flow Infographic'}</option>
                      <option value="pedagogical_arc">{isRtl ? 'مسار التسلسل التربوي (إنفوغرافيك)' : 'Pedagogical Sequence Arc'}</option>
                      <option value="evidence_pillars">{isRtl ? 'أعمدة الأركان والشواهد (إنفوغرافيك)' : 'Evidence & Pillars Infographic'}</option>
                      <option value="cause_effect">{isRtl ? 'مخطط السبب والأثر (إنفوغرافيك)' : 'Cause & Effect Flow'}</option>
                      <option value="comparison_vs">{isRtl ? 'مقارنة بصرية (VS)' : 'Comparison VS'}</option>
                      <option value="kpi_spotlight">{isRtl ? 'بطاقات أرقام ومحاور (KPI)' : 'KPI Spotlight Cards'}</option>
                      <option value="bloom_ladder">{isRtl ? 'سلّم بلوم المعرفي المتدرج' : 'Bloom Cognitive Ladder'}</option>
                      <option value="section_divider">{isRtl ? 'شريحة فاصل فصل ومحور' : 'Section Divider'}</option>
                      <option value="activity">{isRtl ? 'نشاط صفي استقصائي' : 'Inquiry Activity'}</option>
                      <option value="answer_feedback">{isRtl ? 'إجابة نموذجية وتغذية راجعة' : 'Model Answer & Feedback'}</option>
                      <option value="quiz">{isRtl ? 'سؤال تفكير' : 'Thinking Quiz'}</option>
                      <option value="assessment">{isRtl ? 'تقويم ختامي تأملي' : 'Closing Reflection'}</option>
                      <option value="summary">{isRtl ? 'خلاصة وخاتمة' : 'Summary'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {isRtl ? 'رقم الصفحة / المرجع' : 'Page Reference'}
                    </label>
                    <input
                      type="text"
                      value={currentSlide.pageRef || ''}
                      onChange={(e) => updateCurrentSlide({ pageRef: e.target.value })}
                      placeholder={isRtl ? 'مثال: ص 14' : 'e.g. p. 14'}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                </div>

                {/* Column Count & Timeline Ribbon Per-Slide Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-600">
                      {isRtl ? 'عدد الأعمدة:' : 'Columns:'}
                    </span>
                    {([undefined, 2, 3] as const).map((colOpt) => {
                      const active = currentSlide.columnCount === colOpt;
                      return (
                        <button
                          key={String(colOpt)}
                          type="button"
                          onClick={() => updateCurrentSlide({ columnCount: colOpt })}
                          className={`px-2 py-1 rounded text-[11px] font-bold transition-colors ${
                            active
                              ? 'bg-[#0B1F3A] text-white'
                              : 'bg-white border border-slate-200 text-slate-600 hover:border-[#C6A253]'
                          }`}
                        >
                          {colOpt === undefined
                            ? isRtl
                              ? 'تلقائي'
                              : 'Auto'
                            : isRtl
                            ? `${colOpt} أعمدة`
                            : `${colOpt} Cols`}
                        </button>
                      );
                    })}
                  </div>

                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={currentSlide.showTimelineStrip !== false}
                      onChange={(e) => updateCurrentSlide({ showTimelineStrip: e.target.checked })}
                      className="rounded border-slate-300 text-[#0B1F3A]"
                    />
                    <span>{isRtl ? 'إظهار شريط المخطط الزمني' : 'Show timeline strip'}</span>
                  </label>
                </div>

                {/* Custom Accent Quote Card Editor */}
                <div className="p-3 rounded-lg border border-[#C6A253]/40 bg-[#FFFDF8] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[#0B1F3A]">
                      {isRtl ? 'بطاقة الاقتباس / الشاهد المميّزة (تظهر على هذه الشريحة)' : 'Custom Accent Quote Card'}
                    </label>
                    <div className="flex items-center gap-1">
                      {(['gold', 'primary', 'emerald'] as const).map((tone) => {
                        const active =
                          (currentSlide.quoteCard?.accentStyle || design.accentQuoteStyle || 'gold') === tone;
                        return (
                          <button
                            key={tone}
                            type="button"
                            onClick={() =>
                              updateCurrentSlide({
                                quoteCard: {
                                  text: currentSlide.quoteCard?.text || currentSlide.sacredCitation || '',
                                  attribution: currentSlide.quoteCard?.attribution || '',
                                  accentStyle: tone,
                                },
                              })
                            }
                            className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                              active
                                ? 'bg-[#0B1F3A] text-white'
                                : 'bg-white border border-slate-200 text-slate-600'
                            }`}
                          >
                            {tone === 'gold'
                              ? isRtl
                                ? 'ذهبي'
                                : 'Gold'
                              : tone === 'primary'
                              ? isRtl
                                ? 'أساسي'
                                : 'Primary'
                              : isRtl
                              ? 'زمردي'
                              : 'Emerald'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={currentSlide.quoteCard?.text ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateCurrentSlide({
                        quoteCard: val.trim() || currentSlide.quoteCard?.attribution?.trim()
                          ? {
                              text: val,
                              attribution: currentSlide.quoteCard?.attribution || '',
                              accentStyle: currentSlide.quoteCard?.accentStyle || design.accentQuoteStyle || 'gold',
                            }
                          : undefined,
                      });
                    }}
                    placeholder={
                      isRtl
                        ? 'أدخل اقتباسًا تربويًا أو حكمة أو قاعدة محورية لإبرازها داخل بطاقة ملونة...'
                        : 'Enter a highlighted quote, rule, or key takeaway for an accent card...'
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs leading-relaxed"
                  />
                  <input
                    type="text"
                    value={currentSlide.quoteCard?.attribution ?? ''}
                    onChange={(e) => {
                      const attr = e.target.value;
                      updateCurrentSlide({
                        quoteCard: currentSlide.quoteCard?.text?.trim() || attr.trim()
                          ? {
                              text: currentSlide.quoteCard?.text || '',
                              attribution: attr,
                              accentStyle: currentSlide.quoteCard?.accentStyle || design.accentQuoteStyle || 'gold',
                            }
                          : undefined,
                      });
                    }}
                    placeholder={isRtl ? 'المصدر أو القائل (اختياري)...' : 'Attribution / Source (optional)...'}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="text-xs font-semibold text-slate-600">
                      {isRtl ? 'آية قرآنية أو حديث شريف (إطار زخرفي اختياري)' : 'Quranic Verse / Hadith (Optional Frame)'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setRefDrawerOpen(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#A58032] hover:text-[#0B1F3A]"
                    >
                      <BookMarked className="w-3 h-3" />
                      <span>{isRtl ? 'مكتبة النصوص الشرعية' : 'Islamic Library'}</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={currentSlide.sacredCitation || ''}
                    onChange={(e) => updateCurrentSlide({ sacredCitation: e.target.value })}
                    placeholder={isRtl ? 'تُكتب الآية أو الحديث بدقة من المصدر مع السورة والآية...' : 'Verified citation from source...'}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs leading-relaxed"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {isRtl ? 'الفكرة الواحدة للشريحة' : 'Single Core Idea'}
                    </label>
                    <input
                      type="text"
                      value={currentSlide.keyIdea || ''}
                      onChange={(e) => updateCurrentSlide({ keyIdea: e.target.value })}
                      placeholder={isRtl ? 'فكرة محورية واحدة فقط...' : 'One clear focus idea...'}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {isRtl ? 'استراتيجية التدريس' : 'Teaching Strategy'}
                    </label>
                    <input
                      type="text"
                      value={currentSlide.teachingStrategy || ''}
                      onChange={(e) => updateCurrentSlide({ teachingStrategy: e.target.value })}
                      placeholder={isRtl ? 'مثال: المناقشة / التعلم التعاوني / حل المشكلات' : 'e.g. Discussion / Cooperative'}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-600">
                      {isRtl ? 'نقاط المحتوى (فكرة لكل شريحة · سطر لكل نقطة)' : 'Bullet Points (max 5 concise lines)'}
                    </label>
                    <span
                      className={`text-[10px] font-mono-num font-bold ${
                        currentBulletsCount > 5 || currentMaxWords > 10 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {isRtl
                        ? `${currentBulletsCount}/5 نقاط · أقصى سطر ${currentMaxWords} كلمة`
                        : `${currentBulletsCount}/5 bullets · max ${currentMaxWords}w`}
                    </span>
                  </div>
                  <textarea
                    rows={5}
                    value={(currentSlide.bullets || []).join('\n')}
                    onChange={(e) =>
                      updateCurrentSlide({
                        bullets: e.target.value
                          .split('\n')
                          .map((l) => l.trim())
                          .filter(Boolean),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs leading-relaxed"
                  />
                </div>

                {(currentSlide.layout === 'quiz' ||
                  currentSlide.layout === 'activity' ||
                  currentSlide.layout === 'assessment' ||
                  (currentSlide.quickCheckOptions && currentSlide.quickCheckOptions.length > 0)) && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {isRtl
                        ? 'خيارات سؤال التفكير السريع (سطر لكل خيار — حتى 4 خيارات)'
                        : 'Quick-Check Choices (one per line, up to 4)'}
                    </label>
                    <textarea
                      rows={3}
                      value={(currentSlide.quickCheckOptions || []).join('\n')}
                      onChange={(e) =>
                        updateCurrentSlide({
                          quickCheckOptions: e.target.value
                            .split('\n')
                            .map((l) => l.trim())
                            .filter(Boolean)
                            .slice(0, 4),
                        })
                      }
                      placeholder={isRtl ? 'الخيار الأول\nالخيار الثاني\nالخيار الثالث' : 'Option A\nOption B\nOption C'}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs leading-relaxed"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {isRtl ? 'صندوق النشاط / التعزيز الإيجابي / الإبراز' : 'Activity / Reinforcement Callout'}
                  </label>
                  <input
                    type="text"
                    value={currentSlide.callout || ''}
                    onChange={(e) => updateCurrentSlide({ callout: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {isRtl ? 'سؤال التقويم البنائي السريع (لقياس الفهم أثناء الشرح)' : 'Quick Formative Question'}
                  </label>
                  <input
                    type="text"
                    value={currentSlide.formativeQuestion || ''}
                    onChange={(e) => updateCurrentSlide({ formativeQuestion: e.target.value })}
                    placeholder={isRtl ? 'سؤال سريع قبل الانتقال للمحور التالي...' : 'Quick check before next section...'}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                </div>

                {(currentSlide.slideRole === 'closing_question' ||
                  currentSlide.slideRole === 'closing_answer' ||
                  currentSlide.layout === 'assessment' ||
                  currentSlide.layout === 'summary' ||
                  Boolean(currentSlide.homeworkTask)) && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {isRtl ? 'تكليف بسيط لتثبيت المعلومة (للخاتمة)' : 'Simple Closing Homework Task'}
                    </label>
                    <input
                      type="text"
                      value={currentSlide.homeworkTask || ''}
                      onChange={(e) => updateCurrentSlide({ homeworkTask: e.target.value })}
                      placeholder={
                        isRtl
                          ? 'مثال: لخّص الفكرة الأساسية في 3 أسطر مع مثال من حياتك اليومية.'
                          : 'e.g. Summarize the core idea in 3 lines with a real-life example.'
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                )}

                {/* Slide Illustration & Native PowerPoint Chart Controls */}
                <div className="pt-4 border-t border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-[#0B1F3A] flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-[#A58032]" />
                      <span>{isRtl ? 'الصورة التوضيحية والرسم البياني (PowerPoint)' : 'Illustration & PowerPoint Chart'}</span>
                    </p>
                  </div>

                  {/* Curated Theme-Adaptive SVG Library Controls */}
                  <div className="p-3 rounded-lg bg-[#FAFBFD] border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#0B1F3A] flex items-center gap-1.5">
                        <Shapes className="w-3.5 h-3.5 text-[#A58032]" />
                        <span>{isRtl ? 'مكتبة أيقونات SVG والرسومات التوضيحية' : 'Curated SVG Icon & Visual Library'}</span>
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {isRtl ? 'متناسقة مع الهوية البصرية' : 'Theme-matched'}
                      </span>
                    </div>

                    {/* Quick 6-Icon Selector Strip */}
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 sm:gap-1.5">
                      {SLIDE_ICON_LIBRARY.slice(0, 6).map((ic) => {
                        const isSelected = currentSlide.iconId === ic.id;
                        const svg = renderLibraryIconSvg(ic.id, design, isAnswer) || '';
                        const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
                        return (
                          <button
                            key={ic.id}
                            type="button"
                            title={isRtl ? ic.nameAr : ic.nameEn}
                            onClick={() => handleSelectLibraryIcon(isSelected ? undefined : ic.id)}
                            className={`min-h-[44px] sm:min-h-0 p-1.5 sm:p-1 rounded-lg border transition-colors flex items-center justify-center ${
                              isSelected
                                ? 'border-[#0B1F3A] bg-white ring-1 ring-[#0B1F3A]'
                                : 'border-slate-200 bg-white hover:border-[#C6A253]'
                            }`}
                          >
                            <img src={src} alt={isRtl ? ic.nameAr : ic.nameEn} className="w-7 h-7 object-contain" />
                          </button>
                        );
                      })}
                    </div>

                    {/* External Realistic AI Photos & 200k+ External Icons Buttons */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => openAssetLibrary('web_photos')}
                        className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-emerald-700 text-white text-[11px] font-bold hover:bg-emerald-800 transition-colors"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'اقتراح صور واقعية للفقرات' : 'AI Realistic Photos'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openAssetLibrary('external_icons')}
                        className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-sky-700 text-white text-[11px] font-bold hover:bg-sky-800 transition-colors"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'أيقونات خارجية (+200 ألف)' : 'External Icons'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={enrichingExternalMedia}
                      onClick={() => void handleAutoEnrichDeckExternal()}
                      className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#FDF9EF] dark:bg-amber-950/40 border border-[#C6A253] text-[#0B1F3A] dark:text-[#F5E0A3] text-[11px] font-bold hover:bg-[#F8F1DE] dark:hover:bg-amber-900/40 transition-colors disabled:opacity-60"
                    >
                      {enrichingExternalMedia ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A58032]" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5 text-[#A58032]" />
                      )}
                      <span>
                        {isRtl
                          ? 'تحديث كل الشرائح بصور واقعية مناسبة للفقرات (AI)'
                          : 'Auto-Match Realistic Photos for All Slides (AI)'}
                      </span>
                    </button>

                    {/* Built-in Library Buttons */}
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => openAssetLibrary('illustrations')}
                        className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-bold hover:bg-[#132C4E] transition-colors"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-[#D8BA75]" />
                        <span>{isRtl ? 'رسومات المنصة (14)' : 'Built-in Art (14)'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openAssetLibrary('icons')}
                        className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-[#0B1F3A] bg-white text-[#0B1F3A] text-[11px] font-bold hover:bg-slate-50 transition-colors"
                      >
                        <Shapes className="w-3.5 h-3.5 text-[#A58032]" />
                        <span>{isRtl ? 'أيقونات المنصة (20)' : 'Built-in Icons (20)'}</span>
                      </button>
                    </div>

                    {(currentSlide.visualAssetId || currentSlide.iconId || currentSlide.externalIconId || currentSlide.imageUrl) && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-600 pt-0.5">
                        {currentSlide.imageUrl ? (
                          <span>
                            {isRtl ? 'الصورة الخارجية: ' : 'External Photo: '}
                            <strong className="text-emerald-800">
                              {currentSlide.imageAttribution || (isRtl ? 'مفعّلة' : 'Active')}
                            </strong>
                          </span>
                        ) : currentSlide.visualAssetId ? (
                          <span>
                            {isRtl ? 'الرسم المختار: ' : 'Visual: '}
                            <strong className="text-[#0B1F3A]">
                              {isRtl
                                ? findLibraryIllustrationById(currentSlide.visualAssetId)?.nameAr
                                : findLibraryIllustrationById(currentSlide.visualAssetId)?.nameEn}
                            </strong>
                          </span>
                        ) : null}
                        {(currentSlide.externalIconId || currentSlide.iconId) && (
                          <span>
                            {isRtl ? '· الأيقونة: ' : '· Icon: '}
                            <strong className="text-[#0B1F3A]">
                              {currentSlide.externalIconId
                                ? currentSlide.externalIconId
                                : isRtl
                                ? findLibraryIconById(currentSlide.iconId)?.nameAr
                                : findLibraryIconById(currentSlide.iconId)?.nameEn}
                            </strong>
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Illustration Actions */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={generatingVisual}
                      onClick={handleGenerateSlideVisual}
                      className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#FDF9EF] border border-[#C6A253] text-[#0B1F3A] text-[11px] font-bold hover:bg-[#F8F1DE] transition-colors disabled:opacity-50"
                    >
                      {generatingVisual ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A58032]" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-[#A58032]" />
                      )}
                      <span>{isRtl ? 'توليد صورة من النص' : 'AI Illustration'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => imageUploadRef.current?.click()}
                      className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-[#0B1F3A] text-[11px] font-bold hover:bg-slate-50 transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#A58032]" />
                      <span>{isRtl ? 'رفع صورة من جهازك' : 'Upload Image'}</span>
                    </button>
                    <input
                      ref={imageUploadRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleUploadSlideImage}
                      className="hidden"
                    />
                  </div>

                  {currentSlide.imageDataUrl && (
                    <button
                      type="button"
                      onClick={() => updateCurrentSlide({ imageDataUrl: undefined })}
                      className="text-[11px] font-semibold text-red-600 hover:underline"
                    >
                      {isRtl ? 'إزالة الصورة المرفوعة واستعادة الرسم التوضيحي التلقائي' : 'Remove uploaded image'}
                    </button>
                  )}

                  {currentSlide.imageUrl && !currentSlide.imageDataUrl && (
                    <button
                      type="button"
                      onClick={() => updateCurrentSlide({ imageUrl: undefined, imageAttribution: undefined })}
                      className="text-[11px] font-semibold text-red-600 hover:underline"
                    >
                      {isRtl ? 'إزالة الصورة الخارجية واستعادة الرسم التوضيحي' : 'Remove external photo'}
                    </button>
                  )}

                  {/* Native Editable PowerPoint Chart Builder */}
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[#0B1F3A] flex items-center gap-1.5">
                        <BarChart3 className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{isRtl ? 'الرسم البياني التوضيحي (قابل للتعديل في PowerPoint)' : 'Editable PowerPoint Chart'}</span>
                      </span>
                      {currentSlide.chartData ? (
                        <button
                          type="button"
                          onClick={() => updateCurrentSlide({ chartData: undefined })}
                          className="text-[11px] font-semibold text-red-600 hover:underline"
                        >
                          {isRtl ? 'إزالة' : 'Remove'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleAddStarterChart}
                          className="text-[11px] font-bold text-emerald-700 hover:underline"
                        >
                          {isRtl ? '+ إضافة رسم بياني' : '+ Add Chart'}
                        </button>
                      )}
                    </div>

                    {currentSlide.chartData && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <select
                            value={currentSlide.chartData.type}
                            onChange={(e) =>
                              updateCurrentSlide({
                                chartData: {
                                  ...currentSlide.chartData!,
                                  type: e.target.value as SlideChartType,
                                },
                              })
                            }
                            className="px-2 py-1.5 rounded border border-slate-200 bg-white text-xs"
                          >
                            <option value="bar">{isRtl ? 'أعمدة بيانية (Bar)' : 'Bar Chart'}</option>
                            <option value="doughnut">{isRtl ? 'دائري مجوّف (Doughnut)' : 'Doughnut Chart'}</option>
                            <option value="pie">{isRtl ? 'دائري (Pie)' : 'Pie Chart'}</option>
                            <option value="line">{isRtl ? 'خطي تطوري (Line)' : 'Line Chart'}</option>
                          </select>
                          <input
                            type="text"
                            value={currentSlide.chartData.unit || ''}
                            onChange={(e) =>
                              updateCurrentSlide({
                                chartData: { ...currentSlide.chartData!, unit: e.target.value },
                              })
                            }
                            placeholder={isRtl ? 'الوحدة (مثل: %)' : 'Unit (e.g. %)'}
                            className="px-2 py-1.5 rounded border border-slate-200 bg-white text-xs"
                          />
                        </div>

                        <input
                          type="text"
                          value={currentSlide.chartData.title}
                          onChange={(e) =>
                            updateCurrentSlide({
                              chartData: { ...currentSlide.chartData!, title: e.target.value },
                            })
                          }
                          placeholder={isRtl ? 'عنوان الرسم البياني...' : 'Chart title...'}
                          className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white text-xs"
                        />

                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 mb-1">
                            {isRtl ? 'البيانات (سطر لكل عنصر بصيغة: التسمية: القيمة)' : 'Data rows (Label: Value per line)'}
                          </label>
                          <textarea
                            rows={4}
                            defaultValue={currentSlide.chartData.labels
                              .map((l, i) => `${l}: ${currentSlide.chartData!.values[i] ?? 0}`)
                              .join('\n')}
                            key={`${currentSlide.id}_${currentSlide.chartData.labels.length}_${currentSlide.chartData.type}`}
                            onBlur={(e) => handleChartRowsChange(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded border border-slate-200 bg-white text-xs leading-relaxed"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Regenerate Single Slide Only */}
                <div className="pt-4 border-t border-slate-200 space-y-2.5">
                  <p className="text-xs font-bold text-[#0B1F3A]">
                    {isRtl ? 'إعادة توليد هذه الشريحة فقط بالذكاء الاصطناعي' : 'Regenerate Only This Slide'}
                  </p>
                  <input
                    type="text"
                    value={regenPrompt}
                    onChange={(e) => setRegenPrompt(e.target.value)}
                    placeholder={
                      isRtl
                        ? 'مثال: اجعل النشاط أكثر استقصاءً واختصر النقاط حسب قاعدة 6×6...'
                        : 'e.g. Make the inquiry prompt deeper and apply 6x6 rule...'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <button
                    type="button"
                    disabled={regenerating}
                    onClick={handleRegenerateSingleSlide}
                    className="w-full flex items-center justify-center gap-2 py-2 rounded-lg border border-[#0B1F3A] text-[#0B1F3A] text-xs font-bold hover:bg-[#0B1F3A]/5 transition-colors disabled:opacity-50"
                  >
                    {regenerating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5 text-[#A58032]" />
                    )}
                    <span>{isRtl ? 'إعادة توليد الشريحة الحالية فقط' : 'Regenerate Single Slide'}</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* Design Studio Controls */
            <div className="space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-[#0B1F3A]">
                  {isRtl ? 'اختيار نموذج العرض وتخصيص التصميم' : 'Presentation Models & Customization'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isRtl
                    ? `النموذج النشط: ${activeTemplatePreset.nameAr} (${activeTemplatePreset.styleTagAr})`
                    : `Active: ${activeTemplatePreset.nameEn} (${activeTemplatePreset.styleTagEn})`}
                </p>
              </div>

              <PresentationTemplatePicker
                selectedTemplateId={design.templateId}
                isRtl={isRtl}
                mode="studio"
                onSelectTemplate={(tpl) =>
                  updateDesign(
                    tpl.config,
                    isRtl ? `تغيير نموذج العرض إلى: ${tpl.nameAr}` : `Changed template to: ${tpl.nameEn}`
                  )
                }
              />

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {isRtl ? 'هيكلة وتوزيع الشرائح (يمكنك التبديل بحرية)' : 'Slide Layout Architecture'}
                </label>
                <select
                  value={templateProfile.layoutStyle}
                  onChange={(e) =>
                    updateDesign({ layoutStyle: e.target.value as DesignConfig['layoutStyle'] })
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  <option value="editorial_split">{isRtl ? 'تحريري متوازن (عمودان كلاسيكيان)' : 'Editorial Split'}</option>
                  <option value="centered_arch">{isRtl ? 'غلاف متمركز وإطار متماثل' : 'Centered Arch'}</option>
                  <option value="side_ribbon">{isRtl ? 'شريط جانبي مع صفوف منظمة' : 'Side Ribbon'}</option>
                  <option value="modern_cards">{isRtl ? 'بطاقات إنفوغرافيك عائمة' : 'Modern Cards'}</option>
                  <option value="magazine_bold">{isRtl ? 'أسلوب المجلة المرقّم الجريء' : 'Bold Magazine'}</option>
                  <option value="dark_spotlight">{isRtl ? 'وضع ليلي سينمائي داكن' : 'Dark Spotlight'}</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">{isRtl ? 'الرئيسي' : 'Primary'}</label>
                  <input
                    type="color"
                    value={design.primaryColor}
                    onChange={(e) => updateDesign({ primaryColor: e.target.value })}
                    className="w-full h-9 rounded border border-slate-200 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">{isRtl ? 'التأكيد' : 'Accent'}</label>
                  <input
                    type="color"
                    value={design.accentColor}
                    onChange={(e) => updateDesign({ accentColor: e.target.value })}
                    className="w-full h-9 rounded border border-slate-200 cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">{isRtl ? 'الخلفية' : 'Canvas'}</label>
                  <input
                    type="color"
                    value={design.backgroundColor}
                    onChange={(e) => updateDesign({ backgroundColor: e.target.value })}
                    className="w-full h-9 rounded border border-slate-200 cursor-pointer"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">{isRtl ? 'الخط' : 'Font'}</label>
                  <select
                    value={design.fontFamily}
                    onChange={(e) => updateDesign({ fontFamily: e.target.value as DesignConfig['fontFamily'] })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    <option value="Cairo">Cairo (عصري)</option>
                    <option value="Tajawal">Tajawal (ناعم)</option>
                    <option value="Arial">Arial (آمن 100% على كل الأجهزة)</option>
                    <option value="Tahoma">Tahoma (خط ويندوز آمن 100%)</option>
                    <option value="Sakkal Majalla">Sakkal Majalla (خط عربي رسمي لـ Office)</option>
                    <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">{isRtl ? 'حجم الخط' : 'Font Size'}</label>
                  <select
                    value={design.fontSize}
                    onChange={(e) => updateDesign({ fontSize: e.target.value as DesignConfig['fontSize'] })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    <option value="compact">{isRtl ? 'مكثّف' : 'Compact'}</option>
                    <option value="standard">{isRtl ? 'قياسي' : 'Standard'}</option>
                    <option value="large">{isRtl ? 'كبير للسبورة' : 'Large'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">{isRtl ? 'كثافة المحتوى' : 'Density'}</label>
                  <select
                    value={design.slideDensity}
                    onChange={(e) => updateDesign({ slideDensity: e.target.value as DesignConfig['slideDensity'] })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    <option value="light">{isRtl ? 'خفيف ومركّز' : 'Light'}</option>
                    <option value="balanced">{isRtl ? 'متوازن (6×6)' : 'Balanced (6x6)'}</option>
                    <option value="detailed">{isRtl ? 'تفصيلي' : 'Detailed'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">{isRtl ? 'الطابع البصري' : 'Visual Tone'}</label>
                  <select
                    value={design.visualTone}
                    onChange={(e) => updateDesign({ visualTone: e.target.value as DesignConfig['visualTone'] })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    <option value="formal">{isRtl ? 'رسمي' : 'Formal'}</option>
                    <option value="academic">{isRtl ? 'أكاديمي' : 'Academic'}</option>
                    <option value="youthful">{isRtl ? 'شبابي' : 'Youthful'}</option>
                    <option value="simplified">{isRtl ? 'مبسّط' : 'Simplified'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">{isRtl ? 'نمط الصور' : 'Image Style'}</label>
                  <select
                    value={design.imageStyle}
                    onChange={(e) => updateDesign({ imageStyle: e.target.value as DesignConfig['imageStyle'] })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    <option value="editorial">{isRtl ? 'تحريري واقعي' : 'Editorial'}</option>
                    <option value="diagrammatic">{isRtl ? 'مخططات علمية' : 'Diagrammatic'}</option>
                    <option value="minimal">{isRtl ? 'مبسّط هندسي' : 'Minimal'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">{isRtl ? 'الحركة والمؤثرات' : 'Motion'}</label>
                  <select
                    value={design.motionLevel}
                    onChange={(e) => updateDesign({ motionLevel: e.target.value as DesignConfig['motionLevel'] })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    <option value="none">{isRtl ? 'بدون حركة' : 'None'}</option>
                    <option value="subtle">{isRtl ? 'هادئ احترافي' : 'Subtle'}</option>
                    <option value="dynamic">{isRtl ? 'تفاعلي نشط' : 'Dynamic'}</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Fullscreen 16:9 Rehearsal Slideshow Overlay (Double-Slide Flow + Pacing Timer + Keyboard Nav) */}
      {presentMode && currentSlide && (() => {
        const nextSlide = slides[selectedSlideIdx + 1];
        const nextIsModelAnswer = Boolean(nextSlide && isAnswerFeedbackSlide(nextSlide) && !isAnswer);
        return (
        <div
          ref={rehearsalOverlayRef}
          dir={isRtl ? 'rtl' : 'ltr'}
          className="fixed inset-0 z-50 bg-[#061224] flex flex-col p-3 sm:p-6 select-none"
        >
          {/* Rehearsal Top HUD */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-white mb-3 shrink-0">
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-xs font-bold text-[#D8BA75]">
                {project.title} ·{' '}
                <span className="font-mono-num text-white">
                  {selectedSlideIdx + 1} / {slides.length}
                </span>
              </div>
              {currentBadge && (
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md ${
                    currentBadge.tone === 'emerald'
                      ? 'bg-emerald-700 text-white'
                      : currentBadge.tone === 'gold'
                      ? 'bg-[#C6A253] text-[#0B1F3A]'
                      : 'bg-white/15 text-slate-100'
                  }`}
                >
                  {currentBadge.text}
                </span>
              )}
              {/* Elapsed Class Pacing Timer */}
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 text-[11px] font-mono-num">
                <Clock className="w-3.5 h-3.5 text-[#D8BA75]" />
                <span>{formattedRehearsalClock}</span>
                <button
                  type="button"
                  onClick={() => setRehearsalRunning((r) => !r)}
                  className="p-0.5 hover:text-[#D8BA75]"
                  title={rehearsalRunning ? (isRtl ? 'إيقاف المؤقت' : 'Pause timer') : isRtl ? 'تشغيل المؤقت' : 'Resume timer'}
                >
                  {rehearsalRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                </button>
                <button
                  type="button"
                  onClick={() => setRehearsalSeconds(0)}
                  className="p-0.5 hover:text-[#D8BA75]"
                  title={isRtl ? 'تصفير المؤقت' : 'Reset timer'}
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowRehearsalNotes((prev) => !prev)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  showRehearsalNotes
                    ? 'bg-[#C6A253] text-[#0B1F3A]'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isRtl ? 'ملاحظات المعلّم' : 'Notes'}</span>
              </button>

              <button
                type="button"
                onClick={toggleBrowserFullscreen}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white"
                title={isRtl ? 'ملء الشاشة الكامل' : 'Toggle Fullscreen'}
              >
                <Maximize2 className="w-3.5 h-3.5 text-[#D8BA75]" />
                <span className="hidden md:inline">{isRtl ? 'ملء الشاشة' : 'Fullscreen'}</span>
              </button>

              <button
                type="button"
                disabled={exportingPptx}
                onClick={() => setPptxPaletteModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5 text-[#D8BA75]" />
                <span className="hidden md:inline">PowerPoint</span>
              </button>

              <button
                type="button"
                disabled={selectedSlideIdx === 0}
                onClick={() => setSelectedSlideIdx((i) => Math.max(0, i - 1))}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold disabled:opacity-40"
              >
                {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                <span>{isRtl ? 'السابقة' : 'Prev'}</span>
              </button>

              <button
                type="button"
                disabled={selectedSlideIdx >= slides.length - 1}
                onClick={() => setSelectedSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                className={`flex items-center gap-1 px-3.5 py-1.5 rounded-lg text-xs font-extrabold disabled:opacity-40 transition-colors ${
                  nextIsModelAnswer
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-[#061224]'
                    : 'bg-[#C6A253] hover:bg-[#D8BA75] text-[#0B1F3A]'
                }`}
              >
                <span>
                  {nextIsModelAnswer
                    ? isRtl
                      ? 'كشف شريحة الإجابة النموذجية'
                      : 'Reveal Model Answer Slide'
                    : isRtl
                    ? 'التالية'
                    : 'Next'}
                </span>
                {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={closeRehearsalMode}
                className="p-2 rounded-lg bg-white/10 hover:bg-red-500/30 text-white"
                aria-label="Close presentation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {nextIsModelAnswer && (
            <div className="mb-2.5 px-4 py-1.5 rounded-lg bg-[#C6A253]/15 border border-[#C6A253]/40 text-xs text-[#F5DFAA] flex items-center justify-between gap-3 shrink-0">
              <span>
                {isRtl
                  ? 'قاعدة الشريحة المزدوجة: هذه شريحة سؤال/نشاط صفي — امنح الطلبة وقتًا للتفكير، ثم اضغط مسافة (Space) أو «كشف شريحة الإجابة النموذجية».'
                  : 'Double-Slide Rule: Allow student discussion time, then press Space or click Reveal Model Answer Slide.'}
              </span>
            </div>
          )}

          <div className="flex-1 flex items-center justify-center min-h-0">
            {(() => {
              const presentThemeBg =
                !isAnswer || isCover ? getTemplateBackgroundDataUri(design, isCover, isRtl) : null;
              const presentLightCover = isCover && templateProfile.isLightCover;
              const presentDarkContent = !isCover && !isAnswer && templateProfile.isDarkContent;
              const presentCoverBg = presentLightCover ? design.backgroundColor : design.primaryColor;
              const presentCoverTitle = presentLightCover ? design.primaryColor : '#FFFFFF';
              const presentCoverSub = presentLightCover ? design.textColor : '#E2E8F0';
              const presentCenteredCover = templateProfile.coverVariant === 'centered_ceremonial';
              const presentFloatingCover = templateProfile.coverVariant === 'floating_card';
              return (
            <div
              dir={isRtl ? 'rtl' : 'ltr'}
              className="aspect-[16/9] max-h-full w-full max-w-5xl rounded-2xl overflow-hidden shadow-2xl flex flex-col justify-between relative"
              style={{
                backgroundColor: isCover
                  ? presentCoverBg
                  : isAnswer
                  ? '#F4FBF8'
                  : design.backgroundColor,
                color: isCover ? presentCoverTitle : presentDarkContent ? '#F1F5F9' : design.textColor,
                fontFamily: design.fontFamily,
              }}
            >
              {presentThemeBg && (
                <img
                  src={presentThemeBg}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
                />
              )}
              {!isCover && (!presentThemeBg || isAnswer) && (
                <div
                  className="h-2.5 w-full shrink-0 relative z-10"
                  style={{ backgroundColor: isAnswer ? '#0F766E' : design.primaryColor }}
                />
              )}
              <div className="flex-1 p-8 sm:p-12 flex flex-col justify-between overflow-y-auto relative z-10">
                {isCover ? (
                  <div className="flex-1 flex flex-col justify-between gap-4 px-2">
                    {/* Official Institutional Header in Fullscreen Rehearsal */}
                    <div
                      className={`flex items-center gap-3.5 pb-3 border-b ${
                        presentCenteredCover ? 'justify-center text-center' : ''
                      } ${presentLightCover ? 'border-slate-300/60' : 'border-white/25'}`}
                    >
                      <img
                        src={OFFICIAL_PPTX_LOGO_URL}
                        alt={OFFICIAL_PPTX_ORG_1}
                        referrerPolicy="no-referrer"
                        className={`w-14 h-14 object-contain shrink-0 ${
                          presentLightCover ? '' : 'bg-white rounded-lg p-1'
                        }`}
                      />
                      <div className="min-w-0 leading-snug">
                        <p
                          className="text-base sm:text-lg font-extrabold"
                          style={{ color: presentLightCover ? design.primaryColor : '#FFFFFF' }}
                        >
                          {OFFICIAL_PPTX_ORG_1}
                        </p>
                        <p
                          className="text-xs sm:text-sm font-bold"
                          style={{ color: presentLightCover ? design.textColor : design.accentColor }}
                        >
                          {OFFICIAL_PPTX_ORG_2}
                        </p>
                      </div>
                    </div>

                    {presentCenteredCover ? (
                      <div className="my-auto flex flex-col items-center text-center space-y-4 px-8">
                        <p className="text-sm font-bold" style={{ color: design.accentColor }}>
                          {[project.subject, project.grade, project.semester].filter(Boolean).join(' · ')}
                        </p>
                        <h2
                          className="text-3xl sm:text-5xl font-extrabold leading-tight max-w-3xl"
                          style={{ color: presentCoverTitle }}
                        >
                          {currentSlide.title}
                        </h2>
                        <div className="flex items-center gap-3">
                          <span className="h-0.5 w-16 rounded-full" style={{ backgroundColor: design.accentColor }} />
                          <span className="w-2.5 h-2.5 rotate-45" style={{ backgroundColor: design.accentColor }} />
                          <span className="h-0.5 w-16 rounded-full" style={{ backgroundColor: design.accentColor }} />
                        </div>
                        {currentSlide.subtitle && (
                          <p className="text-lg max-w-2xl" style={{ color: presentCoverSub }}>
                            {currentSlide.subtitle}
                          </p>
                        )}
                      </div>
                    ) : presentFloatingCover ? (
                      <div className="my-auto rounded-2xl border border-slate-200 bg-white/92 backdrop-blur-xs p-8 shadow-md grid grid-cols-12 gap-8 items-center">
                        <div className="col-span-7 space-y-3">
                          <span className="inline-block h-1.5 w-14 rounded-full" style={{ backgroundColor: design.accentColor }} />
                          <p className="text-sm font-bold" style={{ color: design.accentColor }}>
                            {[project.subject, project.grade, project.semester].filter(Boolean).join(' · ')}
                          </p>
                          <h2 className="text-3xl sm:text-4xl font-extrabold leading-tight" style={{ color: design.primaryColor }}>
                            {currentSlide.title}
                          </h2>
                          {currentSlide.subtitle && (
                            <p className="text-base text-slate-600">{currentSlide.subtitle}</p>
                          )}
                        </div>
                        <div className="col-span-5 h-56 rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-center overflow-hidden">
                          <SlideIllustrationPreview slide={currentSlide} subject={project.subject} design={design} />
                        </div>
                      </div>
                    ) : (
                      <div className="my-auto grid grid-cols-12 gap-8 items-center">
                        <div className="col-span-7 space-y-4">
                          <p className="text-sm font-bold" style={{ color: design.accentColor }}>
                            {[
                              project.subject,
                              project.grade,
                              project.semester,
                              currentSlide.pageRef ? (isRtl ? `الكتاب: ${currentSlide.pageRef}` : currentSlide.pageRef) : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          <h2
                            className="text-3xl sm:text-4xl font-extrabold leading-tight"
                            style={{ color: presentCoverTitle }}
                          >
                            {currentSlide.title}
                          </h2>
                          {currentSlide.subtitle && (
                            <p className="text-lg" style={{ color: presentCoverSub }}>
                              {currentSlide.subtitle}
                            </p>
                          )}
                        </div>
                        <div
                          className={`col-span-5 h-60 sm:h-64 rounded-xl border p-3 flex items-center justify-center overflow-hidden ${
                            presentLightCover
                              ? 'border-slate-200 bg-white/90 shadow-sm'
                              : 'border-[#C6A253]/60 bg-black/20'
                          }`}
                        >
                          <SlideIllustrationPreview
                            slide={currentSlide}
                            subject={project.subject}
                            design={design}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div
                      className={`pb-3 flex items-start justify-between gap-4 ${
                        presentDarkContent ? 'border-b border-white/15' : 'border-b border-slate-200'
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <SlideIconBadgePreview
                          iconId={currentSlide.iconId}
                          customIconSvg={currentSlide.customIconSvg}
                          design={design}
                          isAnswer={isAnswer}
                          sizeClass="w-11 h-11"
                          alt={currentSlide.title}
                        />
                        <div className="min-w-0">
                          <h3
                            className="text-2xl sm:text-3xl font-extrabold"
                            style={{ color: isAnswer ? '#0F766E' : design.primaryColor }}
                          >
                            {currentSlide.title}
                          </h3>
                          {currentSlide.subtitle && (
                            <p
                              className="text-sm font-semibold mt-1"
                              style={{ color: isAnswer ? '#0D9488' : design.accentColor }}
                            >
                              {currentSlide.subtitle}
                            </p>
                          )}
                        </div>
                      </div>
                      {currentBadge && (
                        <span
                          className={`shrink-0 text-xs font-bold px-3 py-1 rounded-lg ${
                            currentBadge.tone === 'emerald'
                              ? 'bg-emerald-700 text-white'
                              : currentBadge.tone === 'gold'
                              ? 'bg-[#C6A253] text-[#0B1F3A]'
                              : presentDarkContent
                              ? 'bg-white/10 text-white'
                              : 'bg-[#0B1F3A] text-white'
                          }`}
                        >
                          {currentBadge.text}
                        </span>
                      )}
                    </div>

                    {currentSlide.sacredCitation?.trim() && (
                      <div
                        className="px-6 py-4 rounded-xl text-center text-base sm:text-lg font-bold border-2"
                        style={{
                          backgroundColor: presentDarkContent ? 'rgba(245,196,81,0.12)' : '#FDF9EF',
                          borderColor: design.accentColor,
                          color: presentDarkContent ? '#FDE68A' : design.primaryColor,
                        }}
                      >
                        {currentSlide.sacredCitation}
                      </div>
                    )}

                    {currentSlide.layout === 'diagram_flow' &&
                    !normalizeSlideChartData(currentSlide.chartData) &&
                    (currentSlide.bullets || []).length >= 2 ? (
                      <div className="flex items-stretch gap-3 py-4">
                        {(currentSlide.bullets || []).slice(0, 4).map((stepText, idx, arr) => {
                          const stepAccent = isKidsLesson
                            ? ['#4338CA', '#EA580C', '#0D9488', '#D97706'][idx % 4]
                            : idx % 2 === 0
                            ? design.primaryColor
                            : design.accentColor;
                          return (
                            <React.Fragment key={idx}>
                              <div
                                className={`flex-1 rounded-2xl border-2 p-5 flex flex-col items-center text-center gap-3 ${
                                  presentDarkContent ? 'bg-white/8 text-slate-100' : 'bg-white/95 text-slate-800 shadow-xs'
                                }`}
                                style={{ borderColor: stepAccent }}
                              >
                                <span
                                  className="w-9 h-9 rounded-full text-sm font-mono-num font-extrabold flex items-center justify-center text-white shrink-0"
                                  style={{ backgroundColor: stepAccent }}
                                >
                                  {idx + 1}
                                </span>
                                <span className="text-sm sm:text-base font-bold leading-relaxed">{stepText}</span>
                              </div>
                              {idx < arr.length - 1 && (
                                <div
                                  className="flex items-center justify-center font-extrabold text-2xl shrink-0"
                                  style={{ color: design.accentColor }}
                                >
                                  {isRtl ? '←' : '→'}
                                </div>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="grid grid-cols-12 gap-6 items-center">
                        <div className="col-span-7 space-y-4">
                          {isAnswer ? (
                            <ul className="space-y-3 list-disc list-inside text-base sm:text-lg bg-emerald-50 border border-emerald-200 rounded-xl p-5 text-emerald-950">
                              {(currentSlide.bullets || []).slice(0, 5).map((b, idx) => (
                                <li key={idx} className="leading-relaxed">
                                  {b}
                                </li>
                              ))}
                            </ul>
                          ) : templateProfile.bulletVariant === 'framed_cards' ? (
                            <div className="space-y-2.5">
                              {(currentSlide.bullets || []).slice(0, 5).map((b, idx) => (
                                <div
                                  key={idx}
                                  className={`px-4 py-3 rounded-xl border text-base leading-relaxed flex items-start gap-3 ${
                                    presentDarkContent
                                      ? 'bg-white/8 border-white/15 text-slate-100'
                                      : 'bg-white/90 border-slate-200 shadow-2xs'
                                  }`}
                                >
                                  <span
                                    className="w-2 h-2 rounded-full mt-2 shrink-0"
                                    style={{ backgroundColor: design.accentColor }}
                                  />
                                  <span>{b}</span>
                                </div>
                              ))}
                            </div>
                          ) : templateProfile.bulletVariant === 'numbered_steps' ? (
                            <div className="space-y-3">
                              {(currentSlide.bullets || []).slice(0, 5).map((b, idx) => (
                                <div key={idx} className="flex items-start gap-3 text-base sm:text-lg leading-relaxed">
                                  <span
                                    className="w-7 h-7 rounded-lg text-xs font-mono-num font-extrabold flex items-center justify-center shrink-0 text-white mt-0.5"
                                    style={{ backgroundColor: idx === 0 ? design.accentColor : design.primaryColor }}
                                  >
                                    {idx + 1}
                                  </span>
                                  <span>{b}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <ul className="space-y-3 list-disc list-inside text-base sm:text-lg">
                              {(currentSlide.bullets || []).slice(0, 5).map((b, idx) => (
                                <li key={idx} className="leading-relaxed">
                                  {b}
                                </li>
                              ))}
                            </ul>
                          )}

                          {(currentSlide.quickCheckOptions || []).filter(Boolean).length >= 2 && (
                            <div className="grid grid-cols-2 gap-3 pt-1">
                              {(currentSlide.quickCheckOptions || [])
                                .filter(Boolean)
                                .slice(0, 4)
                                .map((opt, idx) => (
                                  <div
                                    key={idx}
                                    className={`px-3.5 py-2.5 rounded-xl border text-sm font-bold flex items-center gap-2.5 ${
                                      presentDarkContent
                                        ? 'bg-white/8 border-white/20 text-slate-100'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                    }`}
                                  >
                                    <span
                                      className="w-6 h-6 rounded-full text-xs font-bold text-white flex items-center justify-center shrink-0"
                                      style={{ backgroundColor: design.primaryColor }}
                                    >
                                      {(isRtl ? ['أ', 'ب', 'ج', 'د'] : ['A', 'B', 'C', 'D'])[idx]}
                                    </span>
                                    <span>{opt}</span>
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                        <div className="col-span-5 h-56 sm:h-64 flex items-center justify-center">
                          {normalizeSlideChartData(currentSlide.chartData) ? (
                            <SlideChartPreview
                              chart={currentSlide.chartData!}
                              design={design}
                              isRtl={isRtl}
                            />
                          ) : (
                            <div
                              className={`w-full h-full rounded-xl border p-2.5 flex items-center justify-center overflow-hidden ${
                                isAnswer
                                  ? 'bg-white border-emerald-200'
                                  : presentDarkContent
                                  ? 'bg-white/8 border-white/15'
                                  : 'bg-white border-slate-200'
                              }`}
                            >
                              <SlideIllustrationPreview
                                slide={currentSlide}
                                subject={project.subject}
                                design={design}
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {currentSlide.homeworkTask?.trim() && (
                      <div
                        className="px-5 py-3.5 rounded-xl text-sm sm:text-base font-bold text-white border"
                        style={{
                          backgroundColor: '#1E3A5F',
                          borderColor: design.accentColor,
                        }}
                      >
                        <span style={{ color: design.accentColor }}>
                          {isRtl ? 'تكليف بسيط لتثبيت المعلومة: ' : 'Simple Homework Task: '}
                        </span>
                        {currentSlide.homeworkTask}
                      </div>
                    )}

                    {currentSlide.formativeQuestion?.trim() && !currentSlide.homeworkTask?.trim() && (
                      <div
                        className="px-5 py-3.5 rounded-xl text-sm sm:text-base font-bold text-white border"
                        style={{
                          backgroundColor: presentDarkContent ? 'rgba(56,189,248,0.18)' : design.primaryColor,
                          borderColor: design.accentColor,
                        }}
                      >
                        <span style={{ color: design.accentColor }}>
                          {isRtl ? 'تقويم بنائي سريع: ' : 'Quick Formative Check: '}
                        </span>
                        {currentSlide.formativeQuestion}
                      </div>
                    )}

                    {currentSlide.callout && !currentSlide.formativeQuestion && !currentSlide.homeworkTask && (
                      <div
                        className="px-5 py-3.5 rounded-xl text-sm sm:text-base font-bold text-white"
                        style={{
                          backgroundColor: isAnswer
                            ? '#0F766E'
                            : presentDarkContent
                            ? 'rgba(245,196,81,0.2)'
                            : design.primaryColor,
                        }}
                      >
                        {currentSlide.callout}
                      </div>
                    )}
                  </div>
                )}
                <div
                  className={`pt-4 mt-4 border-t text-xs flex items-center justify-between gap-3 ${
                    (isCover && !presentLightCover) || presentDarkContent
                      ? 'border-white/20 text-white/80'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {!isCover && (
                      <img
                        src={OFFICIAL_PPTX_LOGO_URL}
                        alt={OFFICIAL_PPTX_ORG_1}
                        referrerPolicy="no-referrer"
                        className={`w-5 h-5 object-contain shrink-0 ${presentDarkContent ? 'bg-white rounded-xs p-0.5' : ''}`}
                      />
                    )}
                    <span className="truncate font-semibold">
                      {OFFICIAL_PPTX_ORG_FULL} · {project.subject} · {project.title}
                      {currentSlide.pageRef ? ` · ${currentSlide.pageRef}` : ''}
                    </span>
                  </div>
                  <span className="font-mono-num font-bold shrink-0">
                    {selectedSlideIdx + 1} / {slides.length}
                  </span>
                </div>
              </div>
            </div>
              );
            })()}
          </div>

          {/* Optional Collapsible Speaker Notes Drawer in Rehearsal Mode */}
          {showRehearsalNotes && (
            <div className="mt-3 px-4 py-3 rounded-xl bg-white/10 border border-white/15 text-xs text-slate-100 max-h-28 overflow-y-auto shrink-0 space-y-1">
              <p className="font-bold text-[#D8BA75]">
                {isRtl ? 'ملاحظات المعلّم لإدارة النقاش الصفي:' : 'Teacher Speaker Notes:'}
              </p>
              <p className="leading-relaxed">
                {currentSlide.speakerNotes?.trim() ||
                  (isRtl ? 'لا توجد ملاحظات مضافة لهذه الشريحة.' : 'No speaker notes for this slide.')}
              </p>
            </div>
          )}

          {/* Bottom Interactive Slide Stepper Strip (Color-coded by Double-Slide Role) */}
          <div className="mt-3 flex items-center justify-between gap-3 shrink-0">
            <div className="flex-1 flex items-center gap-1.5 overflow-x-auto py-1">
              {slides.map((s, idx) => {
                const role = getSlideRoleLabel(s, isRtl);
                const active = idx === selectedSlideIdx;
                const dotClass =
                  role.tone === 'emerald'
                    ? active
                      ? 'bg-emerald-400 ring-2 ring-white'
                      : 'bg-emerald-600/70 hover:bg-emerald-500'
                    : role.tone === 'gold'
                    ? active
                      ? 'bg-[#D8BA75] ring-2 ring-white'
                      : 'bg-[#C6A253]/70 hover:bg-[#D8BA75]'
                    : active
                    ? 'bg-white ring-2 ring-[#D8BA75]'
                    : 'bg-white/30 hover:bg-white/50';
                return (
                  <button
                    key={s.id || idx}
                    type="button"
                    onClick={() => setSelectedSlideIdx(idx)}
                    title={`${idx + 1}. ${s.title} (${role.text})`}
                    className={`h-2.5 rounded-full transition-all ${active ? 'w-8' : 'w-4'} ${dotClass}`}
                  />
                );
              })}
            </div>
            <p className="hidden sm:block text-[11px] text-slate-400 shrink-0">
              {isRtl ? 'الأسهم / مسافة للتنقل · N للملاحظات · Esc للخروج' : 'Arrows / Space · N notes · Esc exit'}
            </p>
          </div>
        </div>
        );
      })()}

      {/* External & Platform Icons & Photos Library Modal */}
      {currentSlide && (
        <SlideAssetLibraryModal
          open={assetLibraryOpen}
          initialTab={assetLibraryTab}
          slide={currentSlide}
          lessonTitle={project.title}
          subject={project.subject}
          design={design}
          isRtl={isRtl}
          onClose={() => setAssetLibraryOpen(false)}
          onSelectIllustration={handleSelectLibraryIllustration}
          onSelectIcon={handleSelectLibraryIcon}
          onSelectExternalPhoto={handleSelectExternalPhoto}
          onSelectExternalIcon={handleSelectExternalIcon}
          onAutoAssignDeckIcons={handleAutoAssignDeckIcons}
          onAutoEnrichDeckExternal={handleAutoEnrichDeckExternal}
          enrichingDeckExternal={enrichingExternalMedia}
        />
      )}

      {/* Pre-Export Presentation Quality Inspector Modal */}
      <PresentationQualityModal
        open={qualityModalOpen}
        slides={slides}
        designConfig={design}
        isRtl={isRtl}
        exportingPptx={exportingPptx}
        enrichingExternalMedia={enrichingExternalMedia}
        onClose={() => setQualityModalOpen(false)}
        onJumpToSlide={(idx) => {
          setSelectedSlideIdx(idx);
          setRightPanel('edit');
        }}
        onAutoEnrichMedia={handleAutoEnrichDeckExternal}
        onProceedExport={async (paletteOverride, saveToDeck) => {
          setQualityModalOpen(false);
          await handleDownloadPptx(paletteOverride, saveToDeck);
        }}
      />

      {/* Pre-Export Color Palette Archetype Selector Modal */}
      <PptxExportPaletteModal
        open={pptxPaletteModalOpen}
        project={project}
        isRtl={isRtl}
        exporting={exportingPptx}
        onClose={() => setPptxPaletteModalOpen(false)}
        onConfirmExport={async (palette, saveToDeck) => {
          await handleDownloadPptx(palette, saveToDeck);
        }}
      />

      {/* Full 14-Model Presentation Template Gallery Modal */}
      {templateGalleryOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
          onClick={() => setTemplateGalleryOpen(false)}
        >
          <div
            className="w-full max-w-6xl max-h-[88vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
              <div>
                <h3 className="text-base font-bold text-[#0B1F3A] dark:text-white flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#A58032]" />
                  <span>
                    {isRtl
                      ? `معرض نماذج العروض التقديمية التفاعلية (${DESIGN_TEMPLATES.length} نموذجًا)`
                      : `Interactive 16:9 Presentation Models (${DESIGN_TEMPLATES.length} Templates)`}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isRtl
                    ? 'اختر أي نموذج لتغييره فورًا على الشرائح والعرض التجريبي وملف PowerPoint (PPTX).'
                    : 'Choose any template to instantly apply it across your slides, fullscreen rehearsal, and PPTX file.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTemplateGalleryOpen(false)}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label={isRtl ? 'إغلاق المعرض' : 'Close gallery'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              <PresentationTemplatePicker
                selectedTemplateId={design.templateId}
                isRtl={isRtl}
                mode="gallery"
                actionLabel={isRtl ? 'تطبيق هذا النموذج الآن' : 'Apply This Model'}
                onSelectTemplate={(tpl) => {
                  updateDesign(
                    tpl.config,
                    isRtl ? `تغيير نموذج العرض إلى: ${tpl.nameAr}` : `Changed template to: ${tpl.nameEn}`
                  );
                  setStatusMsg(
                    isRtl
                      ? `تم تطبيق نموذج «${tpl.nameAr}» (${tpl.styleTagAr}) على كامل العرض التقديمي وملف PowerPoint.`
                      : `Applied "${tpl.nameEn}" (${tpl.styleTagEn}) to the deck and PowerPoint export.`
                  );
                  setTemplateGalleryOpen(false);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Authenticated Quranic Verses & Hadith Library Drawer */}
      <IslamicReferenceDrawer
        open={refDrawerOpen}
        isRtl={isRtl}
        targetLabel={
          isRtl
            ? `الشريحة ${selectedSlideIdx + 1} · إطار النص الشرعي`
            : `Slide ${selectedSlideIdx + 1} · Sacred Citation`
        }
        onClose={() => setRefDrawerOpen(false)}
        onInsert={(formattedText) => {
          updateCurrentSlide({ sacredCitation: formattedText });
          setStatusMsg(
            isRtl
              ? `تم إدراج النص الشرعي بالتشكيل الكامل في الإطار الذهبي للشريحة ${selectedSlideIdx + 1}.`
              : `Inserted authenticated citation into slide ${selectedSlideIdx + 1}.`
          );
        }}
      />
    </div>
  );
};
