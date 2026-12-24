import React from 'react';
import { Check, Palette, SlidersHorizontal } from 'lucide-react';
import type { DesignConfig } from '../types/lesson';
import {
  PPTX_PALETTE_ARCHETYPES,
  extractCurrentDeckColors,
  type PptxPaletteArchetypeId,
  type PptxPaletteColors,
} from '../data/pptxPaletteArchetypes';

interface PptxPaletteArchetypeSelectorProps {
  selectedId: PptxPaletteArchetypeId;
  onSelectId: (id: PptxPaletteArchetypeId) => void;
  currentDesign?: Partial<DesignConfig>;
  customColors: PptxPaletteColors;
  onCustomColorsChange: (next: PptxPaletteColors) => void;
  isRtl: boolean;
  compact?: boolean;
}

const SwatchStrip: React.FC<{ colors: PptxPaletteColors }> = ({ colors }) => (
  <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
    <span
      className="w-5 h-5 rounded-md border border-black/10 shadow-xs"
      style={{ backgroundColor: colors.primaryColor }}
    />
    <span
      className="w-4 h-4 rounded-md border border-black/10"
      style={{ backgroundColor: colors.accentColor }}
    />
    <span
      className="w-4 h-4 rounded-md border border-slate-300 dark:border-slate-600"
      style={{ backgroundColor: colors.backgroundColor }}
    />
    <span
      className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600"
      style={{ backgroundColor: colors.textColor }}
    />
  </span>
);

export const PptxPaletteArchetypeSelector: React.FC<PptxPaletteArchetypeSelectorProps> = ({
  selectedId,
  onSelectId,
  currentDesign,
  customColors,
  onCustomColorsChange,
  isRtl,
  compact = false,
}) => {
  const currentColors = extractCurrentDeckColors(currentDesign);

  const handleCustomField = (key: keyof PptxPaletteColors, value: string) => {
    onCustomColorsChange({
      ...customColors,
      [key]: value,
    });
    if (selectedId !== 'custom') {
      onSelectId('custom');
    }
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Palette className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] shrink-0" />
          <div className="min-w-0">
            <h4 className="text-xs sm:text-[13px] font-extrabold text-[#0B1F3A] dark:text-white leading-tight">
              {isRtl ? 'لوحة ألوان العرض التقديمي (Archetype)' : 'PowerPoint Color Palette Archetype'}
            </h4>
            {!compact && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isRtl
                  ? 'اختر نمط ألوان جاهزًا أو خصّص ألوان الشرائح قبل إنشاء ملف PowerPoint (.pptx).'
                  : 'Select a curated palette archetype or customize colors before generating your .pptx file.'}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Archetype Grid */}
      <div
        className={`grid gap-2 ${
          compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'
        }`}
      >
        {/* Option 0: Keep Current Deck Palette */}
        <button
          type="button"
          onClick={() => onSelectId('keep_current')}
          className={`relative rounded-xl p-2.5 text-start border transition-all cursor-pointer ${
            selectedId === 'keep_current'
              ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] bg-[var(--brand-accent-soft)]/50 dark:bg-white/[0.06] ring-1 ring-[var(--brand-primary)]/20 dark:ring-[var(--brand-accent)]/30'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-600'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <SwatchStrip colors={currentColors} />
            {selectedId === 'keep_current' && (
              <span className="w-4.5 h-4.5 rounded-full bg-[var(--brand-primary)] text-white flex items-center justify-center shrink-0">
                <Check className="w-3 h-3" />
              </span>
            )}
          </div>
          <p className="text-[11.5px] font-extrabold text-[#0B1F3A] dark:text-white leading-tight">
            {isRtl ? 'ألوان العرض الحالية' : 'Current Deck Palette'}
          </p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
            {isRtl ? 'الإبقاء على الألوان النشطة' : 'Keep active deck colors'}
          </p>
        </button>

        {/* Curated Archetypes */}
        {PPTX_PALETTE_ARCHETYPES.map((arch) => {
          const selected = selectedId === arch.id;
          return (
            <button
              key={arch.id}
              type="button"
              onClick={() => onSelectId(arch.id)}
              className={`relative rounded-xl p-2.5 text-start border transition-all cursor-pointer ${
                selected
                  ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] bg-[var(--brand-accent-soft)]/50 dark:bg-white/[0.06] ring-1 ring-[var(--brand-primary)]/20 dark:ring-[var(--brand-accent)]/30'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <SwatchStrip colors={arch.colors} />
                {selected && (
                  <span className="w-4.5 h-4.5 rounded-full bg-[var(--brand-primary)] text-white flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>
              <p className="text-[11.5px] font-extrabold text-[#0B1F3A] dark:text-white leading-tight truncate">
                {isRtl ? arch.nameAr : arch.nameEn}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                {isRtl ? arch.toneAr : arch.toneEn}
              </p>
            </button>
          );
        })}

        {/* Custom Archetype Trigger */}
        <button
          type="button"
          onClick={() => onSelectId('custom')}
          className={`relative rounded-xl p-2.5 text-start border transition-all cursor-pointer ${
            selectedId === 'custom'
              ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] bg-[var(--brand-accent-soft)]/50 dark:bg-white/[0.06] ring-1 ring-[var(--brand-primary)]/20 dark:ring-[var(--brand-accent)]/30'
              : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 hover:border-[var(--brand-accent)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <SwatchStrip colors={customColors} />
            {selectedId === 'custom' ? (
              <span className="w-4.5 h-4.5 rounded-full bg-[var(--brand-primary)] text-white flex items-center justify-center shrink-0">
                <Check className="w-3 h-3" />
              </span>
            ) : (
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            )}
          </div>
          <p className="text-[11.5px] font-extrabold text-[#0B1F3A] dark:text-white leading-tight">
            {isRtl ? 'لوحة مخصّصة' : 'Custom Palette'}
          </p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
            {isRtl ? 'تحديد الألوان الأربعة يدويًا' : 'Pick 4 exact hex colors'}
          </p>
        </button>
      </div>

      {/* Custom 4-Color Picker Bar when Custom Archetype is Selected */}
      {selectedId === 'custom' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/70 p-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {(
            [
              { key: 'primaryColor', labelAr: 'الأساسي', labelEn: 'Primary' },
              { key: 'accentColor', labelAr: 'التمييز', labelEn: 'Accent' },
              { key: 'backgroundColor', labelAr: 'خلفية الشريحة', labelEn: 'Slide BG' },
              { key: 'textColor', labelAr: 'لون النص', labelEn: 'Slide Text' },
            ] as const
          ).map((field) => (
            <label key={field.key} className="flex flex-col gap-1 cursor-pointer">
              <span className="text-[10.5px] font-bold text-slate-600 dark:text-slate-300">
                {isRtl ? field.labelAr : field.labelEn}
              </span>
              <span className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <input
                  type="color"
                  value={customColors[field.key]}
                  onChange={(e) => handleCustomField(field.key, e.target.value)}
                  className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0 shrink-0"
                />
                <span
                  dir="ltr"
                  className="text-[10px] font-mono-num uppercase text-slate-500 dark:text-slate-300 truncate"
                >
                  {customColors[field.key]}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
};
