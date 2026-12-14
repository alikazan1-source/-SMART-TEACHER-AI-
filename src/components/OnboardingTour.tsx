import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Compass, X } from 'lucide-react';
import type { AppLanguage } from '../types/lesson';

export interface TourStep {
  id: string;
  selector: string;
  fallbackSelector?: string;
  requiresSidebarOnMobile?: boolean;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  preferredSide?: 'auto' | 'bottom' | 'top' | 'inline-end';
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'quick-prep',
    selector: '[data-tour="quick-prep"]',
    fallbackSelector: '[data-tour="header-new"]',
    titleAr: 'التحضير السريع بخطوتين',
    titleEn: '2-Step Quick Lesson Prep',
    bodyAr:
      'ارفع صورة صفحة الكتاب أو ملف PDF وحدّد الصف الدراسي، ليولّد المعلّم الذكي خطة التحضير المعتمدة وعرض PowerPoint وبنك الأسئلة بضغطة واحدة.',
    bodyEn:
      'Upload a textbook page or PDF and select the grade level to generate an official lesson plan, PowerPoint deck, and question bank in one click.',
    preferredSide: 'bottom',
  },
  {
    id: 'nav-new',
    selector: '[data-tour="nav-new"]',
    fallbackSelector: '[data-tour="header-new"]',
    requiresSidebarOnMobile: true,
    titleAr: 'إنشاء درس جديد (التحضير المفصّل)',
    titleEn: 'New Project & Detailed Wizard',
    bodyAr:
      'من هنا يمكنك فتح معالج إنشاء الدروس الكامل لمراجعة الأهداف والمفاهيم المستخرجة بأرقام الصفحات وضبط مدة الحصة وعدد الشرائح قبل التوليد.',
    bodyEn:
      'Launch the full lesson creation wizard to review page-referenced objectives and concepts, and fine-tune class duration and slide count.',
    preferredSide: 'inline-end',
  },
  {
    id: 'nav-library',
    selector: '[data-tour="nav-library"]',
    requiresSidebarOnMobile: true,
    titleAr: 'مكتبة الدروس والمجلدات الدراسية',
    titleEn: 'Lesson Library & Grade Folders',
    bodyAr:
      'جميع دروسك محفوظة سحابيًا ومصنّفة حسب المرحلة والصف والفصل الدراسي، مع وصول مباشر للعروض التقديمية والدروس التفاعلية وبنك الأسئلة وأوراق عمل الطلبة.',
    bodyEn:
      'Browse all cloud-synced lessons organized by stage, grade, and term, with direct tabs for presentations, interactive lessons, and question banks.',
    preferredSide: 'inline-end',
  },
  {
    id: 'nav-templates',
    selector: '[data-tour="nav-templates"]',
    requiresSidebarOnMobile: true,
    titleAr: 'قوالب العروض والهوية البصرية',
    titleEn: 'Presentation Design Templates',
    bodyAr:
      'اختر قالبًا بصريًا جاهزًا يناسب دروس التربية الدينية والمواد الدراسية قبل البدء، ليُطبّق تلقائيًا على شرائح PowerPoint والدرس التفاعلي.',
    bodyEn:
      'Pick a curated Islamic or academic visual theme before creating a lesson so your PowerPoint deck and interactive player adopt it automatically.',
    preferredSide: 'inline-end',
  },
  {
    id: 'nav-settings',
    selector: '[data-tour="nav-settings"]',
    requiresSidebarOnMobile: true,
    titleAr: 'الإعدادات والمزامنة وإعادة الجولة',
    titleEn: 'Account Settings & Cloud Sync',
    bodyAr:
      'عدّل ملفك الشخصي ومدة الحصة الافتراضية ولغة المنصة من هنا، ويمكنك إعادة تشغيل هذه الجولة التعريفية في أي وقت من أسفل القائمة الجانبية.',
    bodyEn:
      'Manage your teacher profile, default class duration, and language preferences here. You can replay this tour anytime from the sidebar footer.',
    preferredSide: 'inline-end',
  },
];

const STORAGE_KEY_PREFIX = 'smart_teacher_ai_onboarding_done_v1_';

export function hasCompletedOnboardingTour(userId: string): boolean {
  try {
    return localStorage.getItem(`${STORAGE_KEY_PREFIX}${userId}`) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingTourCompleted(userId: string): void {
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${userId}`, '1');
  } catch {
    // Ignore storage restriction in private frames
  }
}

interface OnboardingTourProps {
  isOpen: boolean;
  lang: AppLanguage;
  onClose: () => void;
  onRequestMobileMenu?: (open: boolean) => void;
}

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  isOpen,
  lang,
  onClose,
  onRequestMobileMenu,
}) => {
  const isRtl = lang === 'ar';
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });

  const step = TOUR_STEPS[stepIndex] || TOUR_STEPS[0];
  const isLastStep = stepIndex === TOUR_STEPS.length - 1;

  // Reset to step 0 whenever tour opens
  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
    }
  }, [isOpen]);

  // Open/close mobile drawer when stepping onto sidebar items on small screens
  useEffect(() => {
    if (!isOpen || !onRequestMobileMenu) return;
    const isSmallScreen = window.innerWidth < 1024;
    if (isSmallScreen) {
      onRequestMobileMenu(Boolean(step.requiresSidebarOnMobile));
    }
  }, [isOpen, step.requiresSidebarOnMobile, onRequestMobileMenu]);

  const measureTarget = useCallback(() => {
    if (!isOpen) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setViewport({ w: vw, h: vh });

    const resolveVisibleEl = (selector?: string): HTMLElement | null => {
      if (!selector) return null;
      const el = document.querySelector(selector) as HTMLElement | null;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) return null;
      // Ignore off-screen translated sidebar elements
      if (rect.right < 0 || rect.left > vw) return null;
      return el;
    };

    const el = resolveVisibleEl(step.selector) || resolveVisibleEl(step.fallbackSelector);
    if (!el) {
      setTargetRect(null);
      return;
    }

    const rect = el.getBoundingClientRect();
    setTargetRect({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
  }, [isOpen, step.selector, step.fallbackSelector]);

  useLayoutEffect(() => {
    if (!isOpen) return;

    // Scroll target into comfortable view first, then re-measure after sidebar transition settles
    const el =
      (document.querySelector(step.selector) as HTMLElement | null) ||
      (step.fallbackSelector ? (document.querySelector(step.fallbackSelector) as HTMLElement | null) : null);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }

    measureTarget();
    const t1 = setTimeout(measureTarget, 120);
    const t2 = setTimeout(measureTarget, 320);

    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [isOpen, step.selector, step.fallbackSelector, measureTarget]);

  const handleFinish = useCallback(() => {
    onRequestMobileMenu?.(false);
    onClose();
  }, [onClose, onRequestMobileMenu]);

  const handleNext = useCallback(() => {
    if (isLastStep) {
      handleFinish();
    } else {
      setStepIndex((prev) => Math.min(TOUR_STEPS.length - 1, prev + 1));
    }
  }, [isLastStep, handleFinish]);

  const handlePrev = useCallback(() => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  // Keyboard navigation (Escape, ArrowLeft/ArrowRight)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleFinish();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (isRtl) handlePrev();
        else handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (isRtl) handleNext();
        else handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isRtl, handleFinish, handleNext, handlePrev]);

  const popoverStyle = useMemo<React.CSSProperties>(() => {
    const cardW = Math.min(352, viewport.w - 32);
    const cardH = 236;
    const pad = 16;

    if (!targetRect) {
      return {
        top: Math.max(pad, Math.round((viewport.h - cardH) / 2)),
        left: Math.max(pad, Math.round((viewport.w - cardW) / 2)),
        width: cardW,
      };
    }

    let top = targetRect.top + targetRect.height + 14;
    let left = targetRect.left;

    if (step.preferredSide === 'inline-end' && viewport.w >= 768) {
      // Place beside sidebar: to the left in RTL (sidebar is on the right), to the right in LTR
      if (isRtl) {
        const candidateLeft = targetRect.left - cardW - 18;
        if (candidateLeft >= pad) {
          left = candidateLeft;
          top = targetRect.top - 12;
        }
      } else {
        const candidateLeft = targetRect.left + targetRect.width + 18;
        if (candidateLeft + cardW <= viewport.w - pad) {
          left = candidateLeft;
          top = targetRect.top - 12;
        }
      }
    } else {
      // Align with target horizontal center or start
      left = isRtl
        ? targetRect.left + targetRect.width - cardW
        : targetRect.left;
      if (top + cardH > viewport.h - pad && targetRect.top - cardH - 14 >= pad) {
        top = targetRect.top - cardH - 14;
      }
    }

    // Clamp cleanly inside viewport safe margins
    const clampedLeft = Math.min(Math.max(pad, left), Math.max(pad, viewport.w - cardW - pad));
    const clampedTop = Math.min(Math.max(pad, top), Math.max(pad, viewport.h - cardH - pad));

    return {
      top: Math.round(clampedTop),
      left: Math.round(clampedLeft),
      width: cardW,
    };
  }, [targetRect, viewport, step.preferredSide, isRtl]);

  if (!isOpen) return null;

  const progressPct = Math.round(((stepIndex + 1) / TOUR_STEPS.length) * 100);
  const stepNumStr = String(stepIndex + 1).padStart(2, '0');
  const totalNumStr = String(TOUR_STEPS.length).padStart(2, '0');

  return (
    <div
      className="fixed inset-0 z-[70] pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-tour-title"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      {/* Dimmed backdrop when no target rect is resolved */}
      {!targetRect && (
        <div
          onClick={handleFinish}
          className="fixed inset-0 bg-[#0B1F3A]/65 transition-opacity duration-200"
        />
      )}

      {/* Spotlight Cutout Frame around the highlighted navigation element */}
      {targetRect && (
        <>
          <div
            onClick={handleFinish}
            className="fixed inset-0 bg-transparent"
            aria-hidden="true"
          />
          <div
            aria-hidden="true"
            className="fixed rounded-xl pointer-events-none transition-all duration-200 ease-out"
            style={{
              top: targetRect.top - 6,
              left: targetRect.left - 6,
              width: targetRect.width + 12,
              height: targetRect.height + 12,
              boxShadow: '0 0 0 9999px rgba(11, 31, 58, 0.64)',
              border: '2px solid #C6A253',
            }}
          />
        </>
      )}

      {/* Editorial Guidance Card */}
      <div
        style={popoverStyle}
        className="fixed z-[75] bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 border-t-2 border-t-[#C6A253] shadow-2xl overflow-hidden transition-all duration-200 ease-out"
      >
        <div className="p-5 space-y-3.5">
          {/* Header Row: Step Counter + Close */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Compass className="w-4 h-4 text-[#A58032] shrink-0" />
              <span className="font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'جولة سريعة في المنصة' : 'Quick Workspace Tour'}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="font-mono-num font-bold text-[#A58032]">
                {stepNumStr} / {totalNumStr}
              </span>
            </div>
            <button
              type="button"
              onClick={handleFinish}
              aria-label={isRtl ? 'إغلاق الجولة' : 'Close tour'}
              className="p-1.5 rounded-lg text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Step Headline & Description */}
          <div className="space-y-1.5">
            <h3
              id="onboarding-tour-title"
              className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100 leading-snug"
            >
              {isRtl ? step.titleAr : step.titleEn}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {isRtl ? step.bodyAr : step.bodyEn}
            </p>
          </div>

          {/* Progress Hairline */}
          <div className="h-1 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#C6A253] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Controls */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleFinish}
              className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white px-2 py-1.5 rounded-md transition-colors whitespace-nowrap"
            >
              {isRtl ? 'تخطي الجولة' : 'Skip Tour'}
            </button>

            <div className="flex items-center gap-2">
              {stepIndex > 0 && (
                <button
                  type="button"
                  onClick={handlePrev}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  {isRtl ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
                  <span>{isRtl ? 'السابق' : 'Back'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#132C4E] transition-colors whitespace-nowrap"
              >
                {isLastStep ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#D8BA75]" />
                    <span>{isRtl ? 'ابدأ العمل' : 'Get Started'}</span>
                  </>
                ) : (
                  <>
                    <span>{isRtl ? 'التالي' : 'Next'}</span>
                    {isRtl ? <ArrowLeft className="w-3.5 h-3.5 text-[#D8BA75]" /> : <ArrowRight className="w-3.5 h-3.5 text-[#D8BA75]" />}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
