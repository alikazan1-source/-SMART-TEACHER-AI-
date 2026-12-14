import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Hash,
  Loader2,
  Plus,
  Save,
  ShieldAlert,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { apiAdminCreateTeacher } from '../services/apiClient';
import { updateTeacherDirectoryEntry } from '../services/adminService';
import type { AppLanguage, TeacherDirectoryEntry, TeacherProfile } from '../types/lesson';

export interface AdminAddTeacherPanelProps {
  lang: AppLanguage;
  existingDirectory: TeacherDirectoryEntry[];
  editingEntry: TeacherDirectoryEntry | null;
  prefillUser: TeacherProfile | null;
  onCancelEditOrPrefill: () => void;
  onTeacherSaved: (message: string) => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const AdminAddTeacherPanel: React.FC<AdminAddTeacherPanelProps> = ({
  lang,
  existingDirectory,
  editingEntry,
  prefillUser,
  onCancelEditOrPrefill,
  onTeacherSaved,
}) => {
  const isRtl = lang === 'ar';

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [autoGenerateFileNumber, setAutoGenerateFileNumber] = useState(true);
  const [filePrefix, setFilePrefix] = useState('TCH');
  const [manualFileNumber, setManualFileNumber] = useState('');
  const [department, setDepartment] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [planTier, setPlanTier] = useState<'starter' | 'pro' | 'institution'>('starter');
  const [status, setStatus] = useState<'active' | 'suspended'>('active');
  const [notes, setNotes] = useState('');
  const [linkedUid, setLinkedUid] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [lastIssued, setLastIssued] = useState<{
    fullName: string;
    email: string;
    fileNumber: string;
  } | null>(null);
  const [copiedIssued, setCopiedIssued] = useState(false);

  // Sync incoming edit entry or prefill user
  useEffect(() => {
    setError('');
    if (editingEntry) {
      setFullName(editingEntry.fullName);
      setEmail(editingEntry.email);
      setAutoGenerateFileNumber(false);
      setManualFileNumber(editingEntry.fileNumber);
      setDepartment(editingEntry.department || '');
      setSchoolName(editingEntry.schoolName || '');
      setPlanTier(editingEntry.planTier);
      setStatus(editingEntry.status);
      setNotes(editingEntry.notes || '');
      setLinkedUid(editingEntry.linkedUid || '');
      setLastIssued(null);
    } else if (prefillUser) {
      setFullName(prefillUser.displayName || '');
      setEmail(prefillUser.email || '');
      setAutoGenerateFileNumber(true);
      setManualFileNumber(prefillUser.fileNumber || '');
      setDepartment(prefillUser.specialty || '');
      setSchoolName(prefillUser.schoolName || '');
      setPlanTier(prefillUser.planTier || 'starter');
      setStatus(prefillUser.accountStatus || 'active');
      setNotes('');
      setLinkedUid(prefillUser.uid);
      setLastIssued(null);
    }
  }, [editingEntry, prefillUser]);

  const resetForm = () => {
    setFullName('');
    setEmail('');
    setAutoGenerateFileNumber(true);
    setManualFileNumber('');
    setDepartment('');
    setSchoolName('');
    setPlanTier('starter');
    setStatus('active');
    setNotes('');
    setLinkedUid('');
    setError('');
    onCancelEditOrPrefill();
  };

  const handleCopyIssued = async () => {
    if (!lastIssued) return;
    const summary = isRtl
      ? `بيانات المعلم في المعلّم الذكي\nالاسم: ${lastIssued.fullName}\nالبريد الإلكتروني: ${lastIssued.email}\nرقم الملف: ${lastIssued.fileNumber}`
      : `SMART TEACHER AI Teacher File\nName: ${lastIssued.fullName}\nEmail: ${lastIssued.email}\nFile Number: ${lastIssued.fileNumber}`;
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedIssued(true);
      setTimeout(() => setCopiedIssued(false), 2000);
    } catch {
      // Clipboard may be blocked in restricted frames
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanName = fullName.trim();
    const cleanEmail = email.trim();
    const cleanEmailLower = cleanEmail.toLowerCase();
    const cleanManualFile = manualFileNumber.trim();

    if (!cleanName || !cleanEmail) {
      setError(
        isRtl
          ? 'يرجى إدخال الاسم الكامل للمعلم والبريد الإلكتروني.'
          : 'Please enter teacher full name and email address.'
      );
      return;
    }

    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setError(isRtl ? 'صيغة البريد الإلكتروني غير صحيحة.' : 'Please enter a valid email address.');
      return;
    }

    if ((!autoGenerateFileNumber || editingEntry) && !cleanManualFile) {
      setError(
        isRtl
          ? 'يرجى إدخال رقم الملف يدويًا أو تفعيل التوليد التلقائي لرقم الملف.'
          : 'Please enter a file number or enable automatic generation.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (editingEntry) {
        const dupEmail = existingDirectory.find(
          (item) => item.emailLower === cleanEmailLower && item.id !== editingEntry.id
        );
        if (dupEmail) {
          setError(
            isRtl
              ? `البريد الإلكتروني (${cleanEmail}) مسجّل مسبقًا للمعلم (${dupEmail.fullName}).`
              : `Email (${cleanEmail}) is already assigned to ${dupEmail.fullName}.`
          );
          setSubmitting(false);
          return;
        }
        const dupFile = existingDirectory.find(
          (item) =>
            item.fileNumber.trim().toLowerCase() === cleanManualFile.toLowerCase() &&
            item.id !== editingEntry.id
        );
        if (dupFile) {
          setError(
            isRtl
              ? `رقم الملف (${cleanManualFile}) مستخدم بالفعل للمعلم (${dupFile.fullName}).`
              : `File number (${cleanManualFile}) is already assigned to ${dupFile.fullName}.`
          );
          setSubmitting(false);
          return;
        }

        await updateTeacherDirectoryEntry(editingEntry.id, {
          fullName: cleanName,
          email: cleanEmail,
          fileNumber: cleanManualFile,
          department: department.trim(),
          schoolName: schoolName.trim(),
          status,
          planTier,
          linkedUid,
          notes: notes.trim(),
        });

        onTeacherSaved(
          isRtl
            ? `تم تحديث ملف المعلم (${cleanName}) ورقم الملف (${cleanManualFile}) بنجاح.`
            : `Updated teacher file for ${cleanName} (${cleanManualFile}).`
        );
        resetForm();
      } else {
        // Create new teacher via secure backend API (/api/admin/teachers) with guaranteed-unique file number
        const res = await apiAdminCreateTeacher({
          fullName: cleanName,
          email: cleanEmail,
          fileNumber: autoGenerateFileNumber ? undefined : cleanManualFile,
          filePrefix: autoGenerateFileNumber ? filePrefix.trim() || 'TCH' : undefined,
          department: department.trim() || undefined,
          schoolName: schoolName.trim() || undefined,
          planTier,
          status,
          notes: notes.trim() || undefined,
        });

        const issued = {
          fullName: res.teacher.fullName,
          email: res.teacher.email,
          fileNumber: res.teacher.fileNumber,
        };
        setLastIssued(issued);
        onTeacherSaved(
          isRtl
            ? `تم تسجيل المعلم (${issued.fullName}) وتوليد رقم الملف الفريد (${issued.fileNumber}) وحفظه في Firestore.`
            : `Registered ${issued.fullName} with unique file number ${issued.fileNumber} in Firestore.`
        );
        resetForm();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر حفظ بيانات المعلم.'
          : 'Failed to save teacher record.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-center gap-2.5">
          <UserPlus className="w-5 h-5 text-[#A58032]" />
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
              {editingEntry
                ? isRtl
                  ? 'تعديل بيانات وملف المعلم'
                  : 'Edit Teacher File Record'
                : isRtl
                ? 'إضافة معلم جديد عبر البريد الإلكتروني وتوليد رقم ملف فريد'
                : 'Add New Teacher by Email & Auto-Generate Unique File Number'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isRtl
                ? 'يُنشأ السجل عبر الخادم الآمن (POST /api/admin/teachers) مع التحقق من فرادة رقم الملف وحفظه مباشرة في Firestore.'
                : 'Creates the teacher record via the secure API endpoint with server-verified unique file number stored in Firestore.'}
            </p>
          </div>
        </div>

        {(editingEntry || prefillUser) && (
          <button
            type="button"
            onClick={resetForm}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <X className="w-3.5 h-3.5" />
            <span>{isRtl ? 'إلغاء' : 'Cancel'}</span>
          </button>
        )}
      </div>

      {/* Newly Issued Unique File Number Confirmation Card */}
      {lastIssued && !editingEntry && (
        <div className="p-4 rounded-xl bg-[#FFFDF8] border border-[#C6A253] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs">
              <p className="font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'تم إصدار ملف المعلم بنجاح وحفظه في Firestore' : 'Teacher File Created & Saved to Firestore'}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-slate-700 dark:text-slate-300">
                <span className="font-semibold">{lastIssued.fullName}</span>
                <span>·</span>
                <span className="font-mono-num" dir="ltr">
                  {lastIssued.email}
                </span>
                <span>·</span>
                <span className="font-mono-num font-extrabold text-[#0B1F3A] dark:text-slate-100 bg-[#F8F3E6] dark:bg-amber-950/30 px-2 py-0.5 rounded border border-[#C6A253]/40">
                  {lastIssued.fileNumber}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyIssued()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#132C4E]"
            >
              {copiedIssued ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5 text-[#D8BA75]" />}
              <span>{copiedIssued ? (isRtl ? 'تم النسخ' : 'Copied') : isRtl ? 'نسخ رقم الملف والبيانات' : 'Copy Details'}</span>
            </button>
            <button
              type="button"
              onClick={() => setLastIssued(null)}
              className="p-1.5 text-slate-400 hover:text-slate-700"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 dark:bg-rose-950/35 border border-red-200 dark:border-rose-800/70 text-xs text-red-800 dark:text-rose-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Core Teacher Identity Fields */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-[#0B1F3A] dark:text-slate-100 mb-1.5">
              {isRtl ? 'اسم المعلم الكامل *' : 'Teacher Full Name *'}
            </label>
            <input
              type="text"
              required
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder={isRtl ? 'مثال: أ. محمد عبد الله السعيد' : 'e.g. Prof. Mohammad Al-Saeed'}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B1F3A] dark:text-slate-100 mb-1.5">
              {isRtl ? 'البريد الإلكتروني للمعلم (الإيميل) *' : 'Teacher Email Address *'}
            </label>
            <input
              type="email"
              required
              maxLength={200}
              dir="ltr"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="teacher@school.edu"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'رقم الملف التابع للمعلم' : 'Teacher File Number'}
              </label>
              {!editingEntry && (
                <button
                  type="button"
                  onClick={() => setAutoGenerateFileNumber((prev) => !prev)}
                  className="text-[11px] font-bold text-[#A58032] hover:text-[#0B1F3A] dark:hover:text-white"
                >
                  {autoGenerateFileNumber
                    ? isRtl
                      ? 'إدخال يدوي'
                      : 'Enter manually'
                    : isRtl
                    ? 'توليد تلقائي'
                    : 'Auto-generate'}
                </button>
              )}
            </div>

            {!editingEntry && autoGenerateFileNumber ? (
              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center gap-2 px-3 py-2.5 rounded-lg border border-[#C6A253] bg-[#FFFDF8] text-xs text-[#0B1F3A] dark:text-slate-100">
                  <Sparkles className="w-4 h-4 text-[#A58032] shrink-0" />
                  <span className="font-semibold truncate">
                    {isRtl ? 'توليد فريد تلقائي:' : 'Auto-unique:'}
                  </span>
                  <span className="font-mono-num font-bold text-[#A58032]" dir="ltr">
                    {(filePrefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'TCH')}-{new Date().getFullYear()}-######
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={8}
                  dir="ltr"
                  value={filePrefix}
                  onChange={(e) => setFilePrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  title={isRtl ? 'بادئة رقم الملف' : 'File Number Prefix'}
                  placeholder="TCH"
                  className="w-20 px-2.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono-num font-bold text-center text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>
            ) : (
              <div className="relative">
                <Hash className="w-4 h-4 text-[#A58032] absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  required
                  maxLength={60}
                  dir="ltr"
                  value={manualFileNumber}
                  onChange={(e) => setManualFileNumber(e.target.value)}
                  placeholder="TCH-2026-001"
                  className="w-full ps-9 pe-3.5 py-2.5 rounded-lg border border-[#C6A253] bg-[#FFFDF8] text-sm font-mono-num font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>
            )}
          </div>
        </div>

        {/* Optional Institutional Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {isRtl ? 'التخصص / المادة (اختياري)' : 'Department / Subject'}
            </label>
            <input
              type="text"
              maxLength={120}
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder={isRtl ? 'العلوم، الرياضيات...' : 'Science, Math...'}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {isRtl ? 'المدرسة / الفرع (اختياري)' : 'School / Branch'}
            </label>
            <input
              type="text"
              maxLength={160}
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              placeholder={isRtl ? 'ثانوية النخبة...' : 'Academy Name...'}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {isRtl ? 'باقة الصلاحية' : 'Plan Tier'}
            </label>
            <select
              value={planTier}
              onChange={(e) => setPlanTier(e.target.value as 'starter' | 'pro' | 'institution')}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs bg-white dark:bg-slate-900"
            >
              <option value="starter">{isRtl ? 'أساسي (Starter)' : 'Starter'}</option>
              <option value="pro">{isRtl ? 'احترافي (Pro)' : 'Pro'}</option>
              <option value="institution">{isRtl ? 'مؤسسي (Institution)' : 'Institution'}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {isRtl ? 'حالة وصول المعلم' : 'Access Status'}
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'active' | 'suspended')}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs bg-white dark:bg-slate-900"
            >
              <option value="active">{isRtl ? 'نشط (مسموح بالدخول)' : 'Active (Allowed)'}</option>
              <option value="suspended">{isRtl ? 'موقوف مؤقتًا' : 'Suspended'}</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
            {isRtl ? 'ملاحظات إدارية (اختياري)' : 'Admin Notes (Optional)'}
          </label>
          <input
            type="text"
            maxLength={400}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={isRtl ? 'مثال: معلم الصفوف العليا · تم التحقق من ملفه الوظيفي' : 'Optional institutional notes...'}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:border-[#0B1F3A]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          {(editingEntry || prefillUser) && (
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {isRtl ? 'إلغاء' : 'Cancel'}
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#D8BA75]" />
            ) : editingEntry ? (
              <Save className="w-4 h-4 text-[#D8BA75]" />
            ) : (
              <Plus className="w-4 h-4 text-[#D8BA75]" />
            )}
            <span>
              {submitting
                ? isRtl
                  ? 'جارٍ الحفظ وتوليد الرقم...'
                  : 'Generating & Saving...'
                : editingEntry
                ? isRtl
                  ? 'حفظ تعديلات ملف المعلم'
                  : 'Save Teacher Changes'
                : autoGenerateFileNumber
                ? isRtl
                  ? 'إضافة المعلم وتوليد رقم الملف'
                  : 'Add Teacher & Generate File #'
                : isRtl
                ? 'حفظ وإضافة ملف المعلم'
                : 'Add Teacher File'}
            </span>
          </button>
        </div>
      </form>
    </section>
  );
};
