import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Award,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Link2,
  Plus,
  QrCode,
  Share2,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  AMBASSADOR_BRONZE_TARGET,
  AMBASSADOR_GOLD_TARGET,
  AMBASSADOR_SILVER_TARGET,
  buildPersonalInviteUrl,
  type ColleagueInvitation,
  generateTeacherReferralCode,
  INVITES_UPDATED_EVENT,
  loadColleagueInvitations,
  recordCustomLinkInvitation,
  removeColleagueInvitation,
} from '../services/colleagueInviteService';
import type { AppLanguage, TeacherProfile } from '../types/lesson';

interface InviteColleagueSettingsCardProps {
  profile: TeacherProfile;
  lang: AppLanguage;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', 'true');
    el.style.position = 'fixed';
    el.style.left = '-9999px';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  } catch {
    return false;
  }
}

export const InviteColleagueSettingsCard: React.FC<InviteColleagueSettingsCardProps> = ({
  profile,
  lang,
}) => {
  const isRtl = lang === 'ar';
  const uid = profile.uid || 'demo';

  const [invitations, setInvitations] = useState<ColleagueInvitation[]>(() =>
    loadColleagueInvitations(uid)
  );
  const [customLinkLabel, setCustomLinkLabel] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'warn'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    setInvitations(loadColleagueInvitations(uid));
    const onUpdated = () => setInvitations(loadColleagueInvitations(uid));
    window.addEventListener(INVITES_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(INVITES_UPDATED_EVENT, onUpdated);
  }, [uid]);

  const personalReferralCode = useMemo(() => generateTeacherReferralCode(uid), [uid]);
  const personalBaseLink = useMemo(() => buildPersonalInviteUrl(uid), [uid]);

  useEffect(() => {
    if (!showQr) return;
    let active = true;
    QRCode.toDataURL(personalBaseLink, {
      width: 240,
      margin: 2,
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [showQr, personalBaseLink]);

  const invitesCount = invitations.length;
  const ambassadorTier =
    invitesCount >= AMBASSADOR_GOLD_TARGET
      ? 'gold'
      : invitesCount >= AMBASSADOR_SILVER_TARGET
      ? 'silver'
      : invitesCount >= AMBASSADOR_BRONZE_TARGET
      ? 'bronze'
      : 'locked';

  const nextTarget =
    ambassadorTier === 'gold'
      ? AMBASSADOR_GOLD_TARGET
      : ambassadorTier === 'silver'
      ? AMBASSADOR_GOLD_TARGET
      : ambassadorTier === 'bronze'
      ? AMBASSADOR_SILVER_TARGET
      : AMBASSADOR_BRONZE_TARGET;

  const progressPct =
    ambassadorTier === 'gold'
      ? 100
      : Math.min(100, Math.round((invitesCount / Math.max(1, nextTarget)) * 100));

  const remainingToUnlock = Math.max(0, AMBASSADOR_BRONZE_TARGET - invitesCount);

  const tierLabel =
    ambassadorTier === 'gold'
      ? isRtl
        ? 'وسام سفير المعلم الذكي — ذهبي'
        : 'Smart Teacher Ambassador — Gold'
      : ambassadorTier === 'silver'
      ? isRtl
        ? 'وسام سفير المعلم الذكي — فضي'
        : 'Smart Teacher Ambassador — Silver'
      : ambassadorTier === 'bronze'
      ? isRtl
        ? 'وسام سفير المعلم الذكي — برونزي'
        : 'Smart Teacher Ambassador — Bronze'
      : isRtl
      ? `متبقٍ ${remainingToUnlock} ${remainingToUnlock === 1 ? 'دعوة' : 'دعوات'} لفتح الوسام`
      : `${remainingToUnlock} more invite${remainingToUnlock === 1 ? '' : 's'} to unlock`;

  const handleCopy = async (id: string, value: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2200);
    }
  };

  const handleShareNative = async () => {
    const sender = profile.displayName?.trim() || (isRtl ? 'زميلك المعلّم' : 'Your colleague');
    const shareText = isRtl
      ? `يدعوك ${sender} لتجربة منصة المعلّم الذكي (SMART TEACHER AI) لتحضير الدروس والعروض التقديمية بسهولة:\n${personalBaseLink}`
      : `${sender} invites you to try SMART TEACHER AI for lesson plans, interactive lessons, and presentations:\n${personalBaseLink}`;

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: isRtl ? 'دعوة لمنصة المعلّم الذكي' : 'SMART TEACHER AI Invitation',
          text: shareText,
          url: personalBaseLink,
        });
        return;
      }
    } catch {
      // Fallback to clipboard copy
    }

    const ok = await copyToClipboard(shareText);
    if (ok) {
      setFeedback({
        kind: 'ok',
        text: isRtl
          ? 'تم نسخ رسالة الدعوة والرابط إلى الحافظة — يمكنك لصقها مباشرة في مجموعات المعلمين.'
          : 'Invitation message and link copied to clipboard — paste it directly in your teacher groups.',
      });
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `smart-teacher-invite-${personalReferralCode}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleCreateCustomLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const label = customLinkLabel.trim() || (isRtl ? 'دعوة زميل' : 'Colleague Invite');
    const res = recordCustomLinkInvitation({ uid, label });
    setInvitations(res.items);
    await copyToClipboard(res.created.inviteUrl);
    setCopiedId(res.created.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === res.created.id ? null : prev)), 2500);

    const unlockedNow = res.items.length === AMBASSADOR_BRONZE_TARGET;
    setFeedback({
      kind: 'ok',
      text: unlockedNow
        ? isRtl
          ? 'مبارك! تم إنشاء ونسخ الرابط المخصّص وحصلت الآن على «وسام سفير المعلم الذكي»!'
          : 'Congratulations! Custom link created & copied — you unlocked the Smart Teacher Ambassador badge!'
        : isRtl
        ? 'تم إنشاء رابط الدعوة المخصّص ونسخه إلى الحافظة تلقائياً!'
        : 'Custom invitation link generated and copied to your clipboard!',
    });
    setCustomLinkLabel('');
  };

  const handleRemoveInvite = (id: string) => {
    const next = removeColleagueInvitation(uid, id);
    setInvitations(next);
  };

  return (
    <section
      id="invite-colleague-settings"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-6 transition-colors"
    >
      {/* Header + Ambassador Badge Status */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
            <UserPlus className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'دعوة زميل ووسام سفير المعلم الذكي' : 'Invite a Colleague & Ambassador Badge'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
              {isRtl
                ? `شارك رابط دعوتك المباشر أو رمز QR مع زملائك المعلمين، أو أنشئ روابط مخصّصة لأقسام مدرستك. عند تسجيل ${AMBASSADOR_BRONZE_TARGET} دعوات تحصل تلقائياً على «وسام سفير المعلم الذكي».`
                : `Share your direct invite link or QR code with fellow teachers, or generate custom links for your school departments. Reach ${AMBASSADOR_BRONZE_TARGET} invites to unlock the Smart Teacher Ambassador badge automatically.`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-end">
          <div>
            <p className="text-xl font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white">
              {invitesCount} / {nextTarget}
            </p>
            <p className="text-[11px] font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
              {tierLabel}
            </p>
          </div>
        </div>
      </div>

      {/* Ambassador Badge Progress Strip */}
      <div
        className={`p-4 rounded-xl border space-y-2.5 transition-colors ${
          ambassadorTier !== 'locked'
            ? 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-300/70 dark:border-amber-700/60'
            : 'bg-[#F7F9FC] dark:bg-slate-950/70 border-slate-200 dark:border-slate-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-extrabold text-[#0B1F3A] dark:text-slate-100">
            <Award
              className={`w-4 h-4 shrink-0 ${
                ambassadorTier !== 'locked'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-400'
              }`}
            />
            <span>
              {ambassadorTier !== 'locked'
                ? isRtl
                  ? 'تهانينا! وسام «سفير المعلم الذكي» مفعّل في ملفك'
                  : 'Unlocked! Smart Teacher Ambassador Badge Active'
                : isRtl
                ? 'التقدّم نحو «وسام سفير المعلم الذكي»'
                : 'Progress toward Smart Teacher Ambassador Badge'}
            </span>
          </div>
          <span className="text-[11px] font-mono-num tabular-nums text-slate-600 dark:text-slate-300">
            {isRtl
              ? `البرونزي ${AMBASSADOR_BRONZE_TARGET} · الفضي ${AMBASSADOR_SILVER_TARGET} · الذهبي ${AMBASSADOR_GOLD_TARGET}`
              : `Bronze ${AMBASSADOR_BRONZE_TARGET} · Silver ${AMBASSADOR_SILVER_TARGET} · Gold ${AMBASSADOR_GOLD_TARGET}`}
          </span>
        </div>

        <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              ambassadorTier === 'gold'
                ? 'bg-amber-500'
                : ambassadorTier === 'silver'
                ? 'bg-indigo-600 dark:bg-indigo-400'
                : ambassadorTier === 'bronze'
                ? 'bg-emerald-600 dark:bg-emerald-400'
                : 'bg-[var(--brand-primary)] dark:bg-[var(--brand-accent)]'
            }`}
            style={{ width: `${Math.max(invitesCount > 0 ? 8 : 0, progressPct)}%` }}
          />
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
              : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        </div>
      )}

      {/* Direct Personal Invite Link + Share + QR */}
      <div className="space-y-4">
        <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'رابط الدعوة الشخصي المباشر' : 'Your Direct Personal Invite Link'}
            </span>
            <span className="font-mono-num text-[11px] text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] font-bold">
              {personalReferralCode}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              readOnly
              dir="ltr"
              value={personalBaseLink}
              className="flex-1 min-w-0 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num text-[#0B1F3A] dark:text-slate-200"
            />
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy('base-link', personalBaseLink)}
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  copiedId === 'base-link'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[var(--brand-primary)] text-white hover:opacity-95'
                }`}
              >
                {copiedId === 'base-link' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                )}
                <span>
                  {copiedId === 'base-link'
                    ? isRtl
                      ? 'تم النسخ'
                      : 'Copied'
                    : isRtl
                    ? 'نسخ الرابط'
                    : 'Copy Link'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleShareNative()}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                <span>{isRtl ? 'مشاركة' : 'Share'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowQr((prev) => !prev)}
                aria-expanded={showQr}
                className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[40px] rounded-lg border text-xs font-bold whitespace-nowrap transition-colors ${
                  showQr
                    ? 'border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-200 hover:border-[var(--brand-accent-strong)]'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>{isRtl ? 'رمز QR' : 'QR Code'}</span>
              </button>
            </div>
          </div>

          {showQr && (
            <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-center gap-4">
              <div className="p-2.5 rounded-xl bg-white border border-slate-200 shrink-0">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={isRtl ? 'رمز QR لدعوة زميل' : 'Colleague invitation QR code'}
                    className="w-36 h-36 object-contain"
                  />
                ) : (
                  <div className="w-36 h-36 flex items-center justify-center text-xs text-slate-400">
                    {isRtl ? 'جارٍ التوليد...' : 'Generating...'}
                  </div>
                )}
              </div>
              <div className="space-y-2 text-center sm:text-start">
                <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl
                    ? 'امسح الرمز بهاتف الزميل للدخول الفوري إلى المنصة'
                    : 'Scan with a colleague’s phone for instant sign-up'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isRtl
                    ? 'مثالي لغرف المعلمين والاجتماعات المدرسية والورش التربوية دون الحاجة لإرسال بريد إلكتروني.'
                    : 'Ideal for staff rooms, school meetings, and workshops with zero email setup.'}
                </p>
                {qrDataUrl && (
                  <button
                    type="button"
                    onClick={handleDownloadQr}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[var(--brand-accent-strong)]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'تنزيل صورة QR' : 'Download QR PNG'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          <p className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isRtl
                ? 'يستخدم الرابط العام للمنصة تلقائياً ليتمكن الزملاء من الدخول مباشرة دون خطأ 403 أو طلب رقم ملف.'
                : 'Automatically uses the public shareable URL so colleagues can enter without 403 errors or a file number.'}
            </span>
          </p>
        </div>

        {/* Generate Named Custom Invite Link (counts toward Ambassador badge) */}
        <form onSubmit={(e) => void handleCreateCustomLink(e)} className="space-y-2">
          <label
            htmlFor="custom-invite-label"
            className="block text-xs font-bold text-[#0B1F3A] dark:text-slate-200"
          >
            {isRtl
              ? 'إنشاء رابط دعوة مخصّص لزميل أو قسم (يُحتسب ضمن وسام السفير)'
              : 'Generate a Dedicated Link for a Colleague or Department (Counts for Ambassador Badge)'}
          </label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              id="custom-invite-label"
              type="text"
              maxLength={60}
              value={customLinkLabel}
              onChange={(e) => setCustomLinkLabel(e.target.value)}
              placeholder={
                isRtl
                  ? 'مثال: أ. ريم — قسم التربية الإسلامية، أو مجموعة معلمي العلوم'
                  : 'e.g. Science Dept or Mr. Kareem'
              }
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-accent-strong)]"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[42px] rounded-xl bg-[var(--brand-primary)] text-white text-xs font-extrabold hover:opacity-95 transition-opacity whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
              <span>{isRtl ? 'إنشاء ونسخ الرابط' : 'Create & Copy Link'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Created Invitations Log */}
      {invitations.length > 0 && (
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <h3 className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'سجل روابط الدعوة المُنشأة' : 'Created Invitation Links Log'}
            </h3>
            <span className="font-mono-num tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
              {invitations.length} {isRtl ? 'دعوة' : 'total'}
            </span>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto">
            {invitations.slice(0, 12).map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                    <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                      {inv.label ||
                        inv.recipientName ||
                        inv.recipientEmail ||
                        (isRtl ? 'رابط دعوة مخصّص' : 'Custom Invite Link')}
                    </p>
                    <p className="text-[10px] font-mono-num text-slate-500 dark:text-slate-400 truncate">
                      {inv.inviteCode} · {new Date(inv.createdAt).toLocaleDateString(isRtl ? 'ar' : 'en')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopy(inv.id, inv.inviteUrl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
                  >
                    {copiedId === inv.id ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {isRtl ? 'نُسخ' : 'Copied'}
                        </span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-slate-400" />
                        <span>{isRtl ? 'نسخ الرابط' : 'Copy'}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveInvite(inv.id)}
                    aria-label={isRtl ? 'حذف الدعوة' : 'Remove invite'}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-400 hover:text-rose-600 hover:border-rose-200"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
