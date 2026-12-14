import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileQuestion,
  Link2,
  MessageCircle,
  Presentation,
  QrCode,
  RotateCcw,
  Share2,
  UserPlus,
} from 'lucide-react';
import {
  isPrivateNonShareableUrl,
  isRunningOnPrivateDevPreview,
  repairShareableUrl,
  resolvePublicAppOrigin,
  saveCustomPublicAppUrl,
} from '../services/publicUrlService';
import type { AppLanguage } from '../types/lesson';

export interface InviteColleaguesViewProps {
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
}

type InviteTemplateId = 'comprehensive' | 'concise' | 'feedback';

function buildInviteMessage(params: {
  lang: AppLanguage;
  template: InviteTemplateId;
  appUrl: string;
  teacherName: string;
  schoolName: string;
  includeSender: boolean;
  includeSteps: boolean;
  includeFeedbackAsk: boolean;
}): string {
  const {
    lang,
    template,
    appUrl,
    teacherName,
    schoolName,
    includeSender,
    includeSteps,
    includeFeedbackAsk,
  } = params;

  const rawClean = appUrl.trim() || resolvePublicAppOrigin();
  const cleanUrl = repairShareableUrl(rawClean);
  const senderLineAr =
    includeSender && teacherName.trim()
      ? `\nمع خالص التحية،\n*${teacherName.trim()}*${schoolName.trim() ? ` — ${schoolName.trim()}` : ''}`
      : '';
  const senderLineEn =
    includeSender && teacherName.trim()
      ? `\nBest regards,\n*${teacherName.trim()}*${schoolName.trim() ? ` — ${schoolName.trim()}` : ''}`
      : '';

  if (lang === 'en') {
    if (template === 'concise') {
      return [
        `Hello colleagues 👋`,
        `I’d like to share *SMART TEACHER AI*, a platform that turns any lesson file into ready-to-teach classroom materials in minutes:`,
        `• Official formatted lesson plans (Word & PDF)`,
        `• Editable PowerPoint (PPTX) presentations`,
        `• Bloom-tagged Question Banks (Excel & CSV), interactive lessons & student QR tools`,
        ``,
        `🔗 *Open / Install the App:*`,
        cleanUrl,
        includeFeedbackAsk
          ? `\n💬 Try it on one of your lessons and let me know your feedback!`
          : '',
        senderLineEn,
      ]
        .filter((part) => part !== '')
        .join('\n');
    }

    if (template === 'feedback') {
      return [
        `Hello fellow teachers,`,
        `We are testing *SMART TEACHER AI* to save lesson-prep time and make classroom delivery easier, and I would love your honest feedback.`,
        ``,
        `📌 *What you can generate from one lesson file:*`,
        `• Complete lesson plans & student worksheets (Word / PDF)`,
        `• Ready-to-edit PowerPoint (PPTX) slide decks`,
        `• Categorized Question Banks, quizzes, and offline interactive lessons`,
        `• One-click bulk download of all files & student QR codes`,
        ``,
        `🔗 *App Link:*`,
        cleanUrl,
        includeSteps
          ? `\n🧭 *Quick Start:*\n1. Open the link and sign in with Google.\n2. Upload a lesson PDF or paste lesson text.\n3. Review the outputs or download everything from *Results & Downloads*.`
          : '',
        includeFeedbackAsk
          ? `\n💬 *Your feedback matters:* Please test it on one upcoming lesson and reply with any suggestions or improvements you’d like to see.`
          : '',
        senderLineEn,
      ]
        .filter((part) => part !== '')
        .join('\n');
    }

    return [
      `Hello fellow teachers,`,
      `I’m glad to invite you to try *SMART TEACHER AI*, an AI-assisted teaching workspace built to save prep time and elevate classroom lessons.`,
      ``,
      `📌 *Key Features:*`,
      `• *Lesson Plans & Worksheets:* Official formatted plans (Word & PDF) plus student worksheets without answer keys.`,
      `• *PowerPoint Decks (PPTX):* Editable 16:9 slide presentations tailored to your lesson.`,
      `• *Question Banks & Competitions:* Bloom-classified questions (Excel/CSV), electronic competitions, and offline interactive lessons.`,
      `• *Student QR & Bulk Downloads:* Share activities via QR code and download all generated files in one click.`,
      ``,
      `🔗 *Open / Install the App:*`,
      cleanUrl,
      includeSteps
        ? `\n🧭 *How to Get Started:*\n1. Open the link and sign in with your Google account (you can also install it as an app on mobile or desktop).\n2. Click *Upload Lesson (PDF)* and upload your lesson file or paste text.\n3. Open *Results & Downloads* to download all files together, or *Student Tools (QR)* to share with students.`
        : '',
      includeFeedbackAsk
        ? `\n💬 I would really appreciate your feedback and suggestions after trying it on one of your lessons!`
        : '',
      senderLineEn,
    ]
      .filter((part) => part !== '')
      .join('\n');
  }

  // Arabic Templates
  if (template === 'concise') {
    return [
      `السلام عليكم ورحمة الله وبركاته، الزميلات والزملاء الكرام 🌷`,
      `أشارككم تطبيق *«المعلّم الذكي – SMART TEACHER AI»* الذي يحوّل ملف أي درس خلال دقائق إلى:`,
      `• *خطط تحضير رسمية* وبطاقات نشاط للطلبة (Word و PDF).`,
      `• *عروض PowerPoint* جاهزة وقابلة للتعديل بالكامل.`,
      `• *بنوك أسئلة* مصنّفة حسب بلوم، ودروس ومسابقات تفاعلية مع *رموز QR* للطلاب.`,
      ``,
      `🔗 *رابط الدخول وتحميل التطبيق:*`,
      cleanUrl,
      includeFeedbackAsk
        ? `\n💬 جرّبوه على أحد دروسكم وشاركوني ملاحظاتكم واقتراحاتكم!`
        : '',
      senderLineAr,
    ]
      .filter((part) => part !== '')
      .join('\n');
  }

  if (template === 'feedback') {
    return [
      `السلام عليكم ورحمة الله وبركاته`,
      `الزميلات والزملاء المعلمون الكرام، تحية طيبة 🌷`,
      `ندعوكم لتجربة منصة *«المعلّم الذكي – SMART TEACHER AI»* ومشاركتنا آراءكم وملاحظاتكم لتطويرها بما يخدم عملنا الصفي اليومي.`,
      ``,
      `📌 *أبرز ما يقدّمه التطبيق من ملف درس واحد:*`,
      `• تحويل الدرس إلى *خطة تحضير رسمية* و*ملخص PDF* و*ورقة عمل للطلاب*.`,
      `• إنشاء *عرض تقديمي PowerPoint (PPTX)* قابل للتعديل.`,
      `• توليد *بنك أسئلة* شامل (Excel و CSV) ومسابقات وألعاب تفاعلية.`,
      `• تنزيل جميع ملفات الدرس دفعة واحدة من قسم *«النتائج والتنزيلات»*.`,
      ``,
      `🔗 *رابط التطبيق:*`,
      cleanUrl,
      includeSteps
        ? `\n🧭 *خطوات التجربة السريعة:*\n1️⃣ افتح الرابط وسجّل الدخول بحساب Google.\n2️⃣ اضغط على *«رفع درس جديد»* وارفع ملف الدرس (PDF أو صورة أو نص).\n3️⃣ تصفّح المخرجات أو نزّل جميع الملفات بضغطة واحدة من *«النتائج والتنزيلات»*.`
        : '',
      includeFeedbackAsk
        ? `\n💬 *رأيكم يهمّنا:* بعد تجربة درس واحد، يسعدني سماع ملاحظاتكم أو أي ميزة ترون أنها ستفيدكم أكثر داخل الصف.`
        : '',
      senderLineAr,
    ]
      .filter((part) => part !== '')
      .join('\n');
  }

  // Comprehensive Arabic Template (default)
  return [
    `السلام عليكم ورحمة الله وبركاته`,
    `الزميلات والزملاء المعلمون الكرام، تحية طيبة وبعد 🌷`,
    ``,
    `يسعدني أن أدعوكم لتجربة تطبيق *«المعلّم الذكي – SMART TEACHER AI»*، وهي منصة تعليمية ذكية صُمّمت لتسهيل عمل المعلم وتوفير وقته في إعداد الدروس والأنشطة الصفية بجودة عالية.`,
    ``,
    `📌 *أبرز مميزات التطبيق:*`,
    `• *تحويل الدروس إلى خطط تحضير رسمية* قابلة للتعديل والطباعة (Word و PDF) وملخص تنفيذي للدرس.`,
    `• *إعداد عروض PowerPoint (PPTX)* منسّقة وقابلة للتعديل بالكامل.`,
    `• *بناء بنوك أسئلة* مصنّفة حسب مستويات بلوم (Excel و CSV) ومسابقات وألعاب تعليمية.`,
    `• *دروس تفاعلية مستقلة* تعمل حتى بدون إنترنت، مع *رموز QR* لدخول الطلاب مباشرة من هواتفهم.`,
    `• *قسم «النتائج والتنزيلات»* لتحميل جميع ملفات الدرس معاً بضغطة زر واحدة.`,
    ``,
    `🔗 *رابط الدخول وتحميل التطبيق:*`,
    cleanUrl,
    includeSteps
      ? `\n🧭 *كيفية العمل على التطبيق بخطوات بسيطة:*\n1️⃣ افتح الرابط وسجّل الدخول بحساب Google (ويمكنك تثبيته كتطبيق على الهاتف أو الحاسوب).\n2️⃣ اضغط على *«رفع درس جديد (PDF)»* وارفع ملف الدرس أو الصق نصه.\n3️⃣ اختر المادة والصف والمدة، وانتظر لحظات لتجهيز جميع المخرجات تلقائياً.\n4️⃣ افتح قسم *«النتائج والتنزيلات»* لتنزيل كل الملفات دفعة واحدة، أو *«أدوات الطلاب (QR)»* لمشاركتها مع طلابك.`
      : '',
    includeFeedbackAsk
      ? `\n💬 *ملاحظاتكم تصنع الفرق:* أرحّب جداً بتجربتكم للتطبيق وإرسال آرائكم واقتراحاتكم لنطوّره معاً بأفضل صورة.`
      : '',
    senderLineAr,
  ]
    .filter((part) => part !== '')
    .join('\n');
}

function renderWhatsAppFormattedLine(line: string, lineIdx: number): React.ReactNode {
  if (!line.trim()) {
    return <div key={lineIdx} className="h-2.5" />;
  }
  const parts = line.split(/(\*[^*]+\*|https?:\/\/[^\s]+)/g);
  return (
    <div key={lineIdx} className="leading-relaxed break-words">
      {parts.map((part, idx) => {
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
          return (
            <strong key={idx} className="font-extrabold text-[#0B1F3A] dark:text-white">
              {part.slice(1, -1)}
            </strong>
          );
        }
        if (/^https?:\/\//i.test(part)) {
          return (
            <span
              key={idx}
              dir="ltr"
              className="inline-block text-sky-700 dark:text-sky-400 underline break-all"
            >
              {part}
            </span>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      })}
    </div>
  );
}

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for restricted iframe permissions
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

export const InviteColleaguesView: React.FC<InviteColleaguesViewProps> = ({
  lang,
  teacherName = '',
  schoolName = '',
}) => {
  const isRtl = lang === 'ar';
  const defaultUrl = useMemo(() => resolvePublicAppOrigin(), []);
  const autoConvertedFromDev = useMemo(() => isRunningOnPrivateDevPreview(), []);

  const [template, setTemplate] = useState<InviteTemplateId>('comprehensive');
  const [appUrl, setAppUrl] = useState<string>(defaultUrl);
  const urlIsPrivate = isPrivateNonShareableUrl(appUrl);
  const [includeSender, setIncludeSender] = useState<boolean>(Boolean(teacherName.trim()));
  const [includeSteps, setIncludeSteps] = useState<boolean>(true);
  const [includeFeedbackAsk, setIncludeFeedbackAsk] = useState<boolean>(true);
  const [isCustomEdited, setIsCustomEdited] = useState<boolean>(false);
  const [customMessage, setCustomMessage] = useState<string>('');
  const [copiedState, setCopiedState] = useState<'idle' | 'message' | 'link'>('idle');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const generatedMessage = useMemo(
    () =>
      buildInviteMessage({
        lang,
        template,
        appUrl,
        teacherName,
        schoolName,
        includeSender,
        includeSteps,
        includeFeedbackAsk,
      }),
    [lang, template, appUrl, teacherName, schoolName, includeSender, includeSteps, includeFeedbackAsk]
  );

  const activeMessage = isCustomEdited ? customMessage : generatedMessage;

  useEffect(() => {
    const cleanUrl = appUrl.trim() || defaultUrl;
    if (!cleanUrl) return;
    let cancelled = false;
    QRCode.toDataURL(cleanUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [appUrl, defaultUrl]);

  const handleCopyMessage = async () => {
    const ok = await copyTextSafely(activeMessage);
    if (ok) {
      setCopiedState('message');
      window.setTimeout(() => setCopiedState('idle'), 2600);
    }
  };

  const handleCopyLink = async () => {
    const ok = await copyTextSafely(appUrl.trim() || defaultUrl);
    if (ok) {
      setCopiedState('link');
      window.setTimeout(() => setCopiedState('idle'), 2600);
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = 'smart_teacher_ai_invite_qr.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(activeMessage)}`;

  const templateTabs: { id: InviteTemplateId; labelAr: string; labelEn: string }[] = [
    { id: 'comprehensive', labelAr: 'دعوة شاملة للزملاء', labelEn: 'Full Invitation' },
    { id: 'concise', labelAr: 'رسالة مختصرة وسريعة', labelEn: 'Short & Crisp' },
    { id: 'feedback', labelAr: 'دعوة للتجربة والملاحظات', labelEn: 'Feedback Request' },
  ];

  const highlightFeatures = [
    {
      icon: BookOpen,
      title: isRtl ? 'خطط تحضير رسمية وملخصات' : 'Official Lesson Plans & Summaries',
      desc: isRtl
        ? 'تحويل ملفات الدروس إلى خطط Word وPDF وبطاقات نشاط للطلبة.'
        : 'Convert lessons into editable Word/PDF prep sheets & student worksheets.',
    },
    {
      icon: Presentation,
      title: isRtl ? 'عروض PowerPoint أصلية' : 'Editable PowerPoint Decks',
      desc: isRtl
        ? 'توليد شرائح عرض 16:9 منسّقة وجاهزة للتعديل والعرض الصفي.'
        : 'Generate clean 16:9 PowerPoint slides ready for classroom delivery.',
    },
    {
      icon: FileQuestion,
      title: isRtl ? 'بنوك أسئلة ومسابقات وQR' : 'Question Banks, Quizzes & QR',
      desc: isRtl
        ? 'أسئلة مصنّفة حسب بلوم (Excel/CSV) مع مسابقات ورموز QR للطلاب.'
        : 'Bloom-tagged banks (Excel/CSV), competitions, and student QR access.',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 transition-colors">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl lg:text-2xl font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'دعوة الزملاء المعلمين' : 'Invite Fellow Teachers'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
                {isRtl
                  ? 'رسالة دعوة جاهزة ومنسّقة لواتساب تشرح مميزات المنصة ورابط الدخول وطريقة الاستخدام — انسخها بضغطة زر أو أرسلها مباشرة لمجموعات المعلمين.'
                  : 'Ready-to-send WhatsApp invitation explaining the platform’s features with your app link — copy in one click or share directly.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyMessage()}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold transition-colors whitespace-nowrap ${
                copiedState === 'message'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[var(--brand-primary)] text-white hover:opacity-95'
              }`}
            >
              {copiedState === 'message' ? (
                <Check className="w-4 h-4" />
              ) : (
                <Copy className="w-4 h-4 text-[var(--brand-accent)]" />
              )}
              <span>
                {copiedState === 'message'
                  ? isRtl
                    ? 'تم نسخ الرسالة!'
                    : 'Message Copied!'
                  : isRtl
                  ? 'نسخ الرسالة بضغطة زر'
                  : 'Copy Message'}
              </span>
            </button>

            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{isRtl ? 'إرسال عبر واتساب' : 'Share on WhatsApp'}</span>
            </a>
          </div>
        </div>

        {/* Highlighted Features Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-5 pt-5 border-t border-slate-100 dark:border-slate-800">
          {highlightFeatures.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80"
              >
                <div className="w-9 h-9 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                    {item.title}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Primary Column: Controls & Editable Message */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 transition-colors">
          {/* Template Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'اختر أسلوب الرسالة' : 'Choose Message Style'}
              </label>
              {isCustomEdited && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomEdited(false);
                    setCustomMessage('');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] hover:underline whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{isRtl ? 'استعادة النص التلقائي' : 'Reset to Template'}</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {templateTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setTemplate(tab.id);
                    setIsCustomEdited(false);
                  }}
                  className={`px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap ${
                    template === tab.id
                      ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                      : 'bg-[#F7F9FC] dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[var(--brand-accent-strong)]'
                  }`}
                >
                  {isRtl ? tab.labelAr : tab.labelEn}
                </button>
              ))}
            </div>
          </div>

          {/* App Link Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="invite-app-url"
                className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100 flex items-center gap-1.5"
              >
                <Link2 className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                <span>{isRtl ? 'رابط التطبيق المُضمّن في الرسالة' : 'App Link Included in Message'}</span>
              </label>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white whitespace-nowrap"
              >
                {copiedState === 'link' ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" />
                    <span className="text-emerald-700 dark:text-emerald-400">
                      {isRtl ? 'تم نسخ الرابط' : 'Link Copied'}
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>{isRtl ? 'نسخ الرابط فقط' : 'Copy Link Only'}</span>
                  </>
                )}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="invite-app-url"
                type="url"
                dir="ltr"
                value={appUrl}
                onChange={(e) => {
                  const next = e.target.value;
                  setAppUrl(next);
                  if (next.trim() && !isPrivateNonShareableUrl(next)) {
                    saveCustomPublicAppUrl(next);
                  }
                  if (isCustomEdited) setIsCustomEdited(false);
                }}
                placeholder="https://..."
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-xs font-mono-num text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-accent-strong)]"
              />
              {appUrl !== defaultUrl && defaultUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setAppUrl(defaultUrl);
                    saveCustomPublicAppUrl('');
                    setIsCustomEdited(false);
                  }}
                  title={isRtl ? 'استعادة الرابط العام للمنصة' : 'Restore public app URL'}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {urlIsPrivate ? (
              <div className="mt-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    {isRtl
                      ? 'تنبيه: هذا رابط معاينة خاص (aistudio أو ais-dev) وسيُظهر خطأ 403 لبقية المعلمين. استخدم الرابط العام القابل للمشاركة.'
                      : 'Warning: This is a private preview URL (aistudio or ais-dev) and will show a 403 error to other teachers. Switch to the public shareable URL.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAppUrl(defaultUrl);
                    setIsCustomEdited(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white text-[11px] font-bold whitespace-nowrap"
                >
                  {isRtl ? 'تحويل للرابط العام' : 'Use Public Link'}
                </button>
              </div>
            ) : autoConvertedFromDev ? (
              <p className="mt-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isRtl
                    ? 'تم ضبط الرابط تلقائياً على رابط المشاركة العام (ais-pre) لتمكين المعلمين من الدخول مباشرة دون خطأ 403.'
                    : 'Automatically set to the public Shared App URL (ais-pre) so colleagues can open it without 403 errors.'}
                </span>
              </p>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'هذا هو الرابط العام الذي يفتح للمعلمين مباشرة؛ وإذا نشرت التطبيق على نطاق خاص يمكنك لصقه هنا.'
                  : 'This is the public link for colleagues; if you deployed to a custom domain, you can paste it here.'}
              </p>
            )}
          </div>

          {/* Personalization Checkboxes */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 py-3 px-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-xs">
            <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-[#0B1F3A] dark:text-slate-200 select-none">
              <input
                type="checkbox"
                checked={includeSteps}
                onChange={(e) => {
                  setIncludeSteps(e.target.checked);
                  setIsCustomEdited(false);
                }}
                disabled={template === 'concise'}
                className="accent-[#0B1F3A] rounded"
              />
              <span className={template === 'concise' ? 'opacity-50' : ''}>
                {isRtl ? 'إدراج خطوات الاستخدام' : 'Include Quick Steps'}
              </span>
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-[#0B1F3A] dark:text-slate-200 select-none">
              <input
                type="checkbox"
                checked={includeFeedbackAsk}
                onChange={(e) => {
                  setIncludeFeedbackAsk(e.target.checked);
                  setIsCustomEdited(false);
                }}
                className="accent-[#0B1F3A] rounded"
              />
              <span>{isRtl ? 'طلب الملاحظات والتقييم' : 'Ask for Feedback'}</span>
            </label>

            {teacherName.trim() && (
              <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-[#0B1F3A] dark:text-slate-200 select-none">
                <input
                  type="checkbox"
                  checked={includeSender}
                  onChange={(e) => {
                    setIncludeSender(e.target.checked);
                    setIsCustomEdited(false);
                  }}
                  className="accent-[#0B1F3A] rounded"
                />
                <span>{isRtl ? 'إضافة توقيع اسمي' : 'Sign with My Name'}</span>
              </label>
            )}
          </div>

          {/* Editable Message Textarea */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="invite-message-editor"
                className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100"
              >
                {isRtl ? 'نص الرسالة (قابل للتعديل المباشر)' : 'Invitation Message (Editable)'}
              </label>
              <span className="text-[11px] font-mono-num tabular-nums text-slate-500 dark:text-slate-400">
                {activeMessage.length} {isRtl ? 'حرف' : 'chars'}
              </span>
            </div>
            <textarea
              id="invite-message-editor"
              rows={13}
              value={activeMessage}
              onChange={(e) => {
                setCustomMessage(e.target.value);
                setIsCustomEdited(true);
              }}
              className="w-full p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-xs sm:text-[13px] leading-relaxed text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-accent-strong)] resize-y"
            />
          </div>

          {/* Bottom Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyMessage()}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold transition-colors whitespace-nowrap ${
                  copiedState === 'message'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[var(--brand-primary)] text-white hover:opacity-95'
                }`}
              >
                {copiedState === 'message' ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4 text-[var(--brand-accent)]" />
                )}
                <span>
                  {copiedState === 'message'
                    ? isRtl
                      ? 'تم نسخ الرسالة بنجاح'
                      : 'Copied to Clipboard'
                    : isRtl
                    ? 'نسخ الرسالة كاملة'
                    : 'Copy Full Message'}
                </span>
              </button>

              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#16A34A] text-[#15803D] dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/50 text-xs font-extrabold transition-colors whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{isRtl ? 'فتح في واتساب' : 'Open in WhatsApp'}</span>
              </a>
            </div>
          </div>
        </section>

        {/* Right/Secondary Column: Live WhatsApp Preview + QR Card */}
        <aside className="lg:col-span-5 space-y-5">
          {/* WhatsApp Live Preview */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden transition-colors">
            <div className="bg-[#075E54] text-white px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                  <MessageCircle className="w-4 h-4 text-white" />
                </div>
                <div>
                  <div className="text-xs font-extrabold">
                    {isRtl ? 'معاينة رسالة واتساب' : 'WhatsApp Preview'}
                  </div>
                  <div className="text-[10px] text-emerald-100">
                    {isRtl ? 'مجموعة المعلمين' : 'Teachers Group'}
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-mono-num text-emerald-100">
                {isRtl ? 'جاهزة للإرسال' : 'Ready'}
              </span>
            </div>

            <div className="p-4 bg-[#EFEAE2] dark:bg-slate-950/70">
              <div className="bg-[#D9FDD3] dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/70 rounded-xl p-3.5 text-xs text-[#111B21] dark:text-slate-100 shadow-xs space-y-0.5 max-h-[380px] overflow-y-auto">
                {activeMessage.split('\n').map((line, i) => renderWhatsAppFormattedLine(line, i))}
                <div className="pt-2 text-end text-[10px] font-mono-num text-slate-500 dark:text-slate-400">
                  ✓✓
                </div>
              </div>
            </div>
          </div>

          {/* Quick QR Code Share Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 transition-colors">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                  <span>{isRtl ? 'رمز QR لدعوة المعلمين' : 'App Invite QR Code'}</span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {isRtl
                    ? 'يمكن للزملاء مسح الرمز بالكاميرا لفتح التطبيق مباشرة في اجتماعات القسم أو المجموعات.'
                    : 'Colleagues can scan this code to open the platform directly during staff meetings.'}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="w-36 h-36 rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-2 flex items-center justify-center shrink-0">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={isRtl ? 'رمز QR لرابط التطبيق' : 'App invite QR code'}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <QrCode className="w-10 h-10 text-slate-300" />
                )}
              </div>

              <div className="flex-1 space-y-2.5 text-center sm:text-start">
                <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isRtl
                    ? 'نزّل الصورة وأرفقها مع رسالة الدعوة في واتساب أو اعرضها على الشاشة للزملاء.'
                    : 'Download this QR image to attach alongside your WhatsApp message or show on screen.'}
                </div>
                <button
                  type="button"
                  disabled={!qrDataUrl}
                  onClick={handleDownloadQr}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                  <span>{isRtl ? 'تنزيل رمز QR (PNG)' : 'Download QR (PNG)'}</span>
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
