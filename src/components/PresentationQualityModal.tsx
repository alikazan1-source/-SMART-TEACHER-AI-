import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  FileWarning,
  Image as ImageIcon,
  Loader2,
  MessageSquareText,
  Palette,
  Shapes,
  ShieldCheck,
  Wand2,
  X,
} from 'lucide-react';
import type { DesignConfig, PresentationSlide } from '../types/lesson';
import {
  auditPresentationBeforeExport,
  type SlideAuditCategory,
} from '../services/presentationQualityAudit';
import {
  extractCurrentDeckColors,
  resolvePptxExportPalette,
  type PptxPaletteArchetypeId,
  type PptxPaletteColors,
} from '../data/pptxPaletteArchetypes';
import { PptxPaletteArchetypeSelector } from './PptxPaletteArchetypeSelector';

interface PresentationQualityModalProps {
  open: boolean;
  slides: PresentationSlide[];
  designConfig?: DesignConfig;
  isRtl: boolean;
  exportingPptx: boolean;
  enrichingExternalMedia: boolean;
  onClose: () => void;
  onJumpToSlide: (slideIndex: number) => void;
  onAutoEnrichMedia: () => Promise<void>;
  onProceedExport: (palette?: PptxPaletteColors, saveToDeck?: boolean) => Promise<void>;
}

export const PresentationQualityModal: React.FC<PresentationQualityModalProps> = ({
  open,
  slides,
  designConfig,
  isRtl,
  exportingPptx,
  enrichingExternalMedia,
  onClose,
  onJumpToSlide,
  onAutoEnrichMedia,
  onProceedExport,
}) => {
  const [filter, setFilter] = useState<'all' | 'warnings' | 'suggestions'>('all');
  const [showPalettePicker, setShowPalettePicker] = useState(false);
  const [selectedArchetypeId, setSelectedArchetypeId] = useState<PptxPaletteArchetypeId>('keep_current');
  const [customColors, setCustomColors] = useState<PptxPaletteColors>(() =>
    extractCurrentDeckColors(designConfig)
  );
  const [savePaletteToDeck, setSavePaletteToDeck] = useState(true);

  useEffect(() => {
    if (!open) return;
    setSelectedArchetypeId('keep_current');
    setCustomColors(extractCurrentDeckColors(designConfig));
  }, [open, designConfig]);

  const resolvedPalette = useMemo(
    () => resolvePptxExportPalette(selectedArchetypeId, designConfig, customColors),
    [selectedArchetypeId, designConfig, customColors]
  );

  const audit = useMemo(
    () => auditPresentationBeforeExport(slides, designConfig),
    [slides, designConfig]
  );

  const filteredIssues = useMemo(() => {
    if (filter === 'warnings') return audit.issues.filter((i) => i.severity === 'warning');
    if (filter === 'suggestions') return audit.issues.filter((i) => i.severity === 'suggestion');
    return audit.issues;
  }, [audit.issues, filter]);

  if (!open) return null;

  const renderCategoryIcon = (category: SlideAuditCategory) => {
    switch (category) {
      case 'missing_visual':
        return <ImageIcon className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />;
      case 'missing_notes':
        return <MessageSquareText className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
      case 'missing_icon':
        return <Shapes className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
      case 'long_text':
      case 'long_title':
      default:
        return <FileWarning className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
    }
  };

  const readinessTone =
    audit.score >= 85
      ? 'text-emerald-700 dark:text-emerald-400'
      : audit.score >= 65
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-red-700 dark:text-red-400';

  const readinessLabel =
    audit.score >= 85
      ? isRtl
        ? 'جاهز للتصدير الاحترافي'
        : 'Export Ready'
      : audit.score >= 65
      ? isRtl
        ? 'جيد — يُنصح بمراجعة التنبيهات'
        : 'Good — Review Recommended'
      : isRtl
      ? 'يحتاج تحسينات قبل التصدير'
      : 'Improvements Recommended';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-[#0B1F3A]/65 dark:bg-slate-950/80 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'فحص جودة العرض التقديمي قبل التصدير' : 'Pre-Export Presentation Quality Check'}
      onClick={() => {
        if (!exportingPptx && !enrichingExternalMedia) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[88vh] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#0B1F3A] text-white border-b-2 border-[#C6A253] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <ShieldCheck className="w-5 h-5 text-[#D8BA75] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-extrabold truncate">
                {isRtl ? 'فحص جودة العرض قبل التصدير إلى PowerPoint' : 'Pre-Export Presentation Quality Check'}
              </h3>
              <p className="text-xs text-slate-300 mt-0.5 truncate">
                {isRtl
                  ? 'تحقق سريع من كثافة النص، وجود الصور والملاحظات، وتكامل الأيقونات قبل تنزيل ملف PPTX.'
                  : 'Inspect text density, visual coverage, speaker notes, and slide icons before downloading PPTX.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={exportingPptx}
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary Metrics Row */}
        <div className="px-6 py-4 bg-[#F7F9FC] dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 grid grid-cols-2 sm:grid-cols-4 gap-4 shrink-0">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {isRtl ? 'جاهزية العرض' : 'Readiness'}
            </p>
            <p className={`text-xl font-extrabold font-mono-num mt-0.5 ${readinessTone}`}>
              {audit.score}%
            </p>
            <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
              {readinessLabel}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {isRtl ? 'تنبيهات مهمة' : 'Warnings'}
            </p>
            <p className="text-xl font-extrabold font-mono-num text-amber-700 dark:text-amber-400 mt-0.5">
              {audit.warningCount}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isRtl ? `و ${audit.suggestionCount} اقتراحات تحسين` : `and ${audit.suggestionCount} suggestions`}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {isRtl ? 'تغطية الصور/المخططات' : 'Visual Coverage'}
            </p>
            <p className="text-xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-slate-100 mt-0.5">
              {audit.slidesWithPhotoCount}/{audit.totalSlides}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isRtl ? 'شرائح بوسائط مخصّصة' : 'slides with rich media'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {isRtl ? 'ملاحظات المعلم' : 'Speaker Notes'}
            </p>
            <p className="text-xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-slate-100 mt-0.5">
              {audit.slidesWithNotesCount}/{audit.totalSlides}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isRtl ? 'شرائح بملاحظات شرح' : 'slides with notes'}
            </p>
          </div>
        </div>

        {/* Filter Bar + One-Click Auto-Fix */}
        <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                filter === 'all'
                  ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
              }`}
            >
              {isRtl ? `الكل (${audit.issues.length})` : `All (${audit.issues.length})`}
            </button>
            <button
              type="button"
              onClick={() => setFilter('warnings')}
              className={`px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                filter === 'warnings'
                  ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
              }`}
            >
              {isRtl ? `تنبيهات (${audit.warningCount})` : `Warnings (${audit.warningCount})`}
            </button>
            <button
              type="button"
              onClick={() => setFilter('suggestions')}
              className={`px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                filter === 'suggestions'
                  ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
              }`}
            >
              {isRtl ? `اقتراحات (${audit.suggestionCount})` : `Suggestions (${audit.suggestionCount})`}
            </button>
          </div>

          {audit.missingVisualCount > 0 && (
            <button
              type="button"
              disabled={enrichingExternalMedia || exportingPptx}
              onClick={() => void onAutoEnrichMedia()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {enrichingExternalMedia ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wand2 className="w-3.5 h-3.5" />
              )}
              <span>
                {isRtl
                  ? `إكمال الصور والأيقونات الخارجية تلقائيًا (${audit.missingVisualCount})`
                  : `Auto-Fill Missing Photos & Icons (${audit.missingVisualCount})`}
              </span>
            </button>
          )}
        </div>

        {/* Findings List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 px-6 py-2 bg-white dark:bg-slate-900">
          {filteredIssues.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mx-auto" />
              <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl
                  ? 'ممتاز! لم تُرصد أي ملاحظات ضمن هذا التصنيف.'
                  : 'Excellent! No quality issues found in this view.'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'العرض منسّق وجاهز للتصدير الفوري إلى PowerPoint.'
                  : 'Your presentation is clean and ready for immediate PowerPoint export.'}
              </p>
            </div>
          ) : (
            filteredIssues.map((issue) => (
              <div
                key={issue.id}
                className="py-3.5 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="mt-0.5">{renderCategoryIcon(issue.category)}</div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono-num font-extrabold text-[#0B1F3A] dark:text-slate-100">
                        {isRtl ? `شريحة ${issue.slideNumber}` : `Slide ${issue.slideNumber}`}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="font-bold text-slate-700 dark:text-slate-200 truncate max-w-[260px]">
                        {issue.slideTitle}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span
                        className={`inline-flex items-center gap-1 font-bold ${
                          issue.severity === 'warning'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {issue.severity === 'warning' && <AlertTriangle className="w-3 h-3" />}
                        {issue.severity === 'warning'
                          ? isRtl
                            ? 'تنبيه'
                            : 'Warning'
                          : isRtl
                          ? 'اقتراح'
                          : 'Suggestion'}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {isRtl ? issue.messageAr : issue.messageEn}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isRtl ? issue.hintAr : issue.hintEn}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onJumpToSlide(issue.slideIndex);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] transition-colors shrink-0 whitespace-nowrap"
                >
                  <span>{isRtl ? 'تعديل الشريحة' : 'Edit Slide'}</span>
                  {isRtl ? <ArrowLeft className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
                </button>
              </div>
            ))
          )}
        </div>

        {/* Pre-Export Color Palette Archetype Bar */}
        <div className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFD] dark:bg-slate-900/90 shrink-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Palette className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] shrink-0" />
              <span className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'لوحة ألوان PowerPoint قبل التصدير:' : 'Pre-Export PowerPoint Palette:'}
              </span>
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <span
                  className="w-4 h-4 rounded border border-black/15"
                  style={{ backgroundColor: resolvedPalette.primaryColor }}
                />
                <span
                  className="w-3.5 h-3.5 rounded border border-black/15"
                  style={{ backgroundColor: resolvedPalette.accentColor }}
                />
                <span
                  className="w-3.5 h-3.5 rounded border border-slate-300 dark:border-slate-600"
                  style={{ backgroundColor: resolvedPalette.backgroundColor }}
                />
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowPalettePicker((prev) => !prev)}
              className="text-xs font-bold text-[var(--brand-primary)] dark:text-[var(--brand-accent)] hover:underline cursor-pointer whitespace-nowrap"
            >
              {showPalettePicker
                ? isRtl
                  ? 'إخفاء لوحات الألوان'
                  : 'Hide Palettes'
                : isRtl
                ? 'اختيار لوحة ألوان مخصّصة'
                : 'Choose Color Archetype'}
            </button>
          </div>

          {showPalettePicker && (
            <div className="space-y-2.5 pt-1 max-h-60 overflow-y-auto pe-1">
              <PptxPaletteArchetypeSelector
                selectedId={selectedArchetypeId}
                onSelectId={setSelectedArchetypeId}
                currentDesign={designConfig}
                customColors={customColors}
                onCustomColorsChange={setCustomColors}
                isRtl={isRtl}
                compact
              />
              {selectedArchetypeId !== 'keep_current' && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={savePaletteToDeck}
                    onChange={(e) => setSavePaletteToDeck(e.target.checked)}
                    className="rounded border-slate-300 text-[var(--brand-primary)] focus:ring-[var(--brand-accent)]"
                  />
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {isRtl
                      ? 'حفظ لوحة الألوان المختارة على العرض داخل المشروع أيضًا'
                      : 'Also save chosen palette to this lesson deck'}
                  </span>
                </label>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            disabled={exportingPptx}
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {isRtl ? 'العودة لتعديل العرض' : 'Back to Editor'}
          </button>

          <button
            type="button"
            disabled={exportingPptx || enrichingExternalMedia}
            onClick={() =>
              void onProceedExport(
                resolvedPalette,
                selectedArchetypeId !== 'keep_current' && savePaletteToDeck
              )
            }
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] text-xs font-extrabold hover:bg-[#132C4E] dark:hover:bg-[#D8BA75] transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {exportingPptx ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>
              {exportingPptx
                ? isRtl
                  ? 'جارٍ بناء ملف PowerPoint...'
                  : 'Building PowerPoint...'
                : isRtl
                ? 'متابعة وتنزيل PowerPoint (.pptx)'
                : 'Continue & Download PPTX'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
