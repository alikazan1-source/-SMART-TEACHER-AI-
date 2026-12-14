import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  Globe,
  Grid,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  Shapes,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type { DesignConfig, PresentationSlide } from '../types/lesson';
import {
  SLIDE_ICON_LIBRARY,
  SLIDE_ILLUSTRATION_LIBRARY,
  VISUAL_CATEGORY_LABELS,
  renderLibraryIconSvg,
  renderLibraryIllustrationSvg,
  type VisualAssetCategory,
} from '../data/slideVisualLibrary';
import {
  apiSearchExternalIcons,
  apiSearchExternalImages,
  apiSuggestSlidePhotos,
  type ExternalIconAsset,
  type ExternalPhotoAsset,
  type SuggestedSlidePhotoGroup,
} from '../services/apiClient';
import { sanitizeIllustrationSvg } from '../services/slideVisualGenerator';

export type SlideAssetLibraryTab = 'web_photos' | 'external_icons' | 'illustrations' | 'icons';

interface SlideAssetLibraryModalProps {
  open: boolean;
  initialTab?: SlideAssetLibraryTab;
  slide: PresentationSlide;
  lessonTitle: string;
  subject: string;
  design: DesignConfig;
  isRtl: boolean;
  onClose: () => void;
  onSelectIllustration: (assetId: string, renderedSvg: string, caption: string) => void;
  onSelectIcon: (iconId: string | undefined) => void;
  onSelectExternalPhoto: (photo: { url: string; attribution: string; title: string }) => void;
  onSelectExternalIcon: (icon: { id: string; name: string; svg: string }) => void;
  onAutoAssignDeckIcons: () => void;
  onAutoEnrichDeckExternal?: () => Promise<void>;
  enrichingDeckExternal?: boolean;
}

const CATEGORIES: Array<'all' | VisualAssetCategory> = [
  'all',
  'islamic_values',
  'active_inquiry',
  'science_nature',
  'structure_thinking',
];

export const SlideAssetLibraryModal: React.FC<SlideAssetLibraryModalProps> = ({
  open,
  initialTab = 'web_photos',
  slide,
  lessonTitle,
  subject,
  design,
  isRtl,
  onClose,
  onSelectIllustration,
  onSelectIcon,
  onSelectExternalPhoto,
  onSelectExternalIcon,
  onAutoAssignDeckIcons,
  onAutoEnrichDeckExternal,
  enrichingDeckExternal = false,
}) => {
  const [activeTab, setActiveTab] = useState<SlideAssetLibraryTab>(initialTab);
  const [category, setCategory] = useState<'all' | VisualAssetCategory>('all');
  const [localQuery, setLocalQuery] = useState('');

  // External search & AI realistic photo suggestion state
  const [externalQuery, setExternalQuery] = useState('');
  const [externalPhotos, setExternalPhotos] = useState<ExternalPhotoAsset[]>([]);
  const [suggestedGroups, setSuggestedGroups] = useState<SuggestedSlidePhotoGroup[]>([]);
  const [usedAiSuggestions, setUsedAiSuggestions] = useState(false);
  const [photoViewMode, setPhotoViewMode] = useState<'ai_suggestions' | 'manual_search'>('ai_suggestions');
  const [seenQueries, setSeenQueries] = useState<string[]>([]);
  const [externalIcons, setExternalIcons] = useState<ExternalIconAsset[]>([]);
  const [externalQueryUsed, setExternalQueryUsed] = useState('');
  const [loadingExternal, setLoadingExternal] = useState(false);
  const [externalError, setExternalError] = useState('');

  const isAnswer =
    slide.layout === 'answer_feedback' ||
    slide.slideRole === 'answer_feedback' ||
    slide.slideRole === 'closing_answer';

  const activeThemeColor = isAnswer ? '#0F766E' : design.primaryColor || '#0B1F3A';

  const runAiPhotoSuggestions = useCallback(
    async (excludeList: string[] = []) => {
      setPhotoViewMode('ai_suggestions');
      setLoadingExternal(true);
      setExternalError('');
      try {
        const res = await apiSuggestSlidePhotos({
          slideTitle: slide.title || lessonTitle || subject || 'الدرس',
          slideSubtitle: slide.subtitle || '',
          bullets: (slide.bullets || []).slice(0, 6),
          sacredCitation: slide.sacredCitation || slide.quoteCard?.text || '',
          lessonTitle,
          subject,
          excludeQueries: excludeList,
          language: isRtl ? 'ar' : 'en',
        });
        setSuggestedGroups(res.groups || []);
        setUsedAiSuggestions(Boolean(res.usedAi));
        const nextSeen = Array.from(
          new Set([...excludeList, ...(res.groups || []).map((g) => g.englishQuery)])
        ).slice(-12);
        setSeenQueries(nextSeen);
      } catch (err) {
        setExternalError(
          err instanceof Error
            ? err.message
            : isRtl
            ? 'تعذر اقتراح صور واقعية للشريحة حاليًا. يرجى المحاولة مرة أخرى.'
            : 'Could not suggest realistic photos right now. Please retry.'
        );
      } finally {
        setLoadingExternal(false);
      }
    },
    [slide.title, slide.subtitle, slide.bullets, slide.sacredCitation, slide.quoteCard, lessonTitle, subject, isRtl]
  );

  const runExternalSearch = useCallback(
    async (tab: 'web_photos' | 'external_icons', q: string) => {
      const cleanQ = (q || slide.title || lessonTitle || subject || '').trim();
      if (!cleanQ) return;
      if (tab === 'web_photos') {
        setPhotoViewMode('manual_search');
      }
      setLoadingExternal(true);
      setExternalError('');
      try {
        if (tab === 'web_photos') {
          const res = await apiSearchExternalImages({
            query: cleanQ,
            subject,
            fallbackTopic: lessonTitle,
            limit: 12,
          });
          setExternalPhotos(res.photos || []);
          setExternalQueryUsed(res.queryUsed || cleanQ);
        } else {
          const res = await apiSearchExternalIcons({
            query: cleanQ,
            subject,
            limit: 20,
          });
          setExternalIcons(res.icons || []);
          setExternalQueryUsed(res.queryUsed || cleanQ);
        }
      } catch (err) {
        setExternalError(
          err instanceof Error
            ? err.message
            : isRtl
            ? 'تعذر جلب النتائج الخارجية حاليًا. يرجى المحاولة مرة أخرى.'
            : 'Could not fetch external results right now. Please retry.'
        );
      } finally {
        setLoadingExternal(false);
      }
    },
    [slide.title, lessonTitle, subject, isRtl]
  );

  // Sync tab & auto-suggest realistic photos tailored to slide title + paragraphs when opening
  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    const defaultQ = (slide.title || lessonTitle || '').trim();
    setExternalQuery(defaultQ);
    setExternalError('');
    setSeenQueries([]);
    if (initialTab === 'web_photos') {
      void runAiPhotoSuggestions([]);
    } else if (initialTab === 'external_icons') {
      void runExternalSearch('external_icons', defaultQ);
    }
  }, [open, initialTab, slide.id, slide.title, lessonTitle, runAiPhotoSuggestions, runExternalSearch]);

  const handleTabSwitch = (nextTab: SlideAssetLibraryTab) => {
    setActiveTab(nextTab);
    setExternalError('');
    if (nextTab === 'web_photos') {
      if (suggestedGroups.length === 0) {
        void runAiPhotoSuggestions([]);
      }
    } else if (nextTab === 'external_icons') {
      const q = (externalQuery || slide.title || lessonTitle || '').trim();
      setExternalQuery(q);
      void runExternalSearch('external_icons', q);
    }
  };

  const normalizedLocalQuery = localQuery.trim().toLowerCase();

  const filteredIllustrations = useMemo(() => {
    return SLIDE_ILLUSTRATION_LIBRARY.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!normalizedLocalQuery) return true;
      const haystack = `${item.nameAr} ${item.nameEn} ${item.descriptionAr} ${item.keywords.join(' ')}`.toLowerCase();
      return haystack.includes(normalizedLocalQuery);
    });
  }, [category, normalizedLocalQuery]);

  const filteredIcons = useMemo(() => {
    return SLIDE_ICON_LIBRARY.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!normalizedLocalQuery) return true;
      const haystack = `${item.nameAr} ${item.nameEn} ${item.keywords.join(' ')}`.toLowerCase();
      return haystack.includes(normalizedLocalQuery);
    });
  }, [category, normalizedLocalQuery]);

  const quickTopicSuggestions = useMemo(() => {
    const raw = [slide.title, lessonTitle, subject].filter((v): v is string => Boolean(v && v.trim()));
    return Array.from(new Set(raw.map((v) => v.trim()))).slice(0, 3);
  }, [slide.title, lessonTitle, subject]);

  if (!open) return null;

  const isExternalTab = activeTab === 'web_photos' || activeTab === 'external_icons';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-[#0B1F3A]/60 dark:bg-slate-950/80 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'مكتبة الصور والأيقونات الخارجية والمنصة' : 'External & Platform Visuals Library'}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
              {isRtl
                ? 'مكتبة الصور الواقعية والأيقونات الخارجية (بحسب عنوان وموضوع الدرس)'
                : 'External Topic-Matched Icons & Real Photography Library'}
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              <span>
                {isRtl
                  ? 'اختر صورًا مناسبة لعنوان الشريحة أو أيقونات احترافية من أكثر من 200,000 أيقونة مفتوحة المصدر — وتُضمّن تلقائيًا في PowerPoint'
                  : 'Pick real photos matched to your slide title or 200,000+ open-source external icons — embedded directly in PowerPoint'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs + Search Controls */}
        <div className="px-6 py-3.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* 4 Primary Tabs */}
            <div className="flex flex-wrap items-center p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg gap-1">
              <button
                type="button"
                onClick={() => handleTabSwitch('web_photos')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                  activeTab === 'web_photos'
                    ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                <Camera className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{isRtl ? 'صور واقعية للفقرات (AI)' : 'AI Realistic Photos'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleTabSwitch('external_icons')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                  activeTab === 'external_icons'
                    ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                <span>{isRtl ? 'أيقونات خارجية (+200 ألف)' : 'External Icons (200k+)'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleTabSwitch('illustrations')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                  activeTab === 'illustrations'
                    ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
                <span>
                  {isRtl
                    ? `رسومات المنصة (${SLIDE_ILLUSTRATION_LIBRARY.length})`
                    : `Built-in Art (${SLIDE_ILLUSTRATION_LIBRARY.length})`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleTabSwitch('icons')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                  activeTab === 'icons'
                    ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                <Shapes className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
                <span>
                  {isRtl
                    ? `أيقونات المنصة (${SLIDE_ICON_LIBRARY.length})`
                    : `Built-in Icons (${SLIDE_ICON_LIBRARY.length})`}
                </span>
              </button>
            </div>
          </div>

          {/* Search Bar Row */}
          {isExternalTab ? (
            <div className="space-y-2">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runExternalSearch(activeTab, externalQuery);
                }}
                className="flex items-center gap-2"
              >
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <input
                    type="text"
                    value={externalQuery}
                    onChange={(e) => setExternalQuery(e.target.value)}
                    placeholder={
                      activeTab === 'web_photos'
                        ? isRtl
                          ? 'ابحث بالعربية أو الإنجليزية عن صور مناسبة (مثال: الصدق، المسجد، البناء الضوئي، الكواكب...)'
                          : 'Search real photos by slide title or topic...'
                        : isRtl
                        ? 'ابحث بالعربية أو الإنجليزية عن أيقونات خارجية (مثال: ميزان، قلب، مصباح، كتاب، علوم...)'
                        : 'Search 200,000+ external icons by topic...'
                    }
                    className="w-full ps-8 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#0B1F3A] dark:focus:border-[#C6A253]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loadingExternal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] text-xs font-bold hover:bg-[#132C4E] dark:hover:bg-[#D8BA75] transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {loadingExternal ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>{isRtl ? 'بحث خارجي' : 'Search'}</span>
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeTab === 'web_photos' && (
                    <button
                      type="button"
                      disabled={loadingExternal}
                      onClick={() => void runAiPhotoSuggestions(seenQueries)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-[11px] font-bold bg-[#FDF9EF] dark:bg-amber-950/40 border border-[#C6A253] text-[#0B1F3A] dark:text-[#F5E0A3] hover:bg-[#F8F1DE] transition-colors disabled:opacity-60"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#A58032]" />
                      <span>
                        {isRtl
                          ? photoViewMode === 'ai_suggestions' && suggestedGroups.length > 0
                            ? 'اقتراح صور أخرى مختلفة لعنوان وفقرات الشريحة'
                            : 'اقتراح صور واقعية لعنوان وفقرات الشريحة (AI)'
                          : 'Suggest Fresh Realistic Photos for Slide Paragraphs'}
                      </span>
                    </button>
                  )}
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {isRtl ? 'بحث سريع:' : 'Quick topics:'}
                  </span>
                  {quickTopicSuggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => {
                        setExternalQuery(suggestion);
                        void runExternalSearch(activeTab, suggestion);
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#C6A253] transition-colors max-w-[200px] truncate"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
                {photoViewMode === 'manual_search' && externalQueryUsed && !loadingExternal && (
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    {isRtl ? `مصطلح البحث المطابق: ${externalQueryUsed}` : `Matched query: ${externalQueryUsed}`}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Category Filter Buttons */}
              <div className="flex flex-wrap items-center gap-1.5">
                {CATEGORIES.map((cat) => {
                  const active = category === cat;
                  const label =
                    cat === 'all'
                      ? isRtl
                        ? 'جميع التصنيفات'
                        : 'All Categories'
                      : isRtl
                      ? VISUAL_CATEGORY_LABELS[cat].ar
                      : VISUAL_CATEGORY_LABELS[cat].en;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A]'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-500'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="text"
                  value={localQuery}
                  onChange={(e) => setLocalQuery(e.target.value)}
                  placeholder={isRtl ? 'ابحث في مكتبة المنصة...' : 'Filter built-in assets...'}
                  className="w-full ps-8 pe-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#0B1F3A] dark:focus:border-[#C6A253]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Gallery Body */}
        <div className="flex-1 overflow-y-auto p-6 bg-white dark:bg-slate-900">
          {activeTab === 'web_photos' ? (
            loadingExternal ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
                <Loader2 className="w-7 h-7 animate-spin text-[#A58032] dark:text-[#E5C97B]" />
                <p className="text-xs font-semibold text-center">
                  {photoViewMode === 'ai_suggestions'
                    ? isRtl
                      ? 'جارٍ تحليل عنوان الشريحة وفقراتها لاقتراح صور فوتوغرافية واقعية ومناسبة للدرس...'
                      : 'Analyzing slide title & paragraphs to curate realistic photographs...'
                    : isRtl
                    ? 'جارٍ البحث عن صور فوتوغرافية واقعية ومُفلترة...'
                    : 'Searching screened realistic photographs...'}
                </p>
              </div>
            ) : externalError ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm text-red-600 dark:text-red-400 font-medium">{externalError}</p>
                <button
                  type="button"
                  onClick={() =>
                    photoViewMode === 'ai_suggestions'
                      ? void runAiPhotoSuggestions([])
                      : void runExternalSearch('web_photos', externalQuery)
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'إعادة المحاولة' : 'Retry'}</span>
                </button>
              </div>
            ) : photoViewMode === 'ai_suggestions' ? (
              suggestedGroups.length === 0 ? (
                <div className="py-14 text-center space-y-3 text-sm text-slate-500 dark:text-slate-400">
                  <p>
                    {isRtl
                      ? 'لم تتوفر اقتراحات صور واقعية لهذه الصياغة. جرّب الضغط على «اقتراح صور أخرى» أو البحث بكلمة وصفية.'
                      : 'No realistic photo groups found. Try suggesting alternatives or searching manually.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => void runAiPhotoSuggestions([])}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#D8BA75]" />
                    <span>{isRtl ? 'إعادة اقتراح صور واقعية' : 'Suggest Realistic Photos'}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/60">
                    <div className="text-xs text-emerald-950 dark:text-emerald-200">
                      <span className="font-bold">
                        {isRtl
                          ? usedAiSuggestions
                            ? 'اقتراحات ذكية مبنية على عنوان الشريحة وفقراتها:'
                            : 'اقتراحات صور واقعية مفلترة للشريحة:'
                          : 'Paragraph-matched realistic photo suggestions:'}
                      </span>{' '}
                      <span className="text-emerald-800 dark:text-emerald-300">
                        {slide.title}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void runAiPhotoSuggestions(seenQueries)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 text-[11px] font-bold hover:bg-emerald-100/70 transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'اقتراح صور أخرى مختلفة' : 'Suggest Different Angles'}</span>
                    </button>
                  </div>

                  {suggestedGroups.map((group, gIdx) => (
                    <div key={`${group.englishQuery}-${gIdx}`} className="space-y-2.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-1.5">
                        <div>
                          <h4 className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                            {gIdx + 1}. {group.conceptTitleAr}
                          </h4>
                          {group.reasonAr && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {group.reasonAr}
                            </p>
                          )}
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                          {group.englishQuery}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        {group.photos.map((photo) => {
                          const selected = slide.imageUrl === photo.url && !slide.imageDataUrl;
                          return (
                            <button
                              key={photo.id}
                              type="button"
                              onClick={() => {
                                onSelectExternalPhoto({
                                  url: photo.url,
                                  attribution: photo.attribution,
                                  title: group.conceptTitleAr || photo.title,
                                });
                                onClose();
                              }}
                              className={`group text-start rounded-xl border p-2 transition-all flex flex-col gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] dark:focus-visible:ring-[#C6A253] ${
                                selected
                                  ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#F8FAFD] dark:bg-slate-800 ring-1 ring-[#0B1F3A] dark:ring-[#C6A253]'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-[#C6A253]'
                              }`}
                            >
                              <div className="relative aspect-[16/10] w-full rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-700/80">
                                <img
                                  src={photo.thumbnailUrl || photo.url}
                                  alt={group.conceptTitleAr || photo.title}
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                />
                                {selected && (
                                  <span className="absolute top-1.5 start-1.5 inline-flex items-center gap-0.5 rounded bg-emerald-700 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                    <Check className="w-2.5 h-2.5" />
                                    <span>{isRtl ? 'مُختارة' : 'Active'}</span>
                                  </span>
                                )}
                              </div>
                              <p className="text-[10px] text-slate-600 dark:text-slate-300 font-semibold truncate px-0.5">
                                {photo.title}
                              </p>
                              <p className="text-[9px] text-slate-400 dark:text-slate-500 truncate px-0.5">
                                {photo.attribution}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : externalPhotos.length === 0 ? (
              <div className="py-14 text-center text-sm text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'لم يتم العثور على صور واقعية مطابقة. جرّب الضغط على «اقتراح صور واقعية» أو كلمة وصفية أوضح (مثل: مسجد، مصحف، طبيعة، مكتبة، أسرة).'
                  : 'No realistic photos found. Try AI suggestions or a clearer concrete scene keyword.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {externalPhotos.map((photo) => {
                  const selected = slide.imageUrl === photo.url && !slide.imageDataUrl;
                  return (
                    <button
                      key={photo.id}
                      type="button"
                      onClick={() => {
                        onSelectExternalPhoto({
                          url: photo.url,
                          attribution: photo.attribution,
                          title: photo.title,
                        });
                        onClose();
                      }}
                      className={`group text-start rounded-xl border p-2.5 transition-all flex flex-col gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] dark:focus-visible:ring-[#C6A253] ${
                        selected
                          ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#F8FAFD] dark:bg-slate-800 ring-1 ring-[#0B1F3A] dark:ring-[#C6A253]'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-[#C6A253]'
                      }`}
                    >
                      <div className="relative aspect-[16/10] w-full rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-700/80">
                        <img
                          src={photo.thumbnailUrl || photo.url}
                          alt={photo.title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                        />
                        <span className="absolute top-2 end-2 rounded bg-slate-900/70 px-1.5 py-0.5 text-[9px] font-bold text-white uppercase">
                          {photo.source === 'wikimedia' ? 'Wikimedia' : 'Openverse'}
                        </span>
                      </div>
                      <div className="space-y-0.5 px-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                            {photo.title}
                          </span>
                          {selected && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                              <Check className="w-3.5 h-3.5" />
                              <span>{isRtl ? 'مُختارة' : 'Active'}</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {photo.attribution}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : activeTab === 'external_icons' ? (
            loadingExternal ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
                <Loader2 className="w-7 h-7 animate-spin text-sky-600 dark:text-sky-400" />
                <p className="text-xs font-semibold">
                  {isRtl
                    ? 'جارٍ جلب أيقونات متجهية خارجية (Iconify) مناسبة لموضوع الشريحة...'
                    : 'Fetching external vector icons from Iconify...'}
                </p>
              </div>
            ) : externalError ? (
              <div className="py-12 text-center space-y-3">
                <p className="text-sm text-red-600 dark:text-red-400 font-medium">{externalError}</p>
                <button
                  type="button"
                  onClick={() => void runExternalSearch('external_icons', externalQuery)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'إعادة المحاولة' : 'Retry'}</span>
                </button>
              </div>
            ) : externalIcons.length === 0 ? (
              <div className="py-14 text-center text-sm text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'لم يتم العثور على أيقونات مطابقة. جرّب كلمة أخرى مثل: book أو science أو مسجد أو ميزان.'
                  : 'No external icons found. Try another topic word.'}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
                {externalIcons.map((icon) => {
                  const selected = slide.externalIconId === icon.id;
                  const cleanSvg = sanitizeIllustrationSvg(icon.svg) || '';
                  const tinted = cleanSvg.replace(/currentColor/gi, activeThemeColor);
                  const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(tinted)}`;
                  return (
                    <button
                      key={icon.id}
                      type="button"
                      onClick={() => {
                        onSelectExternalIcon({
                          id: icon.id,
                          name: icon.name,
                          svg: cleanSvg,
                        });
                        onClose();
                      }}
                      className={`group rounded-xl border p-3 transition-all flex flex-col items-center text-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] dark:focus-visible:ring-[#C6A253] ${
                        selected
                          ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#F8FAFD] dark:bg-slate-800 ring-1 ring-[#0B1F3A] dark:ring-[#C6A253]'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-[#C6A253]'
                      }`}
                    >
                      <div
                        className="w-14 h-14 rounded-xl flex items-center justify-center p-2.5 border border-slate-100 dark:border-slate-700"
                        style={{ backgroundColor: `${design.accentColor || '#C6A253'}14` }}
                      >
                        <img
                          src={dataUri}
                          alt={icon.name}
                          className="w-full h-full object-contain transition-transform duration-150 group-hover:scale-110"
                        />
                      </div>
                      <div className="space-y-0.5 w-full">
                        <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate capitalize">
                          {icon.name}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {selected
                            ? isRtl
                              ? '✓ مُفعّلة على الشريحة'
                              : '✓ Active on slide'
                            : icon.collection}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : activeTab === 'illustrations' ? (
            filteredIllustrations.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                {isRtl ? 'لا توجد رسومات مطابقة لبحثك.' : 'No illustrations match your search.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredIllustrations.map((item) => {
                  const selected = slide.visualAssetId === item.id && !slide.imageDataUrl && !slide.imageUrl;
                  const svg = renderLibraryIllustrationSvg(item.id, design, isAnswer) || '';
                  const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectIllustration(item.id, svg, isRtl ? item.nameAr : item.nameEn);
                        onClose();
                      }}
                      className={`group text-start rounded-xl border p-3 transition-all flex flex-col gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] dark:focus-visible:ring-[#C6A253] ${
                        selected
                          ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#F8FAFD] dark:bg-slate-800 ring-1 ring-[#0B1F3A] dark:ring-[#C6A253]'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-[#C6A253]'
                      }`}
                    >
                      <div className="aspect-[10/7] w-full rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-700/80">
                        <img
                          src={dataUri}
                          alt={isRtl ? item.nameAr : item.nameEn}
                          className="w-full h-full object-contain transition-transform duration-200 group-hover:scale-[1.02]"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                            {isRtl ? item.nameAr : item.nameEn}
                          </span>
                          {selected && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                              <Check className="w-3.5 h-3.5" />
                              <span>{isRtl ? 'مُختار' : 'Active'}</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                          {isRtl ? item.descriptionAr : item.descriptionEn}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : filteredIcons.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              {isRtl ? 'لا توجد أيقونات مطابقة لبحثك.' : 'No icons match your search.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
              {filteredIcons.map((icon) => {
                const selected = slide.iconId === icon.id && !slide.customIconSvg;
                const svg = renderLibraryIconSvg(icon.id, design, isAnswer) || '';
                const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
                return (
                  <button
                    key={icon.id}
                    type="button"
                    onClick={() => {
                      onSelectIcon(icon.id);
                      onClose();
                    }}
                    className={`group rounded-xl border p-3 transition-all flex flex-col items-center text-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1F3A] dark:focus-visible:ring-[#C6A253] ${
                      selected
                        ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#F8FAFD] dark:bg-slate-800 ring-1 ring-[#0B1F3A] dark:ring-[#C6A253]'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-[#C6A253]'
                    }`}
                  >
                    <img
                      src={dataUri}
                      alt={isRtl ? icon.nameAr : icon.nameEn}
                      className="w-16 h-16 object-contain transition-transform duration-150 group-hover:scale-105"
                    />
                    <div className="space-y-0.5 w-full">
                      <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                        {isRtl ? icon.nameAr : icon.nameEn}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {selected
                          ? isRtl
                            ? '✓ مُفعّلة على الشريحة'
                            : '✓ Active on slide'
                          : isRtl
                          ? VISUAL_CATEGORY_LABELS[icon.category].ar
                          : VISUAL_CATEGORY_LABELS[icon.category].en}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            {onAutoEnrichDeckExternal && (
              <button
                type="button"
                disabled={enrichingDeckExternal}
                onClick={async () => {
                  await onAutoEnrichDeckExternal();
                  onClose();
                }}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {enrichingDeckExternal ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {isRtl
                    ? 'جلب صور وأيقونات خارجية لكل الشرائح تلقائيًا'
                    : 'Auto-Match External Photos & Icons for All Slides'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onAutoAssignDeckIcons();
                onClose();
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FDF9EF] dark:bg-amber-950/40 border border-[#C6A253] text-xs font-bold text-[#0B1F3A] dark:text-[#F5E0A3] hover:bg-[#F8F1DE] dark:hover:bg-amber-900/40 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
              <span>
                {isRtl
                  ? 'توزيع أيقونات المنصة على الشرائح'
                  : 'Auto-Assign Platform Icons'}
              </span>
            </button>

            {(activeTab === 'icons' || activeTab === 'external_icons') &&
              (slide.iconId || slide.customIconSvg) && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectIcon(undefined);
                    onClose();
                  }}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors whitespace-nowrap"
                >
                  {isRtl ? 'إزالة الأيقونة من الشريحة' : 'Remove Slide Icon'}
                </button>
              )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] text-xs font-bold hover:bg-[#132C4E] dark:hover:bg-[#D8BA75] transition-colors whitespace-nowrap"
          >
            <Grid className="w-3.5 h-3.5 text-[#D8BA75] dark:text-[#0B1F3A]" />
            <span>{isRtl ? 'إغلاق المكتبة' : 'Done'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
