import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Cpu,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import type { AppLanguage } from '../types/lesson';
import { AI_USAGE_UPDATED_EVENT } from '../services/aiUsageService';
import {
  AI_AGENT_PREFERENCE_EVENT,
  getPreferredAiAgent,
  setPreferredAiAgent,
  type PreferredAiAgentId,
  type ServerAiAgentOption,
  type ServerAiPlatformSnapshot,
} from '../services/apiClient';

interface AiPlatformIndicatorProps {
  lang: AppLanguage;
  variant?: 'header' | 'sidebar' | 'banner';
  onBeforeOpen?: () => void;
}

interface HealthPlatformPayload {
  ok?: boolean;
  checkedAt?: string;
  aiPlatform?: ServerAiPlatformSnapshot;
  services?: {
    ai?: {
      status?: 'online' | 'offline';
      configured?: boolean;
      latencyMs?: number | null;
    };
  };
}

function getPlatformAccent(
  providerId: ServerAiPlatformSnapshot['activeProviderId'] | 'auto' | 'loading'
) {
  switch (providerId) {
    case 'gemini':
      return {
        iconClass: 'text-blue-600 dark:text-blue-400',
        textClass: 'text-[#0B1F3A] dark:text-slate-100',
        borderClass: 'border-blue-200/80 dark:border-blue-800/70 bg-blue-50/60 dark:bg-blue-950/30',
        badgeTextClass: 'text-blue-700 dark:text-blue-300',
      };
    case 'groq':
      return {
        iconClass: 'text-orange-600 dark:text-orange-400',
        textClass: 'text-orange-900 dark:text-orange-200',
        borderClass: 'border-orange-200 dark:border-orange-800/70 bg-orange-50/70 dark:bg-orange-950/30',
        badgeTextClass: 'text-orange-700 dark:text-orange-300',
      };
    case 'nvidia':
      return {
        iconClass: 'text-lime-700 dark:text-lime-400',
        textClass: 'text-lime-950 dark:text-lime-200',
        borderClass: 'border-lime-300 dark:border-lime-800/70 bg-lime-50/70 dark:bg-lime-950/30',
        badgeTextClass: 'text-lime-800 dark:text-lime-300',
      };
    case 'cohere':
      return {
        iconClass: 'text-teal-700 dark:text-teal-400',
        textClass: 'text-teal-950 dark:text-teal-200',
        borderClass: 'border-teal-300 dark:border-teal-800/70 bg-teal-50/70 dark:bg-teal-950/30',
        badgeTextClass: 'text-teal-800 dark:text-teal-300',
      };
    case 'mistral':
      return {
        iconClass: 'text-amber-600 dark:text-amber-400',
        textClass: 'text-amber-900 dark:text-amber-200',
        borderClass: 'border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30',
        badgeTextClass: 'text-amber-700 dark:text-amber-300',
      };
    case 'openrouter':
      return {
        iconClass: 'text-violet-600 dark:text-violet-400',
        textClass: 'text-violet-900 dark:text-violet-200',
        borderClass: 'border-violet-200 dark:border-violet-800/70 bg-violet-50/70 dark:bg-violet-950/30',
        badgeTextClass: 'text-violet-700 dark:text-violet-300',
      };
    case 'openai':
      return {
        iconClass: 'text-emerald-600 dark:text-emerald-400',
        textClass: 'text-emerald-900 dark:text-emerald-200',
        borderClass: 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30',
        badgeTextClass: 'text-emerald-700 dark:text-emerald-300',
      };
    case 'none':
      return {
        iconClass: 'text-red-600 dark:text-red-400',
        textClass: 'text-red-800 dark:text-red-300',
        borderClass: 'border-red-200 dark:border-red-800/70 bg-red-50/70 dark:bg-red-950/30',
        badgeTextClass: 'text-red-700 dark:text-red-400',
      };
    default:
      return {
        iconClass: 'text-slate-500 dark:text-slate-400',
        textClass: 'text-slate-600 dark:text-slate-300',
        borderClass: 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80',
        badgeTextClass: 'text-slate-600 dark:text-slate-300',
      };
  }
}

function formatClock(iso: string | undefined, lang: AppLanguage): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(lang === 'ar' ? 'ar-SA' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildFallbackAgents(platform: ServerAiPlatformSnapshot | null): ServerAiAgentOption[] {
  const providers = platform?.providers || [];
  const isProvConfigured = (
    id: 'gemini' | 'groq' | 'nvidia' | 'cohere' | 'mistral' | 'openrouter' | 'openai'
  ) => Boolean(providers.find((p) => p.id === id)?.configured);
  const isProvCooldown = (
    id: 'gemini' | 'groq' | 'nvidia' | 'cohere' | 'mistral' | 'openrouter' | 'openai'
  ) => Boolean(providers.find((p) => p.id === id)?.inCooldown);
  const anyConfigured = (platform?.configuredCount ?? 0) > 0 || isProvConfigured('gemini');

  return [
    {
      id: 'auto',
      providerId: 'auto',
      shortName: 'تلقائي ذكي',
      labelAr: 'الوكيل التلقائي الذكي (موصى به)',
      labelEn: 'Smart Auto Agent (Recommended)',
      descriptionAr: 'يختار أفضل منصة متاحة تلقائيًا مع تبديل فوري عند الضغط',
      descriptionEn: 'Automatically picks the best available platform with instant failover',
      modelHint: 'Auto Routing',
      available: anyConfigured,
      inCooldown: false,
    },
    {
      id: 'gemini',
      providerId: 'gemini',
      shortName: 'Google Gemini',
      labelAr: 'Google Gemini · متكامل ودقيق',
      labelEn: 'Google Gemini · Balanced & Accurate',
      descriptionAr: 'الأفضل لتحليل ملفات PDF والصور وبناء الخطط والعروض',
      descriptionEn: 'Best for PDF/image analysis, lesson plans, and presentations',
      modelHint: 'gemini-4-hydrogen',
      available: isProvConfigured('gemini'),
      inCooldown: isProvCooldown('gemini'),
    },
    {
      id: 'gemini_lite',
      providerId: 'gemini',
      shortName: 'Gemini Lite',
      labelAr: 'Google Gemini Lite · سريع وخفيف',
      labelEn: 'Google Gemini Lite · Ultra Fast',
      descriptionAr: 'استجابة أسرع للتحضير السريع وتوليد الأسئلة والمسابقات',
      descriptionEn: 'Lowest latency for rapid prep, quizzes, and quick edits',
      modelHint: 'gemini-3.5-flash-lite',
      available: isProvConfigured('gemini'),
      inCooldown: isProvCooldown('gemini'),
    },
    {
      id: 'groq',
      providerId: 'groq',
      shortName: 'Groq',
      labelAr: 'Groq · بديل فائق السرعة',
      labelEn: 'Groq · High-Speed Backup',
      descriptionAr: 'توليد نصي فائق السرعة عبر نماذج Groq المتاحة',
      descriptionEn: 'Ultra-fast text generation via active Groq models',
      modelHint: 'openai/gpt-oss-120b',
      available: isProvConfigured('groq'),
      inCooldown: isProvCooldown('groq'),
    },
    {
      id: 'nvidia',
      providerId: 'nvidia',
      shortName: 'NVIDIA NIM',
      labelAr: 'NVIDIA NIM · مجاني بدون بطاقة',
      labelEn: 'NVIDIA NIM · Free No-Card',
      descriptionAr: 'نماذج قوية ومجانية بدون بطاقة بنكية (Llama 3.3 70B و Qwen)',
      descriptionEn: 'Free no-credit-card open models (Llama 3.3 70B & Qwen)',
      modelHint: 'meta/llama-3.3-70b-instruct',
      available: isProvConfigured('nvidia'),
      inCooldown: isProvCooldown('nvidia'),
    },
    {
      id: 'cohere',
      providerId: 'cohere',
      shortName: 'Cohere',
      labelAr: 'Cohere · مجاني وعربي متقن',
      labelEn: 'Cohere · Free Trial · Strong Arabic',
      descriptionAr: 'مفتاح تجريبي مجاني بدون بطاقة بنكية مع إتقان عالٍ للغة العربية',
      descriptionEn: 'Free no-card trial key with strong Arabic educational writing',
      modelHint: 'command-a-03-2025',
      available: isProvConfigured('cohere'),
      inCooldown: isProvCooldown('cohere'),
    },
    {
      id: 'mistral',
      providerId: 'mistral',
      shortName: 'Mistral AI',
      labelAr: 'Mistral AI · بديل عربي قوي',
      labelEn: 'Mistral AI · Strong Multilingual',
      descriptionAr: 'توليد تعليمي مجاني متقن للغة العربية والإنجليزية والفرنسية',
      descriptionEn: 'Free multilingual generation strong in Arabic, English, and French',
      modelHint: 'mistral-small-latest',
      available: isProvConfigured('mistral'),
      inCooldown: isProvCooldown('mistral'),
    },
    {
      id: 'openrouter',
      providerId: 'openrouter',
      shortName: 'OpenRouter',
      labelAr: 'OpenRouter · نماذج متعددة',
      labelEn: 'OpenRouter · Multi-Model',
      descriptionAr: 'توجيه تلقائي عبر النماذج المجانية المتاحة',
      descriptionEn: 'Automatic routing across available free models',
      modelHint: 'openrouter/free',
      available: isProvConfigured('openrouter'),
      inCooldown: isProvCooldown('openrouter'),
    },
    {
      id: 'openai',
      providerId: 'openai',
      shortName: 'OpenAI ChatGPT',
      labelAr: 'OpenAI ChatGPT',
      labelEn: 'OpenAI ChatGPT',
      descriptionAr: 'توليد تعليمي عبر GPT-4o mini',
      descriptionEn: 'Educational generation via GPT-4o mini',
      modelHint: 'gpt-4o-mini',
      available: isProvConfigured('openai'),
      inCooldown: isProvCooldown('openai'),
    },
  ];
}

/**
 * Live AI platform indicator & interactive AI agent switcher.
 * Renders via a viewport-clamped portal (and a full-width mobile bottom sheet on small screens)
 * so no part of the menu is ever clipped on phones or inside the sidebar drawer.
 */
export const AiPlatformIndicator: React.FC<AiPlatformIndicatorProps> = ({
  lang,
  variant = 'header',
  onBeforeOpen,
}) => {
  const isRtl = lang === 'ar';
  const [platform, setPlatform] = useState<ServerAiPlatformSnapshot | null>(null);
  const [aiOnline, setAiOnline] = useState<boolean>(true);
  const [checkedAtIso, setCheckedAtIso] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [open, setOpen] = useState<boolean>(false);
  const [selectedAgent, setSelectedAgent] = useState<PreferredAiAgentId>(() => getPreferredAiAgent());
  const [selectionNotice, setSelectionNotice] = useState<string>('');
  const [desktopCoords, setDesktopCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const fetchPlatformStatus = useCallback(async (force = false) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (mountedRef.current) {
        setAiOnline(false);
        setLoading(false);
        setRefreshing(false);
      }
      return;
    }

    if (force && mountedRef.current) {
      setRefreshing(true);
    }

    try {
      const res = await fetch(force ? '/api/health?force=1' : '/api/health', {
        method: 'GET',
        cache: 'no-store',
      });
      if (!res.ok) {
        if (mountedRef.current) setAiOnline(false);
        return;
      }
      const data = (await res.json()) as HealthPlatformPayload;
      if (!mountedRef.current) return;
      if (data.aiPlatform) {
        setPlatform(data.aiPlatform);
      }
      setAiOnline(data.services?.ai?.status !== 'offline');
      if (data.checkedAt) {
        setCheckedAtIso(data.checkedAt);
      }
    } catch {
      if (mountedRef.current) setAiOnline(false);
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void fetchPlatformStatus(false);

    const handleAiUsed = () => {
      void fetchPlatformStatus(false);
    };
    const handleOnline = () => {
      void fetchPlatformStatus(false);
    };
    const handleAgentChanged = () => {
      setSelectedAgent(getPreferredAiAgent());
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'smart_teacher_preferred_ai_agent_v1') {
        setSelectedAgent(getPreferredAiAgent());
      }
    };

    window.addEventListener(AI_USAGE_UPDATED_EVENT, handleAiUsed);
    window.addEventListener('online', handleOnline);
    window.addEventListener(AI_AGENT_PREFERENCE_EVENT, handleAgentChanged);
    window.addEventListener('storage', handleStorage);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchPlatformStatus(false);
      }
    }, 90_000);

    return () => {
      mountedRef.current = false;
      window.removeEventListener(AI_USAGE_UPDATED_EVENT, handleAiUsed);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener(AI_AGENT_PREFERENCE_EVENT, handleAgentChanged);
      window.removeEventListener('storage', handleStorage);
      window.clearInterval(interval);
      if (noticeTimerRef.current) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, [fetchPlatformStatus]);

  const computePanelLayout = useCallback(() => {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mobile = vw < 640 || variant === 'sidebar';
    setIsMobileViewport(mobile);

    if (mobile || !triggerRef.current) {
      setDesktopCoords(null);
      return;
    }

    const rect = triggerRef.current.getBoundingClientRect();
    const width = Math.min(380, vw - 24);
    const rawLeft = isRtl ? rect.left : rect.right - width;
    const clampedLeft = Math.max(12, Math.min(rawLeft, vw - width - 12));
    const top = Math.min(rect.bottom + 8, Math.max(12, vh - 220));
    const maxHeight = Math.max(260, vh - top - 16);

    setDesktopCoords({ top, left: clampedLeft, width, maxHeight });
  }, [isRtl, variant]);

  useLayoutEffect(() => {
    if (!open) return;
    computePanelLayout();
    const onResizeOrScroll = () => computePanelLayout();
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    return () => {
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
    };
  }, [open, computePanelLayout]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const agentOptions: ServerAiAgentOption[] =
    platform?.agents && platform.agents.length > 0
      ? platform.agents
      : buildFallbackAgents(platform);

  const chosenAgentObj =
    agentOptions.find((a) => a.id === selectedAgent && a.available) ||
    agentOptions.find((a) => a.id === 'auto') ||
    agentOptions[0];

  const effectiveAccentProvider: ServerAiPlatformSnapshot['activeProviderId'] | 'loading' =
    loading
      ? 'loading'
      : selectedAgent !== 'auto' && chosenAgentObj && chosenAgentObj.providerId !== 'auto'
      ? chosenAgentObj.providerId
      : platform?.activeProviderId || 'none';

  const accent = getPlatformAccent(effectiveAccentProvider);

  const shortDisplayName = loading
    ? isRtl
      ? 'جارٍ التحقق...'
      : 'Checking AI...'
    : !platform || platform.activeProviderId === 'none'
    ? isRtl
      ? 'الذكاء غير مهيأ'
      : 'AI Unconfigured'
    : selectedAgent !== 'auto' && chosenAgentObj
    ? chosenAgentObj.shortName
    : platform.activeProviderShortName;

  const activeModeLabel = !platform
    ? ''
    : platform.activeProviderId === 'none'
    ? isRtl
      ? 'لا يوجد مزوّد مفعّل حاليًا'
      : 'No provider configured'
    : selectedAgent !== 'auto' && chosenAgentObj
    ? isRtl
      ? `الوكيل المختار: ${chosenAgentObj.shortName}`
      : `Selected Agent: ${chosenAgentObj.shortName}`
    : platform.isFailoverActive
    ? isRtl
      ? 'تبديل تلقائي نشط (منصة بديلة)'
      : 'Auto-failover active (Backup platform)'
    : isRtl
    ? 'التوجيه التلقائي الذكي (المنصة الأساسية)'
    : 'Smart Auto Routing (Primary platform)';

  const handleSelectAgent = (agent: ServerAiAgentOption) => {
    if (!agent.available) return;
    setPreferredAiAgent(agent.id);
    setSelectedAgent(agent.id);
    setSelectionNotice(
      isRtl
        ? `تم تفعيل «${agent.shortName}» — سيُستخدم في عمليات الذكاء الاصطناعي القادمة.`
        : `"${agent.shortName}" activated — will be used for upcoming AI tasks.`
    );
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setSelectionNotice('');
    }, 3500);
  };

  const handleToggleOpen = () => {
    if (!open) {
      onBeforeOpen?.();
    }
    setOpen((prev) => !prev);
  };

  const panelBody = (
    <>
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/70 flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0 space-y-0.5">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {isRtl ? 'منصة ووكيل الذكاء الاصطناعي النشط' : 'Active AI Platform & Agent'}
          </p>
          <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-white truncate">
            {platform
              ? isRtl
                ? platform.activeProviderLabelAr
                : platform.activeProviderLabelEn
              : shortDisplayName}
          </p>
          <p className={`text-[11px] font-semibold ${accent.badgeTextClass} flex items-center gap-1.5 flex-wrap`}>
            <span>{activeModeLabel}</span>
            {!aiOnline && (
              <span className="text-red-600 dark:text-red-400">
                · {isRtl ? 'غير متصل بالإنترنت' : 'Offline'}
              </span>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label={isRtl ? 'إغلاق القائمة' : 'Close menu'}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto overscroll-contain">
        {/* Live Confirmation Notice */}
        {selectionNotice && (
          <div className="mx-3.5 mt-3 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-[11px] font-bold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{selectionNotice}</span>
          </div>
        )}

        {/* Last Actual Execution Info */}
        {platform?.lastExecution && (
          <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-500 dark:text-slate-400">
                {isRtl ? 'آخر عملية AI مُنفّذة:' : 'Last Executed AI Call:'}
              </span>
              <span className="font-mono-num tabular-nums text-slate-400 dark:text-slate-500">
                {formatClock(platform.lastExecution.usedAtIso, lang)}
              </span>
            </div>
            <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 break-words">
              {platform.lastExecution.providerShortName}{' '}
              <span className="font-mono-num font-normal text-[11px] text-slate-500 dark:text-slate-400">
                ({platform.lastExecution.model})
              </span>
            </p>
          </div>
        )}

        {/* Interactive AI Agent Selector */}
        <div className="px-3.5 py-3 space-y-2">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100 flex items-center gap-1.5">
              <Bot className="w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75] shrink-0" />
              <span>{isRtl ? 'اختر وكيل الذكاء الاصطناعي' : 'Choose AI Agent'}</span>
            </p>
            <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">
              {isRtl ? 'يُحفظ تلقائيًا' : 'Auto-saved'}
            </span>
          </div>

          <div className="space-y-1.5" role="radiogroup" aria-label={isRtl ? 'وكيل الذكاء الاصطناعي' : 'AI Agent'}>
            {agentOptions.map((agent) => {
              const isSelected = selectedAgent === agent.id && agent.available;
              const isLivePlatform =
                agent.providerId !== 'auto' && agent.providerId === platform?.activeProviderId;

              let statusText = isRtl ? 'غير مهيأ' : 'Not configured';
              let statusClass = 'text-slate-400 dark:text-slate-500';
              if (isSelected) {
                statusText = isRtl ? 'مفعّل الآن' : 'Active choice';
                statusClass = 'text-emerald-700 dark:text-emerald-400 font-extrabold';
              } else if (agent.available && agent.inCooldown) {
                statusText = isRtl ? 'تهدئة مؤقتة' : 'Cooling down';
                statusClass = 'text-amber-700 dark:text-amber-400 font-bold';
              } else if (agent.available && isLivePlatform) {
                statusText = isRtl ? 'جاهز · نشط' : 'Ready · Live';
                statusClass = 'text-blue-700 dark:text-blue-400 font-bold';
              } else if (agent.available) {
                statusText = isRtl ? 'متاح للاختيار' : 'Available';
                statusClass = 'text-slate-600 dark:text-slate-300 font-semibold';
              }

              return (
                <button
                  key={agent.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={!agent.available}
                  onClick={() => handleSelectAgent(agent)}
                  className={`w-full text-start px-3 py-2.5 rounded-xl border transition-all flex items-start gap-2.5 ${
                    isSelected
                      ? 'border-[#0B1F3A] dark:border-[#D8BA75] bg-blue-50/70 dark:bg-slate-800/90 shadow-xs'
                      : agent.available
                      ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 hover:border-[#C6A253] hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer'
                      : 'border-slate-100 dark:border-slate-800/60 bg-slate-50/60 dark:bg-slate-900/30 opacity-60 cursor-not-allowed'
                  }`}
                >
                  {/* Radio / Selection Indicator */}
                  <span
                    className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                      isSelected
                        ? 'border-[#0B1F3A] bg-[#0B1F3A] dark:border-[#D8BA75] dark:bg-[#D8BA75] text-white dark:text-[#0B1F3A]'
                        : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                    }`}
                  >
                    {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </span>

                  {/* Agent Details */}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={`text-xs leading-snug flex items-center gap-1 min-w-0 ${
                          isSelected
                            ? 'font-extrabold text-[#0B1F3A] dark:text-white'
                            : agent.available
                            ? 'font-bold text-slate-800 dark:text-slate-100'
                            : 'font-semibold text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {agent.id === 'auto' ? (
                          <Sparkles className="w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75] shrink-0" />
                        ) : agent.id === 'gemini_lite' ||
                          agent.id === 'groq' ||
                          agent.id === 'nvidia' ? (
                          <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        ) : (
                          <Cpu className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                        )}
                        <span className="truncate">{isRtl ? agent.labelAr : agent.labelEn}</span>
                      </p>
                      <span className={`text-[10px] shrink-0 whitespace-nowrap ${statusClass}`}>
                        {statusText}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {isRtl ? agent.descriptionAr : agent.descriptionEn}
                    </p>

                    <p className="text-[10px] font-mono-num text-slate-400 dark:text-slate-500">
                      {agent.modelHint}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer: Last Checked + Refresh */}
      <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/95 flex items-center justify-between gap-2 shrink-0">
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono-num tabular-nums">
          <Clock className="w-3 h-3 shrink-0" />
          <span>
            {checkedAtIso
              ? `${isRtl ? 'فُحص' : 'Checked'} ${formatClock(checkedAtIso, lang)}`
              : isRtl
              ? 'مباشر'
              : 'Live'}
          </span>
        </span>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void fetchPlatformStatus(true)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{isRtl ? 'تحديث الحالة' : 'Refresh'}</span>
        </button>
      </div>
    </>
  );

  const portalOverlay =
    open && typeof document !== 'undefined'
      ? createPortal(
          <>
            {/* Mobile & Sidebar Backdrop — guarantees crisp focus and easy tap-outside dismissal */}
            {isMobileViewport && (
              <div
                onClick={() => setOpen(false)}
                className="fixed inset-0 z-[105] bg-slate-950/50 backdrop-blur-[1px]"
                aria-hidden="true"
              />
            )}

            <div
              ref={panelRef}
              role="dialog"
              aria-modal={isMobileViewport ? 'true' : undefined}
              dir={isRtl ? 'rtl' : 'ltr'}
              aria-label={isRtl ? 'منصة ووكيل الذكاء الاصطناعي' : 'AI Platform & Agent Selector'}
              style={
                !isMobileViewport && desktopCoords
                  ? {
                      position: 'fixed',
                      top: `${desktopCoords.top}px`,
                      left: `${desktopCoords.left}px`,
                      width: `${desktopCoords.width}px`,
                      maxHeight: `${desktopCoords.maxHeight}px`,
                    }
                  : undefined
              }
              className={
                isMobileViewport
                  ? 'fixed inset-x-3 bottom-3 sm:bottom-auto sm:top-1/2 sm:left-1/2 sm:inset-x-auto sm:-translate-x-1/2 sm:-translate-y-1/2 sm:w-[400px] max-h-[82dvh] z-[110] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden'
                  : 'z-[110] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden'
              }
            >
              {panelBody}
            </div>
          </>,
          document.body
        )
      : null;

  if (variant === 'banner') {
    return (
      <>
        <button
          ref={triggerRef}
          type="button"
          onClick={handleToggleOpen}
          aria-expanded={open}
          aria-haspopup="dialog"
          title={
            isRtl
              ? `وكيل الذكاء الاصطناعي النشط: ${shortDisplayName} — انقر للتغيير`
              : `Active AI Agent: ${shortDisplayName} — click to switch`
          }
          className="inline-flex items-center justify-between gap-2.5 px-3 py-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] border border-white/12 transition-colors text-start cursor-pointer whitespace-nowrap shrink-0"
        >
          <span className="flex items-center gap-2 min-w-0">
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-300 shrink-0" />
            ) : effectiveAccentProvider === 'none' || !aiOnline ? (
              <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            ) : (
              <Bot className="w-3.5 h-3.5 text-[var(--brand-accent)] shrink-0" />
            )}
            <span className="min-w-0">
              <span className="block text-[10px] text-slate-300/85 leading-tight">
                {isRtl ? 'وكيل الذكاء الاصطناعي' : 'AI Agent'}
              </span>
              <span className="block text-[11.5px] font-extrabold text-white truncate max-w-[130px] leading-tight mt-0.5">
                {shortDisplayName}
              </span>
            </span>
          </span>
          <span className="inline-flex items-center gap-0.5 text-[10.5px] font-bold text-[var(--brand-accent)] ps-1.5 border-s border-white/15 shrink-0">
            <span>{isRtl ? 'تغيير' : 'Switch'}</span>
            <ChevronDown className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} />
          </span>
        </button>
        {portalOverlay}
      </>
    );
  }

  if (variant === 'sidebar') {
    return (
      <>
        <button
          ref={triggerRef}
          type="button"
          onClick={handleToggleOpen}
          aria-expanded={open}
          aria-haspopup="dialog"
          className="mt-1.5 w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white/8 hover:bg-white/14 transition-colors text-start cursor-pointer"
        >
          <span className="flex items-center gap-2 min-w-0">
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-300 shrink-0" />
            ) : effectiveAccentProvider === 'none' || !aiOnline ? (
              <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            ) : (
              <Bot className="w-3.5 h-3.5 text-[var(--brand-accent)] shrink-0" />
            )}
            <span className="min-w-0">
              <span className="block text-[10px] text-slate-300/80 leading-tight">
                {isRtl ? 'وكيل الذكاء الاصطناعي' : 'AI Agent & Platform'}
              </span>
              <span className="block text-[11px] font-extrabold text-white truncate">
                {shortDisplayName}
              </span>
            </span>
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--brand-accent)] shrink-0">
            <span>{isRtl ? 'تغيير' : 'Switch'}</span>
            <ChevronDown className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} />
          </span>
        </button>
        {portalOverlay}
      </>
    );
  }

  return (
    <div className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggleOpen}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={
          isRtl
            ? `منصة ووكيل الذكاء الاصطناعي النشط: ${shortDisplayName}`
            : `Active AI Platform & Agent: ${shortDisplayName}`
        }
        className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 min-h-[38px] sm:min-h-0 py-1.5 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${accent.borderClass} ${accent.textClass}`}
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-500 shrink-0" />
        ) : effectiveAccentProvider === 'none' || !aiOnline ? (
          <AlertTriangle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />
        ) : (
          <Bot className={`w-3.5 h-3.5 shrink-0 ${accent.iconClass}`} />
        )}
        <span className="hidden md:inline text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          {isRtl ? 'وكيل AI:' : 'AI:'}
        </span>
        <span className="max-w-[82px] sm:max-w-[140px] truncate">{shortDisplayName}</span>
        {platform?.isFailoverActive && selectedAgent === 'auto' && (
          <span className="hidden sm:inline text-[10px] font-extrabold text-orange-700 dark:text-orange-300">
            {isRtl ? '· بديل' : '· Backup'}
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-60 transition-transform duration-200 shrink-0 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {portalOverlay}
    </div>
  );
};
