import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Edit3,
  ListChecks,
  MapPin,
  Play,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  AppLanguage,
  CompetitionBloomLevel,
  FormativeCollaborationMode,
  FormativePeerCriterion,
  FormativeQuizCheckpoint,
  FormativeQuizQuestion,
  LessonProject,
} from '../types/lesson';
import { FormativeQuizPlayer } from './FormativeQuizPlayer';
import { QuestionDifficultySelector } from './QuestionDifficultySelector';

export interface FormativeBankCandidate {
  uid: string;
  projectTitle: string;
  bloomLevel: string;
  difficulty: 'easy' | 'medium' | 'hard';
  question: string;
  options: string[];
  correctIndex: number;
  feedback: string;
  pageRef?: string;
}

interface FormativeQuizzesBuilderPanelProps {
  project: LessonProject;
  lang: AppLanguage;
  bankPool: FormativeBankCandidate[];
  checkpoints: FormativeQuizCheckpoint[];
  onSaveCheckpoints: (next: FormativeQuizCheckpoint[], notice?: string) => void;
}

function resolveCollaborationMode(
  enablePeer: boolean,
  enableGroup: boolean
): FormativeCollaborationMode {
  if (enablePeer && enableGroup) return 'group_and_peer';
  if (enablePeer) return 'peer_assessment';
  if (enableGroup) return 'group_work';
  return 'individual';
}

function getDefaultPeerCriteria(isRtl: boolean): FormativePeerCriterion[] {
  return isRtl
    ? [
        { id: 'pc_1', label: 'دقة الإجابة ووضوح الفكرة' },
        { id: 'pc_2', label: 'تقديم دليل أو مثال مرتبط بالدرس' },
        { id: 'pc_3', label: 'حسن الحوار والتعاون مع الزملاء' },
      ]
    : [
        { id: 'pc_1', label: 'Accuracy and clarity of the answer' },
        { id: 'pc_2', label: 'Uses evidence or example from the lesson' },
        { id: 'pc_3', label: 'Respectful collaboration and listening' },
      ];
}

export const FormativeQuizzesBuilderPanel: React.FC<FormativeQuizzesBuilderPanelProps> = ({
  project,
  lang,
  bankPool,
  checkpoints,
  onSaveCheckpoints,
}) => {
  const isRtl = lang === 'ar';

  const stageTriggerOptions = useMemo(() => {
    const opts: Array<{ id: string; label: string }> = [
      {
        id: 'opening',
        label: isRtl ? 'بعد الافتتاح والأهداف' : 'After Opening & Objectives',
      },
    ];
    const stages = project.interactiveLesson?.stages || [];
    stages.forEach((st, idx) => {
      opts.push({
        id: `stage_${idx}`,
        label: isRtl
          ? `بعد المرحلة ${idx + 1}: ${st.title}`
          : `After Stage ${idx + 1}: ${st.title}`,
      });
    });
    opts.push({
      id: 'concepts',
      label: isRtl ? 'بعد خريطة المفاهيم والبطاقات' : 'After Concept Map & Flashcards',
    });
    return opts;
  }, [project.interactiveLesson?.stages, isRtl]);

  const [drafts, setDrafts] = useState<FormativeQuizCheckpoint[]>(checkpoints);
  const [activeId, setActiveId] = useState<string | null>(checkpoints[0]?.id || null);
  const [previewMode, setPreviewMode] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [bankSearch, setBankSearch] = useState('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  React.useEffect(() => {
    setDrafts(checkpoints);
    setActiveId((prev) =>
      prev && checkpoints.some((c) => c.id === prev) ? prev : checkpoints[0]?.id || null
    );
    setHasUnsavedChanges(false);
  }, [checkpoints]);

  const activeCheckpoint = useMemo(
    () => drafts.find((c) => c.id === activeId) || null,
    [drafts, activeId]
  );

  const updateDraft = (
    id: string,
    updater: (cp: FormativeQuizCheckpoint) => FormativeQuizCheckpoint
  ) => {
    setDrafts((prev) => prev.map((cp) => (cp.id === id ? updater(cp) : cp)));
    setHasUnsavedChanges(true);
  };

  const createNewCheckpoint = () => {
    const usedStages = new Set(drafts.map((d) => d.triggerAfterScreenId));
    const preferredStage =
      stageTriggerOptions.find((opt) => opt.id.startsWith('stage_') && !usedStages.has(opt.id)) ||
      stageTriggerOptions.find((opt) => !usedStages.has(opt.id)) ||
      stageTriggerOptions[1] ||
      stageTriggerOptions[0];

    const seedQuestions: FormativeQuizQuestion[] = bankPool.slice(0, 2).map((item, idx) => ({
      id: `fq_${Date.now()}_${idx}`,
      question: item.question,
      options: [...item.options],
      correctIndex: item.correctIndex,
      feedback: item.feedback,
      bloomLevel: item.bloomLevel as CompetitionBloomLevel,
      difficulty: item.difficulty || 'medium',
      timeLimitSeconds: 30,
      points: 10,
      pageRef: item.pageRef,
    }));

    const nextIndex = drafts.length + 1;
    const newCp: FormativeQuizCheckpoint = {
      id: `formative_${Date.now()}`,
      title: isRtl
        ? `اختبار تكويني سريع #${nextIndex}`
        : `Quick Formative Check #${nextIndex}`,
      instructions: isRtl
        ? 'محطة تحقق سريعة خلال الدرس لقياس الفهم قبل الانتقال للمرحلة التالية.'
        : 'Short mid-lesson checkpoint to verify understanding before moving on.',
      triggerAfterScreenId: preferredStage.id,
      triggerStageLabel: preferredStage.label,
      collaborationMode: 'peer_assessment',
      enablePeerAssessment: true,
      enableGroupWork: false,
      groupNames: isRtl
        ? ['المجموعة الأولى', 'المجموعة الثانية', 'المجموعة الثالثة']
        : ['Group 1', 'Group 2', 'Group 3'],
      discussionSeconds: 60,
      peerCriteria: getDefaultPeerCriteria(isRtl),
      requirePeerComment: true,
      questions: seedQuestions,
      createdAt: new Date().toISOString(),
    };

    const next = [...drafts, newCp];
    setDrafts(next);
    setActiveId(newCp.id);
    setPreviewMode(false);
    setHasUnsavedChanges(true);
  };

  const deleteCheckpoint = (id: string) => {
    const next = drafts.filter((c) => c.id !== id);
    setDrafts(next);
    if (activeId === id) {
      setActiveId(next[0]?.id || null);
    }
    setHasUnsavedChanges(true);
  };

  const handleSaveAll = () => {
    const cleaned = drafts.map((cp) => ({
      ...cp,
      collaborationMode: resolveCollaborationMode(
        cp.enablePeerAssessment,
        cp.enableGroupWork
      ),
      updatedAt: new Date().toISOString(),
    }));
    onSaveCheckpoints(
      cleaned,
      isRtl
        ? `تم حفظ ${cleaned.length} اختبار(ات) تكوينية ودمجها تلقائيًا داخل مراحل الدرس التفاعلي.`
        : `Saved ${cleaned.length} formative checkpoint(s) and embedded them into the Interactive Lesson.`
    );
    setHasUnsavedChanges(false);
  };

  const toggleBankQuestionInActive = (item: FormativeBankCandidate) => {
    if (!activeCheckpoint) return;
    const exists = activeCheckpoint.questions.some(
      (q) => q.question.trim() === item.question.trim()
    );
    if (exists) {
      updateDraft(activeCheckpoint.id, (cp) => ({
        ...cp,
        questions: cp.questions.filter((q) => q.question.trim() !== item.question.trim()),
      }));
    } else {
      const added: FormativeQuizQuestion = {
        id: `fq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        question: item.question,
        options: [...item.options],
        correctIndex: item.correctIndex,
        feedback: item.feedback,
        bloomLevel: item.bloomLevel as CompetitionBloomLevel,
        difficulty: item.difficulty || 'medium',
        timeLimitSeconds: 30,
        points: 10,
        pageRef: item.pageRef,
      };
      updateDraft(activeCheckpoint.id, (cp) => ({
        ...cp,
        questions: [...cp.questions, added],
      }));
    }
  };

  const addCustomFormativeQuestion = () => {
    if (!activeCheckpoint) return;
    const customQ: FormativeQuizQuestion = {
      id: `fq_custom_${Date.now()}`,
      question: isRtl
        ? 'ما الفكرة الأساسية المستخلصة من هذه المرحلة؟'
        : 'What is the key takeaway from this stage?',
      options: isRtl
        ? ['الإجابة الصحيحة المقترحة', 'خيار بديل أول', 'خيار بديل ثانٍ']
        : ['Correct option', 'Alternative A', 'Alternative B'],
      correctIndex: 0,
      feedback: isRtl
        ? 'أحسنت! هذا المفهوم يربط المرحلة الحالية بما يليها.'
        : 'Well done! This concept connects the current stage to the next.',
      difficulty: 'medium',
      timeLimitSeconds: 30,
      points: 10,
    };
    updateDraft(activeCheckpoint.id, (cp) => ({
      ...cp,
      questions: [...cp.questions, customQ],
    }));
    setEditingQuestionId(customQ.id);
  };

  const filteredBank = useMemo(() => {
    const q = bankSearch.trim().toLowerCase();
    if (!q) return bankPool;
    return bankPool.filter(
      (item) =>
        item.question.toLowerCase().includes(q) ||
        item.options.some((o) => o.toLowerCase().includes(q))
    );
  }, [bankPool, bankSearch]);

  if (previewMode && activeCheckpoint) {
    return (
      <FormativeQuizPlayer
        checkpoint={activeCheckpoint}
        lang={lang}
        onExitPreview={() => setPreviewMode(false)}
      />
    );
  }

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-5">
      {/* Top Action Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-extrabold text-[#A58032]">
              {isRtl ? 'الاختبارات القصيرة التكوينية خلال الدرس' : 'In-Lesson Formative Quizzes'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              {drafts.length} {isRtl ? 'محطات تكوينية' : 'checkpoints'}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {isRtl
              ? 'صمّم محطات تحقق قصيرة تظهر تلقائيًا بين مراحل «الدرس التفاعلي» بدلًا من نهايته، مع تفعيل تقييم الأقران أو العمل الجماعي.'
              : 'Create short formative checkpoints injected directly between Interactive Lesson stages, with optional Peer Assessment or Group Work.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={createNewCheckpoint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#C6A253]/70 bg-[#FDF9EF] dark:bg-slate-800 text-xs font-extrabold text-[#0B1F3A] dark:text-[#E5C97B] hover:bg-[#F8F3E6] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isRtl ? 'إضافة اختبار تكويني جديد' : 'New Formative Quiz'}</span>
          </button>

          {activeCheckpoint && activeCheckpoint.questions.length > 0 && (
            <button
              type="button"
              onClick={() => setPreviewMode(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 text-[#A58032]" />
              <span>{isRtl ? 'معاينة حية' : 'Live Preview'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveAll}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-extrabold whitespace-nowrap transition-colors ${
              hasUnsavedChanges
                ? 'bg-[#0B1F3A] text-white hover:bg-[#132C4E]'
                : 'bg-[#14532D] text-white hover:bg-[#0F3F22]'
            }`}
          >
            <Save className="w-3.5 h-3.5 text-[#E5C97B]" />
            <span>
              {hasUnsavedChanges
                ? isRtl
                  ? 'حفظ وإدراج في الدرس التفاعلي'
                  : 'Save & Embed in Lesson'
                : isRtl
                ? 'محفوظ في الدرس التفاعلي'
                : 'Saved in Lesson'}
            </span>
          </button>
        </div>
      </section>

      {/* Checkpoints Selector Strip */}
      {drafts.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-10 text-center space-y-3">
          <Sparkles className="w-7 h-7 text-[#A58032] mx-auto" />
          <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
            {isRtl
              ? 'لا توجد اختبارات قصيرة تكوينية مضافة خلال الدرس بعد'
              : 'No In-Lesson Formative Quizzes Yet'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            {isRtl
              ? 'أنشئ أول اختبار تكويني وحدد المرحلة التي سيظهر بعدها مباشرة أثناء عرض الدرس التفاعلي، وفعّل العمل الجماعي أو تقييم الأقران.'
              : 'Create your first short checkpoint, pick which lesson stage it follows, and enable Group Work or Peer Assessment.'}
          </p>
          <button
            type="button"
            onClick={createNewCheckpoint}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#132C4E]"
          >
            <Plus className="w-4 h-4 text-[#E5C97B]" />
            <span>{isRtl ? 'إنشاء أول اختبار تكويني خلال الدرس' : 'Create First Formative Quiz'}</span>
          </button>
        </section>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {drafts.map((cp) => {
              const selected = cp.id === activeId;
              return (
                <div
                  key={cp.id}
                  onClick={() => setActiveId(cp.id)}
                  className={`p-4 rounded-xl border-2 cursor-pointer transition-all space-y-2 ${
                    selected
                      ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#F7F9FC] dark:bg-slate-800/80'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100 truncate">
                        {cp.title}
                      </p>
                      <p className="text-[11px] text-[#A58032] font-semibold mt-0.5 flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{cp.triggerStageLabel}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteCheckpoint(cp.id);
                      }}
                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      title={isRtl ? 'حذف الاختبار التكويني' : 'Delete checkpoint'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <span className="font-mono-num font-bold text-[#0B1F3A] dark:text-slate-200">
                      {cp.questions.length} {isRtl ? 'أسئلة' : 'Qs'}
                    </span>
                    {cp.enableGroupWork && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-bold">
                        <Users className="w-3 h-3" />
                        <span>{isRtl ? 'عمل جماعي' : 'Group Work'}</span>
                      </span>
                    )}
                    {cp.enablePeerAssessment && (
                      <span className="inline-flex items-center gap-1 text-[#A58032] font-bold">
                        <UserCheck className="w-3 h-3" />
                        <span>{isRtl ? 'تقييم أقران' : 'Peer Review'}</span>
                      </span>
                    )}
                    {!cp.enableGroupWork && !cp.enablePeerAssessment && (
                      <span>{isRtl ? 'فردي سريع' : 'Individual'}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Checkpoint Editor */}
          {activeCheckpoint && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column (6 cols): Timing + Peer Assessment + Group Work */}
              <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 space-y-5">
                <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                  <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl
                      ? '01. توقيت الظهور خلال الدرس وخيارات التعاون'
                      : '01. Mid-Lesson Placement & Collaboration'}
                  </h3>
                </div>

                {/* Title & Placement */}
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl ? 'عنوان الاختبار التكويني' : 'Checkpoint Title'}
                    </label>
                    <input
                      type="text"
                      value={activeCheckpoint.title}
                      onChange={(e) =>
                        updateDraft(activeCheckpoint.id, (cp) => ({
                          ...cp,
                          title: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl
                        ? 'موضع الظهور خلال الدرس التفاعلي (بدلاً من نهايته)'
                        : 'Appear During Lesson Right After'}
                    </label>
                    <select
                      value={activeCheckpoint.triggerAfterScreenId}
                      onChange={(e) => {
                        const chosen = stageTriggerOptions.find((o) => o.id === e.target.value);
                        updateDraft(activeCheckpoint.id, (cp) => ({
                          ...cp,
                          triggerAfterScreenId: e.target.value,
                          triggerStageLabel: chosen?.label || e.target.value,
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100"
                    >
                      {stageTriggerOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl ? 'توجيه مختصر للطلبة (اختياري)' : 'Brief Student Instructions (Optional)'}
                    </label>
                    <input
                      type="text"
                      value={activeCheckpoint.instructions || ''}
                      onChange={(e) =>
                        updateDraft(activeCheckpoint.id, (cp) => ({
                          ...cp,
                          instructions: e.target.value,
                        }))
                      }
                      placeholder={
                        isRtl
                          ? 'مثال: ناقشوا السؤال مع زميلكم لمدة دقيقة ثم قيّموا إجابة المجموعة المجاورة...'
                          : 'e.g., Discuss in pairs for 1 minute, then evaluate a peer answer...'
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200"
                    />
                  </div>
                </div>

                {/* Collaboration Toggles */}
                <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl
                      ? 'خيارات التفاعل التربوي (يمكن تفعيل خيار واحد أو كليهما معًا):'
                      : 'Interactive Classroom Modes (enable one or combine both):'}
                  </p>

                  {/* Peer Assessment Toggle Card */}
                  <div
                    className={`rounded-xl border p-4 space-y-3 transition-colors ${
                      activeCheckpoint.enablePeerAssessment
                        ? 'border-[#C6A253] bg-[#FDF9EF] dark:bg-slate-800/80'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900'
                    }`}
                  >
                    <label className="flex items-start justify-between gap-3 cursor-pointer">
                      <div className="flex items-start gap-2.5">
                        <UserCheck className="w-4 h-4 text-[#A58032] shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                            {isRtl ? 'تفعيل تقييم الأقران (Peer Assessment)' : 'Enable Peer Assessment'}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                            {isRtl
                              ? 'يتيح للطلبة تقييم إجابات زملائهم وفق معايير تربوية واضحة وكتابة ملاحظة بنّاءة.'
                              : 'Students review classmates’ answers using rubric criteria and constructive feedback.'}
                          </p>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={activeCheckpoint.enablePeerAssessment}
                        onChange={(e) =>
                          updateDraft(activeCheckpoint.id, (cp) => ({
                            ...cp,
                            enablePeerAssessment: e.target.checked,
                            peerCriteria:
                              cp.peerCriteria.length > 0
                                ? cp.peerCriteria
                                : getDefaultPeerCriteria(isRtl),
                          }))
                        }
                        className="mt-0.5 w-4 h-4 accent-[#0B1F3A]"
                      />
                    </label>

                    {activeCheckpoint.enablePeerAssessment && (
                      <div className="space-y-2 pt-2 border-t border-[#C6A253]/30">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            {isRtl ? 'معايير بطاقة تقييم الأقران:' : 'Peer Review Rubric Criteria:'}
                          </span>
                          {activeCheckpoint.peerCriteria.length < 5 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(activeCheckpoint.id, (cp) => ({
                                  ...cp,
                                  peerCriteria: [
                                    ...cp.peerCriteria,
                                    {
                                      id: `pc_${Date.now()}`,
                                      label: isRtl ? 'معيار تقييم جديد' : 'New rubric criterion',
                                    },
                                  ],
                                }))
                              }
                              className="text-[11px] font-bold text-[#A58032] hover:underline"
                            >
                              {isRtl ? '+ إضافة معيار' : '+ Add criterion'}
                            </button>
                          )}
                        </div>
                        {activeCheckpoint.peerCriteria.map((crit, cIdx) => (
                          <div key={crit.id} className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={crit.label}
                              onChange={(e) =>
                                updateDraft(activeCheckpoint.id, (cp) => ({
                                  ...cp,
                                  peerCriteria: cp.peerCriteria.map((item, i) =>
                                    i === cIdx ? { ...item, label: e.target.value } : item
                                  ),
                                }))
                              }
                              className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
                            />
                            {activeCheckpoint.peerCriteria.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft(activeCheckpoint.id, (cp) => ({
                                    ...cp,
                                    peerCriteria: cp.peerCriteria.filter((_, i) => i !== cIdx),
                                  }))
                                }
                                className="p-1 text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                        <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300 pt-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={activeCheckpoint.requirePeerComment !== false}
                            onChange={(e) =>
                              updateDraft(activeCheckpoint.id, (cp) => ({
                                ...cp,
                                requirePeerComment: e.target.checked,
                              }))
                            }
                            className="accent-[#0B1F3A]"
                          />
                          <span>
                            {isRtl
                              ? 'إظهار حقل الملاحظة التشجيعية للزميل'
                              : 'Include constructive peer comment field'}
                          </span>
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Group Work Toggle Card */}
                  <div
                    className={`rounded-xl border p-4 space-y-3 transition-colors ${
                      activeCheckpoint.enableGroupWork
                        ? 'border-emerald-500/60 bg-emerald-50/50 dark:bg-emerald-950/20'
                        : 'border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900'
                    }`}
                  >
                    <label className="flex items-start justify-between gap-3 cursor-pointer">
                      <div className="flex items-start gap-2.5">
                        <Users className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                            {isRtl ? 'تفعيل العمل الجماعي (Group Work)' : 'Enable Collaborative Group Work'}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                            {isRtl
                              ? 'يوفّر مؤقت نقاش جماعي وتقسيم الصف إلى مجموعات مع لوحة نقاط فورية لكل مجموعة.'
                              : 'Adds a group discussion timer, classroom team switcher, and live group score tracking.'}
                          </p>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={activeCheckpoint.enableGroupWork}
                        onChange={(e) =>
                          updateDraft(activeCheckpoint.id, (cp) => ({
                            ...cp,
                            enableGroupWork: e.target.checked,
                          }))
                        }
                        className="mt-0.5 w-4 h-4 accent-emerald-700"
                      />
                    </label>

                    {activeCheckpoint.enableGroupWork && (
                      <div className="space-y-3 pt-2 border-t border-emerald-200/70 dark:border-emerald-900/50">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            <Clock className="w-3.5 h-3.5 text-emerald-700" />
                            <span>{isRtl ? 'مدة النقاش الجماعي:' : 'Discussion Timer:'}</span>
                          </span>
                          <select
                            value={activeCheckpoint.discussionSeconds}
                            onChange={(e) =>
                              updateDraft(activeCheckpoint.id, (cp) => ({
                                ...cp,
                                discussionSeconds: Number(e.target.value),
                              }))
                            }
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold font-mono-num text-[#0B1F3A] dark:text-slate-100"
                          >
                            {[30, 45, 60, 90, 120].map((sec) => (
                              <option key={sec} value={sec}>
                                {sec} {isRtl ? 'ثانية' : 'seconds'}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                              {isRtl ? 'أسماء المجموعات (2 إلى 4):' : 'Group Names (2–4):'}
                            </span>
                            {activeCheckpoint.groupNames.length < 4 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft(activeCheckpoint.id, (cp) => ({
                                    ...cp,
                                    groupNames: [
                                      ...cp.groupNames,
                                      isRtl
                                        ? `المجموعة ${cp.groupNames.length + 1}`
                                        : `Group ${cp.groupNames.length + 1}`,
                                    ],
                                  }))
                                }
                                className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                              >
                                {isRtl ? '+ إضافة مجموعة' : '+ Add group'}
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {activeCheckpoint.groupNames.map((gName, gIdx) => (
                              <div key={gIdx} className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={gName}
                                  onChange={(e) =>
                                    updateDraft(activeCheckpoint.id, (cp) => ({
                                      ...cp,
                                      groupNames: cp.groupNames.map((n, i) =>
                                        i === gIdx ? e.target.value : n
                                      ),
                                    }))
                                  }
                                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100"
                                />
                                {activeCheckpoint.groupNames.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateDraft(activeCheckpoint.id, (cp) => ({
                                        ...cp,
                                        groupNames: cp.groupNames.filter((_, i) => i !== gIdx),
                                      }))
                                    }
                                    className="p-1 text-slate-400 hover:text-rose-600"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>

              {/* Right Column (6 cols): Short Questions Curated + Bank Quick-Pick */}
              <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                      {isRtl
                        ? `02. أسئلة الاختبار التكويني القصير (${activeCheckpoint.questions.length})`
                        : `02. Short Formative Questions (${activeCheckpoint.questions.length})`}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {isRtl
                        ? 'يُفضّل اختيار 1 إلى 4 أسئلة مركّزة حتى لا يطول التوقف خلال الدرس.'
                        : 'Recommended 1–4 focused questions for a crisp mid-lesson check.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={addCustomFormativeQuestion}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#E5C97B]" />
                    <span>{isRtl ? 'سؤال يدوي' : 'Custom Question'}</span>
                  </button>
                </div>

                {/* Selected Formative Questions */}
                <div className="space-y-2.5">
                  {activeCheckpoint.questions.length === 0 ? (
                    <div className="p-5 rounded-xl bg-[#F7F9FC] dark:bg-slate-800/50 border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                      {isRtl
                        ? 'اختر سؤالًا أو أكثر من بنك الأسئلة أدناه أو أضف سؤالًا يدويًا.'
                        : 'Pick questions from the Question Bank below or add a custom question.'}
                    </div>
                  ) : (
                    activeCheckpoint.questions.map((q, idx) => {
                      const isEditing = editingQuestionId === q.id;
                      return (
                        <div
                          key={q.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800/60 p-3 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 leading-snug flex-1 min-w-0">
                              <span className="font-mono-num text-[#A58032] me-1">{idx + 1}.</span>
                              {q.question}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <QuestionDifficultySelector
                                value={q.difficulty}
                                onChange={(next) =>
                                  updateDraft(activeCheckpoint.id, (cp) => ({
                                    ...cp,
                                    questions: cp.questions.map((item) =>
                                      item.id === q.id ? { ...item, difficulty: next } : item
                                    ),
                                  }))
                                }
                                lang={lang}
                                size="xs"
                              />
                              <button
                                type="button"
                                onClick={() => setEditingQuestionId(isEditing ? null : q.id)}
                                className={`p-1 rounded ${
                                  isEditing
                                    ? 'bg-[#0B1F3A] text-white'
                                    : 'text-[#0B1F3A] dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700'
                                }`}
                                title={isRtl ? 'تعديل' : 'Edit'}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft(activeCheckpoint.id, (cp) => ({
                                    ...cp,
                                    questions: cp.questions.filter((item) => item.id !== q.id),
                                  }))
                                }
                                className="p-1 rounded text-slate-400 hover:text-rose-600"
                                title={isRtl ? 'إزالة' : 'Remove'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {isEditing && (
                            <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2.5 bg-white dark:bg-slate-900 p-3 rounded-lg">
                              <textarea
                                rows={2}
                                value={q.question}
                                onChange={(e) =>
                                  updateDraft(activeCheckpoint.id, (cp) => ({
                                    ...cp,
                                    questions: cp.questions.map((item) =>
                                      item.id === q.id
                                        ? { ...item, question: e.target.value }
                                        : item
                                    ),
                                  }))
                                }
                                className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
                              />

                              <div className="space-y-1.5">
                                {q.options.map((opt, oi) => (
                                  <div key={oi} className="flex items-center gap-2">
                                    <input
                                      type="radio"
                                      name={`fq_correct_${q.id}`}
                                      checked={q.correctIndex === oi}
                                      onChange={() =>
                                        updateDraft(activeCheckpoint.id, (cp) => ({
                                          ...cp,
                                          questions: cp.questions.map((item) =>
                                            item.id === q.id
                                              ? { ...item, correctIndex: oi }
                                              : item
                                          ),
                                        }))
                                      }
                                      className="accent-emerald-700"
                                    />
                                    <input
                                      type="text"
                                      value={opt}
                                      onChange={(e) =>
                                        updateDraft(activeCheckpoint.id, (cp) => ({
                                          ...cp,
                                          questions: cp.questions.map((item) => {
                                            if (item.id !== q.id) return item;
                                            const nextOpts = [...item.options];
                                            nextOpts[oi] = e.target.value;
                                            return { ...item, options: nextOpts };
                                          }),
                                        }))
                                      }
                                      className="flex-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#0B1F3A] dark:text-slate-100"
                                    />
                                  </div>
                                ))}
                              </div>

                              <input
                                type="text"
                                value={q.feedback}
                                onChange={(e) =>
                                  updateDraft(activeCheckpoint.id, (cp) => ({
                                    ...cp,
                                    questions: cp.questions.map((item) =>
                                      item.id === q.id
                                        ? { ...item, feedback: e.target.value }
                                        : item
                                    ),
                                  }))
                                }
                                placeholder={
                                  isRtl ? 'التغذية الراجعة التكوينية الفورية...' : 'Instant formative feedback...'
                                }
                                className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Quick Pick from Question Bank */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                      <ListChecks className="w-3.5 h-3.5 text-[#A58032]" />
                      <span>
                        {isRtl ? 'انتقاء سريع من بنك الأسئلة' : 'Quick Pick from Question Bank'}
                      </span>
                    </span>
                    <div className="relative flex-1 max-w-[220px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
                      <input
                        type="text"
                        value={bankSearch}
                        onChange={(e) => setBankSearch(e.target.value)}
                        placeholder={isRtl ? 'تصفية الأسئلة...' : 'Filter...'}
                        className="w-full ps-8 pe-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#0B1F3A] dark:text-slate-100"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5 max-h-[260px] overflow-y-auto pe-1">
                    {filteredBank.map((item) => {
                      const picked = activeCheckpoint.questions.some(
                        (q) => q.question.trim() === item.question.trim()
                      );
                      return (
                        <button
                          key={item.uid}
                          type="button"
                          onClick={() => toggleBankQuestionInActive(item)}
                          className={`w-full text-start p-2.5 rounded-lg border transition-colors flex items-start gap-2.5 ${
                            picked
                              ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#F7F9FC] dark:bg-slate-800'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 mt-0.5 rounded border flex items-center justify-center shrink-0 ${
                              picked
                                ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {picked && <Check className="w-3 h-3" />}
                          </span>
                          <span className="text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 leading-snug">
                            {item.question}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
};
