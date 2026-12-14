import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Gamepad2,
  Globe,
  Layers,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  PlayCircle,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { EmbeddedResourceProvider, InteractiveEmbeddedResource } from '../types/lesson';
import {
  EMBED_PROVIDER_META,
  QUICK_EMBED_PLATFORM_EXAMPLES,
  isSafeHttpsEmbedUrl,
  parseInteractiveEmbedUrl,
  resolveInteractiveEmbedResource,
} from '../services/embedService';

export interface EmbedStageOption {
  id: string;
  index: number;
  title: string;
}

interface InteractiveEmbedsSectionProps {
  resources: InteractiveEmbeddedResource[];
  isRtl: boolean;
  canEdit: boolean;
  compactMode?: boolean;
  stages?: EmbedStageOption[];
  defaultPlacement?: 'dedicated' | 'opening' | 'stage';
  defaultTargetStageId?: string;
  onChangeResources?: (next: InteractiveEmbeddedResource[]) => void;
}

function renderProviderIcon(provider: EmbeddedResourceProvider) {
  if (provider === 'youtube' || provider === 'vimeo') {
    return <PlayCircle className="w-4 h-4 shrink-0" />;
  }
  if (
    provider === 'wordwall' ||
    provider === 'learningapps' ||
    provider === 'liveworksheets' ||
    provider === 'geogebra' ||
    provider === 'phet' ||
    provider === 'desmos' ||
    provider === 'h5p' ||
    provider === 'educaplay' ||
    provider === 'quizizz' ||
    provider === 'kahoot'
  ) {
    return <Gamepad2 className="w-4 h-4 shrink-0" />;
  }
  return <Globe className="w-4 h-4 shrink-0" />;
}

export const InteractiveEmbedsSection: React.FC<InteractiveEmbedsSectionProps> = ({
  resources,
  isRtl,
  canEdit,
  compactMode = false,
  stages = [],
  defaultPlacement = 'dedicated',
  defaultTargetStageId,
  onChangeResources,
}) => {
  const [showForm, setShowForm] = useState<boolean>(() => canEdit && resources.length === 0 && !compactMode);
  const [rawUrl, setRawUrl] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [aspectChoice, setAspectChoice] = useState<'auto' | '16:9' | 'tall'>('auto');
  const [placement, setPlacement] = useState<'dedicated' | 'opening' | 'stage'>(defaultPlacement);
  const [targetStageId, setTargetStageId] = useState<string>(
    defaultTargetStageId || stages[0]?.id || ''
  );
  const [selectedGuideProvider, setSelectedGuideProvider] = useState<EmbeddedResourceProvider>('youtube');
  const [showDraftPreview, setShowDraftPreview] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [reloadCounters, setReloadCounters] = useState<Record<string, number>>({});
  const [loadedFrames, setLoadedFrames] = useState<Record<string, boolean>>({});
  const urlInputRef = React.useRef<HTMLInputElement>(null);

  // Live preview of detected platform as teacher pastes a link or iframe code
  const liveDetection = useMemo(() => {
    if (!rawUrl.trim()) return null;
    return parseInteractiveEmbedUrl(rawUrl);
  }, [rawUrl]);

  const activeGuide = useMemo(
    () =>
      QUICK_EMBED_PLATFORM_EXAMPLES.find((p) => p.provider === selectedGuideProvider) ||
      QUICK_EMBED_PLATFORM_EXAMPLES[0],
    [selectedGuideProvider]
  );

  const canShowDraftPreview = Boolean(
    liveDetection &&
      liveDetection.ok &&
      !liveDetection.needsWordwallResolution &&
      isSafeHttpsEmbedUrl(liveDetection.embedUrl)
  );

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onChangeResources) return;
    setErrorMsg('');
    setNoticeMsg('');

    const resolvedStageId =
      placement === 'stage' ? targetStageId || stages[0]?.id || undefined : undefined;

    if (placement === 'stage' && !resolvedStageId) {
      setErrorMsg(
        isRtl
          ? 'يرجى اختيار مرحلة الشرح التي تريد عرض النشاط بداخلها.'
          : 'Please choose which lesson stage should host this activity.'
      );
      return;
    }

    setIsResolving(true);

    try {
      const result = await resolveInteractiveEmbedResource({
        rawUrl,
        customTitle: title,
        description,
        aspectRatio: aspectChoice === 'auto' ? undefined : aspectChoice,
        placement,
        targetStageId: resolvedStageId,
        isRtl,
      });

      if (!result.ok) {
        setErrorMsg(result.error);
        return;
      }

      onChangeResources([...resources, result.resource]);
      setRawUrl('');
      setTitle('');
      setDescription('');
      setAspectChoice('auto');
      setPlacement(defaultPlacement);
      setShowDraftPreview(false);
      setShowForm(false);
      if (result.warning) {
        setNoticeMsg(result.warning);
      }
    } finally {
      setIsResolving(false);
    }
  };

  const handleRemove = (id: string) => {
    if (!onChangeResources) return;
    onChangeResources(resources.filter((item) => item.id !== id));
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    if (!onChangeResources) return;
    const target = index + delta;
    if (target < 0 || target >= resources.length) return;
    const copy = [...resources];
    [copy[index], copy[target]] = [copy[target], copy[index]];
    onChangeResources(copy);
  };

  const handleChangePlacement = (
    id: string,
    nextPlacement: 'dedicated' | 'opening' | 'stage',
    nextStageId?: string
  ) => {
    if (!onChangeResources) return;
    onChangeResources(
      resources.map((item) => {
        if (item.id !== id) return item;
        if (nextPlacement === 'stage') {
          const fallbackStage = nextStageId || item.targetStageId || stages[0]?.id;
          return {
            ...item,
            placement: fallbackStage ? 'stage' : 'dedicated',
            targetStageId: fallbackStage,
          };
        }
        return {
          ...item,
          placement: nextPlacement,
          targetStageId: undefined,
        };
      })
    );
  };

  const handleReloadFrame = (id: string) => {
    setLoadedFrames((prev) => ({ ...prev, [id]: false }));
    setReloadCounters((prev) => ({ ...prev, [id]: (prev[id] || 0) + 1 }));
  };

  const handleToggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const getStageLabel = (stageId?: string) => {
    if (!stageId) return '';
    const found = stages.find((s) => s.id === stageId || `stage_${s.index}` === stageId);
    return found ? `${found.index + 1}. ${found.title}` : '';
  };

  return (
    <div className="space-y-5">
      {/* Header Bar (hidden in compact opening/stage embed strip) */}
      {!compactMode && (
        <div className="bg-white dark:bg-[#101829] border border-slate-200 dark:border-slate-700 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold text-[#A58032] dark:text-[#D8BA75]">
              <Link2 className="w-4 h-4 shrink-0" />
              <span>
                {isRtl
                  ? 'المحتوى التفاعلي المضمّن داخل الدرس'
                  : 'Embedded Interactive Media & Activities'}
              </span>
            </div>
            <h3 className="text-lg font-extrabold text-[#0B1F3A] dark:text-slate-100 mt-1">
              {isRtl
                ? 'تشغيل روابط YouTube وWordwall والأنشطة التفاعلية مباشرة داخل المنصة'
                : 'Play YouTube, Wordwall & Interactive Web Activities Inside the Lesson'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              {isRtl
                ? 'يُعرض الفيديو والنشاط التفاعلي هنا مباشرة للمعلم والطلبة داخل واجهة التطبيق دون مغادرة الدرس أو فتح نوافذ خارجية.'
                : 'Videos and interactive exercises render natively inline for teachers and students without leaving the app.'}
            </p>
          </div>

          {canEdit && onChangeResources && (
            <button
              type="button"
              onClick={() => {
                setShowForm((prev) => !prev);
                setErrorMsg('');
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] text-xs font-bold hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
            >
              {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>
                {showForm
                  ? isRtl
                    ? 'إغلاق النموذج'
                    : 'Close Form'
                  : isRtl
                  ? 'تضمين رابط تفاعلي جديد'
                  : 'Embed Interactive Link'}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Add Embed Form */}
      {canEdit && onChangeResources && showForm && !compactMode && (
        <form
          onSubmit={handleAddResource}
          className="bg-white dark:bg-[#101829] border border-[#C6A253]/50 dark:border-[#C6A253]/40 rounded-xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <h4 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'إضافة رابط فيديو أو نشاط تفاعلي' : 'Add Interactive Video or Activity Link'}
            </h4>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {isRtl
                ? 'يدعم الروابط المباشرة أو كود التضمين (<iframe>)'
                : 'Supports direct links or <iframe> embed snippets'}
            </span>
          </div>

          {/* Quick Platform Selector & Format Guide */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
              {QUICK_EMBED_PLATFORM_EXAMPLES.map((p) => {
                const isActive = selectedGuideProvider === p.provider;
                return (
                  <button
                    key={p.provider}
                    type="button"
                    onClick={() => {
                      setSelectedGuideProvider(p.provider);
                      urlInputRef.current?.focus();
                    }}
                    className={`px-2.5 py-2 rounded-lg border text-[11px] font-bold transition-colors text-center truncate ${
                      isActive
                        ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                        : 'bg-[#F7F9FC] dark:bg-[#0B1220] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#C6A253]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
            {activeGuide && (
              <div className="px-3 py-2 rounded-lg bg-[#F8F3E6] dark:bg-[#192338] border border-[#C6A253]/30 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-[#0B1F3A] dark:text-slate-200 font-semibold">
                  {isRtl ? activeGuide.tipAr : activeGuide.tipEn}
                </span>
                <code dir="ltr" className="text-[#A58032] dark:text-[#D8BA75] font-mono">
                  {activeGuide.sample}
                </code>
              </div>
            )}
          </div>

          {/* URL / Embed Code Input */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200">
              {isRtl ? 'الرابط التفاعلي أو كود التضمين (YouTube / Wordwall / ...)' : 'Interactive URL or Embed Code'}
            </label>
            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                ref={urlInputRef}
                type="text"
                dir="ltr"
                value={rawUrl}
                onChange={(e) => {
                  setRawUrl(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder={activeGuide?.sample || 'https://www.youtube.com/watch?v=...'}
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-[#F7F9FC] dark:bg-[#0B1220] text-sm text-[#0B1F3A] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#C6A253]"
                required
              />
              {canShowDraftPreview && (
                <button
                  type="button"
                  onClick={() => setShowDraftPreview((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#0B1220] text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] whitespace-nowrap shrink-0"
                >
                  {showDraftPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5 text-[#A58032]" />}
                  <span>
                    {showDraftPreview
                      ? isRtl
                        ? 'إخفاء المعاينة'
                        : 'Hide Preview'
                      : isRtl
                      ? 'معاينة فورية'
                      : 'Live Preview'}
                  </span>
                </button>
              )}
            </div>

            {/* Live Platform Detection Feedback */}
            {liveDetection && liveDetection.ok && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-semibold pt-0.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isRtl
                    ? `تم التعرف تلقائيًا على المنصة: ${EMBED_PROVIDER_META[liveDetection.provider].labelAr}`
                    : `Detected platform: ${EMBED_PROVIDER_META[liveDetection.provider].labelEn}`}
                </span>
                {liveDetection.needsWordwallResolution && (
                  <span className="text-[11px] font-normal text-slate-600 dark:text-slate-400">
                    {isRtl
                      ? '— سيتم تحويله تلقائيًا للعرض المضمّن عند الحفظ'
                      : '— will resolve to interactive embed on save'}
                  </span>
                )}
              </div>
            )}
            {liveDetection && !liveDetection.ok && rawUrl.trim().length > 6 && (
              <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400 font-medium pt-0.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{isRtl ? liveDetection.errorAr : liveDetection.errorEn}</span>
              </div>
            )}
          </div>

          {/* Inline Live Preview Before Saving */}
          {showDraftPreview && liveDetection && liveDetection.ok && !liveDetection.needsWordwallResolution && (
            <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden bg-slate-950/5 dark:bg-black/40">
              <div className="px-3.5 py-2 bg-[#F7F9FC] dark:bg-[#162035] border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 flex items-center justify-between">
                <span>{isRtl ? 'معاينة حية للمحتوى قبل الحفظ' : 'Live Inline Preview Before Saving'}</span>
                <span className="text-[#A58032] dark:text-[#D8BA75]">
                  {isRtl
                    ? EMBED_PROVIDER_META[liveDetection.provider].labelAr
                    : EMBED_PROVIDER_META[liveDetection.provider].labelEn}
                </span>
              </div>
              <div
                className={
                  (aspectChoice === 'auto' ? liveDetection.aspectRatio : aspectChoice) === '16:9'
                    ? 'w-full aspect-video max-h-[380px]'
                    : 'w-full h-[380px]'
                }
              >
                <iframe
                  src={liveDetection.embedUrl}
                  title={title || 'Embed Preview'}
                  referrerPolicy="strict-origin-when-cross-origin"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                  allowFullScreen
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
                  className="w-full h-full border-0 bg-white"
                />
              </div>
            </div>
          )}

          {/* Title & Description */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                {isRtl ? 'عنوان النشاط أو الفيديو (اختياري)' : 'Resource Title (Optional)'}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={isRtl ? 'مثال: فيديو توضيحي للدرس أو لعبة مطابقة المفاهيم' : 'e.g. Concept Video or Wordwall Quiz'}
                maxLength={140}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] text-sm text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#C6A253]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                {isRtl ? 'توجيه المعلم للطلبة (اختياري)' : 'Teacher Note for Students (Optional)'}
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={isRtl ? 'مثال: شاهد المقطع ثم أجب عن أسئلة النشاط التالي' : 'e.g. Watch carefully before answering'}
                maxLength={320}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] text-sm text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#C6A253]"
              />
            </div>
          </div>

          {/* Display Size & Placement */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                {isRtl ? 'مقاس إطار العرض' : 'Display Aspect Ratio'}
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'auto', label: isRtl ? 'تلقائي' : 'Auto' },
                  { id: '16:9', label: isRtl ? 'فيديو 16:9' : '16:9 Video' },
                  { id: 'tall', label: isRtl ? 'نشاط واسع' : 'Tall Activity' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAspectChoice(opt.id as 'auto' | '16:9' | 'tall')}
                    className={`px-2.5 py-2 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                      aspectChoice === opt.id
                        ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                        : 'bg-[#F7F9FC] dark:bg-[#0B1220] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                {isRtl ? 'موضع العرض داخل الدرس' : 'Lesson Placement'}
              </label>
              <div className={`grid gap-1.5 ${stages.length > 0 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <button
                  type="button"
                  onClick={() => setPlacement('dedicated')}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                    placement === 'dedicated'
                      ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                      : 'bg-[#F7F9FC] dark:bg-[#0B1220] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {isRtl ? 'قسم الروابط' : 'Embeds Tab'}
                </button>
                <button
                  type="button"
                  onClick={() => setPlacement('opening')}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                    placement === 'opening'
                      ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                      : 'bg-[#F7F9FC] dark:bg-[#0B1220] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {isRtl ? 'الافتتاحية' : 'Opening'}
                </button>
                {stages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setPlacement('stage');
                      if (!targetStageId && stages[0]) {
                        setTargetStageId(stages[0].id);
                      }
                    }}
                    className={`px-2.5 py-2 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                      placement === 'stage'
                        ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                        : 'bg-[#F7F9FC] dark:bg-[#0B1220] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {isRtl ? 'داخل مرحلة' : 'Inside Stage'}
                  </button>
                )}
              </div>

              {placement === 'stage' && stages.length > 0 && (
                <div className="mt-2">
                  <select
                    value={targetStageId}
                    onChange={(e) => setTargetStageId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B1220] text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#C6A253]"
                  >
                    {stages.map((st) => (
                      <option key={st.id} value={st.id}>
                        {isRtl ? `المرحلة ${st.index + 1}: ${st.title}` : `Stage ${st.index + 1}: ${st.title}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            {resources.length > 0 && (
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
            )}
            <button
              type="submit"
              disabled={isResolving || !rawUrl.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] text-xs font-bold hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
            >
              {isResolving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>
                {isResolving
                  ? isRtl
                    ? 'جارٍ تجهيز الرابط التفاعلي...'
                    : 'Preparing interactive embed...'
                  : isRtl
                  ? 'تضمين وعرض داخل الدرس'
                  : 'Embed in Lesson'}
              </span>
            </button>
          </div>
        </form>
      )}

      {noticeMsg && !compactMode && (
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-3">
          <span>{noticeMsg}</span>
          <button
            type="button"
            onClick={() => setNoticeMsg('')}
            className="p-1 rounded hover:bg-amber-100 dark:hover:bg-amber-900/50"
            aria-label="Close"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Empty State */}
      {resources.length === 0 && !compactMode && !showForm && (
        <div className="bg-white dark:bg-[#101829] border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-10 text-center space-y-3">
          <Link2 className="w-8 h-8 text-[#C6A253] mx-auto" />
          <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
            {isRtl ? 'لا توجد روابط تفاعلية مضمّنة في هذا الدرس بعد' : 'No interactive links embedded yet'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {isRtl
              ? 'أضف رابط فيديو من YouTube أو لعبة تعليمية من Wordwall أو محاكاة تفاعلية لتُعرض مباشرة داخل الحصة دون مغادرة المنصة.'
              : 'Add a YouTube video, Wordwall game, or interactive simulation to render natively inside the lesson.'}
          </p>
          {canEdit && onChangeResources && (
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] text-xs font-bold whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{isRtl ? 'إضافة أول رابط تفاعلي' : 'Add First Interactive Link'}</span>
            </button>
          )}
        </div>
      )}

      {/* Embedded Resource Players */}
      {resources.length > 0 && (
        <div className="space-y-6">
          {resources.map((item, idx) => {
            const meta = EMBED_PROVIDER_META[item.provider] || EMBED_PROVIDER_META.custom;
            const isSafe = isSafeHttpsEmbedUrl(item.embedUrl);
            const isExpanded = Boolean(expandedIds[item.id]);
            const reloadKey = reloadCounters[item.id] || 0;
            const frameInstanceKey = `${item.id}_${reloadKey}`;
            const isLoaded = Boolean(loadedFrames[frameInstanceKey]);
            const isVideoRatio = item.aspectRatio === '16:9';
            const stageTitle = item.placement === 'stage' ? getStageLabel(item.targetStageId) : '';

            return (
              <article
                key={item.id}
                className="bg-white dark:bg-[#101829] border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden"
              >
                {/* Card Header */}
                <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-[#162035] flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                      <span
                        className="inline-flex items-center gap-1.5"
                        style={{ color: meta.accentColor }}
                      >
                        {renderProviderIcon(item.provider)}
                        <span>{isRtl ? meta.labelAr : meta.labelEn}</span>
                      </span>
                      {item.placement === 'opening' && !compactMode && (
                        <span className="text-[11px] font-semibold text-[#A58032] dark:text-[#D8BA75]">
                          · {isRtl ? 'معروض أيضًا في الافتتاحية' : 'Also on Opening Screen'}
                        </span>
                      )}
                      {item.placement === 'stage' && stageTitle && !compactMode && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A58032] dark:text-[#D8BA75]">
                          <span>·</span>
                          <Layers className="w-3 h-3" />
                          <span>
                            {isRtl ? `مضمّن في: ${stageTitle}` : `Placed in: ${stageTitle}`}
                          </span>
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm sm:text-base font-extrabold text-[#0B1F3A] dark:text-slate-100 mt-0.5 truncate">
                      {item.title}
                    </h4>
                    {item.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                        {item.description}
                      </p>
                    )}
                  </div>

                  {/* Inline Controls */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {canEdit && onChangeResources && !compactMode && stages.length > 0 && (
                      <select
                        aria-label={isRtl ? 'موضع العرض' : 'Placement'}
                        value={
                          item.placement === 'stage' && item.targetStageId
                            ? `stage:${item.targetStageId}`
                            : item.placement === 'opening'
                            ? 'opening'
                            : 'dedicated'
                        }
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val.startsWith('stage:')) {
                            handleChangePlacement(item.id, 'stage', val.slice('stage:'.length));
                          } else if (val === 'opening') {
                            handleChangePlacement(item.id, 'opening');
                          } else {
                            handleChangePlacement(item.id, 'dedicated');
                          }
                        }}
                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-[#0B1220] text-[11px] font-semibold text-slate-700 dark:text-slate-200 max-w-[170px]"
                      >
                        <option value="dedicated">{isRtl ? 'قسم الروابط التفاعلية' : 'Embeds Screen'}</option>
                        <option value="opening">{isRtl ? 'الافتتاحية + الروابط' : 'Opening + Embeds'}</option>
                        {stages.map((st) => (
                          <option key={st.id} value={`stage:${st.id}`}>
                            {isRtl ? `مرحلة ${st.index + 1}: ${st.title}` : `Stage ${st.index + 1}: ${st.title}`}
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      onClick={() => handleReloadFrame(item.id)}
                      title={isRtl ? 'إعادة تحميل النشاط' : 'Reload activity'}
                      aria-label={isRtl ? 'إعادة تحميل النشاط' : 'Reload activity'}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-[#0B1220] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#C6A253] transition-colors whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{isRtl ? 'تحديث' : 'Reload'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleExpand(item.id)}
                      title={isExpanded ? (isRtl ? 'الحجم العادي' : 'Normal size') : isRtl ? 'توسيع العرض' : 'Expand view'}
                      aria-label={isExpanded ? (isRtl ? 'الحجم العادي' : 'Normal size') : isRtl ? 'توسيع العرض' : 'Expand view'}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-[#0B1220] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#C6A253] transition-colors whitespace-nowrap"
                    >
                      {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                      <span className="hidden sm:inline">
                        {isExpanded ? (isRtl ? 'تصغير' : 'Compact') : isRtl ? 'توسيع' : 'Expand'}
                      </span>
                    </button>

                    {canEdit && onChangeResources && !compactMode && (
                      <>
                        {resources.length > 1 && (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMove(idx, -1)}
                              aria-label={isRtl ? 'تحريك لأعلى' : 'Move up'}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-[#0B1220] text-slate-600 dark:text-slate-300 hover:border-[#C6A253] disabled:opacity-40"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === resources.length - 1}
                              onClick={() => handleMove(idx, 1)}
                              aria-label={isRtl ? 'تحريك لأسفل' : 'Move down'}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-[#0B1220] text-slate-600 dark:text-slate-300 hover:border-[#C6A253] disabled:opacity-40"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemove(item.id)}
                          title={isRtl ? 'حذف الرابط المضمّن' : 'Remove embedded link'}
                          aria-label={isRtl ? 'حذف الرابط المضمّن' : 'Remove embedded link'}
                          className="p-1.5 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-[#0B1220] text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Inline Sandboxed Iframe Viewport */}
                <div className="relative bg-slate-950/5 dark:bg-black/40 w-full">
                  {isSafe ? (
                    <div
                      className={
                        isExpanded
                          ? 'w-full h-[740px]'
                          : isVideoRatio
                          ? 'w-full aspect-video max-h-[620px]'
                          : 'w-full h-[520px] sm:h-[580px]'
                      }
                    >
                      {!isLoaded && (
                        <div className="absolute inset-0 flex items-center justify-center bg-[#F7F9FC]/90 dark:bg-[#0B1220]/90 pointer-events-none z-10">
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                            <Loader2 className="w-4 h-4 animate-spin text-[#C6A253]" />
                            <span>
                              {isRtl ? 'جارٍ تحميل المحتوى التفاعلي...' : 'Loading interactive content...'}
                            </span>
                          </div>
                        </div>
                      )}
                      <iframe
                        key={frameInstanceKey}
                        src={item.embedUrl}
                        title={item.title}
                        loading="lazy"
                        onLoad={() => setLoadedFrames((prev) => ({ ...prev, [frameInstanceKey]: true }))}
                        referrerPolicy="strict-origin-when-cross-origin"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                        allowFullScreen
                        sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
                        className="w-full h-full border-0 bg-white"
                      />
                    </div>
                  ) : (
                    <div className="p-8 text-center text-xs text-red-700 dark:text-red-400">
                      {isRtl
                        ? 'تم حجب هذا الرابط لأنه لا يستوفي معايير الاتصال الآمن (HTTPS).'
                        : 'This link was blocked because it does not meet secure HTTPS requirements.'}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
