import React, { useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  Check,
  Copy,
  Loader2,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatReferenceForInsertion,
  ISLAMIC_REFERENCE_TOPICS,
  ISLAMIC_REFERENCES_LIBRARY,
  IslamicReferenceItem,
  IslamicReferenceTopic,
  IslamicReferenceType,
} from '../data/islamicReferencesLibrary';
import { auth } from '../services/firebase';
import {
  deleteCustomReference,
  loadTeacherReferenceData,
  saveCustomReference,
  toggleFavoriteReference,
} from '../services/referenceService';

interface IslamicReferenceDrawerProps {
  open: boolean;
  isRtl: boolean;
  targetLabel?: string;
  onClose: () => void;
  onInsert: (formattedText: string, item: IslamicReferenceItem) => void;
}

type DrawerScopeFilter = 'all' | 'favorites' | 'personal';

export const IslamicReferenceDrawer: React.FC<IslamicReferenceDrawerProps> = ({
  open,
  isRtl,
  targetLabel,
  onClose,
  onInsert,
}) => {
  const [query, setQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<DrawerScopeFilter>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | IslamicReferenceType>('all');
  const [topicFilter, setTopicFilter] = useState<'all' | IslamicReferenceTopic>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [insertedId, setInsertedId] = useState<string | null>(null);

  // Teacher personal references & favorites state
  const [customRefs, setCustomRefs] = useState<IslamicReferenceItem[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [loadingPersonal, setLoadingPersonal] = useState(false);

  // Add personal citation inline form
  const [showAddForm, setShowAddForm] = useState(false);
  const [savingCustom, setSavingCustom] = useState(false);
  const [formError, setFormError] = useState('');
  const [newType, setNewType] = useState<IslamicReferenceType>('hadith');
  const [newTopic, setNewTopic] = useState<IslamicReferenceTopic>('ethics');
  const [newTitle, setNewTitle] = useState('');
  const [newAttribution, setNewAttribution] = useState('');
  const [newText, setNewText] = useState('');
  const [newSource, setNewSource] = useState('');
  const [newTags, setNewTags] = useState('');

  const currentUid = auth.currentUser?.uid || null;

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingPersonal(true);
    loadTeacherReferenceData(currentUid)
      .then((bundle) => {
        if (!active) return;
        setCustomRefs(bundle.customReferences);
        setFavoriteIds(bundle.favoriteIds);
      })
      .finally(() => {
        if (active) setLoadingPersonal(false);
      });
    return () => {
      active = false;
    };
  }, [open, currentUid]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const combinedLibrary = useMemo(
    () => [...customRefs, ...ISLAMIC_REFERENCES_LIBRARY],
    [customRefs]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = combinedLibrary.filter((item) => {
      if (scopeFilter === 'favorites' && !favoriteSet.has(item.id)) return false;
      if (scopeFilter === 'personal' && !item.isCustom) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (topicFilter !== 'all' && item.topic !== topicFilter) return false;
      if (!q) return true;
      const haystack = [
        item.titleAr,
        item.titleEn,
        item.text,
        item.source,
        item.attribution || '',
        ...item.tags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    // Sort favorites gently to the top when viewing "All"
    if (scopeFilter === 'all') {
      return [...list].sort((a, b) => {
        const aFav = favoriteSet.has(a.id) ? 1 : 0;
        const bFav = favoriteSet.has(b.id) ? 1 : 0;
        return bFav - aFav;
      });
    }
    return list;
  }, [combinedLibrary, scopeFilter, favoriteSet, query, typeFilter, topicFilter]);

  if (!open) return null;

  const handleToggleFavorite = async (item: IslamicReferenceItem) => {
    const nextFav = !favoriteSet.has(item.id);
    // Optimistic UI update
    setFavoriteIds((prev) =>
      nextFav ? Array.from(new Set([...prev, item.id])) : prev.filter((id) => id !== item.id)
    );
    try {
      await toggleFavoriteReference(currentUid, item.id, nextFav);
    } catch {
      // Revert on failure
      setFavoriteIds((prev) =>
        nextFav ? prev.filter((id) => id !== item.id) : Array.from(new Set([...prev, item.id]))
      );
    }
  };

  const handleSaveCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!newTitle.trim() || !newText.trim() || !newSource.trim()) {
      setFormError(
        isRtl
          ? 'يرجى إدخال عنوان النص، النص الشرعي أو القول، والمصدر الموثّق.'
          : 'Please enter title, reference text, and source.'
      );
      return;
    }

    setSavingCustom(true);
    try {
      const created = await saveCustomReference(currentUid, {
        type: newType,
        topic: newTopic,
        titleAr: newTitle.trim(),
        titleEn: newTitle.trim(),
        attribution: newAttribution.trim() || undefined,
        text: newText.trim(),
        source: newSource.trim(),
        tags: newTags
          .split(/[،,]/)
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setCustomRefs((prev) => [created, ...prev]);
      // Automatically star newly created personal citations for quick access
      setFavoriteIds((prev) => Array.from(new Set([created.id, ...prev])));
      void toggleFavoriteReference(currentUid, created.id, true).catch(() => {});

      setNewTitle('');
      setNewAttribution('');
      setNewText('');
      setNewSource('');
      setNewTags('');
      setShowAddForm(false);
      setScopeFilter('personal');
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر حفظ النص الشخصي؛ يرجى إعادة المحاولة.'
          : 'Failed to save custom reference.'
      );
    } finally {
      setSavingCustom(false);
    }
  };

  const handleDeleteCustom = async (item: IslamicReferenceItem) => {
    setCustomRefs((prev) => prev.filter((r) => r.id !== item.id));
    setFavoriteIds((prev) => prev.filter((id) => id !== item.id));
    try {
      await deleteCustomReference(currentUid, item.id);
      void toggleFavoriteReference(currentUid, item.id, false).catch(() => {});
    } catch {
      // Reload clean state if delete failed
      const bundle = await loadTeacherReferenceData(currentUid);
      setCustomRefs(bundle.customReferences);
      setFavoriteIds(bundle.favoriteIds);
    }
  };

  const handleCopy = async (item: IslamicReferenceItem) => {
    try {
      await navigator.clipboard.writeText(formatReferenceForInsertion(item));
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1600);
    } catch {
      // Ignore clipboard restriction
    }
  };

  const handleInsert = (item: IslamicReferenceItem) => {
    onInsert(formatReferenceForInsertion(item), item);
    setInsertedId(item.id);
    setTimeout(() => setInsertedId((prev) => (prev === item.id ? null : prev)), 1600);
  };

  const getTypeBadgeLabel = (type: IslamicReferenceType) => {
    if (type === 'quran') return isRtl ? 'آية كريمة' : 'Quran';
    if (type === 'scholar') return isRtl ? 'قول عالم' : 'Scholar';
    return isRtl ? 'حديث شريف' : 'Hadith';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0B1F3A]/45 backdrop-blur-[1px] no-print"
      onClick={onClose}
    >
      <aside
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-white dark:bg-slate-900 h-full shadow-2xl border-s border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="bg-[#0B1F3A] text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-white/10 border border-[#C6A253]/50 flex items-center justify-center shrink-0">
              <BookMarked className="w-4 h-4 text-[#D8BA75]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold">
                {isRtl ? 'مكتبة النصوص الشرعية والمفضّلة الشخصية' : 'Islamic References & Personal Library'}
              </h2>
              <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                {targetLabel
                  ? isRtl
                    ? `الإدراج في: ${targetLabel}`
                    : `Inserting into: ${targetLabel}`
                  : isRtl
                  ? 'آيات قرآنية وأحاديث موثّقة ونصوصك الخاصة المحفوظة'
                  : 'Quranic verses, Hadiths, scholarly quotes & favorites'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
            aria-label={isRtl ? 'إغلاق المكتبة' : 'Close library'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search, Scope Tabs & Add Personal Citation CTA */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 space-y-3 shrink-0">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={isRtl ? 'ابحث بسورة، موضوع، كلمة أو عالم...' : 'Search surah, topic, scholar...'}
                className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddForm((prev) => !prev);
                setFormError('');
              }}
              className={`inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap ${
                showAddForm
                  ? 'bg-slate-200 dark:bg-slate-700 text-[#0B1F3A] dark:text-slate-100'
                  : 'bg-[#C6A253] text-[#0B1F3A] dark:text-slate-100 hover:bg-[#D8BA75]'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isRtl ? 'نص شخصي' : 'Add Quote'}</span>
            </button>
          </div>

          {/* Scope Tabs: All / Favorites / Personal */}
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'all', label: isRtl ? 'الكل' : 'All', count: combinedLibrary.length },
                { id: 'favorites', label: isRtl ? 'المفضّلة ★' : 'Favorites ★', count: favoriteIds.length },
                { id: 'personal', label: isRtl ? 'نصوصي الخاصة' : 'My Quotes', count: customRefs.length },
              ] as { id: DrawerScopeFilter; label: string; count: number }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScopeFilter(tab.id)}
                className={`py-1.5 px-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                  scopeFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                {tab.label} <span className="font-mono-num opacity-70">({tab.count})</span>
              </button>
            ))}
          </div>

          {/* Type + Topic Row */}
          <div className="grid grid-cols-2 gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | IslamicReferenceType)}
              aria-label={isRtl ? 'تصفية حسب نوع النص' : 'Filter by reference type'}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
            >
              <option value="all">{isRtl ? 'كل الأنواع' : 'All Types'}</option>
              <option value="quran">{isRtl ? 'القرآن الكريم' : 'Quranic Verses'}</option>
              <option value="hadith">{isRtl ? 'الأحاديث الشريفة' : 'Hadith'}</option>
              <option value="scholar">{isRtl ? 'أقوال العلماء' : 'Scholarly Quotes'}</option>
            </select>

            <select
              value={topicFilter}
              onChange={(e) => setTopicFilter(e.target.value as 'all' | IslamicReferenceTopic)}
              aria-label={isRtl ? 'تصفية حسب الموضوع' : 'Filter by topic'}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
            >
              {ISLAMIC_REFERENCE_TOPICS.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {isRtl ? topic.labelAr : topic.labelEn}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Inline Add Personal Reference Form */}
        {showAddForm && (
          <form
            onSubmit={(e) => void handleSaveCustom(e)}
            className="p-4 bg-[#FFFDF8] border-b border-[#C6A253]/50 space-y-2.5 shrink-0"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'إضافة نص شرعي أو قول عالم إلى مكتبتك الخاصة' : 'Add Personal Reference to Your Library'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white"
                aria-label="Cancel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {formError && (
              <p className="text-[11px] font-bold text-red-700 dark:text-rose-300 bg-red-50 dark:bg-rose-950/35 border border-red-200 dark:border-rose-800/70 rounded-md px-2.5 py-1.5">
                {formError}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as IslamicReferenceType)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
              >
                <option value="quran">{isRtl ? 'آية قرآنية' : 'Quranic Verse'}</option>
                <option value="hadith">{isRtl ? 'حديث شريف' : 'Hadith'}</option>
                <option value="scholar">{isRtl ? 'قول عالم / علّامة' : 'Scholarly Saying'}</option>
              </select>
              <select
                value={newTopic}
                onChange={(e) => setNewTopic(e.target.value as IslamicReferenceTopic)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
              >
                {ISLAMIC_REFERENCE_TOPICS.filter((t) => t.id !== 'all').map((t) => (
                  <option key={t.id} value={t.id}>
                    {isRtl ? t.labelAr : t.labelEn}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={isRtl ? 'عنوان مختصر للنص (مثلاً: فضل طلب العلم)' : 'Short title (e.g., Virtue of Knowledge)'}
              maxLength={160}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:border-[#0B1F3A]"
            />

            {newType !== 'quran' && (
              <input
                type="text"
                value={newAttribution}
                onChange={(e) => setNewAttribution(e.target.value)}
                placeholder={
                  newType === 'scholar'
                    ? isRtl
                      ? 'القائل (مثلاً: قال العلامة الطباطبائي قدّس سرّه:)'
                      : 'Scholar attribution (optional)'
                    : isRtl
                    ? 'القائل (مثلاً: قال الإمام علي عليه السلام:)'
                    : 'Narrator / Imam attribution (optional)'
                }
                maxLength={160}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:border-[#0B1F3A]"
              />
            )}

            <textarea
              rows={3}
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder={isRtl ? 'أدخل الآية أو الحديث أو القول كاملاً بالتشكيل...' : 'Enter the full text or citation...'}
              maxLength={1500}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs leading-relaxed focus:outline-none focus:border-[#0B1F3A]"
            />

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={newSource}
                onChange={(e) => setNewSource(e.target.value)}
                placeholder={isRtl ? 'المصدر (مثلاً: ميزان الحكمة، ج ٣)' : 'Source (e.g., Surah / Book)'}
                maxLength={200}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:border-[#0B1F3A]"
              />
              <input
                type="text"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder={isRtl ? 'وسوم اختيارية (مفصولة بفاصلة)' : 'Optional tags (comma separated)'}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={savingCustom}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] disabled:opacity-60"
              >
                {savingCustom ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D8BA75]" />
                ) : (
                  <Check className="w-3.5 h-3.5 text-[#D8BA75]" />
                )}
                <span>{isRtl ? 'حفظ في حسابي' : 'Save to Account'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Results List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {loadingPersonal && customRefs.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#A58032]" />
              <span>{isRtl ? 'جارٍ تحميل مفضّلتك ونصوصك الخاصة...' : 'Loading your personal library...'}</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2.5">
              <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                {scopeFilter === 'favorites'
                  ? isRtl
                    ? 'لم تُضف أي نصوص إلى المفضّلة بعد'
                    : 'No favorite references yet'
                  : scopeFilter === 'personal'
                  ? isRtl
                    ? 'لم تضف أي نصوص شخصية بعد'
                    : 'No personal references added yet'
                  : isRtl
                  ? 'لا توجد نصوص مطابقة لبحثك'
                  : 'No matching references found'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {scopeFilter === 'favorites'
                  ? isRtl
                    ? 'انقر على رمز النجمة ★ بجانب أي آية أو حديث لحفظه في مفضلتك.'
                    : 'Click the star icon on any verse or Hadith to bookmark it.'
                  : scopeFilter === 'personal'
                  ? isRtl
                    ? 'اضغط على «+ نص شخصي» لإضافة آية أو حديث أو قول عالم وحفظه في حسابك.'
                    : 'Click "+ Add Quote" to save your own verses, Hadiths, or scholarly sayings.'
                  : isRtl
                  ? 'جرّب كلمة مفتاحية أخرى أو اختر «الكل» في التصفية.'
                  : 'Try another keyword or clear filters.'}
              </p>
              {scopeFilter === 'personal' && (
                <button
                  type="button"
                  onClick={() => setShowAddForm(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5 text-[#D8BA75]" />
                  <span>{isRtl ? 'إضافة أول نص شخصي' : 'Add First Personal Quote'}</span>
                </button>
              )}
            </div>
          ) : (
            filtered.map((item) => {
              const isQuran = item.type === 'quran';
              const isScholar = item.type === 'scholar';
              const isFav = favoriteSet.has(item.id);
              return (
                <article
                  key={item.id}
                  className={`rounded-xl border p-4 space-y-2.5 transition-colors ${
                    isQuran
                      ? 'bg-[#FFFDF8] border-[#C6A253]/50'
                      : isScholar
                      ? 'bg-[#F7F9FC] dark:bg-slate-950 border-[#0B1F3A]/20'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-[#0B1F3A]/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                        {isRtl ? item.titleAr : item.titleEn}
                      </span>
                      {item.isCustom && (
                        <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-200">
                          · {isRtl ? 'شخصي' : 'Personal'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                          isQuran
                            ? 'bg-[#F8F3E6] dark:bg-amber-950/30 text-[#8C6820] border-[#E0C88B]'
                            : isScholar
                            ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 border-[#C6A253]/60'
                            : 'bg-slate-100 dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {getTypeBadgeLabel(item.type)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleToggleFavorite(item)}
                        aria-label={isFav ? (isRtl ? 'إزالة من المفضلة' : 'Remove favorite') : isRtl ? 'إضافة إلى المفضلة' : 'Add to favorites'}
                        title={isFav ? (isRtl ? 'إزالة من المفضلة' : 'Remove favorite') : isRtl ? 'حفظ في المفضلة' : 'Bookmark favorite'}
                        className={`p-1 rounded-md transition-colors ${
                          isFav
                            ? 'text-[#C6A253] hover:bg-[#F8F3E6] dark:hover:bg-amber-950/40'
                            : 'text-slate-300 hover:text-[#C6A253] hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        <Star className={`w-4 h-4 ${isFav ? 'fill-[#C6A253]' : ''}`} />
                      </button>
                      {item.isCustom && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteCustom(item)}
                          aria-label={isRtl ? 'حذف النص الشخصي' : 'Delete personal quote'}
                          title={isRtl ? 'حذف النص الشخصي' : 'Delete personal quote'}
                          className="p-1 rounded-md text-slate-300 hover:text-red-600 hover:bg-red-50 dark:hover:bg-rose-950/50 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {item.attribution && (
                    <p className="text-[11px] font-bold text-[#A58032]">{item.attribution}</p>
                  )}

                  <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 leading-loose">{item.text}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">{item.source}</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopy(item)}
                        className="flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                        )}
                        <span>{copiedId === item.id ? (isRtl ? 'نُسخ' : 'Copied') : isRtl ? 'نسخ' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInsert(item)}
                        className="flex items-center gap-1 px-3 py-1 rounded-md bg-[#0B1F3A] text-white text-[11px] font-bold hover:bg-[#132C4E]"
                      >
                        {insertedId === item.id ? (
                          <Check className="w-3 h-3 text-[#D8BA75]" />
                        ) : (
                          <Plus className="w-3 h-3 text-[#D8BA75]" />
                        )}
                        <span>
                          {insertedId === item.id
                            ? isRtl
                              ? 'تم الإدراج'
                              : 'Inserted'
                            : isRtl
                            ? 'إدراج مباشر'
                            : 'Insert'}
                        </span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
