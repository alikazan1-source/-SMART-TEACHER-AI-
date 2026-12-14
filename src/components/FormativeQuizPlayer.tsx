import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  MessageSquareHeart,
  Pause,
  Play,
  RotateCcw,
  Star,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import type { AppLanguage, FormativeQuizCheckpoint } from '../types/lesson';
import { playCompetitionChime } from '../services/competitionService';

interface FormativeQuizPlayerProps {
  checkpoint: FormativeQuizCheckpoint;
  lang: AppLanguage;
  onCompleteCheckpoint?: (summary: {
    correctCount: number;
    totalCount: number;
    earnedPoints: number;
  }) => void;
  onContinueLesson?: () => void;
  onExitPreview?: () => void;
}

interface PeerEvaluationRecord {
  id: string;
  reviewer: string;
  target: string;
  ratings: Record<string, number>;
  comment: string;
  questionLabel?: string;
}

const LETTERS_AR = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const LETTERS_EN = ['A', 'B', 'C', 'D', 'E', 'F'];

const GROUP_ACCENTS = ['#0B1F3A', '#14532D', '#92400E', '#4C1D95'];

export const FormativeQuizPlayer: React.FC<FormativeQuizPlayerProps> = ({
  checkpoint,
  lang,
  onCompleteCheckpoint,
  onContinueLesson,
  onExitPreview,
}) => {
  const isRtl = lang === 'ar';
  const letters = isRtl ? LETTERS_AR : LETTERS_EN;
  const questions = checkpoint.questions || [];
  const groups = useMemo(
    () =>
      checkpoint.groupNames && checkpoint.groupNames.length >= 2
        ? checkpoint.groupNames
        : isRtl
        ? ['المجموعة الأولى', 'المجموعة الثانية']
        : ['Group 1', 'Group 2'],
    [checkpoint.groupNames, isRtl]
  );

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [finished, setFinished] = useState(false);

  // Group work state
  const [activeGroupIdx, setActiveGroupIdx] = useState(0);
  const [groupScores, setGroupScores] = useState<number[]>(() => groups.map(() => 0));
  const [discussionRemaining, setDiscussionRemaining] = useState(
    checkpoint.discussionSeconds || 60
  );
  const [discussionRunning, setDiscussionRunning] = useState(false);

  // Peer assessment state
  const [showPeerForm, setShowPeerForm] = useState(false);
  const [reviewerName, setReviewerName] = useState('');
  const [targetName, setTargetName] = useState('');
  const [draftRatings, setDraftRatings] = useState<Record<string, number>>({});
  const [peerComment, setPeerComment] = useState('');
  const [peerRecords, setPeerRecords] = useState<PeerEvaluationRecord[]>([]);
  const [peerNotice, setPeerNotice] = useState('');

  // Reset when checkpoint changes
  useEffect(() => {
    setCurrentIdx(0);
    setSelectedAnswers({});
    setFinished(false);
    setActiveGroupIdx(0);
    setGroupScores(groups.map(() => 0));
    setDiscussionRemaining(checkpoint.discussionSeconds || 60);
    setDiscussionRunning(false);
    setShowPeerForm(false);
    setReviewerName('');
    setTargetName('');
    setDraftRatings({});
    setPeerComment('');
    setPeerRecords([]);
    setPeerNotice('');
  }, [checkpoint.id, checkpoint.discussionSeconds, groups]);

  // Group discussion countdown
  useEffect(() => {
    if (!discussionRunning) return;
    if (discussionRemaining <= 0) {
      setDiscussionRunning(false);
      playCompetitionChime('select');
      return;
    }
    const timer = window.setInterval(() => {
      setDiscussionRemaining((prev) => {
        if (prev <= 1) {
          setDiscussionRunning(false);
          playCompetitionChime('select');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [discussionRunning, discussionRemaining]);

  const currentQuestion = questions[currentIdx];
  const currentAnswer = currentQuestion ? selectedAnswers[currentQuestion.id] : undefined;
  const hasAnsweredCurrent = currentAnswer !== undefined;
  const isCurrentCorrect =
    currentQuestion && hasAnsweredCurrent && currentAnswer === currentQuestion.correctIndex;

  const stats = useMemo(() => {
    let correctCount = 0;
    let earnedPoints = 0;
    for (const q of questions) {
      if (selectedAnswers[q.id] === q.correctIndex) {
        correctCount += 1;
        earnedPoints += q.points || 10;
      }
    }
    const totalCount = questions.length;
    const masteryPct = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;
    return { correctCount, totalCount, earnedPoints, masteryPct };
  }, [questions, selectedAnswers]);

  const handlePickOption = (optIdx: number) => {
    if (!currentQuestion || hasAnsweredCurrent) return;
    const isCorrect = optIdx === currentQuestion.correctIndex;
    setSelectedAnswers((prev) => ({ ...prev, [currentQuestion.id]: optIdx }));
    setDiscussionRunning(false);
    playCompetitionChime(isCorrect ? 'correct' : 'wrong');

    if (checkpoint.enableGroupWork && isCorrect) {
      setGroupScores((prev) =>
        prev.map((sc, idx) =>
          idx === activeGroupIdx ? sc + (currentQuestion.points || 10) : sc
        )
      );
    }

    if (checkpoint.enablePeerAssessment) {
      setShowPeerForm(true);
    }
  };

  const handleNextQuestion = () => {
    setShowPeerForm(false);
    setPeerNotice('');
    if (currentIdx + 1 < questions.length) {
      setCurrentIdx((prev) => prev + 1);
      if (checkpoint.enableGroupWork) {
        setActiveGroupIdx((prev) => (prev + 1) % groups.length);
        setDiscussionRemaining(checkpoint.discussionSeconds || 60);
        setDiscussionRunning(false);
      }
    } else {
      setFinished(true);
      playCompetitionChime('victory');
      onCompleteCheckpoint?.({
        correctCount: stats.correctCount,
        totalCount: stats.totalCount,
        earnedPoints: stats.earnedPoints,
      });
    }
  };

  const handleRestart = () => {
    setCurrentIdx(0);
    setSelectedAnswers({});
    setFinished(false);
    setActiveGroupIdx(0);
    setGroupScores(groups.map(() => 0));
    setDiscussionRemaining(checkpoint.discussionSeconds || 60);
    setDiscussionRunning(false);
    setShowPeerForm(false);
    setPeerNotice('');
  };

  const handleSubmitPeerReview = () => {
    const criteria = checkpoint.peerCriteria || [];
    const filledRatings: Record<string, number> = {};
    for (const c of criteria) {
      filledRatings[c.id] = draftRatings[c.id] || 3;
    }

    const defaultReviewer = checkpoint.enableGroupWork
      ? groups[(activeGroupIdx + 1) % groups.length]
      : isRtl
      ? 'الزميل المقيِّم'
      : 'Peer Reviewer';
    const defaultTarget = checkpoint.enableGroupWork
      ? groups[activeGroupIdx]
      : isRtl
      ? 'زميلي في الصف'
      : 'Classmate';

    const record: PeerEvaluationRecord = {
      id: `peer_${Date.now()}`,
      reviewer: reviewerName.trim() || defaultReviewer,
      target: targetName.trim() || defaultTarget,
      ratings: filledRatings,
      comment: peerComment.trim(),
      questionLabel: currentQuestion
        ? isRtl
          ? `السؤال ${currentIdx + 1}`
          : `Q${currentIdx + 1}`
        : undefined,
    };

    setPeerRecords((prev) => [record, ...prev]);
    setReviewerName('');
    setTargetName('');
    setDraftRatings({});
    setPeerComment('');
    setPeerNotice(
      isRtl
        ? 'تم تسجيل تقييم الأقران بنجاح في سجل المحطة.'
        : 'Peer evaluation recorded successfully.'
    );
  };

  if (questions.length === 0) {
    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-8 text-center space-y-3"
      >
        <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
          {isRtl
            ? 'لا توجد أسئلة داخل هذا الاختبار التكويني بعد.'
            : 'No questions added to this formative quiz checkpoint yet.'}
        </p>
        {onExitPreview && (
          <button
            type="button"
            onClick={onExitPreview}
            className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold"
          >
            {isRtl ? 'العودة للإعداد' : 'Back to Editor'}
          </button>
        )}
      </div>
    );
  }

  const modeSummary =
    checkpoint.enableGroupWork && checkpoint.enablePeerAssessment
      ? isRtl
        ? 'العمل الجماعي + تقييم الأقران'
        : 'Group Work + Peer Assessment'
      : checkpoint.enableGroupWork
      ? isRtl
        ? 'نشاط جماعي تعاوني'
        : 'Collaborative Group Work'
      : checkpoint.enablePeerAssessment
      ? isRtl
        ? 'تقييم الأقران التفاعلي'
        : 'Interactive Peer Assessment'
      : isRtl
      ? 'تحقق فردي سريع'
      : 'Quick Individual Check';

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-5">
      {/* Checkpoint Banner Header */}
      <section className="bg-white dark:bg-slate-900 border-2 border-[#C6A253]/60 rounded-xl overflow-hidden">
        <div className="bg-[#0B1F3A] text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#E5C97B] font-bold">
              <span>{isRtl ? 'اختبار قصير تكويني خلال الدرس' : 'In-Lesson Formative Quiz'}</span>
              <span aria-hidden="true">·</span>
              <span>{modeSummary}</span>
              {checkpoint.triggerStageLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-300 font-medium">
                    {isRtl ? `بعد: ${checkpoint.triggerStageLabel}` : `After: ${checkpoint.triggerStageLabel}`}
                  </span>
                </>
              )}
            </div>
            <h2 className="text-lg font-extrabold text-white">{checkpoint.title}</h2>
            {checkpoint.instructions && (
              <p className="text-xs text-slate-300 leading-relaxed">{checkpoint.instructions}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-mono-num text-slate-200 px-3 py-1.5 rounded-lg bg-white/10">
              {isRtl
                ? `${Object.keys(selectedAnswers).length} / ${questions.length} أسئلة`
                : `${Object.keys(selectedAnswers).length} / ${questions.length} answered`}
            </span>
            {onExitPreview && (
              <button
                type="button"
                onClick={onExitPreview}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white whitespace-nowrap"
              >
                {isRtl ? 'إغلاق المعاينة' : 'Exit Preview'}
              </button>
            )}
          </div>
        </div>

        {/* Group Work Collaboration Bar */}
        {checkpoint.enableGroupWork && (
          <div className="px-6 py-3.5 bg-[#F8F3E6] dark:bg-slate-800/80 border-b border-[#C6A253]/30 dark:border-slate-700 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                <Users className="w-4 h-4 text-[#A58032]" />
                <span>{isRtl ? 'المجموعة المجيبة:' : 'Active Group:'}</span>
              </span>
              {groups.map((gName, idx) => {
                const isActive = idx === activeGroupIdx;
                return (
                  <button
                    key={`${gName}_${idx}`}
                    type="button"
                    onClick={() => setActiveGroupIdx(idx)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[#C6A253]'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: isActive
                          ? '#E5C97B'
                          : GROUP_ACCENTS[idx % GROUP_ACCENTS.length],
                      }}
                    />
                    <span>{gName}</span>
                    <span className="font-mono-num opacity-80">({groupScores[idx] || 0})</span>
                  </button>
                );
              })}
            </div>

            {/* Collaborative Discussion Countdown */}
            <div className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5">
              <Clock
                className={`w-3.5 h-3.5 ${
                  discussionRemaining <= 10 ? 'text-rose-600' : 'text-[#A58032]'
                }`}
              />
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {isRtl ? 'نقاش المجموعات:' : 'Discussion:'}
              </span>
              <span
                className={`text-xs font-extrabold font-mono-num ${
                  discussionRemaining <= 10
                    ? 'text-rose-600'
                    : 'text-[#0B1F3A] dark:text-white'
                }`}
              >
                {discussionRemaining}
                {isRtl ? 'ث' : 's'}
              </span>
              <button
                type="button"
                onClick={() => setDiscussionRunning((r) => !r)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-[#0B1F3A] dark:text-slate-200"
                title={discussionRunning ? (isRtl ? 'إيقاف مؤقت' : 'Pause') : isRtl ? 'بدء النقاش' : 'Start timer'}
              >
                {discussionRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDiscussionRunning(false);
                  setDiscussionRemaining(checkpoint.discussionSeconds || 60);
                }}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                title={isRtl ? 'إعادة ضبط' : 'Reset'}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Main Body: Question Runner OR Completion Summary */}
        <div className="p-6 space-y-6">
          {!finished && currentQuestion ? (
            <>
              {/* Step Indicator */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  {questions.map((q, idx) => {
                    const ans = selectedAnswers[q.id];
                    const answered = ans !== undefined;
                    const correct = ans === q.correctIndex;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          setCurrentIdx(idx);
                          setShowPeerForm(false);
                        }}
                        className={`w-7 h-7 rounded-lg text-xs font-bold font-mono-num transition-colors ${
                          idx === currentIdx
                            ? 'bg-[#0B1F3A] text-white'
                            : answered
                            ? correct
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}
                </div>
                <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                  {currentQuestion.points || 10} {isRtl ? 'نقطة' : 'pts'}
                </span>
              </div>

              {/* Prompt */}
              <div className="space-y-2">
                <p className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-slate-100 leading-relaxed">
                  <span className="font-mono-num text-[#A58032] me-2">0{currentIdx + 1}.</span>
                  {currentQuestion.question}
                </p>
                {checkpoint.enableGroupWork && !hasAnsweredCurrent && (
                  <p className="text-xs text-[#A58032] font-semibold">
                    {isRtl
                      ? `تتشاور «${groups[activeGroupIdx]}» ثم تختار الإجابة المتفق عليها.`
                      : `“${groups[activeGroupIdx]}” discusses together and locks in one shared answer.`}
                  </p>
                )}
              </div>

              {/* Options Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {currentQuestion.options.map((opt, oIdx) => {
                  const isSelected = currentAnswer === oIdx;
                  const isCorrectOpt = oIdx === currentQuestion.correctIndex;
                  let style =
                    'bg-[#F7F9FC] dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-100 hover:border-[#0B1F3A] dark:hover:border-[#C6A253]';
                  if (hasAnsweredCurrent) {
                    if (isCorrectOpt) {
                      style =
                        'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 text-emerald-900 dark:text-emerald-200';
                    } else if (isSelected) {
                      style =
                        'bg-rose-50 dark:bg-rose-950/40 border-rose-400 text-rose-900 dark:text-rose-200';
                    } else {
                      style =
                        'bg-slate-50 dark:bg-slate-800/30 border-slate-200 dark:border-slate-700 text-slate-400 opacity-75';
                    }
                  }

                  return (
                    <button
                      key={oIdx}
                      type="button"
                      disabled={hasAnsweredCurrent}
                      onClick={() => handlePickOption(oIdx)}
                      className={`p-4 rounded-xl border-2 text-start transition-all flex items-start gap-3 ${style}`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${
                          hasAnsweredCurrent && isCorrectOpt
                            ? 'bg-emerald-600 text-white'
                            : hasAnsweredCurrent && isSelected
                            ? 'bg-rose-600 text-white'
                            : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-100'
                        }`}
                      >
                        {letters[oIdx] || oIdx + 1}
                      </span>
                      <span className="text-sm font-bold leading-snug flex-1 pt-0.5">{opt}</span>
                      {hasAnsweredCurrent && isCorrectOpt && (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      )}
                      {hasAnsweredCurrent && isSelected && !isCorrectOpt && (
                        <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Instant Formative Feedback */}
              {hasAnsweredCurrent && (
                <div
                  className={`p-4 rounded-xl border space-y-1.5 ${
                    isCurrentCorrect
                      ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                      : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
                  }`}
                >
                  <p
                    className={`text-xs font-extrabold ${
                      isCurrentCorrect
                        ? 'text-emerald-800 dark:text-emerald-300'
                        : 'text-amber-900 dark:text-amber-300'
                    }`}
                  >
                    {isCurrentCorrect
                      ? isRtl
                        ? 'إجابة دقيقة! تم تثبيت المفهوم بنجاح.'
                        : 'Accurate answer! Concept verified.'
                      : isRtl
                      ? 'فرصة للتعلّم التكويني — راجع التوضيح التالي:'
                      : 'Formative learning moment — review the explanation:'}
                  </p>
                  {currentQuestion.feedback && (
                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                      {currentQuestion.feedback}
                    </p>
                  )}
                </div>
              )}

              {/* Inline Peer Assessment Panel */}
              {checkpoint.enablePeerAssessment && hasAnsweredCurrent && (
                <div className="rounded-xl border border-[#C6A253]/50 bg-[#FDF9EF] dark:bg-slate-800/70 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-[#A58032]" />
                      <h4 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                        {isRtl ? 'بطاقة تقييم الأقران الفوري' : 'Peer Assessment Check-In'}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPeerForm((v) => !v)}
                      className="text-xs font-bold text-[#A58032] hover:underline"
                    >
                      {showPeerForm
                        ? isRtl
                          ? 'إخفاء النموذج'
                          : 'Hide form'
                        : isRtl
                        ? 'فتح تقييم الزميل'
                        : 'Open peer form'}
                    </button>
                  </div>

                  {showPeerForm && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            {checkpoint.enableGroupWork
                              ? isRtl
                                ? 'المجموعة المقيِّمة'
                                : 'Reviewing Group'
                              : isRtl
                              ? 'اسم الزميل المقيِّم'
                              : 'Reviewer Name'}
                          </label>
                          <input
                            type="text"
                            value={reviewerName}
                            onChange={(e) => setReviewerName(e.target.value)}
                            placeholder={
                              checkpoint.enableGroupWork
                                ? groups[(activeGroupIdx + 1) % groups.length]
                                : isRtl
                                ? 'مثال: أحمد'
                                : 'e.g., Alex'
                            }
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            {checkpoint.enableGroupWork
                              ? isRtl
                                ? 'المجموعة المُقيَّمة'
                                : 'Group Being Evaluated'
                              : isRtl
                              ? 'اسم الزميل المُقيَّم'
                              : 'Classmate Evaluated'}
                          </label>
                          <input
                            type="text"
                            value={targetName}
                            onChange={(e) => setTargetName(e.target.value)}
                            placeholder={
                              checkpoint.enableGroupWork
                                ? groups[activeGroupIdx]
                                : isRtl
                                ? 'مثال: كريم'
                                : 'e.g., Sam'
                            }
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
                          />
                        </div>
                      </div>

                      {/* Rubric Criteria */}
                      <div className="space-y-2">
                        {(checkpoint.peerCriteria || []).map((crit) => {
                          const currentStars = draftRatings[crit.id] || 3;
                          return (
                            <div
                              key={crit.id}
                              className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                            >
                              <span className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                                {crit.label}
                              </span>
                              <div className="flex items-center gap-1">
                                {[1, 2, 3].map((level) => (
                                  <button
                                    key={level}
                                    type="button"
                                    onClick={() =>
                                      setDraftRatings((prev) => ({ ...prev, [crit.id]: level }))
                                    }
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-bold transition-colors ${
                                      currentStars === level
                                        ? 'bg-[#0B1F3A] text-[#E5C97B]'
                                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                                    }`}
                                  >
                                    <Star
                                      className={`w-3 h-3 ${
                                        level <= currentStars ? 'fill-current' : ''
                                      }`}
                                    />
                                    <span>
                                      {level === 1
                                        ? isRtl
                                          ? 'يحتاج تعزيز'
                                          : 'Developing'
                                        : level === 2
                                        ? isRtl
                                          ? 'جيد'
                                          : 'Good'
                                        : isRtl
                                        ? 'متقن'
                                        : 'Mastered'}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {checkpoint.requirePeerComment !== false && (
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            {isRtl ? 'ملاحظة تشجيعية أو نصيحة للزميل:' : 'Constructive peer note:'}
                          </label>
                          <input
                            type="text"
                            value={peerComment}
                            onChange={(e) => setPeerComment(e.target.value)}
                            placeholder={
                              isRtl
                                ? 'مثال: شرحتم سبب الإجابة بوضوح ممتاز وربطتموها بالدرس...'
                                : 'e.g., Great explanation connected directly to the lesson evidence...'
                            }
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100"
                          />
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={handleSubmitPeerReview}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] whitespace-nowrap"
                        >
                          <MessageSquareHeart className="w-3.5 h-3.5 text-[#E5C97B]" />
                          <span>{isRtl ? 'تسجيل تقييم الأقران' : 'Record Peer Review'}</span>
                        </button>
                        {peerNotice && (
                          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                            {peerNotice}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Footer Action */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {isRtl
                    ? `السؤال ${currentIdx + 1} من ${questions.length}`
                    : `Question ${currentIdx + 1} of ${questions.length}`}
                </span>
                <button
                  type="button"
                  disabled={!hasAnsweredCurrent}
                  onClick={handleNextQuestion}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#132C4E] disabled:opacity-40 whitespace-nowrap"
                >
                  <span>
                    {currentIdx + 1 < questions.length
                      ? isRtl
                        ? 'السؤال التالي'
                        : 'Next Question'
                      : isRtl
                      ? 'عرض نتيجة المحطة التكوينية'
                      : 'View Checkpoint Summary'}
                  </span>
                  {isRtl ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                </button>
              </div>
            </>
          ) : (
            /* Checkpoint Summary View */
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center">
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                    {isRtl ? 'نسبة الفهم التكويني' : 'Formative Mastery'}
                  </p>
                  <p className="text-3xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-1">
                    {stats.masteryPct}%
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center">
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                    {isRtl ? 'الإجابات الدقيقة' : 'Correct Answers'}
                  </p>
                  <p className="text-3xl font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400 mt-1">
                    {stats.correctCount} / {stats.totalCount}
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-center">
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                    {checkpoint.enablePeerAssessment
                      ? isRtl
                        ? 'تقييمات الأقران المسجلة'
                        : 'Peer Reviews Logged'
                      : isRtl
                      ? 'النقاط التكوينية'
                      : 'Formative Points'}
                  </p>
                  <p className="text-3xl font-extrabold font-mono-num text-[#A58032] mt-1">
                    {checkpoint.enablePeerAssessment ? peerRecords.length : stats.earnedPoints}
                  </p>
                </div>
              </div>

              {/* Group Standings */}
              {checkpoint.enableGroupWork && (
                <div className="space-y-2.5">
                  <h4 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'نتائج العمل الجماعي في هذه المحطة' : 'Group Work Standings'}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {groups.map((gName, idx) => (
                      <div
                        key={`${gName}_${idx}`}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 flex items-center justify-between"
                      >
                        <span className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                          {gName}
                        </span>
                        <span className="text-sm font-extrabold font-mono-num text-[#A58032]">
                          {groupScores[idx] || 0} {isRtl ? 'نقطة' : 'pts'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Peer Evaluations Log */}
              {checkpoint.enablePeerAssessment && peerRecords.length > 0 && (
                <div className="space-y-2.5">
                  <h4 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'ملخص تقييمات الأقران' : 'Peer Assessment Summary'}
                  </h4>
                  <div className="space-y-2">
                    {peerRecords.map((rec) => {
                      const vals = Object.values(rec.ratings);
                      const avg =
                        vals.length > 0
                          ? (vals.reduce((s, n) => s + n, 0) / vals.length).toFixed(1)
                          : '3.0';
                      return (
                        <div
                          key={rec.id}
                          className="p-3.5 rounded-xl bg-[#FDF9EF] dark:bg-slate-800/80 border border-[#C6A253]/40 space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
                              {rec.reviewer} ← {rec.target}
                              {rec.questionLabel ? ` (${rec.questionLabel})` : ''}
                            </span>
                            <span className="font-mono-num font-bold text-[#A58032]">
                              ★ {avg} / 3
                            </span>
                          </div>
                          {rec.comment && (
                            <p className="text-xs text-slate-600 dark:text-slate-300">
                              “{rec.comment}”
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleRestart}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'إعادة الاختبار التكويني' : 'Retry Checkpoint'}</span>
                </button>

                {onContinueLesson && (
                  <button
                    type="button"
                    onClick={onContinueLesson}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#D8BA75] whitespace-nowrap"
                  >
                    <span>{isRtl ? 'متابعة المرحلة التالية من الدرس' : 'Continue Lesson'}</span>
                    {isRtl ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
