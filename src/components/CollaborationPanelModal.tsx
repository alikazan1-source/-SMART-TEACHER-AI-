import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  Loader2,
  LogOut,
  Radio,
  RefreshCw,
  ShieldCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  LessonCollaborator,
  LessonProject,
  ProjectPresenceMember,
} from '../types/lesson';
import {
  buildCollaborationInviteUrl,
  disableProjectCollaboration,
  enableProjectCollaboration,
  leaveCollaborativeProject,
  removeCollaboratorFromProject,
  rotateCollaborationLink,
} from '../services/collaborationService';

interface CollaborationPanelModalProps {
  open: boolean;
  project: LessonProject;
  lang: AppLanguage;
  currentUserUid: string | null;
  teacherName: string;
  isDemoMode: boolean;
  activePresence: ProjectPresenceMember[];
  onClose: () => void;
  onProjectUpdated: (updated: LessonProject) => void;
  onLeftProject?: () => void;
  onNotify?: (message: string) => void;
}

const TAB_LABELS_AR: Record<string, string> = {
  hub: 'نظرة عامة',
  plan: 'خطة التحضير',
  presentation: 'العرض التقديمي',
  interactive: 'الدرس التفاعلي',
  questions: 'بنك الأسئلة',
  mindmap: 'الخريطة الذهنية',
  'classroom-coach': 'حماس الطلاب والمحاكاة',
  competition: 'المسابقة الإلكترونية',
  game: 'الألعاب التعليمية',
  reel: 'فيديو تعليمي',
  downloads: 'التنزيلات',
  audit: 'فحص الجودة',
  history: 'المشاركة والسجل',
};

const TAB_LABELS_EN: Record<string, string> = {
  hub: 'Overview',
  plan: 'Lesson Plan',
  presentation: 'Presentation',
  interactive: 'Interactive Lesson',
  questions: 'Question Bank',
  mindmap: 'Mind Map & Cards',
  'classroom-coach': 'Engagement & Roleplay',
  competition: 'Competition',
  game: 'Educational Game',
  reel: 'Educational Reel',
  downloads: 'Downloads',
  audit: 'Quality Audit',
  history: 'Share & History',
};

export const CollaborationPanelModal: React.FC<CollaborationPanelModalProps> = ({
  open,
  project,
  lang,
  currentUserUid,
  teacherName,
  isDemoMode,
  activePresence,
  onClose,
  onProjectUpdated,
  onLeftProject,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const [busyAction, setBusyAction] = useState<'toggle' | 'rotate' | 'remove' | 'leave' | null>(null);
  const [removingUid, setRemovingUid] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const isOwner = Boolean(currentUserUid && project.ownerId === currentUserUid);
  const collabEnabled = Boolean(project.collaborationEnabled && project.collabToken);
  const inviteUrl = useMemo(
    () => (project.collabToken ? buildCollaborationInviteUrl(project.collabToken) : ''),
    [project.collabToken]
  );

  const collaboratorsList: LessonCollaborator[] = useMemo(() => {
    const uids = Array.isArray(project.collaboratorUids) ? project.collaboratorUids : [];
    const map = project.collaborators || {};
    return uids.map((uid) => {
      const entry = map[uid];
      return (
        entry || {
          uid,
          displayName: isRtl ? 'زميل معلّم' : 'Colleague Teacher',
          role: 'editor',
          joinedAt: '',
        }
      );
    });
  }, [project.collaboratorUids, project.collaborators, isRtl]);

  const onlineUidSet = useMemo(
    () => new Set(activePresence.map((p) => p.uid)),
    [activePresence]
  );

  if (!open) return null;

  const handleToggleCollab = async () => {
    if (!isOwner || isDemoMode || project.isDemoSample) return;
    setBusyAction('toggle');
    try {
      if (collabEnabled) {
        await disableProjectCollaboration(project);
        onProjectUpdated({
          ...project,
          collaborationEnabled: false,
        });
        onNotify?.(
          isRtl
            ? 'تم إيقاف العمل الجماعي وتعطيل رابط الدعوة مؤقتاً.'
            : 'Real-time collaboration paused and invite link deactivated.'
        );
      } else {
        const { token } = await enableProjectCollaboration(project, teacherName);
        onProjectUpdated({
          ...project,
          collaborationEnabled: true,
          collabToken: token,
          collaboratorUids: project.collaboratorUids || [],
          collaborators: project.collaborators || {},
        });
        onNotify?.(
          isRtl
            ? 'تم تفعيل العمل الجماعي المباشر! انسخ الرابط الخاص وشاركه مع زميلك.'
            : 'Real-time collaboration enabled! Copy and share the private link with a colleague.'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onNotify?.(
        isRtl
          ? `تعذر تحديث حالة العمل الجماعي${msg ? `: ${msg}` : '.'}`
          : `Could not update collaboration state${msg ? `: ${msg}` : '.'}`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleRotateLink = async () => {
    if (!isOwner || isDemoMode || project.isDemoSample) return;
    setBusyAction('rotate');
    try {
      const { token } = await rotateCollaborationLink(project, teacherName);
      onProjectUpdated({
        ...project,
        collaborationEnabled: true,
        collabToken: token,
      });
      onNotify?.(
        isRtl
          ? 'تم توليد رابط دعوة جديد وإلغاء الرابط السابق لحماية الدرس.'
          : 'Generated a fresh invite link and invalidated the previous link.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onNotify?.(
        isRtl
          ? `تعذر تجديد رابط الدعوة${msg ? `: ${msg}` : '.'}`
          : `Could not regenerate invite link${msg ? `: ${msg}` : '.'}`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyLink = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      onNotify?.(
        isRtl
          ? 'تم نسخ رابط العمل الجماعي الخاص! أرسله إلى زميلك ليبدأ التعديل المباشر.'
          : 'Private collaboration link copied! Share it with your colleague to co-edit live.'
      );
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      onNotify?.(
        isRtl
          ? 'يرجى تحديد الرابط ونسخه يدوياً.'
          : 'Please select and copy the link manually.'
      );
    }
  };

  const handleRemoveCollaborator = async (targetUid: string) => {
    if (!isOwner || isDemoMode) return;
    setBusyAction('remove');
    setRemovingUid(targetUid);
    try {
      const { collaboratorUids, collaborators } = await removeCollaboratorFromProject(
        project,
        targetUid
      );
      onProjectUpdated({
        ...project,
        collaboratorUids,
        collaborators,
      });
      onNotify?.(
        isRtl
          ? 'تمت إزالة الزميل من قائمة المحررين وإلغاء صلاحية تعديله فوراً.'
          : 'Colleague removed from editors and access revoked immediately.'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onNotify?.(
        isRtl
          ? `تعذر إزالة الزميل${msg ? `: ${msg}` : '.'}`
          : `Could not remove collaborator${msg ? `: ${msg}` : '.'}`
      );
    } finally {
      setBusyAction(null);
      setRemovingUid(null);
    }
  };

  const handleLeave = async () => {
    if (isOwner || !currentUserUid) return;
    setBusyAction('leave');
    try {
      await leaveCollaborativeProject(project, currentUserUid);
      onNotify?.(
        isRtl
          ? 'تمت مغادرة جلسة العمل الجماعي بنجاح.'
          : 'You left the collaborative lesson session.'
      );
      onClose();
      onLeftProject?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onNotify?.(
        isRtl
          ? `تعذر مغادرة الجلسة${msg ? `: ${msg}` : '.'}`
          : `Could not leave session${msg ? `: ${msg}` : '.'}`
      );
    } finally {
      setBusyAction(null);
    }
  };

  const getTabLabel = (tabId: string) =>
    (isRtl ? TAB_LABELS_AR[tabId] : TAB_LABELS_EN[tabId]) || tabId;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="collab-panel-title"
    >
      <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{isRtl ? 'مزامنة فورية عبر Firestore' : 'Live Firestore Co-Editing'}</span>
            </div>
            <h2
              id="collab-panel-title"
              className="mt-1 text-lg font-extrabold text-[#0B1F3A] dark:text-white"
            >
              {isRtl ? 'العمل الجماعي على الدرس' : 'Collaborative Lesson Editing'}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {isOwner
                ? isRtl
                  ? 'شارك رابط دعوة خاص مع زميلك لتعديل خطة الدرس والشرائح والأسئلة معاً في الوقت الفعلي.'
                  : 'Share a private invite link with a colleague to co-edit the plan, slides, and questions in real time.'
                : isRtl
                ? 'أنت تعمل حالياً كمحرّر مشارك على هذا الدرس؛ جميع تعديلاتك تتزامن لحظياً مع صاحب الدرس.'
                : 'You are co-editing this lesson live; your changes synchronize instantly with the lesson owner.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
            aria-label={isRtl ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {isDemoMode || project.isDemoSample ? (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              {isRtl
                ? 'خاصية العمل الجماعي المباشر عبر Firestore تتطلب تسجيل الدخول بحساب معلّم حقيقي وحفظ الدرس في السحابة أولاً.'
                : 'Real-time Firestore collaboration requires signing in with a verified teacher account and saving the lesson to the cloud.'}
            </div>
          ) : (
            <>
              {/* Owner Toggle & Private Invite Link */}
              {isOwner && (
                <div className="space-y-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                        {isRtl ? 'حالة العمل الجماعي المباشر' : 'Real-Time Collaboration Status'}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {collabEnabled
                          ? isRtl
                            ? 'مفعّل — يمكن للزملاء المدعوين بالرابط التعديل معك لحظياً.'
                            : 'Active — invited colleagues with the link can co-edit live.'
                          : isRtl
                          ? 'غير مفعّل — الدرس خاص بك وحدك حالياً.'
                          : 'Off — this lesson is currently private to you.'}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busyAction !== null || project.status === 'archived'}
                      onClick={() => void handleToggleCollab()}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap shrink-0 ${
                        collabEnabled
                          ? 'border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70'
                          : 'bg-emerald-700 text-white hover:bg-emerald-800'
                      } disabled:opacity-50`}
                    >
                      {busyAction === 'toggle' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Radio className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {collabEnabled
                          ? isRtl
                            ? 'إيقاف العمل الجماعي'
                            : 'Pause Collaboration'
                          : isRtl
                          ? 'تفعيل ومشاركة رابط خاص'
                          : 'Enable & Create Link'}
                      </span>
                    </button>
                  </div>

                  {collabEnabled && inviteUrl && (
                    <div className="space-y-2.5 pt-2">
                      <label className="flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-slate-200">
                        <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>{isRtl ? 'رابط الدعوة الخاص للزميل (للتعديل المشترك):' : 'Private Colleague Invite Link (Co-Editing):'}</span>
                      </label>
                      <div className="flex items-stretch gap-2">
                        <input
                          type="text"
                          readOnly
                          value={inviteUrl}
                          dir="ltr"
                          onFocus={(e) => e.currentTarget.select()}
                          className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-700 dark:text-slate-200 focus:outline-none focus:border-emerald-600"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCopyLink()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-slate-950 text-xs font-bold hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
                        >
                          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copied ? (isRtl ? 'تم النسخ' : 'Copied') : isRtl ? 'نسخ الرابط' : 'Copy Link'}</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>
                            {isRtl
                              ? 'لا يمكن لأي شخص الانضمام إلا عبر هذا الرابط الخاص وبعد تسجيل الدخول.'
                              : 'Only signed-in colleagues with this private link can join.'}
                          </span>
                        </span>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleRotateLink()}
                          className="inline-flex items-center gap-1 font-bold text-[#0B1F3A] dark:text-[#D8BA75] hover:underline disabled:opacity-50"
                        >
                          {busyAction === 'rotate' ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3 h-3" />
                          )}
                          <span>{isRtl ? 'تجديد الرابط وإلغاء القديم' : 'Regenerate Link'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Live Active Editors Right Now */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl ? 'المتصلون الآن في مساحة العمل' : 'Currently Active in Workspace'}
                  </span>
                  <span className="tabular-nums text-slate-500 dark:text-slate-400 font-semibold">
                    {isRtl ? `${activePresence.length} متصل` : `${activePresence.length} online`}
                  </span>
                </div>

                {activePresence.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    {isRtl
                      ? 'لا يوجد محرّرون متصلون حالياً غيرك.'
                      : 'No other active editors right now.'}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {activePresence.map((member) => {
                      const isSelf = member.uid === currentUserUid;
                      return (
                        <div
                          key={member.uid}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 bg-white dark:bg-slate-900"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs font-bold text-[#0B1F3A] dark:text-white">
                              <span className="truncate">{member.displayName}</span>
                              {isSelf && (
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                  ({isRtl ? 'أنت' : 'You'})
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {member.isOwner
                                ? isRtl
                                  ? 'صاحب الدرس'
                                  : 'Lesson Owner'
                                : isRtl
                                ? 'زميل محرّر'
                                : 'Collaborator'}
                              {' · '}
                              {isRtl ? 'يعمل في:' : 'Editing:'} {getTabLabel(member.activeTab)}
                            </div>
                          </div>
                          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                            {isRtl ? 'متصل الآن' : 'Live'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Joined Collaborators List */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl ? 'الزملاء المنضمّون للتعديل المشترك' : 'Joined Collaborators'}
                  </span>
                  <span className="tabular-nums text-slate-500 dark:text-slate-400 font-semibold">
                    {collaboratorsList.length} / 15
                  </span>
                </div>

                {collaboratorsList.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    {isRtl
                      ? 'لم ينضم أي زميل بعد. فعّل العمل الجماعي وشارك الرابط الخاص مع زميلك للبدء.'
                      : 'No colleagues have joined yet. Enable collaboration and share the private link to start.'}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                    {collaboratorsList.map((col) => {
                      const online = onlineUidSet.has(col.uid);
                      return (
                        <div
                          key={col.uid}
                          className="flex items-center justify-between gap-3 px-4 py-2.5 bg-white dark:bg-slate-900"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#0B1F3A] dark:text-white truncate">
                              {col.displayName}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {isRtl ? 'صلاحية: تعديل مباشر' : 'Role: Live Editor'}
                              {' · '}
                              {online
                                ? isRtl
                                  ? 'متصل الآن'
                                  : 'Online now'
                                : isRtl
                                ? 'غير متصل حالياً'
                                : 'Offline'}
                            </div>
                          </div>

                          {isOwner && (
                            <button
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() => void handleRemoveCollaborator(col.uid)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                            >
                              {removingUid === col.uid ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <UserMinus className="w-3 h-3" />
                              )}
                              <span>{isRtl ? 'إزالة' : 'Remove'}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Last Editor Attribution */}
              {project.lastEditedBy?.displayName && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {isRtl ? 'آخر تعديل متزامن بواسطة:' : 'Last synced edit by:'}{' '}
                  <strong className="text-[#0B1F3A] dark:text-slate-200">
                    {project.lastEditedBy.displayName}
                  </strong>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          {!isOwner && !isDemoMode && currentUserUid ? (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleLeave()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {busyAction === 'leave' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogOut className="w-3.5 h-3.5" />
              )}
              <span>{isRtl ? 'مغادرة العمل الجماعي' : 'Leave Session'}</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {isRtl
                ? 'التغييرات تُحفظ وتتزامن تلقائياً عبر Firestore'
                : 'Edits sync automatically in real time via Firestore'}
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-[#0B1F3A] dark:bg-slate-700 text-white text-xs font-bold hover:opacity-95 transition-opacity whitespace-nowrap"
          >
            {isRtl ? 'إغلاق' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
};
