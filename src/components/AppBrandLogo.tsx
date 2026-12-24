import React, { useState } from 'react';
import type { AppLanguage } from '../types/lesson';

export const OFFICIAL_APP_LOGO_SRC =
  '/assets/aistudio/d437b922-f24f-45b9-80ec-9e94477331fc_294c46c6.jfif';

interface AppBrandLogoProps {
  lang?: AppLanguage;
  variant?: 'banner' | 'sidebar' | 'light' | 'splash';
  iconOnly?: boolean;
  onClick?: () => void;
  className?: string;
}

/**
 * Official Application Brand Lockup using the adopted official crest:
 * المعلّم الذكي
 * SMART TEACHER AI
 */
export const AppBrandLogo: React.FC<AppBrandLogoProps> = ({
  lang = 'ar',
  variant = 'banner',
  iconOnly = false,
  onClick,
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);
  const isLight = variant === 'light';
  const isBanner = variant === 'banner';
  const isSplash = variant === 'splash';
  const isRtl = lang === 'ar';

  const altText = isRtl
    ? 'الشعار الرسمي لتطبيق المعلّم الذكي — SMART TEACHER AI'
    : 'SMART TEACHER AI Official Logo';

  if (isSplash) {
    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className={`flex flex-col items-center text-center ${className}`}
      >
        <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-3xl bg-[#EFF3F6] border border-[#C6A253]/55 shadow-[0_14px_36px_rgba(11,31,58,0.14)] overflow-hidden flex items-center justify-center">
          {!imgError ? (
            <img
              src={OFFICIAL_APP_LOGO_SRC}
              alt={altText}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover scale-[1.36]"
            />
          ) : (
            <div className="w-full h-full bg-[#0B1F3A] text-[#E5C97B] flex flex-col items-center justify-center p-4">
              <span className="text-xl font-extrabold text-white">المعلّم الذكي</span>
              <span dir="ltr" className="text-[10px] tracking-[0.18em] font-semibold mt-1">
                SMART TEACHER AI
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  const emblemSizeClass = isBanner
    ? 'w-10 h-10 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl'
    : variant === 'sidebar'
    ? 'w-10 h-10 rounded-xl'
    : 'w-11 h-11 rounded-xl';

  const emblem = (
    <span
      className={`${emblemSizeClass} relative flex items-center justify-center shrink-0 overflow-hidden bg-[#EFF3F6] transition-transform duration-200 group-hover:scale-[1.03] ${
        isLight
          ? 'border border-[#C6A253]/55 shadow-xs'
          : isBanner
          ? 'border border-[#E5C97B]/75 shadow-[0_4px_16px_rgba(0,0,0,0.28)]'
          : 'border border-[#D8BA75]/65 shadow-[0_2px_10px_rgba(0,0,0,0.24)]'
      }`}
    >
      {!imgError ? (
        <img
          src={OFFICIAL_APP_LOGO_SRC}
          alt={altText}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover scale-[1.4] pointer-events-none select-none"
        />
      ) : (
        <span
          aria-hidden="true"
          className="w-full h-full bg-[#0B1F3A] text-[#E5C97B] font-extrabold text-lg flex items-center justify-center"
        >
          م
        </span>
      )}
    </span>
  );

  const wordmark = !iconOnly && (
    <span className="min-w-0 flex flex-col justify-center">
      <span
        className={`font-extrabold leading-none tracking-tight whitespace-nowrap ${
          isBanner
            ? 'text-[16px] sm:text-[22px] bg-gradient-to-l from-white via-[#FBF5E6] to-[#E5C97B] bg-clip-text text-transparent'
            : variant === 'sidebar'
            ? 'text-[15.5px] text-white'
            : 'text-[17px] sm:text-lg text-[#0B1F3A] dark:text-white'
        }`}
      >
        المعلّم الذكي
      </span>
      <span className="flex items-center gap-1.5 mt-0.5 sm:mt-1">
        <span
          className={`h-[1.5px] w-3 sm:w-3.5 rounded-full shrink-0 ${
            isLight ? 'bg-[var(--brand-accent-strong)] dark:bg-[var(--brand-accent)]' : 'bg-[var(--brand-accent)]/85'
          }`}
          aria-hidden="true"
        />
        <span
          dir="ltr"
          className={`font-semibold uppercase leading-none whitespace-nowrap ${
            isBanner
              ? 'text-[9px] sm:text-[11px] tracking-[0.15em] sm:tracking-[0.2em] text-[var(--brand-accent)]'
              : variant === 'sidebar'
              ? 'text-[9.5px] tracking-[0.16em] text-[var(--brand-accent)]/90'
              : 'text-[10px] tracking-[0.18em] text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]'
          }`}
        >
          SMART TEACHER AI
        </span>
      </span>
    </span>
  );

  const inner = (
    <>
      {emblem}
      {wordmark}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        dir={isRtl ? 'rtl' : 'ltr'}
        aria-label="المعلّم الذكي — SMART TEACHER AI"
        className={`group inline-flex items-center gap-3 text-start shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8BA75] rounded-2xl ${className}`}
      >
        {inner}
      </button>
    );
  }

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`group inline-flex items-center gap-3 text-start shrink-0 ${className}`}
    >
      {inner}
    </div>
  );
};
