import React, { useMemo, useState } from 'react';
import { Check, Layers, Shuffle, Sparkles } from 'lucide-react';
import type {
  DesignConfig,
  PresentationTemplateCategory,
  PresentationTemplateId,
} from '../types/lesson';
import { DESIGN_TEMPLATES, type DesignTemplatePreset } from '../data/templates';
import {
  getRecentUsedTemplateIds,
  getTemplateBackgroundDataUri,
  getTemplateVisualProfile,
  pickNextFreshTemplate,
} from '../services/slideTemplateThemes';

interface PresentationTemplatePickerProps {
  selectedTemplateId: PresentationTemplateId;
  onSelectTemplate: (preset: DesignTemplatePreset) => void;
  isRtl?: boolean;
  mode?: 'wizard' | 'studio' | 'gallery';
  autoVaryEnabled?: boolean;
  onToggleAutoVary?: (enabled: boolean) => void;
  actionLabel?: string;
}

type CategoryFilter = 'all' | PresentationTemplateCategory;

/**
 * Renders a crisp, live 16:9 miniature representation of the template's real vector artwork
 * AND its structural layout architecture (centered arch, ribbon, modern cards, dark spotlight, magazine bold, editorial split).
 */
export const TemplateMiniSlidePreview: React.FC<{
  template: DesignTemplatePreset;
  previewSlide?: 'cover' | 'content';
  isRtl?: boolean;
  sampleTitle?: string;
}> = ({ template, previewSlide = 'cover', isRtl = true, sampleTitle }) => {
  const isCover = previewSlide === 'cover';
  const profile = getTemplateVisualProfile(template.config);
  const bgUri = useMemo(
    () => getTemplateBackgroundDataUri(template.config, isCover, isRtl),
    [template.config, isCover, isRtl]
  );

  const isDarkSurface = isCover ? !profile.isLightCover : profile.isDarkContent;
  const titleColor = isCover
    ? profile.isLightCover
      ? template.config.primaryColor
      : '#FFFFFF'
    : profile.isDarkContent
    ? '#F8FAFC'
    : template.config.primaryColor;
  const accentColor = template.config.accentColor;
  const lineMuted = isDarkSurface ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.16)';
  const cardBg = isDarkSurface ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.88)';
  const cardBorder = isDarkSurface ? 'rgba(255,255,255,0.18)' : 'rgba(15,23,42,0.12)';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="aspect-[16/9] w-full relative overflow-hidden select-none"
      style={{
        backgroundColor: isCover
          ? profile.isLightCover
            ? template.config.backgroundColor
            : template.config.primaryColor
          : template.config.backgroundColor,
        fontFamily: template.config.fontFamily,
      }}
    >
      {bgUri && (
        <img
          src={bgUri}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        />
      )}

      {/* Structural miniature skeleton reflecting each template's unique layoutStyle */}
      {isCover ? (
        profile.coverVariant === 'centered_ceremonial' ? (
          <div className="relative z-10 w-full h-full flex flex-col items-center justify-center px-5 text-center gap-1.5">
            <span className="h-1 w-10 rounded-full" style={{ backgroundColor: accentColor }} />
            <p
              className="text-[11px] font-extrabold leading-tight line-clamp-1 max-w-[85%]"
              style={{ color: titleColor }}
            >
              {sampleTitle || (isRtl ? template.nameAr : template.nameEn)}
            </p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="h-1 w-12 rounded-full" style={{ backgroundColor: lineMuted }} />
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accentColor }} />
              <span className="h-1 w-12 rounded-full" style={{ backgroundColor: lineMuted }} />
            </div>
          </div>
        ) : profile.coverVariant === 'floating_card' ? (
          <div className="relative z-10 w-full h-full p-3 flex items-center justify-center">
            <div
              className="w-[88%] rounded-lg p-2.5 shadow-sm border flex items-center gap-2.5"
              style={{ backgroundColor: cardBg, borderColor: cardBorder }}
            >
              <div className="flex-1 min-w-0 space-y-1.5">
                <span className="block h-1 w-8 rounded-full" style={{ backgroundColor: accentColor }} />
                <p className="text-[10px] font-extrabold truncate" style={{ color: titleColor }}>
                  {sampleTitle || (isRtl ? template.nameAr : template.nameEn)}
                </p>
                <span className="block h-1 w-4/5 rounded-full" style={{ backgroundColor: lineMuted }} />
              </div>
              <div
                className="w-9 h-9 rounded-md shrink-0 opacity-85"
                style={{
                  background: `linear-gradient(135deg, ${template.config.primaryColor}, ${accentColor})`,
                }}
              />
            </div>
          </div>
        ) : profile.coverVariant === 'magazine_hero' ? (
          <div className="relative z-10 w-full h-full p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span
                className="text-[8px] font-extrabold tracking-wide px-1.5 py-0.5 rounded"
                style={{ backgroundColor: accentColor, color: '#FFFFFF' }}
              >
                01
              </span>
              <span className="h-1 w-10 rounded-full" style={{ backgroundColor: lineMuted }} />
            </div>
            <div className="max-w-[78%] space-y-1.5">
              <p className="text-[11px] font-black leading-tight line-clamp-1" style={{ color: titleColor }}>
                {sampleTitle || (isRtl ? template.nameAr : template.nameEn)}
              </p>
              <div className="flex items-center gap-1.5">
                <span className="h-1.5 w-10 rounded-full" style={{ backgroundColor: accentColor }} />
                <span className="h-1 w-14 rounded-full" style={{ backgroundColor: lineMuted }} />
              </div>
            </div>
            <div className="h-1 w-full rounded-full" style={{ backgroundColor: lineMuted }} />
          </div>
        ) : (
          <div className="relative z-10 w-full h-full px-4 py-3 flex items-center justify-between gap-2.5">
            <div className="flex-1 min-w-0 space-y-1.5">
              <span className="block h-1 w-9 rounded-full" style={{ backgroundColor: accentColor }} />
              <p className="text-[10.5px] font-extrabold leading-tight line-clamp-2" style={{ color: titleColor }}>
                {sampleTitle || (isRtl ? template.nameAr : template.nameEn)}
              </p>
              <span className="block h-1 w-2/3 rounded-full" style={{ backgroundColor: lineMuted }} />
            </div>
            <div
              className="w-11 h-11 rounded-lg border shrink-0 flex flex-col items-center justify-center gap-1 p-1.5"
              style={{ backgroundColor: cardBg, borderColor: cardBorder }}
            >
              <span className="w-full h-1.5 rounded-sm" style={{ backgroundColor: accentColor, opacity: 0.85 }} />
              <span className="w-3/4 h-1 rounded-sm" style={{ backgroundColor: lineMuted }} />
              <span className="w-2/3 h-1 rounded-sm" style={{ backgroundColor: lineMuted }} />
            </div>
          </div>
        )
      ) : (
        /* Content Slide Miniature Preview */
        <div className="relative z-10 w-full h-full px-3.5 py-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="space-y-1 flex-1 min-w-0">
              <span className="block h-1.5 w-2/3 rounded-sm" style={{ backgroundColor: titleColor }} />
              <span className="block h-1 w-2/5 rounded-sm" style={{ backgroundColor: accentColor }} />
            </div>
            <span
              className="h-2.5 w-8 rounded-sm shrink-0"
              style={{ backgroundColor: accentColor, opacity: 0.85 }}
            />
          </div>
          <div className="grid grid-cols-12 gap-2 items-center my-auto">
            <div className="col-span-7 space-y-1.5">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className={`flex items-center gap-1.5 ${
                    profile.bulletVariant === 'framed_cards' || profile.bulletVariant === 'ribbon_rows'
                      ? 'px-1.5 py-1 rounded border'
                      : ''
                  }`}
                  style={
                    profile.bulletVariant === 'framed_cards' || profile.bulletVariant === 'ribbon_rows'
                      ? { backgroundColor: cardBg, borderColor: cardBorder }
                      : undefined
                  }
                >
                  <span
                    className={`shrink-0 ${
                      profile.bulletVariant === 'numbered_steps'
                        ? 'w-2.5 h-2.5 rounded-sm'
                        : 'w-1.5 h-1.5 rounded-full'
                    }`}
                    style={{ backgroundColor: idx === 0 ? accentColor : titleColor }}
                  />
                  <span className="h-1 flex-1 rounded-full" style={{ backgroundColor: lineMuted }} />
                </div>
              ))}
            </div>
            <div
              className="col-span-5 h-12 rounded-md border p-1.5 flex flex-col justify-end gap-1"
              style={{ backgroundColor: cardBg, borderColor: cardBorder }}
            >
              <div className="flex items-end gap-1 h-7">
                <span className="flex-1 h-3 rounded-t-xs" style={{ backgroundColor: accentColor, opacity: 0.7 }} />
                <span className="flex-1 h-5 rounded-t-xs" style={{ backgroundColor: titleColor, opacity: 0.8 }} />
                <span className="flex-1 h-7 rounded-t-xs" style={{ backgroundColor: accentColor }} />
              </div>
            </div>
          </div>
          <div className="h-0.5 w-full rounded-full" style={{ backgroundColor: lineMuted }} />
        </div>
      )}
    </div>
  );
};

export const PresentationTemplatePicker: React.FC<PresentationTemplatePickerProps> = ({
  selectedTemplateId,
  onSelectTemplate,
  isRtl = true,
  mode = 'wizard',
  autoVaryEnabled,
  onToggleAutoVary,
  actionLabel,
}) => {
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [previewSlide, setPreviewSlide] = useState<'cover' | 'content'>('cover');
  const [recentVersion, setRecentVersion] = useState(0);

  const recentIds = useMemo(() => {
    void recentVersion;
    return getRecentUsedTemplateIds();
  }, [recentVersion, selectedTemplateId]);

  const recentSet = useMemo(() => new Set(recentIds.slice(0, 4)), [recentIds]);

  const categories: { id: CategoryFilter; labelAr: string; labelEn: string }[] = [
    { id: 'all', labelAr: `الكل (${DESIGN_TEMPLATES.length})`, labelEn: `All (${DESIGN_TEMPLATES.length})` },
    { id: 'islamic', labelAr: 'إسلامي وتراثي', labelEn: 'Islamic & Heritage' },
    { id: 'modern', labelAr: 'عصري وهندسي', labelEn: 'Modern & Geometric' },
    { id: 'academic', labelAr: 'أكاديمي وتحريري', labelEn: 'Academic & Editorial' },
    { id: 'creative', labelAr: 'إبداعي وداكن', labelEn: 'Creative & Dark' },
  ];

  const filteredTemplates = useMemo(() => {
    if (category === 'all') return DESIGN_TEMPLATES;
    return DESIGN_TEMPLATES.filter((t) => t.category === category);
  }, [category]);

  const activePreset = useMemo(
    () => DESIGN_TEMPLATES.find((t) => t.id === selectedTemplateId) || DESIGN_TEMPLATES[0],
    [selectedTemplateId]
  );

  const handleShuffleDifferent = () => {
    const fresh = pickNextFreshTemplate(
      [selectedTemplateId],
      category === 'all' ? undefined : category
    );
    onSelectTemplate(fresh);
    setRecentVersion((v) => v + 1);
  };

  if (mode === 'gallery') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  category === cat.id
                    ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                {isRtl ? cat.labelAr : cat.labelEn}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setPreviewSlide('cover')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                  previewSlide === 'cover'
                    ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {isRtl ? 'معاينة الغلاف' : 'Cover'}
              </button>
              <button
                type="button"
                onClick={() => setPreviewSlide('content')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                  previewSlide === 'content'
                    ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {isRtl ? 'شرائح المحتوى' : 'Content'}
              </button>
            </div>

            <button
              type="button"
              onClick={handleShuffleDifferent}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] transition-colors whitespace-nowrap shrink-0"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#D8BA75]" />
              <span>{isRtl ? 'اختيار نموذج مختلف' : 'Pick Different Model'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredTemplates.map((tpl) => {
            const isSelected = tpl.id === selectedTemplateId;
            const wasRecent = recentSet.has(tpl.id);
            return (
              <div
                key={tpl.id}
                className={`bg-white dark:bg-slate-900 rounded-xl overflow-hidden flex flex-col border transition-colors ${
                  isSelected
                    ? 'border-[#0B1F3A] dark:border-[#C6A253] ring-1 ring-[#0B1F3A]/20'
                    : 'border-slate-200 dark:border-slate-800 hover:border-[#C6A253]'
                }`}
              >
                <div className="border-b border-slate-100 dark:border-slate-800">
                  <TemplateMiniSlidePreview
                    template={tpl}
                    previewSlide={previewSlide}
                    isRtl={isRtl}
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white truncate">
                        {isRtl ? tpl.nameAr : tpl.nameEn}
                      </h3>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="w-3.5 h-3.5 rounded-full border border-slate-200" style={{ background: tpl.config.primaryColor }} />
                        <span className="w-3.5 h-3.5 rounded-full border border-slate-200" style={{ background: tpl.config.accentColor }} />
                        <span className="w-3.5 h-3.5 rounded-full border border-slate-200" style={{ background: tpl.config.backgroundColor }} />
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isRtl ? tpl.styleTagAr : tpl.styleTagEn} · {tpl.config.fontFamily}
                      {wasRecent ? (isRtl ? ' · استُخدم مؤخرًا' : ' · Used recently') : ''}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {isRtl ? tpl.descAr : tpl.descEn}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {tpl.id === 'midnight_aurora'
                        ? isRtl
                          ? 'خلفية ليلية داكنة'
                          : 'Dark Canvas'
                        : isRtl
                        ? 'متوافق 100% مع PowerPoint'
                        : '100% PPTX Ready'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectTemplate(tpl)}
                      className="text-xs font-bold text-[#0B1F3A] dark:text-[#D8BA75] hover:text-[#A58032] transition-colors whitespace-nowrap"
                    >
                      {actionLabel || (isRtl ? 'استخدام في مشروع جديد' : 'Use in New Project')}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (mode === 'studio') {
    return (
      <div className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg text-[11px]">
            <button
              type="button"
              onClick={() => setPreviewSlide('cover')}
              className={`px-2 py-1 rounded font-semibold transition-colors ${
                previewSlide === 'cover' ? 'bg-white text-[#0B1F3A] shadow-xs' : 'text-slate-600'
              }`}
            >
              {isRtl ? 'الغلاف' : 'Cover'}
            </button>
            <button
              type="button"
              onClick={() => setPreviewSlide('content')}
              className={`px-2 py-1 rounded font-semibold transition-colors ${
                previewSlide === 'content' ? 'bg-white text-[#0B1F3A] shadow-xs' : 'text-slate-600'
              }`}
            >
              {isRtl ? 'المحتوى' : 'Content'}
            </button>
          </div>

          <button
            type="button"
            onClick={handleShuffleDifferent}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-bold hover:bg-[#132C4E] transition-colors whitespace-nowrap"
          >
            <Shuffle className="w-3 h-3 text-[#D8BA75]" />
            <span>{isRtl ? 'نموذج مختلف عشوائي' : 'Shuffle Different'}</span>
          </button>
        </div>

        {/* Category Segmented Filter */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition-colors whitespace-nowrap ${
                category === cat.id
                  ? 'bg-white text-[#0B1F3A] shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              {isRtl ? cat.labelAr : cat.labelEn}
            </button>
          ))}
        </div>

        <div className="space-y-2.5 max-h-[450px] overflow-y-auto pr-0.5">
          {filteredTemplates.map((tpl) => {
            const selected = selectedTemplateId === tpl.id;
            const wasRecent = recentSet.has(tpl.id) && !selected;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onSelectTemplate(tpl)}
                className={`w-full rounded-xl border text-start transition-colors overflow-hidden flex items-stretch gap-3 p-2 ${
                  selected
                    ? 'border-[#0B1F3A] bg-[#F4F7FC] ring-1 ring-[#0B1F3A]/25'
                    : 'border-slate-200 hover:border-[#C6A253] bg-white'
                }`}
              >
                <div className="w-28 rounded-lg overflow-hidden shrink-0 border border-slate-200">
                  <TemplateMiniSlidePreview
                    template={tpl}
                    previewSlide={previewSlide}
                    isRtl={isRtl}
                  />
                </div>
                <div className="flex-1 min-w-0 py-0.5 flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-1.5">
                    <p className="text-xs font-bold text-[#0B1F3A] truncate">
                      {isRtl ? tpl.nameAr : tpl.nameEn}
                    </p>
                    {selected ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    ) : (
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="w-2.5 h-2.5 rounded-full border border-slate-200" style={{ background: tpl.config.primaryColor }} />
                        <span className="w-2.5 h-2.5 rounded-full border border-slate-200" style={{ background: tpl.config.accentColor }} />
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 truncate">
                    {isRtl ? tpl.styleTagAr : tpl.styleTagEn}
                    {wasRecent ? (isRtl ? ' · استُخدم مؤخرًا' : ' · Recent') : ''}
                  </p>
                  <p className="text-[10.5px] text-slate-500 line-clamp-2 leading-snug mt-0.5">
                    {isRtl ? tpl.descAr : tpl.descEn}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Default: 'wizard' mode (compact, clear, fast selection before creating a new presentation)
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#A58032]" />
            <span>
              {isRtl
                ? `اختيار نموذج وتصميم العرض التقديمي (${DESIGN_TEMPLATES.length} نموذجًا مختلفًا)`
                : `Choose Presentation Template (${DESIGN_TEMPLATES.length} Distinct Models)`}
            </span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {isRtl
              ? `النموذج المختار حاليًا: ${activePreset.nameAr} (${activePreset.styleTagAr}) · يتغير تلقائيًا في كل درس جديد لعدم التكرار.`
              : `Selected model: ${activePreset.nameEn} (${activePreset.styleTagEn}) · Automatically rotates to a fresh style each time.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {typeof autoVaryEnabled === 'boolean' && onToggleAutoVary && (
            <label className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoVaryEnabled}
                onChange={(e) => onToggleAutoVary(e.target.checked)}
                className="rounded border-slate-300 accent-[#0B1F3A]"
              />
              <span>{isRtl ? 'تنويع تلقائي كل مرة' : 'Auto-vary each time'}</span>
            </label>
          )}

          <button
            type="button"
            onClick={handleShuffleDifferent}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] transition-colors whitespace-nowrap"
          >
            <Shuffle className="w-3.5 h-3.5 text-[#D8BA75]" />
            <span>{isRtl ? 'اختر نموذجًا مختلفًا' : 'Pick Different Model'}</span>
          </button>
        </div>
      </div>

      {/* Category Filter + Cover/Content Preview Switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                category === cat.id
                  ? 'bg-white text-[#0B1F3A] shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              {isRtl ? cat.labelAr : cat.labelEn}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-[11px]">
          <button
            type="button"
            onClick={() => setPreviewSlide('cover')}
            className={`px-2 py-0.5 rounded font-semibold transition-colors ${
              previewSlide === 'cover' ? 'bg-white text-[#0B1F3A] shadow-xs' : 'text-slate-600'
            }`}
          >
            {isRtl ? 'الغلاف' : 'Cover'}
          </button>
          <button
            type="button"
            onClick={() => setPreviewSlide('content')}
            className={`px-2 py-0.5 rounded font-semibold transition-colors ${
              previewSlide === 'content' ? 'bg-white text-[#0B1F3A] shadow-xs' : 'text-slate-600'
            }`}
          >
            {isRtl ? 'الشرائح' : 'Slides'}
          </button>
        </div>
      </div>

      {/* Scrollable Visual Grid of Distinct Presentation Templates */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 max-h-[340px] overflow-y-auto p-0.5">
        {filteredTemplates.map((tpl) => {
          const isSelected = tpl.id === selectedTemplateId;
          const wasRecent = recentSet.has(tpl.id) && !isSelected;
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onSelectTemplate(tpl)}
              className={`rounded-xl border text-start overflow-hidden flex flex-col transition-all ${
                isSelected
                  ? 'border-[#0B1F3A] ring-2 ring-[#C6A253]/60 bg-[#FAFBFD]'
                  : 'border-slate-200 hover:border-[#C6A253] bg-white'
              }`}
            >
              <div className="relative border-b border-slate-100">
                <TemplateMiniSlidePreview
                  template={tpl}
                  previewSlide={previewSlide}
                  isRtl={isRtl}
                />
                {isSelected && (
                  <span className="absolute top-1.5 end-1.5 w-5 h-5 rounded-full bg-[#0B1F3A] text-[#D8BA75] flex items-center justify-center shadow-xs">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>
              <div className="p-2.5 space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <p className="text-[11.5px] font-bold text-[#0B1F3A] truncate">
                    {isRtl ? tpl.nameAr : tpl.nameEn}
                  </p>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <span className="w-2.5 h-2.5 rounded-full border border-slate-200" style={{ background: tpl.config.primaryColor }} />
                    <span className="w-2.5 h-2.5 rounded-full border border-slate-200" style={{ background: tpl.config.accentColor }} />
                  </div>
                </div>
                <p className="text-[10px] text-slate-500 truncate">
                  {isRtl ? tpl.styleTagAr : tpl.styleTagEn}
                  {wasRecent ? (isRtl ? ' · استُخدم مؤخرًا' : ' · Recent') : ''}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
        <span className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-[#A58032] shrink-0" />
          <span>
            {isRtl
              ? 'كل نموذج يغيّر الغلاف وتخطيط الشرائح والألوان وملف PowerPoint (PPTX) بالكامل.'
              : 'Each model changes the cover layout, slide geometry, palette, and exported PowerPoint (PPTX).'}
          </span>
        </span>
      </div>
    </div>
  );
};
