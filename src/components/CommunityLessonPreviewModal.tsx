import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  CopyPlus,
  ExternalLink,
  FileQuestion,
  Gamepad2,
  Layers,
  Loader2,
  Presentation,
  Trophy,
  User,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject, PresentationSlide } from '../types/lesson';
import { InteractiveLessonPlayer } from './InteractiveLessonPlayer';
import { getBloomLabel, getDifficultyLabel } from '../services/questionBankExporter';

const ElectronicCompetitionStudio = lazy(() =>
  import('./ElectronicCompetitionStudio').then((m) => ({ default: m.ElectronicCompetitionStudio }))
);
const InteractiveGameHub = lazy(() =>
  import('./InteractiveGameHub').then((m) => ({ default: m.InteractiveGameHub }))
);

type PreviewTabId = 'plan' | 'presentation' | 'interactive' | 'questions' | 'activities';

interface CommunityLessonPreviewModalProps {
  project: LessonProject;
  authorName: string;
  authorMeta?: string;
  lang: AppLanguage;
  canOpenInWorkspace?: boolean;
  onOpenInWorkspace?: () => void;
  onCloneToAccount?: () => void;
  onClose: () => void;
}

export const CommunityLessonPreviewModal: React.FC<CommunityLessonPreviewModalProps> = ({
  project,
  authorName,
  authorMeta,
  lang,
  canOpenInWorkspace = false,
  onOpenInWorkspace,
  onCloneToAccount,
  onClose,
}) => {
  const isRtl = lang === 'ar';
  const slides: PresentationSlide[] = project.presentation?.slides || [];
  const questions = project.questionBank || [];
  const hasPlan = Boolean(project.lessonPlan);
  const hasPresentation = slides.length > 0;
  const hasInteractive = Boolean(project.interactiveLesson);
  const hasQuestions = questions.length > 0;
  const hasCompetition = Boolean(
    project.electronicCompetition && (project.electronicCompetition.questions?.length || 0) > 0
  );
  const hasGame = Boolean(project.educationalGame);
  const hasActivities = hasCompetition || hasGame;

  const initialTab = useMemo<PreviewTabId>(() => {
    if (hasPlan) return 'plan';
    if (hasPresentation) return 'presentation';
    if (hasInteractive) return 'interactive';
    if (hasQuestions) return 'questions';
    if (hasActivities) return 'activities';
    return 'plan';
  }, [hasPlan, hasPresentation, hasInteractive, hasQuestions, hasActivities]);

  const [activeTab, setActiveTab] = useState<PreviewTabId>(initialTab);
  const [slideIdx, setSlideIdx] = useState(0);
  const [revealAnswers, setRevealAnswers] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
    setSlideIdx(0);
    setRevealAnswers(false);
  }, [project.id, initialTab]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const activeSlide = slides[Math.min(slideIdx, Math.max(0, slides.length - 1))];
  const plan = project.lessonPlan;

  const allTabs: Array<{ id: PreviewTabId; label: string; icon: React.ReactNode; show: boolean }> = [
    {
      id: 'plan',
      label: isRtl ? 'خطة الدرس' : 'Lesson Plan',
      icon: <BookOpen className="w-3.5 h-3.5" />,
      show: hasPlan,
    },
    {
      id: 'presentation',
      label: isRtl ? `العرض التقديمي (${slides.length})` : `Slides (${slides.length})`,
      icon: <Presentation className="w-3.5 h-3.5" />,
      show: hasPresentation,
    },
    {
      id: 'interactive',
      label: isRtl ? 'الدرس التفاعلي' : 'Interactive Lesson',
      icon: <Layers className="w-3.5 h-3.5" />,
      show: hasInteractive,
    },
    {
      id: 'questions',
      label: isRtl ? `بنك الأسئلة (${questions.length})` : `Questions (${questions.length})`,
      icon: <FileQuestion className="w-3.5 h-3.5" />,
      show: hasQuestions,
    },
    {
      id: 'activities',
      label: isRtl ? 'المسابقة والألعاب' : 'Competition & Games',
      icon: <Trophy className="w-3.5 h-3.5" />,
      show: hasActivities,
    },
  ];
  const tabs = allTabs.filter((t) => t.show);

  const modalContent = (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px] p-2.5 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={project.title}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="w-full max-w-5xl max-h-[90vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Header */}
        <div className="px-5 py-4 bg-[#0B1F3A] text-white flex flex-wrap items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#D8BA75] font-semibold">
              <span className="inline-flex items-center gap-1">
                <User className="w-3.5 h-3.5" />
                <span>{authorName}</span>
              </span>
              {authorMeta && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-300 font-normal">{authorMeta}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="text-slate-300 font-normal">
                {isRtl ? 'وضع الاستعراض (للقراءة فقط)' : 'Read-only preview'}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-white truncate">{project.title}</h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span>{project.subject}</span>
              {project.grade && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{project.grade}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono-num tabular-nums">
                <Clock className="w-3 h-3 text-[#D8BA75]" />
                {project.durationMinutes} {isRtl ? 'دقيقة' : 'min'}
              </span>
              {slides.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num tabular-nums">
                    {slides.length} {isRtl ? 'شريحة' : 'slides'}
                  </span>
                </>
              )}
              {questions.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num tabular-nums">
                    {questions.length} {isRtl ? 'سؤال' : 'questions'}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
            {onCloneToAccount && (
              <button
                type="button"
                onClick={onCloneToAccount}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/20 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
              >
                <CopyPlus className="w-3.5 h-3.5 text-[#D8BA75]" />
                <span>{isRtl ? 'إنشاء نسخة في حسابي' : 'Clone to My Account'}</span>
              </button>
            )}
            {canOpenInWorkspace && onOpenInWorkspace && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenInWorkspace();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#D8BA75] active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{isRtl ? 'فتح في مساحة العمل' : 'Open in Workspace'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
              aria-label={isRtl ? 'إغلاق' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        {tabs.length > 0 && (
          <div className="px-5 py-2.5 bg-[#F7F9FC] dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#0B1F3A] text-white dark:bg-[var(--brand-accent)] dark:text-[#0B1F3A]'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Content Body */}
        <div className="lesson-reading-surface flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 bg-white dark:bg-slate-900">
          {/* TAB 1: LESSON PLAN */}
          {activeTab === 'plan' && (
            <div className="space-y-6">
              {plan ? (
                <>
                  {plan.objectives && plan.objectives.length > 0 && (
                    <div className="space-y-2.5 pb-5 border-b border-slate-200 dark:border-slate-800">
                      <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                        {isRtl ? 'الأهداف التعليمية' : 'Learning Objectives'}
                      </h3>
                      <ol className="space-y-2">
                        {plan.objectives.map((obj, idx) => (
                          <li
                            key={obj.id || idx}
                            className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed"
                          >
                            <span className="font-mono-num tabular-nums text-xs font-bold text-[#A58032] pt-0.5 shrink-0">
                              0{idx + 1}.
                            </span>
                            <span>{obj.text}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {plan.warmUp && (
                    <div className="space-y-1.5 pb-5 border-b border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                          {isRtl ? 'التمهيد والتهيئة الحافزة' : 'Warm-Up & Hook'}
                        </h3>
                        {plan.warmUp.minutes > 0 && (
                          <span className="text-xs font-mono-num tabular-nums text-slate-500">
                            {plan.warmUp.minutes} {isRtl ? 'دقيقة' : 'min'}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                        {plan.warmUp.hook}
                      </p>
                      {plan.warmUp.teacherPrompt && (
                        <p className="text-xs text-slate-600 dark:text-slate-400">
                          <strong className="text-[#0B1F3A] dark:text-slate-200">
                            {isRtl ? 'توجيه المعلم:' : 'Teacher Prompt:'}{' '}
                          </strong>
                          {plan.warmUp.teacherPrompt}
                        </p>
                      )}
                    </div>
                  )}

                  {plan.contentStages && plan.contentStages.length > 0 && (
                    <div className="space-y-3 pb-5 border-b border-slate-200 dark:border-slate-800">
                      <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                        {isRtl ? 'محاور ومراحل عرض الدرس' : 'Lesson Content Stages'}
                      </h3>
                      <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                        {plan.contentStages.map((stage, idx) => (
                          <div key={stage.id || idx} className="p-4 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h4 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                                {idx + 1}. {stage.title}
                              </h4>
                              {stage.pageRef && (
                                <span className="text-xs font-mono-num text-[#A58032] font-semibold">
                                  {stage.pageRef}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                              {stage.summary}
                            </p>
                            {stage.keyPoints && stage.keyPoints.length > 0 && (
                              <ul className="list-disc ps-5 pt-1 space-y-1 text-xs text-slate-700 dark:text-slate-200">
                                {stage.keyPoints.map((kp, ki) => (
                                  <li key={ki}>{kp}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {((plan.strategies && plan.strategies.length > 0) || plan.homework?.task) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      {plan.strategies && plan.strategies.length > 0 && (
                        <div className="space-y-1">
                          <h3 className="text-xs font-bold text-[#A58032]">
                            {isRtl ? 'استراتيجيات التدريس' : 'Teaching Strategies'}
                          </h3>
                          <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                            {plan.strategies.join(' · ')}
                          </p>
                        </div>
                      )}
                      {plan.homework?.task && (
                        <div className="space-y-1">
                          <h3 className="text-xs font-bold text-[#A58032]">
                            {isRtl ? 'الواجب المنزلي والتكليف' : 'Homework'}
                          </h3>
                          <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                            {plan.homework.task}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs text-slate-500 text-center py-8">
                  {isRtl ? 'لا تتوفر خطة درس تفصيلية لهذا المشروع بعد.' : 'No detailed lesson plan available yet.'}
                </p>
              )}
            </div>
          )}

          {/* TAB 2: PRESENTATION SLIDES VIEWER */}
          {activeTab === 'presentation' && activeSlide && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 font-mono-num tabular-nums">
                  {isRtl
                    ? `الشريحة ${slideIdx + 1} من ${slides.length}`
                    : `Slide ${slideIdx + 1} of ${slides.length}`}
                  {activeSlide.layout ? ` · ${activeSlide.layout}` : ''}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={slideIdx <= 0}
                    onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                    <span>{isRtl ? 'السابق' : 'Prev'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={slideIdx >= slides.length - 1}
                    onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <span>{isRtl ? 'التالي' : 'Next'}</span>
                    {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* 16:9 Slide Canvas */}
              <div
                className="w-full aspect-video rounded-xl border border-slate-200 dark:border-slate-700 p-6 sm:p-10 flex flex-col justify-between overflow-y-auto"
                style={{
                  backgroundColor: project.designConfig?.backgroundColor || '#FFFFFF',
                  color: '#0B1F3A',
                }}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-3">
                    <h3
                      className="text-lg sm:text-2xl font-extrabold leading-snug"
                      style={{ color: project.designConfig?.primaryColor || '#0B1F3A' }}
                    >
                      {activeSlide.title}
                    </h3>
                    <span
                      className="text-xs font-mono-num font-bold shrink-0"
                      style={{ color: project.designConfig?.accentColor || '#A58032' }}
                    >
                      {slideIdx + 1} / {slides.length}
                    </span>
                  </div>

                  {activeSlide.subtitle && (
                    <p className="text-sm font-semibold text-slate-600">{activeSlide.subtitle}</p>
                  )}

                  {activeSlide.bullets && activeSlide.bullets.length > 0 && (
                    <ul className="space-y-2.5 text-sm sm:text-base text-slate-800 leading-relaxed list-disc ps-5">
                      {activeSlide.bullets.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  )}

                  {activeSlide.tableData && activeSlide.tableData.headers?.length > 0 && (
                    <div className="overflow-x-auto pt-2">
                      <table className="w-full text-xs border-collapse border border-slate-200">
                        <thead>
                          <tr className="bg-slate-100">
                            {activeSlide.tableData.headers.map((h, hi) => (
                              <th key={hi} className="border border-slate-200 px-3 py-2 text-start font-bold">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {(activeSlide.tableData.rows || []).map((row, ri) => (
                            <tr key={ri}>
                              {(Array.isArray(row) ? row : []).map((cell, ci) => (
                                <td key={ci} className="border border-slate-200 px-3 py-2">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {activeSlide.speakerNotes && (
                  <div className="pt-4 mt-4 border-t border-slate-200 text-xs text-slate-500">
                    <strong className="text-slate-700">
                      {isRtl ? 'ملاحظات المعلم: ' : 'Speaker Notes: '}
                    </strong>
                    {activeSlide.speakerNotes}
                  </div>
                )}
              </div>

              {/* Thumbnail Strip */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {slides.map((s, idx) => (
                  <button
                    key={s.id || idx}
                    type="button"
                    onClick={() => setSlideIdx(idx)}
                    className={`px-3 py-2 rounded-lg border text-xs text-start transition-colors shrink-0 max-w-[180px] ${
                      idx === slideIdx
                        ? 'border-[#0B1F3A] dark:border-[var(--brand-accent)] bg-[#F7F9FC] dark:bg-slate-800 font-bold text-[#0B1F3A] dark:text-white'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <p className="font-mono-num text-[10px] text-[#A58032]">{idx + 1}</p>
                    <p className="truncate">{s.title}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: INTERACTIVE LESSON */}
          {activeTab === 'interactive' && project.interactiveLesson && (
            <InteractiveLessonPlayer project={project} />
          )}

          {/* TAB 4: QUESTION BANK */}
          {activeTab === 'questions' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num tabular-nums">
                  {isRtl
                    ? `إجمالي الأسئلة: ${questions.length} سؤال`
                    : `Total questions: ${questions.length}`}
                </p>
                <button
                  type="button"
                  onClick={() => setRevealAnswers((prev) => !prev)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {revealAnswers
                    ? isRtl
                      ? 'إخفاء الإجابات النموذجية'
                      : 'Hide Model Answers'
                    : isRtl
                    ? 'إظهار الإجابات النموذجية'
                    : 'Reveal Model Answers'}
                </button>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                {questions.map((q, idx) => (
                  <div key={q.id || idx} className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono-num font-bold text-[#A58032]">#{idx + 1}</span>
                      <span aria-hidden="true">·</span>
                      <span>{getBloomLabel(q.bloomLevel, lang)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{getDifficultyLabel(q.difficulty, lang)}</span>
                    </div>
                    <p className="text-sm font-bold text-[#0B1F3A] dark:text-white leading-relaxed">
                      {q.question}
                    </p>
                    {q.options && q.options.length > 0 && (
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-xs text-slate-700 dark:text-slate-300">
                        {q.options.map((opt, oi) => (
                          <li key={oi} className="px-3 py-1.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-800/70">
                            {opt}
                          </li>
                        ))}
                      </ul>
                    )}
                    {revealAnswers && (
                      <div className="pt-2 text-xs text-emerald-800 dark:text-emerald-300 space-y-1">
                        <p>
                          <strong>{isRtl ? 'الإجابة النموذجية: ' : 'Model Answer: '}</strong>
                          {q.answer}
                        </p>
                        {q.explanation && (
                          <p className="text-slate-600 dark:text-slate-400">{q.explanation}</p>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: COMPETITION & GAMES */}
          {activeTab === 'activities' && (
            <Suspense
              fallback={
                <div className="flex items-center justify-center gap-2 py-12 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-[#C6A253]" />
                  <span>{isRtl ? 'جارٍ تحميل الأنشطة التفاعلية...' : 'Loading interactive activities...'}</span>
                </div>
              }
            >
              <div className="space-y-8">
                {hasCompetition && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                      <Trophy className="w-4 h-4 text-[#A58032]" />
                      <span>{isRtl ? 'المسابقة الإلكترونية التفاعلية' : 'Electronic Competition'}</span>
                    </div>
                    <ElectronicCompetitionStudio
                      project={project}
                      lang={project.language || lang}
                      isDemoMode={false}
                      isOnline={true}
                      readOnly
                      onUpdateProject={() => {}}
                    />
                  </div>
                )}

                {hasGame && (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                      <Gamepad2 className="w-4 h-4 text-[#A58032]" />
                      <span>{isRtl ? 'اللعبة التعليمية التفاعلية' : 'Interactive Educational Game'}</span>
                    </div>
                    <InteractiveGameHub
                      project={project}
                      lang={project.language || lang}
                      isDemoMode={false}
                      isOnline={true}
                      readOnly
                      onUpdateProject={() => {}}
                    />
                  </div>
                )}
              </div>
            </Suspense>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
