import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  updateProfile,
} from 'firebase/auth';
import {
  AlertTriangle,
  BookOpen,
  Globe,
  GraduationCap,
  Hash,
  Layers,
  Lock,
  Mail,
  Presentation,
  Shield,
  Sparkles,
  User as UserIcon,
  UserCheck,
} from 'lucide-react';
import { auth, googleProvider } from '../services/firebase';
import type { AppLanguage } from '../types/lesson';
import { t } from '../i18n/translations';
import { PWAInstallButton } from './PWAControls';
import { formatSiteLastUpdated, SITE_LAST_UPDATED_ISO } from '../utils/siteUpdateInfo';
import heroShiaTeacherImg from '../assets/images/hero_shia_teacher_1796387615792.jpg';
import heroShiaMaleTeacherImg from '../assets/images/hero_shia_male_teacher_1796388000722.jpg';

export type AuthMode = 'signin' | 'signup' | 'reset';
export type PortalRoleTab = 'teacher' | 'admin';

export interface TeacherLoginMeta {
  fullName: string;
  fileNumber: string;
}

const GMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;
export const PENDING_LOGIN_META_KEY = 'smart_teacher_pending_login_meta_v1';

interface AuthPortalProps {
  lang: AppLanguage;
  initialMode?: AuthMode;
  incomingInviteCode?: string | null;
  onModeChange?: (mode: AuthMode) => void;
  onRoleIntent?: (role: PortalRoleTab) => void;
  onTeacherLoginMeta?: (meta: TeacherLoginMeta) => void;
  onViewOverview: () => void;
  onToggleLang: () => void;
  onEnterDemo: () => void;
}

export const AuthPortal: React.FC<AuthPortalProps> = ({
  lang,
  initialMode = 'signin',
  incomingInviteCode = null,
  onModeChange,
  onRoleIntent,
  onTeacherLoginMeta,
  onViewOverview,
  onToggleLang,
  onEnterDemo,
}) => {
  const isRtl = lang === 'ar';
  const [roleTab, setRoleTab] = useState<PortalRoleTab>('teacher');
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [teacherFileNumber, setTeacherFileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [heroLoaded, setHeroLoaded] = useState(true);
  const [heroIdx, setHeroIdx] = useState<0 | 1>(0);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setHeroIdx((prev) => (prev === 0 ? 1 : 0));
    }, 5500);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setMode(initialMode);
    setError('');
    setInfo('');
  }, [initialMode]);

  const isInAppWebView =
    typeof navigator !== 'undefined' &&
    /WhatsApp|FBAN|FBAV|Instagram|Line|; wv\)/i.test(navigator.userAgent || '');

  useEffect(() => {
    getRedirectResult(auth).catch((err) => {
      const code = (err as { code?: string })?.code || '';
      if (code && code !== 'auth/no-current-user') {
        setError(
          lang === 'ar'
            ? 'تعذر إتمام تسجيل الدخول عبر المتصفح الحالي. جرّب فتح الرابط في Chrome أو Safari أو اضغط «معاينة المنصة» للدخول الفوري.'
            : 'Could not complete sign-in in this browser. Try opening the link in Chrome/Safari or use Demo Preview.'
        );
      }
    });
  }, [lang]);

  const handleSelectRole = (nextRole: PortalRoleTab) => {
    setRoleTab(nextRole);
    onRoleIntent?.(nextRole);
    setError('');
    setInfo('');
    if (nextRole === 'admin' && mode === 'signup') {
      setMode('signin');
      onModeChange?.('signin');
    }
  };

  const switchMode = (next: AuthMode) => {
    if (roleTab === 'admin' && next === 'signup') return;
    setMode(next);
    setError('');
    setInfo('');
    onModeChange?.(next);
  };

  const copy = t(lang);
  const isAdminTab = roleTab === 'admin';

  const persistTeacherMeta = (nameVal: string, fileVal: string) => {
    const cleanMeta: TeacherLoginMeta = {
      fullName: nameVal.trim(),
      fileNumber: fileVal.trim(),
    };
    try {
      sessionStorage.setItem(PENDING_LOGIN_META_KEY, JSON.stringify(cleanMeta));
    } catch {
      // Ignore storage errors
    }
    onTeacherLoginMeta?.(cleanMeta);
  };

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return isRtl
        ? 'تسجيل الدخول بالبريد الإلكتروني غير مفعّل حاليًا في Firebase. يمكنك استخدام «المتابعة بحساب Google» بعد تعبئة الاسم ورقم الملف.'
        : 'Email/Password sign-in is not enabled yet in Firebase Console. Use "Continue with Google" after entering your name and file number.';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return isRtl ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' : 'Invalid email or password.';
    }
    if (code === 'auth/email-already-in-use') {
      return isRtl ? 'هذا البريد الإلكتروني مسجّل بالفعل. جرّب تسجيل الدخول.' : 'This email is already registered.';
    }
    if (code === 'auth/weak-password') {
      return isRtl ? 'كلمة المرور ضعيفة؛ يرجى استخدام 6 أحرف على الأقل.' : 'Password must be at least 6 characters.';
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return isRtl ? 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.' : 'Sign-in window was closed before completing.';
    }
    if (code === 'auth/popup-blocked') {
      return isRtl
        ? 'حظر المتصفح نافذة Google المنبثقة. اسمح بالنوافذ المنبثقة أو افتح الرابط في متصفح Chrome/Safari.'
        : 'Browser blocked the Google sign-in popup. Allow popups or open the link in Chrome/Safari.';
    }
    if (code === 'auth/unauthorized-domain') {
      return isRtl
        ? 'هذا النطاق غير مضاف بعد في إعدادات Firebase Auth. يمكنك استخدام «معاينة المنصة» فوراً لتجربة التطبيق.'
        : 'This domain is not yet authorized in Firebase Auth. You can click Demo Preview to try the app immediately.';
    }
    return err instanceof Error ? err.message : isRtl ? 'تعذر إتمام المصادقة.' : 'Authentication failed.';
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setInfo('');

    // Optional teacher metadata: save if provided, never block 1-click Google sign-in
    if (!isAdminTab && (fullName.trim() || teacherFileNumber.trim())) {
      persistTeacherMeta(fullName, teacherFileNumber);
    }

    setLoading(true);
    onRoleIntent?.(roleTab);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const isTopLevelWindow = typeof window !== 'undefined' && window.self === window.top;
      if (
        isTopLevelWindow &&
        (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment')
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setError(mapAuthError(redirectErr));
        }
      } else {
        setError(mapAuthError(err));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();
    const trimmedFileNo = teacherFileNumber.trim();

    if (!isAdminTab && mode !== 'reset') {
      if (mode === 'signup' && !trimmedName) {
        setError(isRtl ? 'يرجى كتابة الاسم الكامل للمعلم.' : 'Please enter your full name.');
        return;
      }
      if (!GMAIL_REGEX.test(trimmedEmail)) {
        setError(
          isRtl
            ? 'يرجى إدخال بريد إلكتروني عبر Gmail ينتهي بـ @gmail.com.'
            : 'Please enter a valid Gmail address ending with @gmail.com.'
        );
        return;
      }
      if (password.length < 6) {
        setError(isRtl ? 'يرجى إدخال كلمة مرور من 6 أحرف على الأقل.' : 'Password must be at least 6 characters.');
        return;
      }
      if (trimmedName || trimmedFileNo) {
        persistTeacherMeta(trimmedName, trimmedFileNo);
      }
    } else if (!isAdminTab && mode === 'reset') {
      if (!GMAIL_REGEX.test(trimmedEmail)) {
        setError(
          isRtl
            ? 'يرجى إدخال بريدك الإلكتروني عبر Gmail (@gmail.com) لاستعادة كلمة المرور.'
            : 'Please enter your @gmail.com address to reset your password.'
        );
        return;
      }
    }

    setLoading(true);
    onRoleIntent?.(roleTab);
    try {
      if (mode === 'signin') {
        const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        if (!isAdminTab && trimmedName && cred.user.displayName !== trimmedName) {
          await updateProfile(cred.user, { displayName: trimmedName }).catch(() => {});
        }
      } else if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        if (trimmedName) {
          await updateProfile(cred.user, { displayName: trimmedName });
        }
        await sendEmailVerification(cred.user);
        setInfo(
          isRtl
            ? 'تم إنشاء حساب المعلّم وحفظ رقم الملف وإرسال رسالة تأكيد إلى بريدك عبر Gmail.'
            : 'Teacher account created with your file number and verification email sent to Gmail.'
        );
      } else {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setInfo(
          isRtl
            ? 'تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني.'
            : 'Password reset link has been sent to your email address.'
        );
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[var(--canvas)] flex flex-col transition-colors">
      {/* Clean Minimal Top Bar */}
      <header className="bg-white/90 dark:bg-[#0D1626]/90 backdrop-blur-md border-b border-[var(--line)] px-4 sm:px-6 lg:px-10 py-3.5 flex items-center justify-between gap-3 sm:gap-6 sticky top-0 z-20">
        <span className="flex items-center gap-2.5 text-base sm:text-lg font-extrabold tracking-tight text-[var(--brand-primary)] dark:text-white whitespace-nowrap shrink-0">
          <span className="w-8 h-8 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center text-sm font-black shadow-xs">
            {isRtl ? 'م' : 'ST'}
          </span>
          <span>{copy.brand}</span>
        </span>

        <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-600 dark:text-slate-300">
          <button
            type="button"
            onClick={onViewOverview}
            className="hover:text-[var(--brand-primary)] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {isRtl ? 'عن المنصة' : 'Overview'}
          </button>
          <button
            type="button"
            onClick={onEnterDemo}
            className="hover:text-[var(--brand-primary)] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {copy.auth.demoPreviewBtn}
          </button>
          <button
            type="button"
            onClick={onToggleLang}
            className="flex items-center gap-1.5 hover:text-[var(--brand-primary)] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Globe className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
            <span>{isRtl ? 'English' : 'العربية'}</span>
          </button>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton lang={lang} />
        </div>
      </header>

      {/* Main Entry Screen */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-10 py-5 sm:py-8 lg:py-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        {/* Visual Editorial Panel */}
        <section className="order-2 lg:order-1 lg:col-span-7 relative rounded-2xl overflow-hidden bg-[var(--brand-primary)] text-white flex flex-col justify-end min-h-[280px] sm:min-h-[360px] lg:min-h-[540px]">
          {heroLoaded ? (
            <>
              <img
                src={heroShiaTeacherImg}
                alt={isRtl ? 'معلّمة تربية دينية تحضّر درسًا رقميًا' : 'Islamic Religious Education teacher'}
                referrerPolicy="no-referrer"
                onError={() => setHeroLoaded(false)}
                className={`absolute inset-0 w-full h-full object-cover object-top transition-opacity duration-700 ease-out ${
                  heroIdx === 0 ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              />
              <img
                src={heroShiaMaleTeacherImg}
                alt={isRtl ? 'معلّم تربية دينية يحضّر درسًا إلكترونيًا' : 'Islamic Religious Education male teacher'}
                referrerPolicy="no-referrer"
                onError={() => setHeroLoaded(false)}
                className={`absolute inset-0 w-full h-full object-cover object-top transition-opacity duration-700 ease-out ${
                  heroIdx === 1 ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              />
            </>
          ) : null}

          <div className="absolute inset-0 bg-gradient-to-t from-[#071529]/95 via-[#0B1F3A]/55 to-transparent pointer-events-none" />

          <div className="relative z-10 p-5 sm:p-7 lg:p-10 space-y-4 sm:space-y-5">
            <div>
              <p className="text-xs font-semibold text-[var(--brand-accent)] mb-2">
                {isRtl
                  ? 'المعلّم الذكي · منصة معلمي ومعلمات التربية الدينية'
                  : 'SMART TEACHER AI · Religious Education Platform'}
              </p>
              <h1 className="text-xl sm:text-3xl font-extrabold leading-snug max-w-xl">
                {isRtl
                  ? 'حضّر درسك المعتمد، درسك التفاعلي، وعرض PowerPoint في دقائق.'
                  : 'Build your official lesson plan, interactive class, and PowerPoint deck in minutes.'}
              </h1>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 border-t border-white/15 pt-4 text-xs">
              <div className="flex items-start gap-2.5">
                <BookOpen className="w-4 h-4 text-[var(--brand-accent)] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-white">{isRtl ? 'تحضير معتمد' : 'Official Lesson Prep'}</p>
                  <p className="text-slate-300 mt-0.5">{isRtl ? 'جدول 7 حقول وتصدير Word' : 'Structured prep & Word export'}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Presentation className="w-4 h-4 text-[var(--brand-accent)] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-white">{isRtl ? 'عروض PPTX عربية' : 'Editable PPTX Decks'}</p>
                  <p className="text-slate-300 mt-0.5">{isRtl ? 'قوالب إسلامية ورسوم وأيقونات' : 'Curated themes, charts & icons'}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Layers className="w-4 h-4 text-[var(--brand-accent)] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-white">{isRtl ? 'تعلّم نشط وتفاعلي' : 'Active Interactive Class'}</p>
                  <p className="text-slate-300 mt-0.5">{isRtl ? 'أنشطة صفية وملف HTML مستقل' : 'Activities & offline HTML'}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Dedicated Teacher & Admin Sign-In / Registration Card */}
        <section className="order-1 lg:order-2 lg:col-span-5 app-surface-card rounded-2xl p-5 sm:p-7 lg:p-8 flex flex-col justify-between transition-colors">
          <div>
            {/* Primary Role Switcher: Teacher vs Admin */}
            <div className="mb-5">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                {isRtl ? 'اختر نوع الدخول إلى المنصة' : 'Select Portal Role'}
              </p>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleSelectRole('teacher')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap ${
                    !isAdminTab
                      ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                  }`}
                >
                  <GraduationCap className={`w-4 h-4 ${!isAdminTab ? 'text-[var(--brand-accent)]' : 'text-slate-500 dark:text-slate-400'}`} />
                  <span>{isRtl ? 'بوابة المعلّم' : 'Teacher Portal'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectRole('admin')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap ${
                    isAdminTab
                      ? 'bg-[var(--brand-primary)] text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                  }`}
                >
                  <Shield className={`w-4 h-4 ${isAdminTab ? 'text-[var(--brand-accent)]' : 'text-slate-500 dark:text-slate-400'}`} />
                  <span>{isRtl ? 'بوابة المدير' : 'Admin Portal'}</span>
                </button>
              </div>
            </div>

            {/* Colleague Invite Welcome Banner */}
            {incomingInviteCode && !isAdminTab && (
              <div className="mb-4 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 space-y-2">
                <div className="flex items-start gap-2.5">
                  <UserCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-950 dark:text-emerald-200 leading-relaxed">
                    <p className="font-extrabold">
                      {isRtl
                        ? 'أهلاً بك عبر دعوة زميل لتجربة المعلّم الذكي!'
                        : 'Welcome via a colleague invitation!'}
                    </p>
                    <p className="mt-0.5 text-[11px] text-emerald-800 dark:text-emerald-300">
                      {isRtl
                        ? 'يمكنك الدخول مباشرة بحساب Google بضغطة واحدة دون الحاجة لرقم ملف، أو استكشاف المنصة فوراً.'
                        : 'Sign in with one click using Google (no file number needed) or try the platform right away.'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* In-App Browser (WhatsApp / Facebook) Notice */}
            {isInAppWebView && (
              <div className="mb-4 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {isRtl
                    ? 'إذا واجهت صعوبة في الدخول بحساب Google داخل متصفح واتساب، اضغط على القائمة (⋮) بالأعلى واختر «الفتح في Chrome / Safari»، أو اضغط «معاينة المنصة» بالأسفل.'
                    : 'If Google sign-in is blocked inside WhatsApp’s built-in browser, tap the menu (⋮) and choose "Open in Chrome / Safari", or use Demo Preview below.'}
                </span>
              </div>
            )}

            {/* Fast 1-Click Google Entry for Teachers */}
            {!isAdminTab && mode !== 'reset' && (
              <div className="mb-4 space-y-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleSignIn}
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-sm font-extrabold transition-colors disabled:opacity-60"
                >
                  <Sparkles className="w-4 h-4 text-[var(--brand-accent)]" />
                  <span>
                    {isRtl ? 'الدخول السريع بحساب Google' : 'Quick Sign In with Google'}
                  </span>
                </button>
                <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500 pt-1">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  <span>{isRtl ? 'أو بالبريد الإلكتروني وكلمة المرور' : 'or use Gmail & password'}</span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                </div>
              </div>
            )}

            <div className="mb-4">
              <h2 className="text-xl font-extrabold text-[#0B1F3A] dark:text-white">
                {isAdminTab
                  ? isRtl
                    ? 'تسجيل دخول مدير المنصة'
                    : 'Administrator Sign In'
                  : mode === 'signin'
                  ? isRtl
                    ? 'تسجيل دخول المعلّم'
                    : 'Teacher Sign In'
                  : mode === 'signup'
                  ? isRtl
                    ? 'إنشاء حساب معلّم جديد'
                    : 'Create Teacher Account'
                  : copy.auth.resetPassword}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                {isAdminTab
                  ? isRtl
                    ? 'لإدارة ملفات المعلمين، الأرقام الوظيفية، وضبط سياسات المنصة.'
                    : 'Manage teacher directory, file numbers, and platform settings.'
                  : isRtl
                  ? 'أدخل بريدك عبر Gmail وكلمة المرور (رقم الملف اختياري ويمكن إضافته لاحقاً من الإعدادات).'
                  : 'Enter your Gmail address and password (file number is optional and can be added later in Settings).'}
              </p>
            </div>

            {/* Sub-mode Switcher */}
            <div className={`grid ${isAdminTab ? 'grid-cols-2' : 'grid-cols-3'} gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg mb-5`}>
              {(isAdminTab ? (['signin', 'reset'] as AuthMode[]) : (['signin', 'signup', 'reset'] as AuthMode[])).map(
                (m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => switchMode(m)}
                    className={`py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      mode === m
                        ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white'
                    }`}
                  >
                    {m === 'signin'
                      ? copy.auth.signIn
                      : m === 'signup'
                      ? copy.auth.signUp
                      : isRtl
                      ? 'استعادة كلمة المرور'
                      : 'Reset'}
                  </button>
                )
              )}
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* 1. Full Name (Required only on Sign-Up, optional on Sign-In) */}
              {!isAdminTab && mode !== 'reset' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    {isRtl ? 'الاسم الكامل' : 'Full Name'}{' '}
                    {mode === 'signup' ? (
                      <span className="text-red-600">*</span>
                    ) : (
                      <span className="text-slate-400 font-normal">({isRtl ? 'اختياري' : 'optional'})</span>
                    )}
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                    <input
                      type="text"
                      required={mode === 'signup'}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={isRtl ? 'مثال: أ. فاطمة حسن الموسوي' : 'e.g. Teacher Full Name'}
                      className="w-full ps-10 pe-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 text-sm text-[var(--brand-primary)] dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:border-[var(--brand-accent-strong)] dark:focus:border-[var(--brand-accent)] transition-colors"
                    />
                  </div>
                </div>
              )}

              {/* 2. Gmail Address */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  {isAdminTab
                    ? copy.auth.email
                    : isRtl
                    ? 'البريد الإلكتروني (عبر Gmail)'
                    : 'Gmail Address'}{' '}
                  <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                  <input
                    type="email"
                    required
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={isAdminTab ? 'admin@gmail.com' : 'teacher.name@gmail.com'}
                    className="w-full ps-10 pe-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 text-sm text-[var(--brand-primary)] dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:border-[var(--brand-accent-strong)] dark:focus:border-[var(--brand-accent)] transition-colors"
                  />
                </div>
              </div>

              {/* 3. Teacher File Number (Optional so invited colleagues can join smoothly) */}
              {!isAdminTab && mode !== 'reset' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    {isRtl ? 'رقم ملف المعلم' : 'Teacher File Number'}{' '}
                    <span className="text-slate-400 font-normal">({isRtl ? 'اختياري' : 'optional'})</span>
                  </label>
                  <div className="relative">
                    <Hash className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                    <input
                      type="text"
                      dir="ltr"
                      value={teacherFileNumber}
                      onChange={(e) => setTeacherFileNumber(e.target.value)}
                      placeholder="TCH-2026-001"
                      className="w-full ps-10 pe-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 text-sm font-mono-num text-[var(--brand-primary)] dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:border-[var(--brand-accent-strong)] dark:focus:border-[var(--brand-accent)] transition-colors"
                    />
                  </div>
                </div>
              )}

              {/* 4. Password */}
              {mode !== 'reset' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    {copy.auth.password} <span className="text-red-600">*</span>
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full ps-10 pe-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950 text-sm text-[var(--brand-primary)] dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:border-[var(--brand-accent-strong)] dark:focus:border-[var(--brand-accent)] transition-colors"
                    />
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300 leading-relaxed">
                  {error}
                </div>
              )}

              {info && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                  {info}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 min-h-[44px] px-4 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-sm font-bold shadow-xs transition-all disabled:opacity-60"
              >
                {loading
                  ? isRtl
                    ? 'جارٍ التحقق...'
                    : 'Processing...'
                  : isAdminTab
                  ? mode === 'reset'
                    ? copy.auth.submitReset
                    : isRtl
                    ? 'دخول لوحة المدير'
                    : 'Sign In to Admin Panel'
                  : mode === 'signin'
                  ? copy.auth.submitSignIn
                  : mode === 'signup'
                  ? copy.auth.submitSignUp
                  : copy.auth.submitReset}
              </button>
            </form>

            {/* Google Quick Auth Divider + CTA (shown below for Admin tab) */}
            {isAdminTab && mode !== 'reset' && (
              <>
                <div className="my-4 flex items-center gap-3 text-xs text-slate-400 dark:text-slate-500">
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  <span>{isRtl ? 'أو المتابعة بحساب Google' : 'or continue with Google'}</span>
                  <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleSignIn}
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-3 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[var(--brand-primary)] dark:text-slate-100 text-sm font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-60"
                >
                  <Sparkles className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                  <span>
                    {isRtl ? 'دخول المدير بحساب Google' : 'Admin Sign In with Google'}
                  </span>
                </button>
              </>
            )}
          </div>

          {/* Quiet Demo Preview Footer */}
          <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {isRtl ? 'ترغب باستكشاف نموذج جاهز أولًا؟' : 'Want to preview a sample lesson?'}
              </span>
              <button
                type="button"
                onClick={onEnterDemo}
                className="text-xs font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] hover:underline transition-colors whitespace-nowrap"
              >
                {copy.auth.demoPreviewBtn}
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <span>{isRtl ? 'آخر تحديث للموقع:' : 'Last site update:'}</span>
              <time dateTime={SITE_LAST_UPDATED_ISO} className="font-mono-num font-semibold text-slate-600 dark:text-slate-300">
                {formatSiteLastUpdated(lang)}
              </time>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
