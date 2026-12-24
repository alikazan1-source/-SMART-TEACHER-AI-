import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bot,
  Check,
  Copy,
  FileText,
  Loader2,
  NotebookPen,
  RotateCcw,
  Send,
  Sparkles,
  User,
} from 'lucide-react';
import type {
  AppLanguage,
  LessonAssistantMessage,
  LessonProject,
} from '../types/lesson';
import { apiAskLessonAssistant, type LessonAssistantPayload } from '../services/apiClient';
import { BidiChatText, resolveChatTextDir } from './BidiChatText';

interface LessonSmartAssistantChatProps {
  project: LessonProject;
  lang: AppLanguage;
  onInsertTeacherNote?: (notes: string[]) => Promise<void> | void;
}

const STORAGE_PREFIX = 'smart_teacher_lesson_assistant_v1_';

function loadSavedChat(projectId: string): LessonAssistantMessage[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${projectId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m) =>
          m &&
          typeof m.id === 'string' &&
          (m.role === 'teacher' || m.role === 'assistant') &&
          typeof m.text === 'string'
      )
      .slice(-24);
  } catch {
    return [];
  }
}

function saveChat(projectId: string, messages: LessonAssistantMessage[]): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${projectId}`, JSON.stringify(messages.slice(-24)));
  } catch {
    // Ignore storage quota issues
  }
}

function buildKnowledgeBasePayload(project: LessonProject): LessonAssistantPayload['knowledgeBase'] {
  const analysis = project.analysis;
  const plan = project.lessonPlan;
  const qb = project.questionBank || [];

  const sampleQuestions = qb
    .filter((q) => Boolean(q?.question))
    .slice(0, 12)
    .map((q) =>
      `${q.question}${q.answer ? ` — ${q.answer}` : ''}${q.pageRef ? ` (${q.pageRef})` : ''}`.slice(
        0,
        340
      )
    );

  return {
    summary: analysis?.summary?.slice(0, 3400) || undefined,
    sourceVerificationNote: analysis?.sourceVerificationNote?.slice(0, 750) || undefined,
    mainIdeas: (analysis?.mainIdeas || [])
      .map((m) =>
        `${m.title}${m.details ? `: ${m.details}` : ''}${m.pageRef ? ` [${m.pageRef}]` : ''}`.slice(
          0,
          380
        )
      )
      .slice(0, 18),
    concepts: (analysis?.concepts || []).slice(0, 22).map((c) => ({
      term: (c.term || '').slice(0, 170),
      definition: (c.definition || '').slice(0, 480),
      pageRef: c.pageRef ? c.pageRef.slice(0, 70) : undefined,
    })),
    examples: (analysis?.examples || [])
      .map((e) =>
        `${e.text}${e.context ? ` (${e.context})` : ''}${e.pageRef ? ` [${e.pageRef}]` : ''}`.slice(
          0,
          380
        )
      )
      .slice(0, 14),
    quotes: (analysis?.quotes || [])
      .map((q) =>
        `${q.text}${q.note ? ` — ${q.note}` : ''}${q.pageRef ? ` [${q.pageRef}]` : ''}`.slice(
          0,
          480
        )
      )
      .slice(0, 14),
    sourceQuestions: (analysis?.sourceQuestions || [])
      .map((sq) => `${sq.question}${sq.pageRef ? ` [${sq.pageRef}]` : ''}`.slice(0, 380))
      .slice(0, 14),
    pageReferences: (analysis?.pageReferences || [])
      .map((p) =>
        `${p.pageLabel || `ص ${p.pageNumber}`}: ${p.sectionTitle}${
          p.keyTopics?.length ? ` (${p.keyTopics.slice(0, 3).join('، ')})` : ''
        }`.slice(0, 220)
      )
      .slice(0, 18),
    objectives: (plan?.objectives || [])
      .map((o) => `${o.text}${o.pageRef ? ` [${o.pageRef}]` : ''}`.slice(0, 330))
      .slice(0, 14),
    warmUpHook: plan?.warmUp?.hook?.slice(0, 580) || undefined,
    contentStages: (plan?.contentStages || []).slice(0, 10).map((s) => ({
      title: (s.title || '').slice(0, 190),
      summary: (s.summary || '').slice(0, 580),
      pageRef: s.pageRef ? s.pageRef.slice(0, 70) : undefined,
    })),
    activities: (plan?.activities || [])
      .map((a) => `${a.title} (${a.minutes} د): ${a.instructions}`.slice(0, 330))
      .slice(0, 12),
    teacherNotes: (plan?.officialPrepForm?.teacherNotes || [])
      .map((n) => n.slice(0, 380))
      .slice(0, 16),
    sampleQuestions,
  };
}

export const LessonSmartAssistantChat: React.FC<LessonSmartAssistantChatProps> = ({
  project,
  lang,
  onInsertTeacherNote,
}) => {
  const isRtl = lang === 'ar';
  const [messages, setMessages] = useState<LessonAssistantMessage[]>(() =>
    loadSavedChat(project.id)
  );
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [insertedId, setInsertedId] = useState<string | null>(null);
  const [insertingId, setInsertingId] = useState<string | null>(null);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setMessages(loadSavedChat(project.id));
    setErrorText(null);
  }, [project.id]);

  useEffect(() => {
    saveChat(project.id, messages);
  }, [project.id, messages]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  const knowledgeStats = useMemo(() => {
    const conceptsCount = project.analysis?.concepts?.length || 0;
    const quotesCount = project.analysis?.quotes?.length || 0;
    const ideasCount = project.analysis?.mainIdeas?.length || 0;
    const objectivesCount = project.lessonPlan?.objectives?.length || 0;
    const pagesCount = project.sourceFile?.pageCount || project.analysis?.pageReferences?.length || 0;
    return { conceptsCount, quotesCount, ideasCount, objectivesCount, pagesCount };
  }, [project]);

  const starterQuestions = useMemo(() => {
    if (isRtl) {
      return [
        'لخّص أهم الأفكار والمفاهيم والشواهد الواردة في ملف الدرس المرفوع',
        'ما أصعب مفهوم في هذا الدرس، وكيف أشرحه للطلاب بأسلوب مبسّط؟',
        'اقترح أسئلة متوقعة قد يطرحها الطلاب أثناء الحصة مع إجاباتها من ملف الدرس',
        'اقترح نشاطًا صفيًا سريعًا (5 دقائق) يربط محتوى الملف بواقع الطلاب',
      ];
    }
    return [
      'Summarize the key concepts, ideas, and evidence in the uploaded lesson file',
      'Which concept in this lesson is hardest, and how can I simplify it for students?',
      'What questions might students ask during class, with answers grounded in the file?',
      'Suggest a quick 5-minute classroom activity tied to the uploaded material',
    ];
  }, [isRtl]);

  const handleSend = async (overrideQuestion?: string) => {
    const cleanQuestion = (overrideQuestion ?? input).trim();
    if (!cleanQuestion || sending) return;

    setErrorText(null);
    const teacherMsg: LessonAssistantMessage = {
      id: `m_t_${Date.now()}`,
      role: 'teacher',
      text: cleanQuestion,
      createdAt: new Date().toISOString(),
    };

    const historySnapshot = messages.slice(-10).map((m) => ({
      role: m.role,
      text: m.text.slice(0, 1900),
    }));

    setMessages((prev) => [...prev, teacherMsg]);
    if (!overrideQuestion) setInput('');
    setSending(true);

    try {
      const response = await apiAskLessonAssistant({
        lessonTitle: project.title,
        subject: project.subject,
        stage: project.stage,
        grade: project.grade,
        durationMinutes: project.durationMinutes,
        language: lang,
        sourceFileName: project.sourceFile?.name,
        sourcePageCount: project.sourceFile?.pageCount,
        knowledgeBase: buildKnowledgeBasePayload(project),
        history: historySnapshot,
        question: cleanQuestion,
      });

      const assistantMsg: LessonAssistantMessage = {
        id: `m_a_${Date.now()}`,
        role: 'assistant',
        text: response.reply,
        citations: response.citations,
        suggestedFollowUps: response.suggestedFollowUps,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر الاتصال بمساعد الحصة الذكي حاليًا.'
          : 'Could not reach the Smart Lesson Assistant right now.';
      setErrorText(msg);
      // Roll back the unsent message into the input so the teacher never loses their question
      setMessages((prev) => prev.filter((m) => m.id !== teacherMsg.id));
      if (!overrideQuestion) setInput(cleanQuestion);
    } finally {
      setSending(false);
    }
  };

  const handleCopy = async (msg: LessonAssistantMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleInsertToPlanNotes = async (msg: LessonAssistantMessage) => {
    if (!onInsertTeacherNote || insertingId) return;
    setInsertingId(msg.id);
    try {
      const lines = msg.text
        .split('\n')
        .map((line) => line.replace(/^[\s•\-–—*]+/, '').trim())
        .filter(Boolean)
        .slice(0, 5);
      const formatted = lines.length > 0 ? lines : [msg.text.trim()];
      await onInsertTeacherNote(formatted);
      setInsertedId(msg.id);
      window.setTimeout(() => setInsertedId((prev) => (prev === msg.id ? null : prev)), 2600);
    } finally {
      setInsertingId(null);
    }
  };

  const handleClearChat = () => {
    setMessages([]);
    setErrorText(null);
    try {
      localStorage.removeItem(`${STORAGE_PREFIX}${project.id}`);
    } catch {
      // Ignore
    }
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden flex flex-col"
    >
      {/* Top Grounded Knowledge Base Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-tight">
              {isRtl ? 'مساعد الحصة الذكي' : 'Smart Lesson Assistant'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {isRtl
                ? 'يجيب عن تساؤلاتك أثناء التحضير بالاستناد المباشر إلى ملفات الدرس المرفوعة وخطته.'
                : 'Answers lesson-prep questions grounded directly in your uploaded files and lesson plan.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              disabled={sending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {isRtl ? 'محادثة جديدة' : 'New chat'}
            </button>
          )}
        </div>
      </div>

      {/* Knowledge Base Context Strip (No Pills — Clean Inline Typography) */}
      <div className="px-5 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5 font-semibold text-teal-800 dark:text-teal-300">
          <FileText className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate max-w-[260px]">
            {project.sourceFile?.name ||
              (isRtl ? 'محتوى الدرس المرفوع' : 'Uploaded lesson source')}
          </span>
        </span>
        {knowledgeStats.pagesCount > 0 && (
          <span className="tabular-nums">
            {isRtl ? `${knowledgeStats.pagesCount} صفحات مرجعية` : `${knowledgeStats.pagesCount} pages`}
          </span>
        )}
        <span className="tabular-nums">
          {isRtl ? `${knowledgeStats.conceptsCount} مصطلح` : `${knowledgeStats.conceptsCount} concepts`}
        </span>
        <span className="tabular-nums">
          {isRtl ? `${knowledgeStats.quotesCount} شاهد ونص` : `${knowledgeStats.quotesCount} quotes`}
        </span>
        <span className="tabular-nums">
          {isRtl ? `${knowledgeStats.objectivesCount} أهداف` : `${knowledgeStats.objectivesCount} objectives`}
        </span>
      </div>

      {/* Chat Messages Area */}
      <div className="p-5 space-y-4 min-h-[380px] max-h-[540px] overflow-y-auto bg-slate-50/40 dark:bg-slate-950/30">
        {messages.length === 0 ? (
          <div className="py-6 max-w-2xl mx-auto text-center space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 flex items-center justify-center mx-auto">
              <Sparkles className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isRtl
                  ? `اسألني أي شيء حول درس «${project.title}»`
                  : `Ask anything about "${project.title}"`}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                {isRtl
                  ? 'أعتمد على ملف الدرس المرفوع، المفاهيم، الشواهد، الأهداف، والأنشطة لمساعدتك على التحضير الفعّال.'
                  : 'I use your uploaded lesson material, concepts, quotes, objectives, and activities to assist your prep.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-start">
              {starterQuestions.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSend(q)}
                  disabled={sending}
                  className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-teal-500 dark:hover:border-teal-600 hover:bg-teal-50/40 dark:hover:bg-teal-950/20 text-xs font-medium text-slate-800 dark:text-slate-200 leading-relaxed transition text-start cursor-pointer disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const isTeacher = msg.role === 'teacher';
            const msgDir = resolveChatTextDir(msg.text, isRtl);
            const isArabicBubble = msgDir === 'rtl';
            return (
              <div
                key={msg.id}
                className={`flex gap-2.5 sm:gap-3 ${isTeacher ? 'flex-row-reverse' : 'flex-row'}`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    isTeacher
                      ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900'
                      : 'bg-teal-700 text-white'
                  }`}
                >
                  {isTeacher ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
                </div>

                <div
                  dir={msgDir}
                  className={`max-w-[88%] sm:max-w-[85%] rounded-2xl px-3.5 sm:px-4 py-3 text-sm ${
                    isArabicBubble ? 'text-right' : 'text-left'
                  } ${
                    isTeacher
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-te-sm'
                      : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 shadow-xs rounded-ts-sm'
                  }`}
                >
                  <BidiChatText text={msg.text} defaultRtl={isRtl} />

                  {/* Citations from uploaded lesson files */}
                  {!isTeacher && msg.citations && msg.citations.length > 0 && (
                    <div
                      dir={isRtl ? 'rtl' : 'ltr'}
                      className={`mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 ${
                        isRtl ? 'text-right' : 'text-left'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-teal-800 dark:text-teal-300 mb-1">
                        <BookOpen className="w-3.5 h-3.5 shrink-0" />
                        <span>{isRtl ? 'المراجع المستخدمة من ملف الدرس:' : 'Grounded references:'}</span>
                      </div>
                      <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                        {msg.citations.map((c, cIdx) => {
                          const cDir = resolveChatTextDir(c, isRtl);
                          return (
                            <li
                              key={cIdx}
                              dir={cDir}
                              className={`leading-relaxed ${
                                cDir === 'rtl' ? 'text-right chat-arabic-rtl' : 'text-left'
                              }`}
                            >
                              • {c}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {/* Assistant message actions */}
                  {!isTeacher && (
                    <div
                      dir={isRtl ? 'rtl' : 'ltr'}
                      className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => handleCopy(msg)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>{isRtl ? 'تم النسخ' : 'Copied'}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>{isRtl ? 'نسخ' : 'Copy'}</span>
                          </>
                        )}
                      </button>

                      {onInsertTeacherNote && (
                        <button
                          type="button"
                          onClick={() => handleInsertToPlanNotes(msg)}
                          disabled={insertingId === msg.id}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 transition cursor-pointer disabled:opacity-50"
                        >
                          {insertingId === msg.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : insertedId === msg.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <NotebookPen className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {insertedId === msg.id
                              ? isRtl
                                ? 'أُدرجت في ملاحظات المعلم'
                                : 'Added to Teacher Notes'
                              : isRtl
                              ? 'إدراج في ملاحظات المعلم'
                              : 'Insert into Teacher Notes'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Suggested follow-ups */}
                  {!isTeacher &&
                    msg.suggestedFollowUps &&
                    msg.suggestedFollowUps.length > 0 &&
                    msg.id === messages[messages.length - 1]?.id && (
                      <div
                        dir={isRtl ? 'rtl' : 'ltr'}
                        className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5"
                      >
                        {msg.suggestedFollowUps.map((followUp, fIdx) => {
                          const fDir = resolveChatTextDir(followUp, isRtl);
                          return (
                            <button
                              key={fIdx}
                              type="button"
                              dir={fDir}
                              onClick={() => handleSend(followUp)}
                              disabled={sending}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-teal-50 dark:hover:bg-teal-950/50 hover:text-teal-800 dark:hover:text-teal-300 transition cursor-pointer disabled:opacity-50 ${
                                fDir === 'rtl' ? 'text-right chat-arabic-rtl' : 'text-left'
                              }`}
                            >
                              {followUp}
                            </button>
                          );
                        })}
                      </div>
                    )}
                </div>
              </div>
            );
          })
        )}

        {sending && (
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div className="rounded-2xl px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
              <span>
                {isRtl
                  ? 'جارٍ البحث في ملفات الدرس وصياغة الإجابة...'
                  : 'Searching your lesson files and drafting an answer...'}
              </span>
            </div>
          </div>
        )}

        <div ref={listEndRef} />
      </div>

      {/* Error Notice */}
      {errorText && (
        <div className="mx-5 mb-2 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorText}</span>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-end gap-2.5"
      >
        <textarea
          ref={textareaRef}
          rows={2}
          dir={resolveChatTextDir(input, isRtl)}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder={
            isRtl
              ? 'اكتب سؤالك لمساعد الحصة الذكي حول ملف الدرس أو خطة التحضير...'
              : 'Ask the Smart Lesson Assistant about your uploaded file or lesson plan...'
          }
          maxLength={1500}
          disabled={sending}
          className={`flex-1 resize-none rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600 ${
            resolveChatTextDir(input, isRtl) === 'rtl' ? 'text-right chat-arabic-rtl' : 'text-left'
          }`}
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="h-11 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-1.5 transition shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {sending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Send className={`w-4 h-4 ${isRtl ? '-scale-x-100' : ''}`} />
          )}
          <span>{isRtl ? 'إرسال' : 'Send'}</span>
        </button>
      </form>
    </div>
  );
};
