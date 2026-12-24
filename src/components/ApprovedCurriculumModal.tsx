import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpenCheck,
  CopyPlus,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import {
  fetchApprovedCurriculumLessons,
  publishApprovedCurriculumLesson,
  removeApprovedCurriculumLesson,
  type ApprovedCurriculumRecord,
} from '../services/approvedCurriculumService';

interface ApprovedCurriculumModalProps {
  open: boolean;
  lang: AppLanguage;
  isAdmin: boolean;
  currentUid?: string | null;
  currentTeacherName: string;
  currentSchoolName?: string;
  teacherProjects: LessonProject[];
  onClose: () => void;
  onCloneLesson: (item: ApprovedCurriculumRecord) => Promise<void> | void;
}

export const ApprovedCurriculumModal: React.FC<ApprovedCurriculumModalProps> = ({
  open,
  lang,
  isAdmin,
  currentUid,
  currentTeacherName,
  currentSchoolName,
  teacherProjects,
  onClose,
  onCloneLesson,
}) => {
  const isRtl = lang === 'ar';
  const [items, setItems] = useState<ApprovedCurriculumRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [gradeFilter, setGradeFilter] = useState('all');
  const [cloningId, setCloningId] = useState<string | null>(null);
  const [showPublishForm, setShowPublishForm] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [supervisorNotes, setSupervisorNotes] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setFeedbackMsg('');
    void fetchApprovedCurriculumLessons(50)
      .then((list) => {
        if (active) setItems(list);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  const grades = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.grade?.trim()) set.add(i.grade.trim());
    });
    return Array.from(set);
  }, [items]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((item) => {
      if (gradeFilter !== 'all' && (item.grade || '') !== gradeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        (item.grade || '').toLowerCase().includes(q) ||
        (item.summary || '').toLowerCase().includes(q)
      );
    });
  }, [items, searchTerm, gradeFilter]);

  if (!open) return null;

  const readyProjects = teacherProjects.filter((p) => !p.isDemoSample && p.status !== 'archived');

  const handlePublish = async () => {
    if (!isAdmin || !currentUid) return;
    const project = readyProjects.find((p) => p.id === selectedProjectId);
    if (!project) return;
    setPublishing(true);
    setFeedbackMsg('');
    try {
      const created = await publishApprovedCurriculumLesson({
        project,
        supervisorUid: currentUid,
        supervisorName: currentTeacherName,
        authorName: currentTeacherName,
        schoolName: currentSchoolName,
        supervisorNotes,
      });
      setItems((prev) => [created, ...prev.filter((x) => x.id !== created.id)]);
      setShowPublishForm(false);
      setSelectedProjectId('');
      setSupervisorNotes('');
      setFeedbackMsg(
        isRtl ? 'تم اعتماد الدرس ونشره في مكتبة المناهج المعتمدة بنجاح.' : 'Lesson approved and published to curriculum library.'
      );
    } catch {
      setFeedbackMsg(
        isRtl ? 'تعذّر اعتماد الدرس حالياً. تأكّد من صلاحيات المشرف.' : 'Could not publish approved lesson.'
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleDelete = async (itemId: string) => {
    if (!isAdmin) return;
    try {
      await removeApprovedCurriculumLesson(itemId);
      setItems((prev) => prev.filter((x) => x.id !== itemId));
    } catch {
      setFeedbackMsg(isRtl ? 'تعذّر إزالة الدرس المعتمد.' : 'Could not remove curriculum item.');
    }
  };

  const handleClone = async (item: ApprovedCurriculumRecord) => {
    setCloningId(item.id);
    try {
      await onCloneLesson(item);
      onClose();
    } finally {
      setCloningId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-xs"
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'مكتبة المناهج المعتمدة إشرافياً' : 'Supervisor-Approved Curriculum Library'}
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-2">
              <BookOpenCheck className="w-5 h-5 text-[var(--brand-accent-strong)] shrink-0" />
              <span>{isRtl ? 'مكتبة المناهج المعتمدة إشرافياً' : 'Approved Curriculum Library'}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isRtl
                ? 'دروس نموذجية مراجَعة ومعتمدة من الإشراف التربوي — استنسخ أي درس وكيّفه لصفّك بنقرة واحدة.'
                : 'Supervisor-vetted model lessons ready to clone and adapt for your class in one click.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowPublishForm((v) => !v)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132f57]"
              >
                <Plus className="w-4 h-4 text-[#C6A253]" />
                <span>{isRtl ? 'اعتماد درس جديد' : 'Approve a Lesson'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              aria-label={isRtl ? 'إغلاق' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {isAdmin && showPublishForm && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-4 space-y-3">
              <div className="text-xs font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-1.5">
                <Award className="w-4 h-4 text-[var(--brand-accent-strong)]" />
                <span>{isRtl ? 'وسم درس بـ «معتمد إشرافياً» ونشره للمعلّمين' : 'Approve & Publish Model Lesson'}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs font-semibold text-[#0B1F3A] dark:text-white"
                >
                  <option value="">{isRtl ? 'اختر درساً من دروسك الجاهزة...' : 'Select a lesson to approve...'}</option>
                  {readyProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.subject}{p.grade ? ` - ${p.grade}` : ''})
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={supervisorNotes}
                  onChange={(e) => setSupervisorNotes(e.target.value)}
                  placeholder={isRtl ? 'توصية المشرف التربوي (اختياري)...' : 'Supervisor notes (optional)...'}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-xs text-[#0B1F3A] dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPublishForm(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300"
                >
                  {isRtl ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={!selectedProjectId || publishing}
                  onClick={handlePublish}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 disabled:opacity-50"
                >
                  {publishing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isRtl ? 'اعتماد ونشر الآن' : 'Approve & Publish'}</span>
                </button>
              </div>
            </div>
          )}

          {feedbackMsg && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              {feedbackMsg}
            </div>
          )}

          {/* Search & Grade Filter */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={isRtl ? 'ابحث بالعنوان أو المادة أو الصف...' : 'Search by title, subject, or grade...'}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 ps-9 pe-3 py-2.5 text-xs sm:text-sm text-[#0B1F3A] dark:text-white"
              />
            </div>
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold text-[#0B1F3A] dark:text-white"
            >
              <option value="all">{isRtl ? 'كل الصفوف' : 'All Grades'}</option>
              {grades.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs font-bold text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--brand-accent-strong)]" />
              <span>{isRtl ? 'جارٍ تحميل مكتبة المناهج المعتمدة...' : 'Loading approved curriculum...'}</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'لا توجد دروس معتمدة مطابقة حالياً.' : 'No approved curriculum lessons match yet.'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isAdmin
                  ? isRtl
                    ? 'بصفتك مشرفاً/مديراً، يمكنك الضغط على «اعتماد درس جديد» أعلاه لإضافة أول درس نموذجي.'
                    : 'As an admin/supervisor, click "Approve a Lesson" above to publish the first model lesson.'
                  : isRtl
                  ? 'ستظهر هنا الدروس النموذجية فور اعتمادها من المشرف التربوي.'
                  : 'Model lessons will appear here as soon as supervisors approve them.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filtered.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-3 hover:border-[var(--brand-accent-strong)] transition-colors"
                >
                  <div>
                    <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 shrink-0" />
                      <span>{isRtl ? 'معتمد إشرافياً' : 'Supervisor Approved'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        {item.approvedByName}
                      </span>
                    </div>
                    <h3 className="text-sm sm:text-base font-extrabold text-[#0B1F3A] dark:text-white mt-1.5">
                      {item.title}
                    </h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {[
                        item.subject,
                        item.grade,
                        `${item.durationMinutes} ${isRtl ? 'د' : 'min'}`,
                        `${item.slidesCount} ${isRtl ? 'شريحة' : 'slides'}`,
                        `${item.questionsCount} ${isRtl ? 'سؤال' : 'Q'}`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    {item.summary && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-2 line-clamp-2 leading-relaxed">
                        {item.summary}
                      </p>
                    )}
                    {item.supervisorNotes && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        {isRtl ? 'توصية الإشراف:' : 'Supervisor Note:'} {item.supervisorNotes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      disabled={cloningId === item.id}
                      onClick={() => handleClone(item)}
                      className="min-h-[40px] flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#14335e] disabled:opacity-50"
                    >
                      {cloningId === item.id ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#C6A253]" />
                      ) : (
                        <CopyPlus className="w-4 h-4 text-[#C6A253]" />
                      )}
                      <span>{isRtl ? 'استنساخ وتكييف لصفي' : 'Clone & Adapt for My Class'}</span>
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        title={isRtl ? 'إزالة من المكتبة المعتمدة' : 'Remove from library'}
                        aria-label={isRtl ? 'حذف' : 'Delete'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
