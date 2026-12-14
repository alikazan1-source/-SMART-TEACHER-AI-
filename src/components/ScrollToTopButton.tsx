import React, { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import type { AppLanguage } from '../types/lesson';

interface ScrollToTopButtonProps {
  lang: AppLanguage;
}

export const ScrollToTopButton: React.FC<ScrollToTopButtonProps> = ({ lang }) => {
  const isRtl = lang === 'ar';
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > 440);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label={isRtl ? 'العودة إلى أعلى الصفحة' : 'Back to top'}
      title={isRtl ? 'العودة إلى أعلى الصفحة' : 'Back to top'}
      className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-5 end-4 lg:end-5 z-30 inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3 py-2.5 rounded-xl bg-[var(--brand-primary)] text-white shadow-lg border border-white/15 hover:bg-[var(--brand-primary-hover)] hover:-translate-y-0.5 active:scale-95 transition-[transform,background-color,box-shadow] duration-200 no-print"
    >
      <ArrowUp className="w-4 h-4 text-[var(--brand-accent)]" />
      <span className="hidden sm:inline text-xs font-bold">
        {isRtl ? 'للأعلى' : 'Top'}
      </span>
    </button>
  );
};
