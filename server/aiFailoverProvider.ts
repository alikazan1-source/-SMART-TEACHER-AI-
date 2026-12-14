/**
 * Multi-provider server-side AI failover engine.
 * Primary engine remains Google Gemini (handled by server/geminiService.ts).
 * When Gemini hits quota limits (429), high demand (503), or temporary outage,
 * text & JSON generation requests automatically fail over in priority order across
 * any configured free-tier or optional backup providers:
 *   1. Groq (Free tier — llama-3.3-70b-versatile)
 *   2. OpenRouter Free Tier (openrouter/free -> llama-3.3-70b-instruct:free)
 *   3. OpenAI (optional — gpt-4o-mini)
 *
 * Security guarantees:
 * - Outbound URLs are strictly hardcoded trusted HTTPS constants (never user-supplied).
 * - API keys are read strictly from server environment variables (`process.env`).
 * - Keys, headers, and raw upstream error bodies are never exposed to clients.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { logAiEvent } from './logger';
import {
  SHIA_TWELVER_EDITORIAL_DIRECTIVE,
  enforceTwelverSalutation,
} from '../src/services/islamicSalutationGuard';

export type AiProviderId = 'gemini' | 'groq' | 'openrouter' | 'openai';
export type AiAgentPreference = 'auto' | 'gemini' | 'gemini_lite' | 'groq' | 'openrouter' | 'openai';

const ALLOWED_AGENT_PREFERENCES: ReadonlySet<string> = new Set<AiAgentPreference>([
  'auto',
  'gemini',
  'gemini_lite',
  'groq',
  'openrouter',
  'openai',
]);

export function parseAiAgentPreference(raw: unknown): AiAgentPreference {
  if (typeof raw !== 'string') return 'auto';
  const normalized = raw.trim().toLowerCase();
  return ALLOWED_AGENT_PREFERENCES.has(normalized)
    ? (normalized as AiAgentPreference)
    : 'auto';
}

const requestAiAgentStorage = new AsyncLocalStorage<{ preferredAgent: AiAgentPreference }>();

export function runWithPreferredAiAgent<T>(agent: AiAgentPreference, fn: () => T): T {
  return requestAiAgentStorage.run({ preferredAgent: agent }, fn);
}

export function getRequestPreferredAiAgent(): AiAgentPreference {
  return requestAiAgentStorage.getStore()?.preferredAgent || 'auto';
}

export interface BackupProviderGenerationParams {
  taskName: string;
  systemInstruction?: string;
  prompt: string;
  expectJson?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
  preferredProviderId?: Exclude<AiProviderId, 'gemini'>;
}

export interface BackupProviderGenerationResult {
  text: string;
  providerId: Exclude<AiProviderId, 'gemini'>;
  model: string;
  tokensUsed: number;
}

export interface AiProviderStatusItem {
  id: AiProviderId;
  shortName: string;
  labelAr: string;
  labelEn: string;
  tier: 'primary' | 'free_backup' | 'optional_backup';
  configured: boolean;
  inCooldown: boolean;
  priority: number;
}

export interface LastAiExecutionInfo {
  providerId: AiProviderId;
  providerShortName: string;
  providerLabelAr: string;
  providerLabelEn: string;
  model: string;
  taskName: string;
  usedAtIso: string;
}

export interface AiAgentOption {
  id: AiAgentPreference;
  providerId: AiProviderId | 'auto';
  shortName: string;
  labelAr: string;
  labelEn: string;
  descriptionAr: string;
  descriptionEn: string;
  modelHint: string;
  available: boolean;
  inCooldown: boolean;
}

export interface AiPlatformSnapshot {
  activeProviderId: AiProviderId | 'none';
  activeProviderShortName: string;
  activeProviderLabelAr: string;
  activeProviderLabelEn: string;
  activeTier: 'primary' | 'free_backup' | 'optional_backup' | 'none';
  isFailoverActive: boolean;
  configuredCount: number;
  lastExecution: LastAiExecutionInfo | null;
  providers: AiProviderStatusItem[];
  agents: AiAgentOption[];
}

interface ProviderDefinition {
  id: Exclude<AiProviderId, 'gemini'>;
  envVar: 'GROQ_API_KEY' | 'OPENROUTER_API_KEY' | 'OPENAI_API_KEY';
  endpoint: string;
  protocol: 'openai_compatible';
  labelAr: string;
  labelEn: string;
  tier: 'free_backup' | 'optional_backup';
  priority: number;
  getModels: () => string[];
  supportsJsonMode: boolean;
}

const TRUSTED_ENDPOINTS = {
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  openai: 'https://api.openai.com/openai/v1/chat/completions',
} as const;

const PLACEHOLDER_KEY_PATTERNS = [
  /^MY_[A-Z_]+_KEY$/i,
  /^YOUR_[A-Z_]+_KEY$/i,
  /^REPLACE_ME$/i,
  /^CHANGEME$/i,
];

function readConfiguredEnvKey(envName: string): string {
  const raw = (process.env[envName] || '').trim();
  if (!raw || raw.length < 8) return '';
  if (PLACEHOLDER_KEY_PATTERNS.some((re) => re.test(raw))) return '';
  return raw;
}

const BACKUP_PROVIDERS: readonly ProviderDefinition[] = [
  {
    id: 'groq',
    envVar: 'GROQ_API_KEY',
    endpoint: TRUSTED_ENDPOINTS.groq,
    protocol: 'openai_compatible',
    labelAr: 'Groq (بديل مجاني سريع)',
    labelEn: 'Groq (Fast Free Backup)',
    tier: 'free_backup',
    priority: 2,
    getModels: () => {
      const custom = (process.env.GROQ_MODEL || '').trim();
      return custom
        ? [custom, 'llama-3.3-70b-versatile', 'qwen/qwen3-32b']
        : ['llama-3.3-70b-versatile', 'qwen/qwen3-32b', 'llama-3.1-8b-instant'];
    },
    supportsJsonMode: true,
  },
  {
    id: 'openrouter',
    envVar: 'OPENROUTER_API_KEY',
    endpoint: TRUSTED_ENDPOINTS.openrouter,
    protocol: 'openai_compatible',
    labelAr: 'OpenRouter (نماذج مجانية متعددة)',
    labelEn: 'OpenRouter (Free Multi-Model)',
    tier: 'free_backup',
    priority: 3,
    getModels: () => {
      const custom = (process.env.OPENROUTER_MODEL || '').trim();
      return custom
        ? [custom, 'openrouter/free']
        : ['openrouter/free', 'google/gemma-3-27b-it:free', 'qwen/qwen3-32b:free', 'meta-llama/llama-3.3-70b-instruct:free'];
    },
    supportsJsonMode: false,
  },
  {
    id: 'openai',
    envVar: 'OPENAI_API_KEY',
    endpoint: TRUSTED_ENDPOINTS.openai,
    protocol: 'openai_compatible',
    labelAr: 'OpenAI ChatGPT (بديل إضافي)',
    labelEn: 'OpenAI ChatGPT (Optional Backup)',
    tier: 'optional_backup',
    priority: 4,
    getModels: () => {
      const custom = (process.env.OPENAI_MODEL || '').trim();
      return custom ? [custom] : ['gpt-4o-mini'];
    },
    supportsJsonMode: true,
  },
];

// Per-provider and per-model cooldown trackers so exhausted, 404, or rate-limited backup endpoints are skipped immediately
const providerCooldownUntil = new Map<Exclude<AiProviderId, 'gemini'>, number>();
const backupModelCooldownUntil = new Map<string, number>();
let lastAiExecution: LastAiExecutionInfo | null = null;

function backupModelKey(providerId: Exclude<AiProviderId, 'gemini'>, model: string): string {
  return `${providerId}:${model}`;
}

function isBackupModelInCooldown(providerId: Exclude<AiProviderId, 'gemini'>, model: string): boolean {
  const key = backupModelKey(providerId, model);
  const until = backupModelCooldownUntil.get(key) || 0;
  if (until <= Date.now()) {
    backupModelCooldownUntil.delete(key);
    return false;
  }
  return true;
}

function setBackupModelCooldown(
  providerId: Exclude<AiProviderId, 'gemini'>,
  model: string,
  durationMs: number
): void {
  const key = backupModelKey(providerId, model);
  const nextUntil = Date.now() + durationMs;
  const current = backupModelCooldownUntil.get(key) || 0;
  if (nextUntil > current) {
    backupModelCooldownUntil.set(key, nextUntil);
  }
}

function getProviderMetaById(providerId: AiProviderId): {
  shortName: string;
  labelAr: string;
  labelEn: string;
} {
  if (providerId === 'gemini') {
    return {
      shortName: 'Google Gemini',
      labelAr: 'Google Gemini (المزوّد الأساسي)',
      labelEn: 'Google Gemini (Primary)',
    };
  }
  const found = BACKUP_PROVIDERS.find((p) => p.id === providerId);
  if (found) {
    return {
      shortName:
        providerId === 'groq'
          ? 'Groq'
          : providerId === 'openrouter'
          ? 'OpenRouter'
          : 'OpenAI ChatGPT',
      labelAr: found.labelAr,
      labelEn: found.labelEn,
    };
  }
  return {
    shortName: providerId,
    labelAr: providerId,
    labelEn: providerId,
  };
}

export function recordAiProviderExecution(params: {
  providerId: AiProviderId;
  model: string;
  taskName: string;
}): void {
  const meta = getProviderMetaById(params.providerId);
  lastAiExecution = {
    providerId: params.providerId,
    providerShortName: meta.shortName,
    providerLabelAr: meta.labelAr,
    providerLabelEn: meta.labelEn,
    model: params.model,
    taskName: params.taskName,
    usedAtIso: new Date().toISOString(),
  };
}

export function getLastAiProviderExecution(): LastAiExecutionInfo | null {
  return lastAiExecution;
}

export function isBackupProviderInCooldown(providerId: Exclude<AiProviderId, 'gemini'>): boolean {
  const until = providerCooldownUntil.get(providerId) || 0;
  if (until <= Date.now()) {
    providerCooldownUntil.delete(providerId);
    return false;
  }
  return true;
}

export function setBackupProviderCooldown(providerId: Exclude<AiProviderId, 'gemini'>, durationMs: number): void {
  const nextUntil = Date.now() + durationMs;
  const current = providerCooldownUntil.get(providerId) || 0;
  if (nextUntil > current) {
    providerCooldownUntil.set(providerId, nextUntil);
  }
}

export function resetBackupProviderCooldownsForTest(): void {
  providerCooldownUntil.clear();
  backupModelCooldownUntil.clear();
  lastAiExecution = null;
}

export function hasConfiguredBackupProviders(): boolean {
  return BACKUP_PROVIDERS.some((p) => Boolean(readConfiguredEnvKey(p.envVar)));
}

export function isBackupProviderConfigured(providerId: Exclude<AiProviderId, 'gemini'>): boolean {
  const def = BACKUP_PROVIDERS.find((p) => p.id === providerId);
  return Boolean(def && readConfiguredEnvKey(def.envVar));
}

export function getAiProviderChainStatus(geminiMeta?: {
  configured?: boolean;
  inCooldown?: boolean;
}): AiProviderStatusItem[] {
  const geminiConfigured =
    typeof geminiMeta?.configured === 'boolean'
      ? geminiMeta.configured
      : Boolean(readConfiguredEnvKey('GEMINI_API_KEY'));

  const list: AiProviderStatusItem[] = [
    {
      id: 'gemini',
      shortName: 'Google Gemini',
      labelAr: 'Google Gemini (المزوّد الأساسي)',
      labelEn: 'Google Gemini (Primary)',
      tier: 'primary',
      configured: geminiConfigured,
      inCooldown: Boolean(geminiMeta?.inCooldown),
      priority: 1,
    },
  ];

  for (const p of BACKUP_PROVIDERS) {
    const meta = getProviderMetaById(p.id);
    list.push({
      id: p.id,
      shortName: meta.shortName,
      labelAr: p.labelAr,
      labelEn: p.labelEn,
      tier: p.tier,
      configured: Boolean(readConfiguredEnvKey(p.envVar)),
      inCooldown: isBackupProviderInCooldown(p.id),
      priority: p.priority,
    });
  }

  return list;
}

/**
 * Resolves the exact AI platform currently serving requests (respecting configuration and live cooldowns),
 * alongside the last provider/model that actually executed an AI task.
 */
export function getActiveAiPlatformSnapshot(geminiMeta?: {
  configured?: boolean;
  inCooldown?: boolean;
}): AiPlatformSnapshot {
  const providers = getAiProviderChainStatus(geminiMeta);
  const configuredProviders = providers.filter((p) => p.configured);
  const readyProvider = configuredProviders.find((p) => !p.inCooldown) || configuredProviders[0];
  const geminiProv = providers.find((p) => p.id === 'gemini');
  const groqProv = providers.find((p) => p.id === 'groq');
  const openrouterProv = providers.find((p) => p.id === 'openrouter');
  const openaiProv = providers.find((p) => p.id === 'openai');

  const agents: AiAgentOption[] = [
    {
      id: 'auto',
      providerId: 'auto',
      shortName: 'تلقائي ذكي',
      labelAr: 'الوكيل التلقائي الذكي (موصى به)',
      labelEn: 'Smart Auto Agent (Recommended)',
      descriptionAr: 'يختار أفضل منصة متاحة تلقائيًا مع تبديل فوري عند الضغط',
      descriptionEn: 'Automatically picks the best available platform with instant failover',
      modelHint: 'Auto Routing',
      available: configuredProviders.length > 0,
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
      available: Boolean(geminiProv?.configured),
      inCooldown: Boolean(geminiProv?.inCooldown),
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
      available: Boolean(geminiProv?.configured),
      inCooldown: Boolean(geminiProv?.inCooldown),
    },
    {
      id: 'groq',
      providerId: 'groq',
      shortName: 'Groq',
      labelAr: 'Groq · بديل فائق السرعة',
      labelEn: 'Groq · High-Speed Backup',
      descriptionAr: 'توليد نصي سريع عبر Llama 3.3 70B',
      descriptionEn: 'Fast text generation via Llama 3.3 70B',
      modelHint: 'llama-3.3-70b-versatile',
      available: Boolean(groqProv?.configured),
      inCooldown: Boolean(groqProv?.inCooldown),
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
      available: Boolean(openrouterProv?.configured),
      inCooldown: Boolean(openrouterProv?.inCooldown),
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
      available: Boolean(openaiProv?.configured),
      inCooldown: Boolean(openaiProv?.inCooldown),
    },
  ];

  if (!readyProvider) {
    return {
      activeProviderId: 'none',
      activeProviderShortName: 'غير مهيأ',
      activeProviderLabelAr: 'لا توجد منصة ذكاء اصطناعي مهيّأة',
      activeProviderLabelEn: 'No AI Platform Configured',
      activeTier: 'none',
      isFailoverActive: false,
      configuredCount: 0,
      lastExecution: lastAiExecution,
      providers,
      agents,
    };
  }

  return {
    activeProviderId: readyProvider.id,
    activeProviderShortName: readyProvider.shortName,
    activeProviderLabelAr: readyProvider.labelAr,
    activeProviderLabelEn: readyProvider.labelEn,
    activeTier: readyProvider.tier,
    isFailoverActive: readyProvider.id !== 'gemini',
    configuredCount: configuredProviders.length,
    lastExecution: lastAiExecution,
    providers,
    agents,
  };
}

function cleanJsonEnvelope(rawText: string, expectJson?: boolean): string {
  const trimmed = rawText.trim();
  if (!expectJson) return trimmed;
  // Strip markdown code fences if a backup provider wraps JSON in ```json ... ```
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (unfenced.startsWith('{') || unfenced.startsWith('[')) {
    return unfenced;
  }
  const firstBrace = unfenced.indexOf('{');
  const lastBrace = unfenced.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return unfenced.slice(firstBrace, lastBrace + 1);
  }
  return unfenced;
}

async function invokeOpenAiCompatibleProvider(
  provider: ProviderDefinition,
  apiKey: string,
  model: string,
  params: BackupProviderGenerationParams,
  timeoutMs: number
): Promise<{ text: string; tokensUsed: number }> {
  const systemText = [
    params.systemInstruction || '',
    SHIA_TWELVER_EDITORIAL_DIRECTIVE,
    params.expectJson
      ? 'CRITICAL: Output strictly valid JSON only without markdown fences or commentary.'
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  if (systemText) {
    messages.push({ role: 'system', content: systemText });
  }
  messages.push({
    role: 'user',
    content: params.expectJson && !/json/i.test(params.prompt)
      ? `${params.prompt}\n\nRespond with valid JSON only.`
      : params.prompt,
  });

  const payload: Record<string, unknown> = {
    model,
    messages,
    temperature: 0.35,
    max_tokens: Math.min(8192, Math.max(1024, params.maxTokens || 4096)),
  };

  if (params.expectJson && provider.supportsJsonMode) {
    payload.response_format = { type: 'json_object' };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };

  if (provider.id === 'openrouter') {
    const appUrl = (process.env.APP_URL || '').trim();
    if (appUrl && /^https?:\/\//i.test(appUrl)) {
      headers['HTTP-Referer'] = appUrl;
    }
    headers['X-Title'] = 'Smart Teacher AI';
  }

  const response = await fetch(provider.endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!response.ok) {
    const err = new Error(`Backup provider ${provider.id} HTTP ${response.status}`);
    (err as Error & { httpStatus?: number }).httpStatus = response.status;
    throw err;
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
    usage?: { total_tokens?: number };
  };

  const rawContent = json.choices?.[0]?.message?.content;
  const contentText =
    typeof rawContent === 'string'
      ? rawContent
      : Array.isArray(rawContent)
      ? rawContent.map((part) => part?.text || '').join('')
      : '';

  const cleaned = enforceTwelverSalutation(cleanJsonEnvelope(contentText, params.expectJson));
  if (!cleaned) {
    throw new Error(`Backup provider ${provider.id} returned empty response`);
  }

  return {
    text: cleaned,
    tokensUsed: Number(json.usage?.total_tokens || 0),
  };
}

/**
 * Attempts generation across configured backup providers in priority order
 * (Groq -> OpenRouter Free -> OpenAI), automatically
 * skipping providers currently in quota/error cooldown.
 */
export async function generateWithBackupProviders(
  params: BackupProviderGenerationParams
): Promise<BackupProviderGenerationResult> {
  const configured = BACKUP_PROVIDERS.map((provider) => ({
    provider,
    apiKey: readConfiguredEnvKey(provider.envVar),
  })).filter((entry) => Boolean(entry.apiKey));

  if (configured.length === 0) {
    throw new Error('NO_BACKUP_AI_PROVIDERS_CONFIGURED');
  }

  // Prefer explicitly requested provider first, then healthy providers, then cooled-down fallbacks
  const reqPref = params.preferredProviderId || getRequestPreferredAiAgent();
  const preferredEntry =
    reqPref === 'groq' || reqPref === 'openrouter' || reqPref === 'openai'
      ? configured.find((e) => e.provider.id === reqPref)
      : undefined;

  const healthy = configured.filter((e) => !isBackupProviderInCooldown(e.provider.id));
  const baseCandidates = healthy.length > 0 ? healthy : configured;
  const candidates = preferredEntry
    ? [preferredEntry, ...baseCandidates.filter((e) => e.provider.id !== preferredEntry.provider.id)]
    : baseCandidates;

  const totalBudgetMs = Math.max(20_000, Math.min(params.timeoutMs || 45_000, 60_000));
  const startedAllAt = Date.now();
  let lastError: unknown;

  for (const { provider, apiKey } of candidates) {
    const allModels = Array.from(new Set(provider.getModels().filter(Boolean)));
    const healthyModels = allModels.filter((m) => !isBackupModelInCooldown(provider.id, m));
    // Skip providers whose every model already 404'd recently if another configured candidate exists
    if (healthyModels.length === 0 && candidates.length > 1) {
      continue;
    }
    const models = healthyModels.length > 0 ? healthyModels : allModels;

    let providerNotFoundCount = 0;
    let providerTimeoutCount = 0;

    for (const model of models) {
      const remainingMs = totalBudgetMs - (Date.now() - startedAllAt);
      if (remainingMs < 4_000 && lastError) {
        break;
      }
      const perModelTimeout = Math.max(
        10_000,
        Math.min(
          provider.id === 'openrouter' && model === 'openrouter/free' ? 16_000 : 28_000,
          remainingMs
        )
      );
      const attemptStarted = Date.now();
      try {
        const result = await invokeOpenAiCompatibleProvider(
          provider,
          apiKey,
          model,
          params,
          perModelTimeout
        );

        recordAiProviderExecution({
          providerId: provider.id,
          model,
          taskName: params.taskName,
        });
        logAiEvent({
          event: 'ai_failover',
          provider: provider.id,
          model,
          taskName: params.taskName,
          latencyMs: Date.now() - attemptStarted,
        });
        return {
          text: result.text,
          providerId: provider.id,
          model,
          tokensUsed: result.tokensUsed,
        };
      } catch (err) {
        lastError = err;
        const status = (err as Error & { httpStatus?: number })?.httpStatus;
        logAiEvent({
          event: 'ai_error',
          provider: provider.id,
          model,
          taskName: params.taskName,
          latencyMs: Date.now() - attemptStarted,
          reason: `http_${status ?? 'network_or_timeout'}`,
        });

        if (status === 429) {
          setBackupProviderCooldown(provider.id, 15 * 60 * 1000);
          break; // Move directly to next provider in failover chain
        }
        if (status === 401 || status === 403) {
          setBackupProviderCooldown(provider.id, 60 * 60 * 1000);
          break; // Misconfigured key — skip remaining models on this provider
        }
        if (status === 404 || status === 400) {
          providerNotFoundCount += 1;
          setBackupModelCooldown(provider.id, model, 60 * 60 * 1000);
          continue;
        }
        if (!status) {
          providerTimeoutCount += 1;
          setBackupModelCooldown(provider.id, model, 3 * 60 * 1000);
          continue;
        }
        if (status >= 500) {
          setBackupProviderCooldown(provider.id, 20 * 1000);
          // Try next model on provider if available, otherwise next provider
        }
      }
    }

    if (providerNotFoundCount > 0 && providerNotFoundCount >= models.length) {
      setBackupProviderCooldown(provider.id, 30 * 60 * 1000);
    } else if (providerTimeoutCount > 0 && providerTimeoutCount >= models.length) {
      setBackupProviderCooldown(provider.id, 2 * 60 * 1000);
    }
  }

  throw lastError || new Error('503 UNAVAILABLE: All configured backup AI providers failed.');
}
