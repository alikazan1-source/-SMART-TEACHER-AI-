import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BookOpen, Clock, Eye, FileQuestion, Layers, Loader2, Presentation, Sparkles, User } from 'lucide-react';
import type { AppLanguage, LessonProject, RecentCommunityLesson } from '../types/lesson';
import {
  communityLessonToPreviewProject,
  fetchCommunityLessonDetail,
  fetchLatestCommunityLessons,
} from '../services/recentLessonsService';

const loadCommunityPreviewModal = () =>
  import('./CommunityLessonPreviewModal').then((m) => ({
    default: m.CommunityLessonPreviewModal,
  }));
const CommunityLessonPreviewModal = lazy(loadCommunityPreviewModal);

interface RecentTeacherLessonsFeedProps {
  lang: AppLanguage;
  currentUid?: string | null;
  isAdmin?: boolean;
  isDemoSession: boolean;
  fallbackProjects?: LessonProject[];
  onOpenOwnProject?: (projectId: string, previewProject: LessonProject) => void;
  onCloneLesson?: (previewProject: LessonProject) => void;
}

function formatRecentTime(ts: unknown, lang: AppLanguage): string {
  if (!ts) return lang === 'ar' ? 'حديثًا' : 'Recently';
  let date: Date | null = null;
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    date = (ts as { toDate: () => Date }).toDate();
  } else if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    date = new Date((ts as { seconds: number }).seconds * 1000);
  }
  if (!date) return lang === 'ar' ? 'حديثًا' : 'Recently';
  const diffMin = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (diffMin < 2) return lang === 'ar' ? 'الآن' : 'Just now';
  if (diffMin < 60) return lang === 'ar' ? `منذ ${diffMin} دقيقة` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return lang === 'ar' ? `منذ ${diffHr} ساعة` : `${diffHr}h ago`;
  return date.toLocaleDateString(lang === 'ar' ? 'ar-SA' : 'en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function mapProjectsToShowcase(projects: LessonProject[], isRtl: boolean): RecentCommunityLesson[] {
  return projects.slice(0, 3).map((p) => ({
    id: p.id,
    projectId: p.id,
    ownerId: p.ownerId,
    authorName: isRtl ? 'معلم مشارك' : 'Participating Teacher',
    visibility: 'teachers',
    title: p.title,
    subject: p.subject,
    stage: p.stage,
    grade: p.grade,
    durationMinutes: p.durationMinutes,
    language: p.language,
    slidesCount: p.presentation?.slides?.length || 0,
    questionsCount: p.questionBank?.length || 0,
    hasInteractive: Boolean(p.interactiveLesson),
    hasCompetition: Boolean(p.electronicCompetition?.questions?.length),
    hasGame: Boolean(p.educationalGame),
    lessonPlan: p.lessonPlan,
    interactiveLesson: p.interactiveLesson,
    presentation: p.presentation,
    electronicCompetition: p.electronicCompetition,
    educationalGame: p.educationalGame,
    educationalReel: p.educationalReel,
    questionBank: p.questionBank,
    designConfig: p.designConfig,
    updatedAt: p.updatedAt,
  }));
}

export const RecentTeacherLessonsFeed: React.FC<RecentTeacherLessonsFeedProps> = ({
  lang,
  currentUid,
  isAdmin = false,
  isDemoSession,
  fallbackProjects = [],
  onOpenOwnProject,
  onCloneLesson,
}) => {
  const isRtl = lang === 'ar';
  const [lessons, setLessons] = useState<RecentCommunityLesson[]>([]);
  const [loading, setLoading] = useState(!isDemoSession);
  const [previewItem, setPreviewItem] = useState<RecentCommunityLesson | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const fallbackProjectsRef = useRef<LessonProject[]>(fallbackProjects);
  fallbackProjectsRef.current = fallbackProjects;

  const handleOpenPreview = async (item: RecentCommunityLesson) => {
    if (openingId) return;
    if (isDemoSession) {
      setPreviewItem(item);
      return;
    }
    setOpeningId(item.id);
    try {
      const fullItem = await fetchCommunityLessonDetail(item);
      setPreviewItem(fullItem);
    } finally {
      setOpeningId(null);
    }
  };

  useEffect(() => {
    if (!isDemoSession) return;
    setLessons(mapProjectsToShowcase(fallbackProjects, isRtl));
    setLoading(false);
  }, [isDemoSession, fallbackProjects, isRtl]);

  // Quota-efficient one-time cached fetch for authenticated sessions (strictly primitive deps)
  useEffect(() => {
    if (isDemoSession || !currentUid) return;
    let active = true;
    setLoading(true);
    void fetchLatestCommunityLessons(3)
      .then((items) => {
        if (!active) return;
        if (items.length > 0) {
          setLessons(items);
        } else if (fallbackProjectsRef.current.length > 0) {
          setLessons(mapProjectsToShowcase(fallbackProjectsRef.current, isRtl));
        } else {
          setLessons([]);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        if (fallbackProjectsRef.current.length > 0) {
          setLessons(mapProjectsToShowcase(fallbackProjectsRef.current, isRtl));
        }
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isDemoSession, currentUid]);

  if (!loading && lessons.length === 0) {
    return null;
  }

  return (
    <>
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 transition-colors">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#A58032] shrink-0" />
              <span>
                {isRtl ? 'آخر 3 دروس أنتجها المعلمون' : 'Latest 3 Teacher-Created Lessons'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isRtl
                ? 'استعرض أحدث الدروس التي أعدّها زملاؤك المعلمون على المنصة (خطة الدرس، الشرائح، الأنشطة التفاعلية، وبنك الأسئلة).'
                : 'Explore and preview the 3 most recent lessons produced by fellow teachers across the platform.'}
            </p>
          </div>
          <span className="text-xs font-mono-num tabular-nums text-slate-500 dark:text-slate-400">
            {isRtl ? `${lessons.length} دروس حديثة` : `${lessons.length} recent lessons`}
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-800/50 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {lessons.map((item, idx) => {
              const isMine = Boolean(currentUid && item.ownerId === currentUid);
              return (
                <article
                  key={item.id}
                  onMouseEnter={() => { void loadCommunityPreviewModal(); }}
                  onClick={() => { void handleOpenPreview(item); }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      void handleOpenPreview(item);
                    }
                  }}
                  style={{ animationDelay: `${idx * 60}ms` }}
                  className="lesson-module-card lesson-module-card-enter group relative overflow-hidden flex flex-col justify-between gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-950/50 hover:bg-white dark:hover:bg-slate-800/80 hover:border-[var(--brand-accent-strong)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]"
                >
                  <span aria-hidden="true" className="lesson-module-sheen" />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-[var(--brand-accent-strong)] dark:bg-[var(--brand-accent)] scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center motion-reduce:transition-none"
                  />
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#0B1F3A] dark:text-slate-200 truncate">
                        <User className="w-3 h-3 text-[#A58032] shrink-0" />
                        <span className="truncate">{item.authorName}</span>
                        {isMine && (
                          <span className="text-[10px] font-normal text-[#A58032]">
                            ({isRtl ? 'درسك' : 'Yours'})
                          </span>
                        )}
                      </span>
                      <span className="font-mono-num tabular-nums shrink-0">
                        {formatRecentTime(item.updatedAt || item.createdAt, lang)}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white line-clamp-2 group-hover:text-[var(--brand-primary)] dark:group-hover:text-[var(--brand-accent)] transition-colors duration-200">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.subject}
                        {item.grade ? ` · ${item.grade}` : ''}
                        {' · '}
                        <span className="font-mono-num tabular-nums">
                          {item.durationMinutes} {isRtl ? 'د' : 'm'}
                        </span>
                      </p>
                    </div>

                    {/* Clean unboxed module availability metrics */}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300 pt-1">
                      {item.lessonPlan && (
                        <span className="inline-flex items-center gap-1">
                          <BookOpen className="w-3 h-3 text-slate-400" />
                          <span>{isRtl ? 'خطة' : 'Plan'}</span>
                        </span>
                      )}
                      {item.slidesCount > 0 && (
                        <span className="inline-flex items-center gap-1 font-mono-num tabular-nums">
                          <Presentation className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                          <span>
                            {item.slidesCount} {isRtl ? 'شريحة' : 'slides'}
                          </span>
                        </span>
                      )}
                      {item.questionsCount > 0 && (
                        <span className="inline-flex items-center gap-1 font-mono-num tabular-nums">
                          <FileQuestion className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          <span>
                            {item.questionsCount} {isRtl ? 'سؤال' : 'Q'}
                          </span>
                        </span>
                      )}
                      {item.hasInteractive && (
                        <span className="inline-flex items-center gap-1">
                          <Layers className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                          <span>{isRtl ? 'تفاعلي' : 'Interactive'}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                    {onOpenOwnProject && (isAdmin || isMine || (isDemoSession && item.ownerId === 'demo')) ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const id = item.projectId || item.id;
                          onOpenOwnProject(id, communityLessonToPreviewProject(item));
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-bold hover:bg-[#132E52] active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
                      >
                        <span>{isRtl ? 'فتح في مساحة العمل' : 'Open in Workspace'}</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {item.schoolName || (isRtl ? 'معاينة فورية' : 'Instant preview')}
                        </span>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-[var(--brand-accent)] shrink-0">
                      {openingId === item.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Eye className="w-3.5 h-3.5 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-110 motion-reduce:transform-none" />
                      )}
                      <span>
                        {openingId === item.id
                          ? isRtl
                            ? 'جارٍ التحميل...'
                            : 'Loading...'
                          : isRtl
                          ? 'استعراض الدرس'
                          : 'Preview'}
                      </span>
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {previewItem && (
        <Suspense fallback={null}>
          <CommunityLessonPreviewModal
            project={communityLessonToPreviewProject(previewItem)}
            authorName={previewItem.authorName}
            authorMeta={previewItem.schoolName}
            lang={lang}
            canOpenInWorkspace={Boolean(
              onOpenOwnProject &&
                (isAdmin ||
                  (currentUid && previewItem.ownerId === currentUid) ||
                  (isDemoSession && previewItem.ownerId === 'demo'))
            )}
            onOpenInWorkspace={() => {
              const id = previewItem.projectId || previewItem.id;
              const previewProj = communityLessonToPreviewProject(previewItem);
              setPreviewItem(null);
              onOpenOwnProject?.(id, previewProj);
            }}
            onCloneToAccount={
              onCloneLesson
                ? () => {
                    const previewProj = communityLessonToPreviewProject(previewItem);
                    setPreviewItem(null);
                    onCloneLesson(previewProj);
                  }
                : undefined
            }
            onClose={() => setPreviewItem(null)}
          />
        </Suspense>
      )}
    </>
  );
};
