import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Download, Film, Gamepad2, Layers, Loader2, RefreshCw, RotateCw, Trophy } from 'lucide-react';
import { fetchSharedProjectByToken, submitSharedActivityResult } from '../services/projectService';
import { classifyError, type ActionableFeedback } from '../services/errorService';
import {
  applyAppearanceToDocument,
  loadAppearanceSettings,
  saveAppearanceSettings,
} from '../services/appearanceService';
import { AppBrandLogo } from './AppBrandLogo';
import { ComfortableReadingToggle } from './ComfortableReadingToggle';
import { InteractiveLessonPlayer } from './InteractiveLessonPlayer';
import { extractLessonPlanKeyConcepts } from '../utils/flashcardDeckBuilder';
import type { LessonProject } from '../types/lesson';

const ElectronicCompetitionStudio = lazy(() =>
  import('./ElectronicCompetitionStudio').then((m) => ({ default: m.ElectronicCompetitionStudio }))
);
const InteractiveGameHub = lazy(() =>
  import('./InteractiveGameHub').then((m) => ({ default: m.InteractiveGameHub }))
);
const EducationalReelStudio = lazy(() =>
  import('./EducationalReelStudio').then((m) => ({ default: m.EducationalReelStudio }))
);
const FlashcardReviewStudio = lazy(() =>
  import('./FlashcardReviewStudio').then((m) => ({ default: m.FlashcardReviewStudio }))
);

type SharedTabId = 'interactive' | 'flashcards' | 'plan' | 'competition' | 'game' | 'reel';

function readInitialSharedTab(): SharedTabId {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('tab');
    if (
      raw === 'plan' ||
      raw === 'flashcards' ||
      raw === 'competition' ||
      raw === 'game' ||
      raw === 'reel' ||
      raw === 'interactive'
    ) {
      return raw;
    }
  } catch {
    // ignore URL parsing errors
  }
  return 'interactive';
}

export const SharedLessonView: React.FC<{ shareToken: string; onExit: () => void }> = ({
  shareToken,
  onExit,
}) => {
  const [project, setProject] = useState<LessonProject | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFeedback, setLoadFeedback] = useState<ActionableFeedback | null>(null);
  const [tab, setTab] = useState<SharedTabId>(() => readInitialSharedTab());
  const [flashcardInitialFilter, setFlashcardInitialFilter] = useState<'all' | 'lesson_plan_concept'>('all');
  const [comfortableReading, setComfortableReading] = useState<boolean>(() =>
    Boolean(loadAppearanceSettings().comfortableReading)
  );

  const handleToggleComfortableReading = () => {
    setComfortableReading((prev) => {
      const next = !prev;
      const updated = { ...loadAppearanceSettings(), comfortableReading: next };
      saveAppearanceSettings(updated);
      applyAppearanceToDocument(updated);
      return next;
    });
  };

  const loadSharedProject = useCallback(() => {
    setLoading(true);
    setLoadFeedback(null);
    fetchSharedProjectByToken(shareToken)
      .then((loaded) => {
        setProject(loaded);
        if (loaded) {
          const requested = readInitialSharedTab();
          if (
            requested === 'competition' &&
            (!loaded.electronicCompetition || (loaded.electronicCompetition.questions?.length || 0) === 0)
          ) {
            setTab('interactive');
          } else if (requested === 'game' && !loaded.educationalGame) {
            setTab('interactive');
          } else if (
            requested === 'reel' &&
            (!loaded.educationalReel || (loaded.educationalReel.scenes?.length || 0) === 0)
          ) {
            setTab('interactive');
          } else {
            setTab(requested);
          }
        }
      })
      .catch((err) => {
        setProject(null);
        setLoadFeedback(
          classifyError(err, {
            operation: 'project:load-shared-project',
            category: 'project_load',
          })
        );
      })
      .finally(() => setLoading(false));
  }, [shareToken]);

  useEffect(() => {
    loadSharedProject();
  }, [loadSharedProject]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F9FC] dark:bg-slate-950 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-[#0B1F3A] dark:text-slate-100" />
      </div>
    );
  }

  if (!project) {
    return (
      <div dir="rtl" className="min-h-screen bg-[#F7F9FC] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-4">
          <h1 className="text-lg font-bold text-[#0B1F3A] dark:text-slate-100 text-center">
            {loadFeedback ? loadFeedback.titleAr : 'الرابط غير متاح أو تم إيقاف مشاركته'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300 text-center leading-relaxed">
            {loadFeedback
              ? loadFeedback.messageAr
              : 'هذا الدرس غير موجود أو قام المعلم بإلغاء المشاركة وإعادته إلى الوضع الخاص.'}
          </p>
          {loadFeedback && loadFeedback.stepsAr.length > 0 && (
            <ul className="rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 p-3 space-y-1.5 text-right">
              {loadFeedback.stepsAr.map((step, i) => (
                <li key={i} className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#A58032]" />
                  <span>{step}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-center justify-center gap-2 pt-1">
            {loadFeedback?.retryable && (
              <button
                onClick={loadSharedProject}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>إعادة المحاولة</span>
              </button>
            )}
            <button
              onClick={onExit}
              className="px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
            >
              الانتقال إلى منصة المعلّم الذكي
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isRtl = project.language !== 'en';
  const hasCompetition = Boolean(
    project.electronicCompetition && (project.electronicCompetition.questions?.length || 0) > 0
  );

  const handleDownloadHtml = async () => {
    const { downloadStandaloneHtml } = await import('../services/htmlExporter');
    downloadStandaloneHtml(project);
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#F7F9FC] dark:bg-slate-950">
      <header className="bg-[var(--brand-primary)] text-white px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--brand-accent)]/35">
        <div className="flex items-center gap-3.5 min-w-0">
          <AppBrandLogo lang={isRtl ? 'ar' : 'en'} variant="sidebar" iconOnly onClick={onExit} />
          <div className="min-w-0">
            <p className="text-xs text-[var(--brand-accent)] font-semibold">
              المعلّم الذكي – SMART TEACHER AI · {isRtl ? 'عرض مشترك للقراءة فقط' : 'Shared Read-Only View'}
            </p>
            <h1 className="text-lg font-bold mt-0.5 truncate">{project.title}</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ComfortableReadingToggle
            enabled={comfortableReading}
            onToggle={handleToggleComfortableReading}
            lang={isRtl ? 'ar' : 'en'}
            variant="dark-bar"
          />
          <button
            onClick={() => { void handleDownloadHtml(); }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 text-xs font-semibold hover:bg-white/20"
          >
            <Download className="w-3.5 h-3.5 text-[#D8BA75]" />
            <span>{isRtl ? 'تنزيل HTML' : 'Download HTML'}</span>
          </button>
          <button
            onClick={onExit}
            className="px-3.5 py-2 rounded-lg bg-[#C6A253] text-[#0B1F3A] dark:text-slate-950 text-xs font-bold"
          >
            {isRtl ? 'افتح المنصة' : 'Open Platform'}
          </button>
        </div>
      </header>

      <main className="lesson-reading-surface max-w-5xl mx-auto p-6 space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setTab('interactive')}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
              tab === 'interactive' ? 'bg-[#0B1F3A] text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>{isRtl ? 'الدرس التفاعلي' : 'Interactive Lesson'}</span>
          </button>
          <button
            onClick={() => setTab('flashcards')}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
              tab === 'flashcards' ? 'bg-[#14532D] text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <RotateCw className="w-4 h-4 text-[#C6A253]" />
            <span>{isRtl ? 'بطاقات المراجعة قبل الاختبار' : 'Flashcard Review'}</span>
          </button>
          <button
            onClick={() => setTab('plan')}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
              tab === 'plan' ? 'bg-[#0B1F3A] text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>{isRtl ? 'خطة الدرس' : 'Lesson Plan'}</span>
          </button>
          {hasCompetition && (
            <button
              onClick={() => setTab('competition')}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'competition' ? 'bg-[#0B1F3A] text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Trophy className="w-4 h-4 text-[#C6A253]" />
              <span>{isRtl ? 'المسابقة الإلكترونية' : 'Electronic Competition'}</span>
            </button>
          )}
          {project.educationalGame && (
            <button
              onClick={() => setTab('game')}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'game' ? 'bg-pink-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
              <span>{isRtl ? 'اللعبة التفاعلية' : 'Interactive Game'}</span>
            </button>
          )}
          {project.educationalReel && (project.educationalReel.scenes?.length || 0) > 0 && (
            <button
              onClick={() => setTab('reel')}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === 'reel' ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Film className="w-4 h-4" />
              <span>{isRtl ? 'فيديو ريلز تربوي' : 'Educational Reel'}</span>
            </button>
          )}
        </div>

        <Suspense
          fallback={
            <div className="py-16 flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#0B1F3A] dark:text-slate-100" />
            </div>
          }
        >
          {tab === 'interactive' ? (
            <InteractiveLessonPlayer project={project} />
          ) : tab === 'flashcards' ? (
            <FlashcardReviewStudio
              project={project}
              lang={isRtl ? 'ar' : 'en'}
              initialFilter={flashcardInitialFilter}
              readOnly
              onStartQuiz={() => setTab(hasCompetition ? 'competition' : 'interactive')}
            />
          ) : tab === 'competition' ? (
            <ElectronicCompetitionStudio
              project={project}
              lang={isRtl ? 'ar' : 'en'}
              isDemoMode={true}
              isOnline={true}
              readOnly
              onSubmitStudentScore={async (studentName, stats) => {
                await submitSharedActivityResult({
                  shareToken,
                  projectId: project.id,
                  studentName,
                  activityType: 'competition',
                  activityTitle: project.electronicCompetition?.title || project.title,
                  score: stats.score,
                  accuracyPct: stats.accuracyPct,
                  totalItems: stats.totalItems,
                  elapsedSeconds: stats.elapsedSeconds,
                  missedItems: stats.missedItems,
                });
              }}
              onUpdateProject={() => {}}
            />
          ) : tab === 'reel' ? (
            <EducationalReelStudio
              project={project}
              lang={isRtl ? 'ar' : 'en'}
              isDemoMode={true}
              isOnline={true}
              readOnly
            />
          ) : tab === 'game' ? (
            <InteractiveGameHub
              project={project}
              lang={isRtl ? 'ar' : 'en'}
              isDemoMode={true}
              isOnline={true}
              readOnly
              onSubmitStudentScore={async (studentName, stats) => {
                await submitSharedActivityResult({
                  shareToken,
                  projectId: project.id,
                  studentName,
                  activityType: 'game',
                  activityTitle: project.educationalGame?.title || project.title,
                  score: stats.score,
                  accuracyPct: stats.accuracyPct,
                  totalItems: stats.totalItems,
                  elapsedSeconds: stats.elapsedSeconds,
                  missedItems: stats.missedItems,
                });
              }}
              onUpdateProject={() => {}}
            />
          ) : (
          <div className="space-y-4">
            {(() => {
              const planConcepts = extractLessonPlanKeyConcepts(project, isRtl ? 'ar' : 'en');
              return (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div className="space-y-0.5">
                      <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100">
                        {isRtl ? 'خطة الدرس والمفاهيم الأساسية' : 'Lesson Plan & Key Concepts'}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {isRtl
                          ? `${planConcepts.length} مفهوم مستخلص جاهز للدراسة التفاعلية`
                          : `${planConcepts.length} key concepts ready for flashcard study`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFlashcardInitialFilter(planConcepts.length > 0 ? 'lesson_plan_concept' : 'all');
                        setTab('flashcards');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] hover:bg-[#0F4223] text-white text-xs font-extrabold transition-colors whitespace-nowrap shrink-0"
                    >
                      <Layers className="w-4 h-4 text-[#E5C97B]" />
                      <span>
                        {isRtl ? 'ابدأ دراسة المفاهيم بالبطاقات' : 'Study Concepts with Flashcards'}
                      </span>
                    </button>
                  </div>

                  {planConcepts.length > 0 && (
                    <div className="space-y-2.5">
                      <h3 className="text-sm font-bold text-[#14532D] dark:text-emerald-400">
                        {isRtl ? 'أبرز المفاهيم المستخلصة من خطة الدرس' : 'Extracted Key Concepts'}
                      </h3>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {planConcepts.slice(0, 6).map((concept) => (
                          <div
                            key={concept.id}
                            className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-800/50 space-y-1"
                          >
                            <p className="text-xs sm:text-sm font-bold text-[#0B1F3A] dark:text-white">
                              {concept.term}
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                              {concept.definition}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <h3 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                      {isRtl ? 'أهداف الدرس' : 'Objectives'}
                    </h3>
                    <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                      {(project.lessonPlan?.objectives || []).map((o, i) => (
                        <li key={i}>{o.text}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <h3 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                      {isRtl ? 'التوزيع الزمني' : 'Timeline'}
                    </h3>
                    <div className="space-y-2">
                      {(project.lessonPlan?.timeline || []).map((t, i) => (
                        <div key={i} className="flex justify-between text-sm py-2 border-b border-slate-100 dark:border-slate-800">
                          <span className="font-semibold text-[#0B1F3A] dark:text-slate-100">{t.phase}</span>
                          <span className="font-mono-num text-[#A58032]">{t.minutes} {isRtl ? 'دقيقة' : 'min'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
          )}
        </Suspense>
      </main>
    </div>
  );
};
