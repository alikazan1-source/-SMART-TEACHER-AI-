import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  FileQuestion,
  Globe,
  Layers,
  Presentation,
} from 'lucide-react';
import type { AppLanguage } from '../types/lesson';
import { DESIGN_TEMPLATES } from '../data/templates';
import { PWAInstallButton } from './PWAControls';
import { AppBrandLogo, OFFICIAL_APP_LOGO_SRC } from './AppBrandLogo';
import { TemplateMiniSlidePreview } from './PresentationTemplatePicker';
import { formatSiteLastUpdated, SITE_LAST_UPDATED_ISO } from '../utils/siteUpdateInfo';
import heroShiaTeacherImg from '../assets/images/hero_shia_teacher_1796387615792.jpg';
import heroShiaMaleTeacherImg from '../assets/images/hero_shia_male_teacher_1796388000722.jpg';

interface HomePageProps {
  lang: AppLanguage;
  isAuthenticated: boolean;
  onToggleLang: () => void;
  onGoSignIn: () => void;
  onGoSignUp: () => void;
  onGoDashboard: () => void;
  onGoTemplates: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  lang,
  isAuthenticated,
  onToggleLang,
  onGoSignIn,
  onGoSignUp,
  onGoDashboard,
  onGoTemplates,
}) => {
  const isRtl = lang === 'ar';
  const [heroImgOk, setHeroImgOk] = useState(true);
  const [activeHeroIdx, setActiveHeroIdx] = useState<0 | 1>(0);

  const heroSlides = [
    {
      id: 'female_teacher',
      src: heroShiaTeacherImg,
      alt: isRtl
        ? 'معلّمة تربية دينية بالحجاب الشرعي الإسلامي تحضّر درسًا رقميًا'
        : 'Islamic Religious Education female teacher preparing a digital lesson',
    },
    {
      id: 'male_teacher',
      src: heroShiaMaleTeacherImg,
      alt: isRtl
        ? 'معلّم تربية دينية يحضّر درسًا إلكترونيًا وعرضًا تقديميًا'
        : 'Islamic Religious Education male teacher preparing a digital lesson',
    },
  ];

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const timer = window.setInterval(() => {
      setActiveHeroIdx((prev) => (prev === 0 ? 1 : 0));
    }, 5500);

    return () => window.clearInterval(timer);
  }, []);

  const pillars = [
    {
      icon: <BookOpen className="w-5 h-5 text-[#A58032]" />,
      index: '01',
      title: isRtl ? 'خطة درس تربوية متكاملة' : 'Pedagogical Lesson Plans',
      desc: isRtl
        ? 'أهداف معرفية ومهارية ووجدانية، تمهيد مشوّق، استراتيجيات نشطة، وتوزيع زمني دقيق يطابق مدة الحصة.'
        : 'Cognitive, skill, and affective objectives with engaging hooks and exact minute-by-minute class timing.',
    },
    {
      icon: <Layers className="w-5 h-5 text-[#A58032]" />,
      index: '02',
      title: isRtl ? 'درس تفاعلي للسبورة الذكية' : 'Interactive Browser Lessons',
      desc: isRtl
        ? 'خرائط مفاهيم، بطاقات تفاعلية، سحب وإفلات، ترتيب خطوات، ومسابقات جماعية مع تنزيل HTML دون اتصال.'
        : 'Concept maps, flashcards, drag-and-drop matching, step ordering, and team quizzes exportable as offline HTML.',
    },
    {
      icon: <Presentation className="w-5 h-5 text-[#A58032]" />,
      index: '03',
      title: isRtl ? 'عروض PowerPoint أصلية (PPTX)' : 'Native Editable PowerPoint',
      desc: isRtl
        ? 'شرائح 16:9 قابلة للتحرير الكامل مع محاذاة عربية RTL سليمة، جداول أصلية، وملاحظات للمعلّم.'
        : 'True 16:9 editable PPTX decks with proper Arabic RTL alignment, native tables, and speaker notes.',
    },
    {
      icon: <FileQuestion className="w-5 h-5 text-[#A58032]" />,
      index: '04',
      title: isRtl ? 'بنك أسئلة وتدقيق مصدر' : 'Question Bank & Source Audit',
      desc: isRtl
        ? 'توثيق بأرقام الصفحات، تمييز واضح بين المصدر ومقترحات الذكاء الاصطناعي، وضوابط أمان للمواد الدينية.'
        : 'Page-referenced verification separating source facts from AI suggestions, plus strict religious-text safeguards.',
    },
  ];

  const steps = [
    {
      num: '01',
      title: isRtl ? 'رفع ملف الدرس' : 'Upload Lesson Source',
      text: isRtl
        ? 'ارفع ملف PDF أو صور صفحات الكتاب مع تحديد المادة والصف وزمن الحصة.'
        : 'Upload lesson PDFs or textbook photos and configure grade, subject, and duration.',
    },
    {
      num: '02',
      title: isRtl ? 'التحليل والاستخراج الموثّق' : 'Verified OCR & Extraction',
      text: isRtl
        ? 'استخراج الأفكار والمفاهيم والشواهد بأرقام الصفحات مع تقرير الصفحات غير المقروءة.'
        : 'Extract main ideas, terms, and citations with exact page references for teacher review.',
    },
    {
      num: '03',
      title: isRtl ? 'التخصيص في الاستوديو' : 'Design Studio & Editor',
      text: isRtl
        ? 'اختر القالب والألوان والخطوط وعدّل أي شريحة أو أعد توليد عنصر واحد فقط.'
        : 'Pick templates, customize typography, edit slides, or regenerate any single item.',
    },
    {
      num: '04',
      title: isRtl ? 'التصدير والحفظ السحابي' : 'Export & Cloud Library',
      text: isRtl
        ? 'نزّل PowerPoint وHTML وPDF واحفظ مشروعك في مكتبتك السحابية الخاصة أو شاركه برابط آمن.'
        : 'Export PPTX, standalone HTML, and PDF while syncing securely to your private cloud library.',
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--ink-primary)] flex flex-col transition-colors">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white/90 dark:bg-[#0D1626]/90 backdrop-blur-md border-b border-[var(--line)] px-4 sm:px-6 lg:px-12 py-3.5 sm:py-4 flex items-center justify-between gap-3 sm:gap-8 sticky top-0 z-30">
        <a href="#/" className="shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A253] rounded-xl">
          <AppBrandLogo lang={lang} variant="light" />
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-600 dark:text-slate-300">
          <button
            type="button"
            onClick={() => document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' })}
            className="hover:text-[var(--brand-primary)] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {isRtl ? 'المخرجات' : 'Features'}
          </button>
          <button
            type="button"
            onClick={() => document.getElementById('workflow')?.scrollIntoView({ behavior: 'smooth' })}
            className="hover:text-[var(--brand-primary)] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {isRtl ? 'آلية العمل' : 'Workflow'}
          </button>
          <button
            type="button"
            onClick={onGoTemplates}
            className="hover:text-[var(--brand-primary)] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {isRtl ? 'قوالب العروض' : 'Templates'}
          </button>
          <button
            type="button"
            onClick={onGoDashboard}
            className="hover:text-[var(--brand-primary)] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {isRtl ? 'لوحة التحكم' : 'Dashboard'}
          </button>
        </nav>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={isAuthenticated ? onGoDashboard : onGoSignIn}
            className="px-4 py-2 min-h-[40px] rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] shadow-xs transition-all whitespace-nowrap shrink-0"
          >
            {isAuthenticated
              ? isRtl
                ? 'فتح لوحة التحكم'
                : 'Open Dashboard'
              : isRtl
              ? 'تسجيل الدخول'
              : 'Sign In'}
          </button>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 py-8 sm:py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between py-2 space-y-6">
              <div className="space-y-4 sm:space-y-5">
                <p className="text-xs font-semibold text-[#A58032]">
                  {isRtl
                    ? 'المعلّم الذكي – SMART TEACHER AI · لجميع المواد والمراحل الدراسية'
                    : 'SMART TEACHER AI · K-12 & University Instructional Platform'}
                </p>
                <h1 className="text-2xl sm:text-4xl lg:text-[2.75rem] font-extrabold text-[#0B1F3A] dark:text-slate-100 leading-[1.24]">
                  {isRtl
                    ? 'حوّل ملف الدرس إلى حصة تفاعلية وعرض PowerPoint أصلي في دقائق.'
                    : 'Turn lesson documents into interactive classes and editable PowerPoint decks.'}
                </h1>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                  {isRtl
                    ? 'منصة تعليمية احترافية مدعومة بالذكاء الاصطناعي تساعد المعلم على استخراج محتوى PDF والصور بدقة، وبناء خطة تربوية موزّعة زمنيًا، ودرس تفاعلي للسبورة الذكية، وعرض PPTX عربي قابل للتحرير الكامل.'
                    : 'An AI-powered instructional design studio that analyzes lesson PDFs and images, builds timed pedagogical plans, interactive browser lessons, and native editable 16:9 PPTX slides.'}
                </p>
              </div>

              <div className="space-y-5 pt-2">
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                  <button
                    type="button"
                    onClick={isAuthenticated ? onGoDashboard : onGoSignUp}
                    className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 min-h-[46px] rounded-xl bg-[var(--brand-primary)] text-white text-sm font-bold hover:bg-[var(--brand-primary-hover)] shadow-sm transition-all whitespace-nowrap"
                  >
                    <span>
                      {isAuthenticated
                        ? isRtl
                          ? 'الانتقال إلى مساحة العمل'
                          : 'Go to Workspace'
                        : isRtl
                        ? 'إنشاء حساب معلم مجانًا'
                        : 'Create Teacher Account'}
                    </span>
                    {isRtl ? <ArrowLeft className="w-4 h-4 text-[#D8BA75]" /> : <ArrowRight className="w-4 h-4 text-[#D8BA75]" />}
                  </button>

                  <button
                    type="button"
                    onClick={onGoDashboard}
                    className="w-full sm:w-auto px-5 py-3 min-h-[46px] rounded-xl border border-[#C6A253]/80 bg-white dark:bg-[#111A2C] text-[var(--brand-primary)] dark:text-slate-100 text-sm font-bold hover:bg-[var(--brand-accent-soft)] dark:hover:bg-amber-950/35 transition-all whitespace-nowrap"
                  >
                    {isRtl ? 'استعراض لوحة التحكم' : 'Explore Dashboard'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span>{isRtl ? 'دعم كامل للعربية RTL والإنجليزية LTR' : 'Full Arabic RTL & English LTR'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{isRtl ? 'تصدير PPTX وHTML وPDF' : 'PPTX, HTML & PDF Export'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{isRtl ? 'حفظ سحابي آمن وPWA' : 'Secure Cloud & PWA'}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isRtl ? 'آخر تحديث للموقع:' : 'Last updated:'}{' '}
                    <time dateTime={SITE_LAST_UPDATED_ISO} className="font-mono-num font-semibold text-slate-700 dark:text-slate-300">
                      {formatSiteLastUpdated(lang)}
                    </time>
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 relative rounded-2xl overflow-hidden bg-[#0B1F3A] min-h-[340px] lg:min-h-[440px]">
              {heroImgOk ? (
                heroSlides.map((slide, idx) => (
                  <img
                    key={slide.id}
                    src={slide.src}
                    alt={slide.alt}
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgOk(false)}
                    className={`absolute inset-0 w-full h-full object-cover object-top transition-opacity duration-700 ease-out ${
                      activeHeroIdx === idx ? 'opacity-100' : 'opacity-0 pointer-events-none'
                    }`}
                  />
                ))
              ) : (
                <div className="w-full h-full flex items-center justify-center p-10 text-center text-white">
                  <AppBrandLogo lang={lang} variant="splash" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#071529]/85 via-[#0B1F3A]/15 to-transparent pointer-events-none" />
              <div className="absolute bottom-0 inset-x-0 p-6 sm:p-8 text-white">
                <p className="text-xs font-semibold text-[#D8BA75]">
                  {isRtl
                    ? 'منصة مهيّأة لمعلمي ومعلمات التربية الدينية بروح أصيلة وأدوات عصرية'
                    : 'Tailored for Religious Education Teachers with Authentic Identity'}
                </p>
                <p className="text-sm text-slate-100 mt-1">
                  {isRtl
                    ? 'مساحة عمل موحّدة تضم تحضير الدرس المعتمد، الدرس التفاعلي، العرض التقديمي، وبنك الأسئلة.'
                    : 'One unified workspace for lesson plans, interactive lessons, slide decks, and question banks.'}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Core Outputs Grid */}
        <section id="features" className="bg-white/80 dark:bg-[#0D1626] border-y border-[var(--line)] py-14">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 space-y-8">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] mb-2">
                {isRtl ? 'مخرجات تعليمية حقيقية قابلة للتحرير' : 'Classroom-Ready Editable Outputs'}
              </p>
              <h2 className="text-2xl lg:text-3xl font-extrabold text-[var(--brand-primary)] dark:text-slate-100">
                {isRtl ? 'كل ما يحتاجه المعلّم للحصة في منصة واحدة' : 'Everything a Teacher Needs in One Platform'}
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
              {pillars.map((item) => (
                <div
                  key={item.index}
                  className="lesson-module-card app-surface-card group relative overflow-hidden p-6 rounded-2xl hover:border-[#C6A253]/80 flex flex-col justify-between space-y-5"
                >
                  <span aria-hidden="true" className="lesson-module-sheen" />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-[#C6A253] scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center motion-reduce:transition-none"
                  />
                  <div className="relative z-10 flex items-center justify-between">
                    <span className="lesson-module-icon w-11 h-11 rounded-xl bg-[var(--brand-accent-soft)] border border-[#C6A253]/25 flex items-center justify-center">
                      {item.icon}
                    </span>
                    <span className="text-xs font-mono-num tabular-nums font-bold text-slate-400 group-hover:text-[var(--brand-accent-strong)] dark:group-hover:text-[var(--brand-accent)] transition-colors duration-200">
                      {item.index}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-[var(--brand-primary)] dark:text-slate-100 mb-2 group-hover:text-[#132C4E] dark:group-hover:text-[#D8BA75] transition-colors duration-200">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4-Step Pedagogical Workflow */}
        <section id="workflow" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-12 py-14 space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] mb-2">
                {isRtl ? 'منهجية عمل منظّمة وموثّقة' : 'Structured Instructional Pipeline'}
              </p>
              <h2 className="text-2xl lg:text-3xl font-extrabold text-[var(--brand-primary)] dark:text-slate-100">
                {isRtl ? 'من ملف المصدر إلى الصف في أربع خطوات واضحة' : 'From Source Material to Classroom in Four Steps'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onGoDashboard}
              className="text-xs font-bold text-[var(--brand-primary)] dark:text-slate-100 hover:text-[var(--brand-accent-strong)] dark:hover:text-[var(--brand-accent)] transition-colors"
            >
              {isRtl ? 'جرّب بيئة العمل الآن' : 'Open Workspace Now'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {steps.map((s) => (
              <div
                key={s.num}
                className="lesson-module-card app-surface-card group relative overflow-hidden hover:border-[#C6A253]/70 rounded-2xl p-6 space-y-3"
              >
                <span aria-hidden="true" className="lesson-module-sheen" />
                <p className="text-2xl font-extrabold font-mono-num tabular-nums text-[#C6A253] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105 origin-start motion-reduce:transform-none">
                  {s.num}
                </p>
                <h3 className="text-base font-bold text-[var(--brand-primary)] dark:text-slate-100">{s.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{s.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Templates Preview Strip */}
        <section className="bg-[#0B1F3A] text-white py-14">
          <div className="max-w-7xl mx-auto px-6 lg:px-12 space-y-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#D8BA75] mb-2">
                  {isRtl ? 'استوديو التصميم وقوالب العروض' : 'Design Studio & Presentation Templates'}
                </p>
                <h2 className="text-2xl lg:text-3xl font-extrabold">
                  {isRtl ? 'قوالب بصرية مصمّمة خصيصًا للمحتوى العربي والأكاديمي' : 'Visual Templates Crafted for Academic Clarity'}
                </h2>
              </div>
              <button
                type="button"
                onClick={onGoTemplates}
                className="px-4 py-2 rounded-lg bg-[#C6A253] text-[#0B1F3A] dark:text-slate-100 text-xs font-extrabold hover:bg-[#D8BA75] transition-colors"
              >
                {isRtl ? 'استعراض جميع القوالب' : 'Browse All Templates'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {DESIGN_TEMPLATES.slice(0, 6).map((tpl) => (
                <div
                  key={tpl.id}
                  onClick={onGoTemplates}
                  className="lesson-module-card group rounded-xl overflow-hidden border border-white/15 bg-[#132C4E] cursor-pointer hover:border-[#C6A253] flex flex-col"
                >
                  <div className="relative border-b border-white/10 overflow-hidden">
                    <div className="transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03] motion-reduce:transform-none">
                      <TemplateMiniSlidePreview template={tpl} previewSlide="cover" isRtl={isRtl} />
                    </div>
                  </div>
                  <div className="p-5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-white truncate group-hover:text-[#D8BA75] transition-colors duration-200">
                        {isRtl ? tpl.nameAr : tpl.nameEn}
                      </h3>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="w-3 h-3 rounded-full border border-white/30" style={{ background: tpl.config.primaryColor }} />
                        <span className="w-3 h-3 rounded-full border border-white/30" style={{ background: tpl.config.accentColor }} />
                      </div>
                    </div>
                    <p className="text-[11px] font-semibold text-[#D8BA75]">
                      {isRtl ? tpl.styleTagAr : tpl.styleTagEn} · {tpl.config.fontFamily}
                    </p>
                    <p className="text-xs text-slate-300 leading-relaxed">{isRtl ? tpl.descAr : tpl.descEn}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Clean Quiet Footer */}
      <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-6 lg:px-12 py-6">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="w-7 h-7 rounded-lg bg-[#EFF3F6] border border-[#C6A253]/45 overflow-hidden inline-flex items-center justify-center shrink-0">
              <img
                src={OFFICIAL_APP_LOGO_SRC}
                alt="المعلّم الذكي — SMART TEACHER AI"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-[1.4]"
              />
            </span>
            <span>{isRtl ? 'المعلّم الذكي – SMART TEACHER AI · جميع الحقوق محفوظة' : 'SMART TEACHER AI · All rights reserved'}</span>
            <span aria-hidden="true">·</span>
            <span>
              {isRtl ? 'آخر تحديث للموقع:' : 'Last updated:'}{' '}
              <time dateTime={SITE_LAST_UPDATED_ISO} className="font-mono-num font-semibold text-slate-600 dark:text-slate-300">
                {formatSiteLastUpdated(lang)}
              </time>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <button type="button" onClick={onGoSignIn} className="hover:text-[#0B1F3A] dark:hover:text-white">
              {isRtl ? 'تسجيل الدخول' : 'Sign In'}
            </button>
            <button type="button" onClick={onGoSignUp} className="hover:text-[#0B1F3A] dark:hover:text-white">
              {isRtl ? 'إنشاء حساب' : 'Sign Up'}
            </button>
            <button type="button" onClick={onToggleLang} className="flex items-center gap-1 hover:text-[#0B1F3A] dark:hover:text-white">
              <Globe className="w-3.5 h-3.5 text-[#A58032]" />
              <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
            </button>
            <PWAInstallButton lang={lang} />
          </div>
        </div>
      </footer>
    </div>
  );
};
