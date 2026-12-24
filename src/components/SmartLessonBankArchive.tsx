import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  FileQuestion,
  Network,
  Presentation,
  Quote,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import type { LessonModuleId } from '../services/moduleReadiness';
import { CURRICULUM_STAGES, inferStageId } from '../data/curriculumTaxonomy';

interface SmartLessonBankArchiveProps {
  projects: LessonProject[];
  lang: AppLanguage;
  onOpenProject: (project: LessonProject, tab?: LessonModuleId | 'hub') => void;
  onStartNewLessonWithNotes?: (notesText: string) => void;
}

type IndexedMatchKind = 'quote' | 'concept' | 'idea' | 'slide' | 'question' | 'lesson';

interface IndexedArchiveItem {
  id: string;
  project: LessonProject;
  kind: IndexedMatchKind;
  title: string;
  snippet: string;
  normalizedText: string;
  pageRef?: string;
  targetTab: LessonModuleId | 'hub';
}

interface PinnedArchiveClip {
  id: string;
  kind: IndexedMatchKind;
  projectTitle: string;
  text: string;
  pageRef?: string;
}

const PINNED_CLIPS_STORAGE_KEY = 'smart_teacher_lesson_bank_clips_v1';

/**
 * Normalizes Arabic text for flexible quote/verse/concept search:
 * strips tashkeel/diacritics & tatweel, unifies alef/ya/ta-marbuta variants.
 */
function normalizeArabicSearchText(input: string): string {
  return (input || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // Strip diacritics & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\w\u0600-\u06FF\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function loadPinnedClips(): PinnedArchiveClip[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PINNED_CLIPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
  } catch {
    return [];
  }
}

function savePinnedClips(clips: PinnedArchiveClip[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (clips.length === 0) {
      window.localStorage.removeItem(PINNED_CLIPS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PINNED_CLIPS_STORAGE_KEY, JSON.stringify(clips.slice(0, 40)));
    }
  } catch {
    // ignore storage errors
  }
}

export const SmartLessonBankArchive: React.FC<SmartLessonBankArchiveProps> = ({
  projects,
  lang,
  onOpenProject,
  onStartNewLessonWithNotes,
}) => {
  const isRtl = lang === 'ar';
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | IndexedMatchKind>('all');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pinnedClips, setPinnedClips] = useState<PinnedArchiveClip[]>(() => loadPinnedClips());

  useEffect(() => {
    savePinnedClips(pinnedClips);
  }, [pinnedClips]);

  const subjectsList = useMemo(() => {
    const set = new Set<string>();
    projects.forEach((p) => {
      if (p.subject?.trim()) set.add(p.subject.trim());
    });
    return Array.from(set).sort();
  }, [projects]);

  // Build deep search index across all projects: verses/quotes, concepts, main ideas, slides, and questions
  const archiveIndex = useMemo<IndexedArchiveItem[]>(() => {
    const items: IndexedArchiveItem[] = [];

    for (const project of projects) {
      // 1. Quotes / Verses / Hadiths
      (project.analysis?.quotes || []).forEach((q, idx) => {
        if (!q.text?.trim()) return;
        items.push({
          id: `${project.id}_quote_${idx}`,
          project,
          kind: 'quote',
          title: isRtl ? 'شاهد / آية / حديث موثّق' : 'Verified Verse / Quote',
          snippet: q.text.trim(),
          normalizedText: normalizeArabicSearchText(
            `${q.text} ${project.title} ${project.subject} ${project.grade || ''}`
          ),
          pageRef: q.pageRef,
          targetTab: 'plan',
        });
      });

      // 2. Concepts & Terms
      (project.analysis?.concepts || []).forEach((c, idx) => {
        if (!c.term?.trim()) return;
        const snippet = c.definition ? `${c.term}: ${c.definition}` : c.term;
        items.push({
          id: `${project.id}_concept_${idx}`,
          project,
          kind: 'concept',
          title: c.term.trim(),
          snippet,
          normalizedText: normalizeArabicSearchText(
            `${c.term} ${c.definition || ''} ${project.title} ${project.subject}`
          ),
          pageRef: c.pageRef,
          targetTab: 'mindmap',
        });
      });

      // 3. Main Ideas & Objectives
      (project.analysis?.mainIdeas || []).forEach((idea, idx) => {
        if (!idea.title?.trim()) return;
        items.push({
          id: `${project.id}_idea_${idx}`,
          project,
          kind: 'idea',
          title: idea.title.trim(),
          snippet: idea.details || idea.title,
          normalizedText: normalizeArabicSearchText(
            `${idea.title} ${idea.details || ''} ${project.title} ${project.subject}`
          ),
          pageRef: idea.pageRef,
          targetTab: 'plan',
        });
      });

      // 4. Presentation Slides (including verses/examples embedded in slides)
      (project.presentation?.slides || []).forEach((slide, idx) => {
        const slideBody = [
          slide.title,
          slide.sacredCitation || '',
          ...(slide.bullets || []),
          slide.callout || '',
          slide.speakerNotes || '',
        ]
          .filter(Boolean)
          .join(' · ');
        if (!slideBody.trim()) return;
        items.push({
          id: `${project.id}_slide_${idx}`,
          project,
          kind: 'slide',
          title: isRtl ? `شريحة ${idx + 1}: ${slide.title}` : `Slide ${idx + 1}: ${slide.title}`,
          snippet:
            [slide.sacredCitation, ...(slide.bullets || [])].filter(Boolean).join(' • ') ||
            slide.speakerNotes ||
            slide.title,
          normalizedText: normalizeArabicSearchText(`${slideBody} ${project.title} ${project.subject}`),
          targetTab: 'presentation',
        });
      });

      // 5. Question Bank items
      (project.questionBank || []).forEach((q, idx) => {
        if (!q.question?.trim()) return;
        items.push({
          id: `${project.id}_q_${idx}`,
          project,
          kind: 'question',
          title: isRtl ? `سؤال تقويمي (${q.bloomLevel || 'بنك الأسئلة'})` : `Assessment Question`,
          snippet: `${q.question}${q.answer ? ` — ${isRtl ? 'الإجابة:' : 'Ans:'} ${q.answer}` : ''}`,
          normalizedText: normalizeArabicSearchText(
            `${q.question} ${q.answer || ''} ${q.explanation || ''} ${project.title}`
          ),
          targetTab: 'questions',
        });
      });

      // 6. Lesson Summary Entry
      items.push({
        id: `${project.id}_lesson`,
        project,
        kind: 'lesson',
        title: project.title,
        snippet:
          project.analysis?.summary ||
          `${project.subject}${project.grade ? ` · ${project.grade}` : ''}`,
        normalizedText: normalizeArabicSearchText(
          `${project.title} ${project.subject} ${project.stage || ''} ${project.grade || ''} ${project.analysis?.summary || ''}`
        ),
        targetTab: 'hub',
      });
    }

    return items;
  }, [projects, isRtl]);

  // Quick-jump popular concepts & quote keywords from the teacher's own archive
  const quickSearchChips = useMemo(() => {
    const counts = new Map<string, number>();
    archiveIndex.forEach((item) => {
      if (item.kind === 'concept' && item.title.length >= 3 && item.title.length <= 28) {
        counts.set(item.title, (counts.get(item.title) || 0) + 2);
      } else if (item.kind === 'quote') {
        const words = item.snippet.split(/\s+/).slice(0, 4).join(' ').replace(/[«»""()]/g, '').trim();
        if (words.length >= 6 && words.length <= 36) {
          counts.set(words, (counts.get(words) || 0) + 1);
        }
      }
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([term]) => term);
  }, [archiveIndex]);

  const stats = useMemo(() => {
    return {
      lessons: projects.length,
      quotes: archiveIndex.filter((i) => i.kind === 'quote').length,
      concepts: archiveIndex.filter((i) => i.kind === 'concept').length,
      questions: archiveIndex.filter((i) => i.kind === 'question').length,
    };
  }, [projects.length, archiveIndex]);

  const filteredItems = useMemo(() => {
    const normQuery = normalizeArabicSearchText(query);
    const tokens = normQuery ? normQuery.split(' ').filter(Boolean) : [];

    return archiveIndex
      .filter((item) => {
        if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
        if (subjectFilter !== 'all' && item.project.subject?.trim() !== subjectFilter) return false;
        if (stageFilter !== 'all') {
          const inferred = inferStageId(item.project.stage || '', item.project.grade || '');
          if (inferred !== stageFilter) return false;
        }
        if (tokens.length === 0) {
          // When no search query is entered, prioritize quotes & concepts & lessons cleanly
          return kindFilter !== 'all' || item.kind === 'quote' || item.kind === 'concept' || item.kind === 'lesson';
        }
        return tokens.every((tok) => item.normalizedText.includes(tok));
      })
      .slice(0, 80);
  }, [archiveIndex, query, kindFilter, stageFilter, subjectFilter]);

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleTogglePin = (item: IndexedArchiveItem) => {
    setPinnedClips((prev) => {
      if (prev.some((c) => c.id === item.id)) {
        return prev.filter((c) => c.id !== item.id);
      }
      return [
        {
          id: item.id,
          kind: item.kind,
          projectTitle: item.project.title,
          text: item.kind === 'quote' ? `«${item.snippet}»` : `${item.title}: ${item.snippet}`,
          pageRef: item.pageRef,
        },
        ...prev,
      ];
    });
  };

  const handleReusePinnedInNewLesson = () => {
    if (pinnedClips.length === 0) return;
    const compiled = pinnedClips
      .map(
        (c, idx) =>
          `${idx + 1}. [${c.projectTitle}${c.pageRef ? ` · ${c.pageRef}` : ''}]\n${c.text}`
      )
      .join('\n\n');
    if (onStartNewLessonWithNotes) {
      onStartNewLessonWithNotes(compiled);
    } else {
      void handleCopyText('pinned_all', compiled);
    }
  };

  const kindMeta: Record<
    IndexedMatchKind,
    { label: string; badgeClass: string; icon: React.ReactNode }
  > = {
    quote: {
      label: isRtl ? 'شاهد / آية' : 'Verse / Quote',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
      icon: <Quote className="w-3.5 h-3.5 text-amber-700" />,
    },
    concept: {
      label: isRtl ? 'مفهوم ومصطلح' : 'Concept',
      badgeClass: 'bg-teal-100 text-teal-900 border-teal-200',
      icon: <Tag className="w-3.5 h-3.5 text-teal-700" />,
    },
    idea: {
      label: isRtl ? 'فكرة رئيسة' : 'Main Idea',
      badgeClass: 'bg-blue-100 text-blue-900 border-blue-200',
      icon: <BookOpen className="w-3.5 h-3.5 text-blue-700" />,
    },
    slide: {
      label: isRtl ? 'شريحة عرض' : 'Slide',
      badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-200',
      icon: <Presentation className="w-3.5 h-3.5 text-indigo-700" />,
    },
    question: {
      label: isRtl ? 'سؤال تقويمي' : 'Question',
      badgeClass: 'bg-violet-100 text-violet-900 border-violet-200',
      icon: <FileQuestion className="w-3.5 h-3.5 text-violet-700" />,
    },
    lesson: {
      label: isRtl ? 'درس كامل' : 'Full Lesson',
      badgeClass: 'bg-slate-100 text-[#0B1F3A] border-slate-200',
      icon: <Archive className="w-3.5 h-3.5 text-[#0B1F3A]" />,
    },
  };

  return (
    <div className="space-y-6">
      {/* Header & Archive KPI Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0B1F3A] text-[#D8BA75] flex items-center justify-center shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl
                  ? 'أرشيف «بنك الحصص الذكي» والبحث بالشاهد أو الآية'
                  : 'Smart Lesson Bank Archive & Verse/Concept Search'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                {isRtl
                  ? 'ابحث فورًا عبر جميع دروسك السابقة بأي آية أو حديث أو مصطلح (دون التقيد بالتشكيل أو الهمزات) واستفد من الشواهد والشرائح والأسئلة في دروسك الجديدة.'
                  : 'Search across all past lessons by verse, hadith, concept, slide, or question (diacritic-insensitive Arabic search) and reuse items in new lessons.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="px-3 py-2 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <p className="text-sm font-extrabold font-mono-num text-[#0B1F3A] dark:text-white">{stats.lessons}</p>
              <p className="text-[10px] text-slate-500">{isRtl ? 'حصة مؤرشفة' : 'Lessons'}</p>
            </div>
            <div className="px-3 py-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50">
              <p className="text-sm font-extrabold font-mono-num text-amber-900 dark:text-amber-300">{stats.quotes}</p>
              <p className="text-[10px] text-amber-800 dark:text-amber-400">{isRtl ? 'شاهد وآية' : 'Verses'}</p>
            </div>
            <div className="px-3 py-2 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/80 dark:border-teal-800/50">
              <p className="text-sm font-extrabold font-mono-num text-teal-900 dark:text-teal-300">{stats.concepts}</p>
              <p className="text-[10px] text-teal-800 dark:text-teal-400">{isRtl ? 'مفهوم ومصطلح' : 'Concepts'}</p>
            </div>
            <div className="px-3 py-2 rounded-xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/80 dark:border-violet-800/50">
              <p className="text-sm font-extrabold font-mono-num text-violet-900 dark:text-violet-300">{stats.questions}</p>
              <p className="text-[10px] text-violet-800 dark:text-violet-400">{isRtl ? 'سؤال تقويمي' : 'Questions'}</p>
            </div>
          </div>
        </div>

        {/* Deep Search Bar */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-5 h-5 text-[#A58032] absolute top-1/2 -translate-y-1/2 start-3.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                isRtl
                  ? 'اكتب كلمة من آية، حديث، مصطلح فقهي، أو فكرة درس (مثال: الصدق، الوضوء، إنما الأعمال، سورة...)'
                  : 'Search any verse, hadith, concept, slide text, or question across all lessons...'
              }
              className="w-full ps-11 pe-10 py-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950 text-sm text-[#0B1F3A] dark:text-white focus:outline-none focus:border-[#0B1F3A] dark:focus:border-[#C6A253]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 absolute top-1/2 -translate-y-1/2 end-2.5"
                aria-label={isRtl ? 'مسح البحث' : 'Clear search'}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Quick-Jump Archive Chips */}
          {quickSearchChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-slate-500 font-semibold flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-[#A58032]" />
                <span>{isRtl ? 'بحث سريع من أرشيفك:' : 'Quick archive tags:'}</span>
              </span>
              {quickSearchChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setQuery(chip)}
                  className="px-2.5 py-1 rounded-lg bg-[#F8F3E6] dark:bg-slate-800 border border-[#C6A253]/40 text-[#0B1F3A] dark:text-slate-200 font-semibold hover:border-[#0B1F3A] transition-colors"
                >
                  {chip}
                </button>
              ))}
            </div>
          )}

          {/* Filters Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: isRtl ? 'الكل' : 'All' },
                  { id: 'quote', label: isRtl ? 'الآيات والشواهد' : 'Verses & Quotes' },
                  { id: 'concept', label: isRtl ? 'المفاهيم والمصطلحات' : 'Concepts' },
                  { id: 'idea', label: isRtl ? 'الأفكار الرئيسة' : 'Main Ideas' },
                  { id: 'slide', label: isRtl ? 'الشرائح' : 'Slides' },
                  { id: 'question', label: isRtl ? 'الأسئلة' : 'Questions' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setKindFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    kindFilter === tab.id
                      ? 'bg-[#0B1F3A] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-200"
              >
                <option value="all">{isRtl ? 'كل المراحل' : 'All Stages'}</option>
                {CURRICULUM_STAGES.map((st) => (
                  <option key={st.id} value={st.id}>
                    {isRtl ? st.labelAr : st.labelEn}
                  </option>
                ))}
              </select>

              {subjectsList.length > 1 && (
                <select
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-200"
                >
                  <option value="all">{isRtl ? 'كل المواد' : 'All Subjects'}</option>
                  {subjectsList.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Pinned Reusable Clips Tray */}
      {pinnedClips.length > 0 && (
        <section className="bg-[#FFFDF8] dark:bg-slate-900 border border-[#C6A253]/60 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookmarkCheck className="w-4 h-4 text-[#A58032]" />
              <h2 className="text-xs sm:text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl
                  ? `حقيبة الشواهد والبنود المختارة (${pinnedClips.length})`
                  : `Pinned Reusable Clips (${pinnedClips.length})`}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void handleCopyText(
                    'pinned_all',
                    pinnedClips.map((c) => c.text).join('\n\n')
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-[#0B1F3A] hover:bg-slate-50"
              >
                {copiedId === 'pinned_all' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#A58032]" />
                )}
                <span>
                  {copiedId === 'pinned_all'
                    ? isRtl
                      ? 'تم نسخ الكل'
                      : 'Copied All'
                    : isRtl
                    ? 'نسخ الحقيبة'
                    : 'Copy All'}
                </span>
              </button>
              {onStartNewLessonWithNotes && (
                <button
                  type="button"
                  onClick={handleReusePinnedInNewLesson}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E]"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#D8BA75]" />
                  <span>{isRtl ? 'استخدامها في درس جديد' : 'Use in New Lesson'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPinnedClips([])}
                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                title={isRtl ? 'إفراغ الحقيبة' : 'Clear tray'}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {pinnedClips.map((clip) => (
              <div
                key={clip.id}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-[#C6A253]/40 text-xs max-w-sm"
              >
                <span className="truncate font-semibold text-[#0B1F3A] dark:text-slate-100">
                  {clip.text}
                </span>
                <button
                  type="button"
                  onClick={() => setPinnedClips((prev) => prev.filter((c) => c.id !== clip.id))}
                  className="text-slate-400 hover:text-red-600 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Search Results List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 px-1">
          <span>
            {query.trim()
              ? isRtl
                ? `تم العثور على ${filteredItems.length} نتيجة مطابقة في أرشيف حصصك`
                : `Found ${filteredItems.length} matching items across your archive`
              : isRtl
              ? `عرض أبرز ${filteredItems.length} عنصر من شواهد ومفاهيم دروسك المؤرشفة`
              : `Showing ${filteredItems.length} highlights from your lesson archive`}
          </span>
        </div>

        {filteredItems.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2">
            <Search className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">
              {isRtl
                ? 'لم يتم العثور على شواهد أو دروس مطابقة لهذا البحث.'
                : 'No matching verses, concepts, or lessons found.'}
            </p>
            <p className="text-xs text-slate-500">
              {isRtl
                ? 'جرّب كلمة مفتاحية أقصر أو غيّر التصفية إلى «الكل».'
                : 'Try a shorter keyword or reset filters to All.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {filteredItems.map((item) => {
              const meta = kindMeta[item.kind];
              const isPinned = pinnedClips.some((c) => c.id === item.id);
              const isCopied = copiedId === item.id;
              return (
                <div
                  key={item.id}
                  className="lesson-library-card bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3 hover:border-[#C6A253]/80"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${meta.badgeClass}`}
                      >
                        {meta.icon}
                        <span>{meta.label}</span>
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                        {item.project.subject}
                        {item.project.grade ? ` · ${item.project.grade}` : ''}
                        {item.pageRef ? ` · ${item.pageRef}` : ''}
                      </span>
                    </div>

                    <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white leading-snug">
                      {item.kind === 'quote' ? item.project.title : item.title}
                    </h3>

                    <p
                      className={`text-xs leading-relaxed ${
                        item.kind === 'quote'
                          ? 'p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 text-[#0B1F3A] dark:text-amber-100 font-semibold'
                          : 'text-slate-600 dark:text-slate-300 line-clamp-3'
                      }`}
                    >
                      {item.kind === 'quote' ? `«${item.snippet}»` : item.snippet}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[11px] font-semibold text-slate-500 truncate max-w-[180px]">
                      {isRtl ? `الدرس: ${item.project.title}` : `Lesson: ${item.project.title}`}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyText(item.id, item.snippet)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {isCopied ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3 text-[#A58032]" />
                        )}
                        <span>{isCopied ? (isRtl ? 'نُسخ' : 'Copied') : isRtl ? 'نسخ' : 'Copy'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleTogglePin(item)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors ${
                          isPinned
                            ? 'bg-[#F8F3E6] border-[#C6A253] text-[#0B1F3A]'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50'
                        }`}
                        title={isRtl ? 'حفظ في حقيبة إعادة الاستخدام' : 'Pin for reuse'}
                      >
                        {isPinned ? (
                          <BookmarkCheck className="w-3 h-3 text-[#A58032]" />
                        ) : (
                          <Bookmark className="w-3 h-3" />
                        )}
                        <span>{isPinned ? (isRtl ? 'محفوظ' : 'Pinned') : isRtl ? 'حفظ' : 'Pin'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenProject(item.project, 'mindmap')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-cyan-200 bg-cyan-50 text-cyan-900 text-[11px] font-bold hover:bg-cyan-100"
                        title={isRtl ? 'فتح الخريطة الذهنية والبطاقات' : 'Open Mind Map & Flashcards'}
                      >
                        <Network className="w-3 h-3" />
                        <span className="hidden sm:inline">{isRtl ? 'خريطة' : 'Map'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenProject(item.project, item.targetTab)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-bold hover:bg-[#132C4E]"
                      >
                        <span>{isRtl ? 'فتح' : 'Open'}</span>
                        {isRtl ? <ArrowLeft className="w-3 h-3" /> : <ArrowRight className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
