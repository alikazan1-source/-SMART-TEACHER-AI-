import React, { useEffect } from 'react';
import {
  Check,
  Minus,
  Moon,
  Palette,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Type,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../types/lesson';
import {
  COLOR_PRESETS,
  DEFAULT_APPEARANCE,
  DEFAULT_CUSTOM_COLORS,
  FONT_PRESETS,
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
  FONT_SCALE_STEP,
  FONT_SCALE_STEPS,
  READER_FONT_SCALE_MAX,
  READER_FONT_SCALE_MIN,
  READER_FONT_SCALE_STEP,
  clampFontScale,
  clampReaderFontScale,
  type AppearanceSettings,
  type CustomPlatformColors,
} from '../services/appearanceService';
import { ensureAllOptionalFontsLoaded } from '../utils/fontLoader';

interface SiteAppearanceDrawerProps {
  open: boolean;
  onClose: () => void;
  appearance: AppearanceSettings;
  onChange: (next: AppearanceSettings) => void;
  lang: AppLanguage;
}

/**
 * Dedicated Site Appearance Studio Drawer:
 * Allows instant live customization of:
 * 1. Site Color Palettes (6 institutional palettes + Custom Primary/Accent/Canvas pickers) & Light/Dark Mode.
 * 2. Arabic Site Typography (7 authentic Arabic fonts with live script previews).
 * 3. Site-wide & Lesson Reader Font Size Scaling (- / + buttons, range slider, presets, reset).
 */
export const SiteAppearanceDrawer: React.FC<SiteAppearanceDrawerProps> = ({
  open,
  onClose,
  appearance,
  onChange,
  lang,
}) => {
  const isRtl = lang === 'ar';
  const isDark = appearance.mode === 'dark';
  const activeFont = FONT_PRESETS.find((f) => f.id === appearance.fontId) || FONT_PRESETS[0];
  const customColors: CustomPlatformColors = appearance.customColors || DEFAULT_CUSTOM_COLORS;
  const readerScale = clampReaderFontScale(appearance.readerFontScale ?? 100);

  useEffect(() => {
    if (!open) return;
    ensureAllOptionalFontsLoaded();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const adjustSiteScale = (delta: number) => {
    const next = clampFontScale(appearance.fontScale + delta * FONT_SCALE_STEP);
    onChange({ ...appearance, fontScale: next });
  };

  const adjustReaderScale = (delta: number) => {
    const next = clampReaderFontScale(readerScale + delta * READER_FONT_SCALE_STEP);
    onChange({ ...appearance, readerFontScale: next });
  };

  const updateCustomColor = (key: keyof CustomPlatformColors, value: string) => {
    onChange({
      ...appearance,
      colorPreset: 'custom',
      customColors: {
        ...customColors,
        [key]: value,
      },
    });
  };

  const handleReset = () => {
    onChange({ ...DEFAULT_APPEARANCE });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end no-print"
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'تخصيص ألوان وخطوط الموقع' : 'Customize Site Colors & Fonts'}
    >
      {/* Light backdrop so live page color/font changes remain visible behind */}
      <div
        className="fixed inset-0 bg-[#071529]/40 backdrop-blur-[2px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over Studio Panel */}
      <aside className="relative z-10 w-full max-w-[460px] h-full bg-white dark:bg-[#0D1626] text-[#0B1F3A] dark:text-slate-100 shadow-2xl border-s border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-l from-[var(--brand-primary)] to-[var(--brand-primary-hover)] text-white flex items-center justify-between gap-3 border-b border-white/15 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/20 bg-white/10 text-[var(--brand-accent)]">
              <Palette className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold leading-tight truncate">
                {isRtl ? 'ألوان وخطوط الموقع' : 'Site Colors & Typography'}
              </h2>
              <p className="text-[11.5px] text-white/80 mt-0.5 truncate">
                {isRtl
                  ? 'تطبيق فوري وحفظ تلقائي لتفضيلاتك على كامل المنصة'
                  : 'Instant live preview & automatic preference sync'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق لوحة المظهر' : 'Close appearance panel'}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Controls */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Live Summary Preview Card */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-[var(--canvas)]">
            <div className="px-4 py-2.5 bg-[var(--brand-primary)] text-white flex items-center justify-between gap-2 text-xs font-bold">
              <span>{isRtl ? 'معاينة فورية للمظهر المختار' : 'Live Appearance Preview'}</span>
              <span className="font-mono-num tabular-nums text-[11px] text-[var(--brand-accent)]">
                {appearance.fontScale}%
              </span>
            </div>
            <div className="p-4 space-y-1.5">
              <p
                className="text-sm font-extrabold text-[#0B1F3A] dark:text-white leading-snug"
                style={{ fontFamily: isRtl ? activeFont.headingAr : activeFont.bodyEn }}
              >
                {isRtl ? 'المعلّم الذكي — تحضير تربوي احترافي ومريح' : 'SMART TEACHER AI — Live Preview'}
              </p>
              <p
                className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                style={{ fontFamily: isRtl ? activeFont.bodyAr : activeFont.bodyEn }}
              >
                {isRtl ? activeFont.specimenAr : activeFont.specimenEn}
              </p>
            </div>
          </div>

          {/* 1. Light / Dark Mode & Site Colors */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                  {isRtl ? '1. ألوان الموقع ووضع الإضاءة' : '1. Site Colors & Lighting Mode'}
                </h3>
              </div>

              {/* Light / Dark Segmented Toggle */}
              <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => onChange({ ...appearance, mode: 'light' })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-bold transition-colors cursor-pointer ${
                    !isDark
                      ? 'bg-white text-[#0B1F3A] shadow-xs'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'نهاري' : 'Light'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ ...appearance, mode: 'dark' })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-bold transition-colors cursor-pointer ${
                    isDark
                      ? 'bg-[#0B1F3A] text-amber-300 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'ليلي' : 'Dark'}</span>
                </button>
              </div>
            </div>

            {/* 6 Curated Color Palettes */}
            <div className="grid grid-cols-2 gap-2.5">
              {COLOR_PRESETS.map((preset) => {
                const selected = appearance.colorPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onChange({ ...appearance, colorPreset: preset.id })}
                    className={`group relative rounded-xl p-3 text-start border transition-all cursor-pointer ${
                      selected
                        ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] bg-[var(--brand-accent-soft)]/50 dark:bg-white/[0.06] ring-1 ring-[var(--brand-primary)]/20 dark:ring-[var(--brand-accent)]/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="w-6 h-6 rounded-lg border border-black/10 shadow-xs"
                          style={{ backgroundColor: preset.primary }}
                          aria-hidden="true"
                        />
                        <span
                          className="w-5 h-5 rounded-md border border-black/10"
                          style={{ backgroundColor: preset.accent }}
                          aria-hidden="true"
                        />
                        <span
                          className="w-4 h-4 rounded-md border border-slate-300 dark:border-slate-600"
                          style={{ backgroundColor: isDark ? preset.canvasDark : preset.canvasLight }}
                          aria-hidden="true"
                        />
                      </div>
                      {selected && (
                        <span
                          className="w-5 h-5 rounded-full text-white flex items-center justify-center shrink-0"
                          style={{ backgroundColor: preset.primary }}
                        >
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-white leading-tight">
                      {isRtl ? preset.nameAr : preset.nameEn}
                    </p>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">
                      {isRtl ? preset.subtitleAr : preset.subtitleEn}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Custom Color Pickers */}
            <div
              className={`rounded-xl border p-3.5 transition-colors ${
                appearance.colorPreset === 'custom'
                  ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] bg-[var(--brand-accent-soft)]/35 dark:bg-white/[0.04]'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                  <span className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl ? 'تخصيص ألوانك بحرية' : 'Custom Color Palette'}
                  </span>
                </div>
                {appearance.colorPreset !== 'custom' && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...appearance, colorPreset: 'custom', customColors })}
                    className="text-[11px] font-bold text-[var(--brand-primary)] dark:text-[var(--brand-accent)] hover:underline cursor-pointer"
                  >
                    {isRtl ? 'تفعيل المخصّص' : 'Enable Custom'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <label className="flex flex-col gap-1.5 cursor-pointer">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {isRtl ? 'اللون الأساسي' : 'Primary'}
                  </span>
                  <span className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <input
                      type="color"
                      value={customColors.primary}
                      onChange={(e) => updateCustomColor('primary', e.target.value)}
                      className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer p-0 shrink-0"
                    />
                    <span dir="ltr" className="text-[10.5px] font-mono-num text-slate-500 dark:text-slate-400 uppercase truncate">
                      {customColors.primary}
                    </span>
                  </span>
                </label>

                <label className="flex flex-col gap-1.5 cursor-pointer">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {isRtl ? 'لون التمييز' : 'Accent'}
                  </span>
                  <span className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <input
                      type="color"
                      value={customColors.accent}
                      onChange={(e) => updateCustomColor('accent', e.target.value)}
                      className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer p-0 shrink-0"
                    />
                    <span dir="ltr" className="text-[10.5px] font-mono-num text-slate-500 dark:text-slate-400 uppercase truncate">
                      {customColors.accent}
                    </span>
                  </span>
                </label>

                <label className="flex flex-col gap-1.5 cursor-pointer">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {isRtl ? 'الخلفية' : 'Canvas'}
                  </span>
                  <span className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <input
                      type="color"
                      value={customColors.canvasLight}
                      onChange={(e) => updateCustomColor('canvasLight', e.target.value)}
                      className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer p-0 shrink-0"
                    />
                    <span dir="ltr" className="text-[10.5px] font-mono-num text-slate-500 dark:text-slate-400 uppercase truncate">
                      {customColors.canvasLight}
                    </span>
                  </span>
                </label>
              </div>
            </div>
          </section>

          {/* 2. Arabic Site Fonts */}
          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800 pt-5">
            <div className="flex items-center gap-2">
              <Type className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
              <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl ? '2. خطوط الموقع العربية' : '2. Arabic Site Fonts'}
              </h3>
            </div>

            <div className="space-y-2">
              {FONT_PRESETS.map((font) => {
                const selected = appearance.fontId === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() => onChange({ ...appearance, fontId: font.id })}
                    className={`w-full rounded-xl p-3.5 text-start border transition-all cursor-pointer ${
                      selected
                        ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] bg-[var(--brand-accent-soft)]/50 dark:bg-white/[0.06]'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="text-sm font-extrabold text-[#0B1F3A] dark:text-white truncate"
                          style={{ fontFamily: font.headingAr }}
                        >
                          {isRtl ? font.nameAr : font.nameEn}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                          · {isRtl ? font.categoryLabelAr : font.categoryLabelEn}
                        </span>
                      </div>
                      {selected && (
                        <span className="w-5 h-5 rounded-full bg-[var(--brand-primary)] text-white flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <p
                      className="text-[13px] text-slate-700 dark:text-slate-200 mt-1.5 leading-relaxed"
                      style={{ fontFamily: font.bodyAr }}
                    >
                      {isRtl ? font.specimenAr : font.specimenEn}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Font Size Scaling (Zoom In / Zoom Out) */}
          <section className="space-y-4 border-t border-slate-200/80 dark:border-slate-800 pt-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                  {isRtl ? '3. تصغير وتكبير الخط' : '3. Font Size Controls'}
                </h3>
              </div>
              {appearance.fontScale !== 100 && (
                <button
                  type="button"
                  onClick={() => onChange({ ...appearance, fontScale: 100 })}
                  className="text-[11.5px] font-bold text-[var(--brand-primary)] dark:text-[var(--brand-accent)] hover:underline cursor-pointer"
                >
                  {isRtl ? 'إعادة 100%' : 'Reset 100%'}
                </button>
              )}
            </div>

            {/* Global Site Font Scale */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl ? 'حجم خط الموقع بالكامل' : 'Entire Site Font Size'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isRtl ? 'يكبّر أو يصغّر القوائم والأزرار والبطاقات والنصوص' : 'Scales all menus, cards, and text'}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => adjustSiteScale(-1)}
                    disabled={appearance.fontScale <= FONT_SCALE_MIN}
                    aria-label={isRtl ? 'تصغير خط الموقع' : 'Decrease site font size'}
                    className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-white flex items-center justify-center hover:border-[var(--brand-accent)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="min-w-[54px] text-center text-sm font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white">
                    {appearance.fontScale}%
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustSiteScale(1)}
                    disabled={appearance.fontScale >= FONT_SCALE_MAX}
                    aria-label={isRtl ? 'تكبير خط الموقع' : 'Increase site font size'}
                    className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-white flex items-center justify-center hover:border-[var(--brand-accent)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <input
                type="range"
                min={FONT_SCALE_MIN}
                max={FONT_SCALE_MAX}
                step={FONT_SCALE_STEP}
                value={appearance.fontScale}
                onChange={(e) =>
                  onChange({ ...appearance, fontScale: clampFontScale(Number(e.target.value)) })
                }
                aria-label={isRtl ? 'شريط حجم خط الموقع' : 'Site font size slider'}
                className="w-full h-2 rounded-lg cursor-pointer accent-[var(--brand-primary)] dark:accent-[var(--brand-accent)]"
              />

              <div className="grid grid-cols-4 gap-1.5">
                {FONT_SCALE_STEPS.map((step) => {
                  const active = appearance.fontScale === step.value;
                  return (
                    <button
                      key={step.value}
                      type="button"
                      onClick={() => onChange({ ...appearance, fontScale: step.value })}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                          : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[var(--brand-accent)]'
                      }`}
                    >
                      {isRtl ? step.labelAr.split(' ')[0] : step.labelEn.split(' ')[0]} {step.value}%
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Lesson Content Reader Font Scale */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl ? 'حجم خط قراءة الدروس والخطط' : 'Lesson Reading Font Size'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isRtl ? 'مخصّص لتكبير نصوص الدروس على السبورة الذكية' : 'Dedicated zoom for lesson plans & classroom reading'}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => adjustReaderScale(-1)}
                    disabled={readerScale <= READER_FONT_SCALE_MIN}
                    aria-label={isRtl ? 'تصغير خط الدروس' : 'Decrease lesson font size'}
                    className="w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-white flex items-center justify-center hover:border-[var(--brand-accent)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="min-w-[50px] text-center text-xs font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white">
                    {readerScale}%
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustReaderScale(1)}
                    disabled={readerScale >= READER_FONT_SCALE_MAX}
                    aria-label={isRtl ? 'تكبير خط الدروس' : 'Increase lesson font size'}
                    className="w-8 h-8 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-white flex items-center justify-center hover:border-[var(--brand-accent)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <input
                type="range"
                min={READER_FONT_SCALE_MIN}
                max={READER_FONT_SCALE_MAX}
                step={READER_FONT_SCALE_STEP}
                value={readerScale}
                onChange={(e) =>
                  onChange({
                    ...appearance,
                    readerFontScale: clampReaderFontScale(Number(e.target.value)),
                  })
                }
                aria-label={isRtl ? 'شريط حجم خط قراءة الدروس' : 'Lesson reading font size slider'}
                className="w-full h-2 rounded-lg cursor-pointer accent-[var(--brand-primary)] dark:accent-[var(--brand-accent)]"
              />
            </div>
          </section>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/80 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isRtl ? 'استعادة الافتراضي' : 'Reset Defaults'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-extrabold transition-colors cursor-pointer"
          >
            {isRtl ? 'اعتماد وإغلاق' : 'Done'}
          </button>
        </div>
      </aside>
    </div>
  );
};
