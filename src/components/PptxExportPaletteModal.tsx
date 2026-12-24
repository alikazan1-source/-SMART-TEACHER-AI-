import React, { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Presentation, X } from 'lucide-react';
import type { LessonProject } from '../types/lesson';
import {
  extractCurrentDeckColors,
  resolvePptxExportPalette,
  type PptxPaletteArchetypeId,
  type PptxPaletteColors,
} from '../data/pptxPaletteArchetypes';
import { PptxPaletteArchetypeSelector } from './PptxPaletteArchetypeSelector';

interface PptxExportPaletteModalProps {
  open: boolean;
  project: LessonProject;
  isRtl: boolean;
  exporting: boolean;
  onClose: () => void;
  onConfirmExport: (palette: PptxPaletteColors, saveToDeck: boolean) => Promise<void>;
}

/**
 * Focused Pre-Export PowerPoint Modal allowing teachers to pick a curated
 * or custom color palette archetype with instant live cover + content slide preview
 * right before downloading the native editable .pptx deck.
 */
export const PptxExportPaletteModal: React.FC<PptxExportPaletteModalProps> = ({
  open,
  project,
  isRtl,
  exporting,
  onClose,
  onConfirmExport,
}) => {
  const [selectedId, setSelectedId] = useState<PptxPaletteArchetypeId>('keep_current');
  const [customColors, setCustomColors] = useState<PptxPaletteColors>(() =>
    extractCurrentDeckColors(project.designConfig)
  );
  const [saveToDeck, setSaveToDeck] = useState(true);

  useEffect(() => {
    if (!open) return;
    setSelectedId('keep_current');
    setCustomColors(extractCurrentDeckColors(project.designConfig));
  }, [open, project.id, project.designConfig]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exporting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, exporting, onClose]);

  const resolvedPalette = useMemo(
    () => resolvePptxExportPalette(selectedId, project.designConfig, customColors),
    [selectedId, project.designConfig, customColors]
  );

  if (!open) return null;

  const slides = project.presentation?.slides || [];
  const sampleContentSlide = slides[1] || slides[0];

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[75] bg-slate-950/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'اختيار لوحة ألوان عرض PowerPoint قبل التصدير' : 'Choose PowerPoint Color Palette Before Export'}
      onClick={() => {
        if (!exporting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-l from-[var(--brand-primary)] to-[var(--brand-primary-hover)] text-white border-b border-[var(--brand-accent)]/40 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-white/10 border border-white/20 text-[var(--brand-accent)] flex items-center justify-center shrink-0">
              <Presentation className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                {isRtl ? 'تصدير عرض PowerPoint (.pptx) — اختيار لوحة الألوان' : 'Export PowerPoint (.pptx) — Color Palette Archetype'}
              </h3>
              <p className="text-[11px] text-white/80 truncate mt-0.5">
                {isRtl
                  ? `${project.title} · ${slides.length} شريحة قابلة للتحرير الكامل`
                  : `${project.title} · ${slides.length} editable slides`}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Live Dual 16:9 Mini Preview (Cover + Content) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Cover Slide Preview */}
            <div
              className="relative aspect-[16/9] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-sm p-4 flex flex-col justify-between"
              style={{
                backgroundColor: resolvedPalette.primaryColor,
                color: '#FFFFFF',
              }}
            >
              <div
                className="absolute inset-x-0 top-0 h-1.5"
                style={{ backgroundColor: resolvedPalette.accentColor }}
              />
              <div className="flex items-center justify-between text-[10px] font-bold opacity-90 pt-1">
                <span style={{ color: resolvedPalette.accentColor }}>
                  {project.subject || (isRtl ? 'درس تعليمي' : 'Lesson Deck')}
                </span>
                <span className="font-mono-num">01</span>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-extrabold leading-snug line-clamp-2">
                  {project.title}
                </p>
                <p className="text-[10.5px] opacity-80 line-clamp-1">
                  {project.grade || (isRtl ? 'عرض تقديمي تفاعلي' : 'Interactive Presentation')}
                </p>
              </div>
              <div className="flex items-center justify-between text-[9.5px] opacity-80">
                <span>{isRtl ? 'شريحة الغلاف' : 'Cover Slide'}</span>
                <span
                  className="w-8 h-1 rounded-full"
                  style={{ backgroundColor: resolvedPalette.accentColor }}
                />
              </div>
            </div>

            {/* Content Slide Preview */}
            <div
              className="relative aspect-[16/9] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-sm p-4 flex flex-col justify-between"
              style={{
                backgroundColor: resolvedPalette.backgroundColor,
                color: resolvedPalette.textColor,
              }}
            >
              <div
                className="absolute inset-x-0 top-0 h-1.5"
                style={{ backgroundColor: resolvedPalette.primaryColor }}
              />
              <div className="pt-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p
                    className="text-xs font-extrabold leading-snug line-clamp-1"
                    style={{ color: resolvedPalette.primaryColor }}
                  >
                    {sampleContentSlide?.title || (isRtl ? 'محاور الدرس الرئيسية' : 'Core Lesson Concepts')}
                  </p>
                  <span
                    className="text-[10px] font-mono-num font-extrabold shrink-0"
                    style={{ color: resolvedPalette.accentColor }}
                  >
                    02
                  </span>
                </div>
                <div className="space-y-1 pt-0.5">
                  {(sampleContentSlide?.bullets?.slice(0, 3) || [
                    isRtl ? 'عرض منظّم للأفكار والمفاهيم الأساسية' : 'Structured breakdown of key ideas',
                    isRtl ? 'تباين لوني مريح للسبورة وجهاز العرض' : 'High-contrast classroom readability',
                  ]).map((bullet, idx) => (
                    <div key={idx} className="flex items-start gap-1.5 text-[10px] leading-snug">
                      <span
                        className="w-1.5 h-1.5 rounded-full mt-1 shrink-0"
                        style={{ backgroundColor: resolvedPalette.accentColor }}
                      />
                      <span className="line-clamp-1 opacity-90">{bullet}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between text-[9.5px] opacity-65 pt-1 border-t border-current/10">
                <span>{isRtl ? 'شريحة محتوى' : 'Content Slide'}</span>
                <span>16:9 PPTX</span>
              </div>
            </div>
          </div>

          {/* Archetype Selector */}
          <PptxPaletteArchetypeSelector
            selectedId={selectedId}
            onSelectId={setSelectedId}
            currentDesign={project.designConfig}
            customColors={customColors}
            onCustomColorsChange={setCustomColors}
            isRtl={isRtl}
          />

          {/* Save Option */}
          {selectedId !== 'keep_current' && (
            <label className="flex items-center gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={saveToDeck}
                onChange={(e) => setSaveToDeck(e.target.checked)}
                className="rounded border-slate-300 text-[var(--brand-primary)] focus:ring-[var(--brand-accent)]"
              />
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isRtl
                  ? 'حفظ لوحة الألوان المختارة على هذا العرض في المشروع أيضًا'
                  : 'Also save the chosen color palette to this lesson deck'}
              </span>
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {isRtl ? 'إلغاء' : 'Cancel'}
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={() => void onConfirmExport(resolvedPalette, selectedId !== 'keep_current' && saveToDeck)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-extrabold transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {exporting ? (
              <Loader2 className="w-4 h-4 animate-spin text-[var(--brand-accent)]" />
            ) : (
              <Download className="w-4 h-4 text-[var(--brand-accent)]" />
            )}
            <span>
              {exporting
                ? isRtl
                  ? 'جارٍ إنشاء وتنزيل PowerPoint...'
                  : 'Generating PowerPoint...'
                : isRtl
                ? 'تصدير وتنزيل PowerPoint (.pptx)'
                : 'Export & Download PPTX'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
