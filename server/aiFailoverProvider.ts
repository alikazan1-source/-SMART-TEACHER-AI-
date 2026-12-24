/**
 * Multi-provider server-side AI failover engine.
 * Primary engine remains Google Gemini (handled by server/geminiService.ts).
 * When Gemini hits quota limits (429), high demand (503), or temporary outage,
 * text & JSON generation requests automatically fail over in priority order across
 * any configured free-tier or optional backup providers:
 *   1. Groq (Free tier — llama-3.3-70b-versatile)
 *   2. NVIDIA NIM (Free developer tier — meta/llama-3.3-70b-instruct / qwen)
 *   3. Cohere (Free trial tier — command-a-03-2025 / command-r-08-2024, strong Arabic)
 *   4. Mistral AI (optional backup — mistral-small-latest / open-mistral-nemo)
 *   5. OpenRouter Free Tier (openrouter/free -> live free models)
 *   6. OpenAI (optional — gpt-4o-mini)
 *
 * Security guarantees:
 * - Outbound URLs are strictly hardcoded trusted HTTPS constants (never user-supplied).
 * - API keys are read strictly from server environment variables (`process.env`).
 * - Keys, headers, and raw upstream error bodies are never exposed to clients.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { logAiEvent, logWarn } from './logger';
import {
  SHIA_TWELVER_EDITORIAL_DIRECTIVE,
  enforceTwelverSalutation,
} from '../src/services/islamicSalutationGuard';

export type AiProviderId =
  | 'gemini'
  | 'groq'
  | 'nvidia'
  | 'cohere'
  | 'mistral'
  | 'openrouter'
  | 'openai';
export type AiAgentPreference =
  | 'auto'
  | 'gemini'
  | 'gemini_lite'
  | 'groq'
  | 'nvidia'
  | 'cohere'
  | 'mistral'
  | 'openrouter'
  | 'openai';

const ALLOWED_AGENT_PREFERENCES: ReadonlySet<string> = new Set<AiAgentPreference>([
  'auto',
  'gemini',
  'gemini_lite',
  'groq',
  'nvidia',
  'cohere',
  'mistral',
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

/**
 * Zero-cost Eco Free Mode (enabled by default unless AI_ECO_FREE_MODE=false).
 * Routes text generation to configured healthy free-tier providers first (Groq -> NVIDIA NIM -> Cohere -> Mistral)
 * and prefers high-quota gemini-3.5-flash-lite over scarce gemini-4-hydrogen for both text & vision.
 */
export function isEcoFreeModeEnabled(): boolean {
  const raw = (process.env.AI_ECO_FREE_MODE || '').trim().toLowerCase();
  if (raw === 'false' || raw === '0' || raw === 'off' || raw === 'no') {
    return false;
  }
  return true;
}

const ECO_FREE_TEXT_PROVIDERS: readonly Exclude<AiProviderId, 'gemini'>[] = [
  'groq',
  'nvidia',
  'cohere',
  'mistral',
];

/**
 * Returns the highest-priority configured & healthy zero-cost text provider
 * (Groq -> NVIDIA NIM -> Cohere -> Mistral) for Eco Free Mode offloading, or null if none are ready.
 */
export function getPreferredEcoFreeProvider(): Exclude<AiProviderId, 'gemini'> | null {
  for (const id of ECO_FREE_TEXT_PROVIDERS) {
    if (isBackupProviderConfigured(id) && !isBackupProviderInCooldown(id)) {
      return id;
    }
  }
  return null;
}

export interface BackupProviderGenerationParams {
  taskName: string;
  systemInstruction?: string;
  prompt: string;
  expectJson?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
  preferredProviderId?: Exclude<AiProviderId, 'gemini'>;
  /** When true (e.g., caller still has Gemini primary fallback ready), suppress final ai_error log on backup exhaustion */
  suppressFinalErrorLog?: boolean;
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
  envVar:
    | 'GROQ_API_KEY'
    | 'NVIDIA_API_KEY'
    | 'COHERE_API_KEY'
    | 'MISTRAL_API_KEY'
    | 'OPENROUTER_API_KEY'
    | 'OPENAI_API_KEY';
  endpoint: string;
  modelsEndpoint?: string;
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
  nvidia: 'https://integrate.api.nvidia.com/v1/chat/completions',
  cohere: 'https://api.cohere.ai/compatibility/v1/chat/completions',
  mistral: 'https://api.mistral.ai/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  openai: 'https://api.openai.com/openai/v1/chat/completions',
} as const;

const TRUSTED_MODELS_ENDPOINTS = {
  groq: 'https://api.groq.com/openai/v1/models',
  nvidia: 'https://integrate.api.nvidia.com/v1/models',
  cohere: 'https://api.cohere.com/v1/models?endpoint=chat',
  mistral: 'https://api.mistral.ai/v1/models',
  openrouter: 'https://openrouter.ai/api/v1/models',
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
    modelsEndpoint: TRUSTED_MODELS_ENDPOINTS.groq,
    protocol: 'openai_compatible',
    labelAr: 'Groq (بديل مجاني سريع)',
    labelEn: 'Groq (Fast Free Backup)',
    tier: 'free_backup',
    priority: 2,
    getModels: () => {
      const custom = (process.env.GROQ_MODEL || '').trim();
      return custom
        ? [custom, 'openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile']
        : ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
    },
    supportsJsonMode: true,
  },
  {
    id: 'nvidia',
    envVar: 'NVIDIA_API_KEY',
    endpoint: TRUSTED_ENDPOINTS.nvidia,
    modelsEndpoint: TRUSTED_MODELS_ENDPOINTS.nvidia,
    protocol: 'openai_compatible',
    labelAr: 'NVIDIA NIM (مجاني بدون بطاقة)',
    labelEn: 'NVIDIA NIM (Free No-Card Backup)',
    tier: 'free_backup',
    priority: 3,
    getModels: () => {
      const custom = (process.env.NVIDIA_MODEL || '').trim();
      return custom
        ? [custom, 'meta/llama-3.3-70b-instruct', 'qwen/qwen2.5-72b-instruct', 'meta/llama-3.1-8b-instruct']
        : ['meta/llama-3.3-70b-instruct', 'qwen/qwen2.5-72b-instruct', 'meta/llama-3.1-8b-instruct'];
    },
    supportsJsonMode: true,
  },
  {
    id: 'cohere',
    envVar: 'COHERE_API_KEY',
    endpoint: TRUSTED_ENDPOINTS.cohere,
    modelsEndpoint: TRUSTED_MODELS_ENDPOINTS.cohere,
    protocol: 'openai_compatible',
    labelAr: 'Cohere (مجاني بدون بطاقة · عربي قوي)',
    labelEn: 'Cohere (Free Trial · Strong Arabic)',
    tier: 'free_backup',
    priority: 4,
    getModels: () => {
      const custom = (process.env.COHERE_MODEL || '').trim();
      return custom
        ? [custom, 'command-a-03-2025', 'command-r-08-2024', 'command-r7b-12-2024']
        : ['command-a-03-2025', 'command-r-08-2024', 'command-r7b-12-2024'];
    },
    supportsJsonMode: true,
  },
  {
    id: 'mistral',
    envVar: 'MISTRAL_API_KEY',
    endpoint: TRUSTED_ENDPOINTS.mistral,
    modelsEndpoint: TRUSTED_MODELS_ENDPOINTS.mistral,
    protocol: 'openai_compatible',
    labelAr: 'Mistral AI (بديل مجاني عربي قوي)',
    labelEn: 'Mistral AI (Free Multilingual Backup)',
    tier: 'free_backup',
    priority: 5,
    getModels: () => {
      const custom = (process.env.MISTRAL_MODEL || '').trim();
      return custom
        ? [custom, 'mistral-small-latest', 'open-mistral-nemo']
        : ['mistral-small-latest', 'open-mistral-nemo'];
    },
    supportsJsonMode: true,
  },
  {
    id: 'openrouter',
    envVar: 'OPENROUTER_API_KEY',
    endpoint: TRUSTED_ENDPOINTS.openrouter,
    modelsEndpoint: TRUSTED_MODELS_ENDPOINTS.openrouter,
    protocol: 'openai_compatible',
    labelAr: 'OpenRouter (نماذج مجانية متعددة)',
    labelEn: 'OpenRouter (Free Multi-Model)',
    tier: 'free_backup',
    priority: 6,
    getModels: () => {
      const custom = (process.env.OPENROUTER_MODEL || '').trim();
      // Never hardcode brittle static :free slugs that frequently rotate to HTTP 404;
      // live :free models are dynamically discovered via GET /api/v1/models with openrouter/free as anchor.
      return custom ? [custom, 'openrouter/free'] : ['openrouter/free'];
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
    priority: 7,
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

// Cached live model catalog discovered from provider /models endpoints (prevents stale 404 probes)
interface DiscoveredModelsCacheEntry {
  models: string[] | null;
  expiresAt: number;
}
const discoveredModelsCache = new Map<Exclude<AiProviderId, 'gemini'>, DiscoveredModelsCacheEntry>();
const inFlightModelDiscovery = new Map<Exclude<AiProviderId, 'gemini'>, Promise<string[] | null>>();
const MODEL_DISCOVERY_SUCCESS_TTL_MS = 30 * 60 * 1000;
const MODEL_DISCOVERY_FAILURE_TTL_MS = 5 * 60 * 1000;

const NON_CHAT_MODEL_PATTERN =
  /whisper|tts|playai|orpheus|voxtral|guard|safeguard|moderation|embed|rerank|distil-whisper|allam|audio|speech|ocr|flux|stable-diffusion|dall-e|imagen/i;

function rankGroqChatModel(modelId: string): number {
  const id = modelId.toLowerCase();
  if (id === 'openai/gpt-oss-120b') return 100;
  if (id === 'llama-3.3-70b-versatile') return 95;
  if (id.includes('llama-4-maverick')) return 92;
  if (id.includes('llama-4-scout')) return 90;
  if (id.includes('qwen') && !id.includes('guard')) return 88;
  if (id === 'openai/gpt-oss-20b') return 85;
  if (id === 'llama-3.1-8b-instant') return 80;
  if (id.includes('70b') || id.includes('120b') || id.includes('32b')) return 75;
  return 50;
}

const NVIDIA_CHAT_FAMILY_PATTERN =
  /^(meta\/llama|qwen\/|mistralai\/|cohere\/|google\/gemma|nvidia\/llama|nvidia\/nemotron|deepseek-ai\/)/i;
const NVIDIA_NON_TEXT_CHAT_PATTERN =
  /vision|reward|shield|safety|nemoguard|nemoretriever|parse|embed|rerank|coder|-vl|vlm|base$/i;

function rankNvidiaChatModel(modelId: string): number {
  const id = modelId.toLowerCase();
  if (id === 'meta/llama-3.3-70b-instruct') return 100;
  if (id === 'qwen/qwen2.5-72b-instruct' || id.includes('qwen3-235b') || id.includes('qwen3-32b')) return 96;
  if (id.includes('llama-4-maverick') || id.includes('llama-4-scout')) return 94;
  if (id === 'meta/llama-3.1-70b-instruct') return 92;
  if (id.includes('deepseek-v3')) return 90;
  if (id.startsWith('cohere/command')) return 88;
  if (id.includes('mistral-small') || id.includes('mistral-large')) return 86;
  if (id.includes('gemma-3-27b') || id.includes('gemma-2-27b')) return 84;
  if (id === 'meta/llama-3.1-8b-instruct') return 80;
  if (id.includes('70b') || id.includes('72b') || id.includes('32b')) return 76;
  return 55;
}

function rankCohereChatModel(modelId: string): number {
  const id = modelId.toLowerCase();
  if (id === 'command-a-03-2025' || id.startsWith('command-a-')) return 100;
  if (id === 'command-r-plus-08-2024' || id.startsWith('command-r-plus')) return 95;
  if (id === 'command-r-08-2024' || id === 'command-r') return 90;
  if (id.startsWith('command-r7b')) return 85;
  if (id.startsWith('c4ai-aya-expanse-32b')) return 82;
  if (id.startsWith('command')) return 75;
  return 45;
}

function rankMistralChatModel(modelId: string): number {
  const id = modelId.toLowerCase();
  if (id === 'mistral-small-latest') return 100;
  if (id === 'mistral-medium-latest') return 96;
  if (id === 'mistral-large-latest') return 94;
  if (id === 'open-mistral-nemo') return 90;
  if (id.startsWith('mistral-small')) return 88;
  if (id.startsWith('ministral-8b')) return 82;
  if (id.startsWith('mistral-medium') || id.startsWith('mistral-large')) return 80;
  if (id.includes('codestral')) return 40;
  return 55;
}

function rankOpenRouterFreeModel(modelId: string, contextLength: number): number {
  const id = modelId.toLowerCase();
  let score = Math.min(30, Math.floor(contextLength / 4096));
  if (id.includes('gemma-3-27b') || id.includes('gemma-3-12b')) score += 90;
  else if (id.includes('qwen') && (id.includes('32b') || id.includes('72b') || id.includes('235b') || id.includes('3-'))) score += 88;
  else if (id.includes('llama-3.3-70b') || id.includes('llama-4')) score += 86;
  else if (id.includes('deepseek')) score += 82;
  else if (id.includes('gpt-oss')) score += 80;
  else if (id.includes('mistral')) score += 74;
  else score += 50;
  return score;
}

async function discoverLiveModelsForProvider(
  provider: ProviderDefinition,
  apiKey: string
): Promise<string[] | null> {
  if (!provider.modelsEndpoint) return null;

  const cached = discoveredModelsCache.get(provider.id);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.models;
  }

  const existingPromise = inFlightModelDiscovery.get(provider.id);
  if (existingPromise) {
    return await existingPromise;
  }

  const discoveryTask = (async (): Promise<string[] | null> => {
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${apiKey}`,
      };
      if (provider.id === 'openrouter') {
        headers['X-Title'] = 'Smart Teacher AI';
      }

      const resp = await fetch(provider.modelsEndpoint!, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(5_000),
      });

      if (!resp.ok) {
        discoveredModelsCache.set(provider.id, {
          models: null,
          expiresAt: Date.now() + MODEL_DISCOVERY_FAILURE_TTL_MS,
        });
        return null;
      }

      type DiscoveredModelRow = {
        id?: string;
        active?: boolean;
        context_window?: number;
        context_length?: number;
        pricing?: { prompt?: string | number; completion?: string | number };
        architecture?: { output_modalities?: string[]; modality?: string };
      };

      const payload = (await resp.json()) as {
        data?: DiscoveredModelRow[];
        models?: Array<{
          name?: string;
          endpoints?: string[];
        }>;
      };

      const rows: DiscoveredModelRow[] = Array.isArray(payload?.data)
        ? payload.data
        : Array.isArray(payload?.models)
        ? payload.models.map((m) => ({
            id: m.name,
            active: !Array.isArray(m.endpoints) || m.endpoints.includes('chat'),
          }))
        : [];
      if (rows.length === 0) {
        discoveredModelsCache.set(provider.id, {
          models: null,
          expiresAt: Date.now() + MODEL_DISCOVERY_FAILURE_TTL_MS,
        });
        return null;
      }

      let discovered: string[] = [];
      if (provider.id === 'groq') {
        const custom = (process.env.GROQ_MODEL || '').trim();
        const liveChat = rows
          .filter((m) => {
            const id = String(m?.id || '').trim();
            if (!id || m?.active === false) return false;
            return !NON_CHAT_MODEL_PATTERN.test(id);
          })
          .sort((a, b) => {
            const scoreDiff = rankGroqChatModel(String(b.id || '')) - rankGroqChatModel(String(a.id || ''));
            if (scoreDiff !== 0) return scoreDiff;
            return Number(b.context_window || 0) - Number(a.context_window || 0);
          })
          .map((m) => String(m.id).trim());

        const liveSet = new Set(liveChat);
        const prioritized = custom && liveSet.has(custom) ? [custom, ...liveChat] : liveChat;
        discovered = Array.from(new Set(prioritized)).slice(0, 3);
      } else if (provider.id === 'nvidia') {
        const custom = (process.env.NVIDIA_MODEL || '').trim();
        const liveChat = rows
          .filter((m) => {
            const id = String(m?.id || '').trim();
            if (!id || m?.active === false) return false;
            if (!NVIDIA_CHAT_FAMILY_PATTERN.test(id)) return false;
            if (NON_CHAT_MODEL_PATTERN.test(id) || NVIDIA_NON_TEXT_CHAT_PATTERN.test(id)) {
              return false;
            }
            return true;
          })
          .sort(
            (a, b) =>
              rankNvidiaChatModel(String(b.id || '')) -
              rankNvidiaChatModel(String(a.id || ''))
          )
          .map((m) => String(m.id).trim());

        const liveSet = new Set(liveChat);
        const prioritized = custom && liveSet.has(custom) ? [custom, ...liveChat] : liveChat;
        discovered = Array.from(new Set(prioritized)).slice(0, 3);
      } else if (provider.id === 'cohere') {
        const custom = (process.env.COHERE_MODEL || '').trim();
        const liveChat = rows
          .filter((m) => {
            const id = String(m?.id || '').trim();
            if (!id || m?.active === false) return false;
            if (/vision|translate|reasoning|nightly/i.test(id)) return false;
            return !NON_CHAT_MODEL_PATTERN.test(id);
          })
          .sort(
            (a, b) =>
              rankCohereChatModel(String(b.id || '')) -
              rankCohereChatModel(String(a.id || ''))
          )
          .map((m) => String(m.id).trim());

        const liveSet = new Set(liveChat);
        const prioritized = custom && liveSet.has(custom) ? [custom, ...liveChat] : liveChat;
        discovered = Array.from(new Set(prioritized)).slice(0, 3);
      } else if (provider.id === 'mistral') {
        const custom = (process.env.MISTRAL_MODEL || '').trim();
        const liveChat = rows
          .filter((m) => {
            const id = String(m?.id || '').trim();
            if (!id || m?.active === false) return false;
            return !NON_CHAT_MODEL_PATTERN.test(id);
          })
          .sort(
            (a, b) =>
              rankMistralChatModel(String(b.id || '')) -
              rankMistralChatModel(String(a.id || ''))
          )
          .map((m) => String(m.id).trim());

        const liveSet = new Set(liveChat);
        const prioritized = custom && liveSet.has(custom) ? [custom, ...liveChat] : liveChat;
        discovered = Array.from(new Set(prioritized)).slice(0, 3);
      } else if (provider.id === 'openrouter') {
        const custom = (process.env.OPENROUTER_MODEL || '').trim();
        const liveFree = rows
          .filter((m) => {
            const id = String(m?.id || '').trim();
            if (!id || id === 'openrouter/free') return false;
            if (NON_CHAT_MODEL_PATTERN.test(id)) return false;
            const isFreeSlug = id.endsWith(':free');
            const isZeroPrice =
              String(m?.pricing?.prompt ?? '') === '0' &&
              String(m?.pricing?.completion ?? '') === '0';
            if (!isFreeSlug && !isZeroPrice) return false;
            const outMods = m?.architecture?.output_modalities;
            if (Array.isArray(outMods) && outMods.length > 0 && !outMods.includes('text')) {
              return false;
            }
            const ctx = Number(m?.context_length || 0);
            return ctx === 0 || ctx >= 8192;
          })
          .sort(
            (a, b) =>
              rankOpenRouterFreeModel(String(b.id || ''), Number(b.context_length || 0)) -
              rankOpenRouterFreeModel(String(a.id || ''), Number(a.context_length || 0))
          )
          .map((m) => String(m.id).trim());

        const prioritized = [
          ...(custom ? [custom] : []),
          'openrouter/free',
          ...liveFree.slice(0, 3),
        ];
        discovered = Array.from(new Set(prioritized));
      }

      const finalModels = discovered.length > 0 ? discovered : null;
      discoveredModelsCache.set(provider.id, {
        models: finalModels,
        expiresAt: Date.now() + (finalModels ? MODEL_DISCOVERY_SUCCESS_TTL_MS : MODEL_DISCOVERY_FAILURE_TTL_MS),
      });
      return finalModels;
    } catch {
      discoveredModelsCache.set(provider.id, {
        models: null,
        expiresAt: Date.now() + MODEL_DISCOVERY_FAILURE_TTL_MS,
      });
      return null;
    } finally {
      inFlightModelDiscovery.delete(provider.id);
    }
  })();

  inFlightModelDiscovery.set(provider.id, discoveryTask);
  return await discoveryTask;
}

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
          : providerId === 'nvidia'
          ? 'NVIDIA NIM'
          : providerId === 'cohere'
          ? 'Cohere'
          : providerId === 'mistral'
          ? 'Mistral AI'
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
  discoveredModelsCache.clear();
  inFlightModelDiscovery.clear();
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
  const nvidiaProv = providers.find((p) => p.id === 'nvidia');
  const cohereProv = providers.find((p) => p.id === 'cohere');
  const mistralProv = providers.find((p) => p.id === 'mistral');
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
      descriptionAr: 'توليد نصي فائق السرعة عبر نماذج Groq المتاحة',
      descriptionEn: 'Ultra-fast text generation via active Groq models',
      modelHint: discoveredModelsCache.get('groq')?.models?.[0] || 'openai/gpt-oss-120b',
      available: Boolean(groqProv?.configured),
      inCooldown: Boolean(groqProv?.inCooldown),
    },
    {
      id: 'nvidia',
      providerId: 'nvidia',
      shortName: 'NVIDIA NIM',
      labelAr: 'NVIDIA NIM · مجاني بدون بطاقة',
      labelEn: 'NVIDIA NIM · Free No-Card',
      descriptionAr: 'نماذج قوية ومجانية بدون بطاقة بنكية (Llama 3.3 70B و Qwen)',
      descriptionEn: 'Free no-credit-card open models (Llama 3.3 70B & Qwen)',
      modelHint: discoveredModelsCache.get('nvidia')?.models?.[0] || 'meta/llama-3.3-70b-instruct',
      available: Boolean(nvidiaProv?.configured),
      inCooldown: Boolean(nvidiaProv?.inCooldown),
    },
    {
      id: 'cohere',
      providerId: 'cohere',
      shortName: 'Cohere',
      labelAr: 'Cohere · مجاني وعربي متقن',
      labelEn: 'Cohere · Free Trial · Strong Arabic',
      descriptionAr: 'مفتاح تجريبي مجاني بدون بطاقة بنكية مع إتقان عالٍ للغة العربية',
      descriptionEn: 'Free no-card trial key with strong Arabic educational writing',
      modelHint: discoveredModelsCache.get('cohere')?.models?.[0] || 'command-a-03-2025',
      available: Boolean(cohereProv?.configured),
      inCooldown: Boolean(cohereProv?.inCooldown),
    },
    {
      id: 'mistral',
      providerId: 'mistral',
      shortName: 'Mistral AI',
      labelAr: 'Mistral AI · بديل عربي قوي',
      labelEn: 'Mistral AI · Strong Multilingual',
      descriptionAr: 'توليد تعليمي مجاني متقن للغة العربية والإنجليزية والفرنسية',
      descriptionEn: 'Free multilingual generation strong in Arabic, English, and French',
      modelHint: discoveredModelsCache.get('mistral')?.models?.[0] || 'mistral-small-latest',
      available: Boolean(mistralProv?.configured),
      inCooldown: Boolean(mistralProv?.inCooldown),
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

type BackupProviderHttpError = Error & {
  httpStatus?: number;
  isPolicyBlocked?: boolean;
};

async function invokeOpenAiCompatibleProvider(
  provider: ProviderDefinition,
  apiKey: string,
  model: string,
  params: BackupProviderGenerationParams,
  timeoutMs: number,
  disableJsonMode = false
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

  const usingJsonMode = Boolean(params.expectJson && provider.supportsJsonMode && !disableJsonMode);
  if (usingJsonMode) {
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
    const bodySnippet = (await response.text().catch(() => '')).slice(0, 400);

    // Some OpenAI-compatible models reject strict json_object mode with HTTP 400; retry once without response_format
    if (
      response.status === 400 &&
      usingJsonMode &&
      /response_format|json_validate_failed|json_object|structured/i.test(bodySnippet)
    ) {
      return await invokeOpenAiCompatibleProvider(provider, apiKey, model, params, timeoutMs, true);
    }

    const err: BackupProviderHttpError = new Error(
      `Backup provider ${provider.id} HTTP ${response.status}`
    );
    err.httpStatus = response.status;
    if (
      response.status === 404 &&
      /data policy|privacy|guardrail|no endpoints found matching your/i.test(bodySnippet)
    ) {
      err.isPolicyBlocked = true;
    }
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
 * (Groq -> NVIDIA NIM -> Cohere -> Mistral -> OpenRouter Free -> OpenAI), dynamically discovering live model catalogs
 * and automatically skipping providers or models currently in quota/404 cooldown.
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

  // Prefer explicitly requested provider first ONLY if it is not already cooled down (or no healthy providers remain)
  const reqPref = params.preferredProviderId || getRequestPreferredAiAgent();
  const preferredEntry =
    reqPref === 'groq' ||
    reqPref === 'nvidia' ||
    reqPref === 'cohere' ||
    reqPref === 'mistral' ||
    reqPref === 'openrouter' ||
    reqPref === 'openai'
      ? configured.find((e) => e.provider.id === reqPref)
      : undefined;

  const healthy = configured.filter((e) => !isBackupProviderInCooldown(e.provider.id));
  const baseCandidates = healthy.length > 0 ? healthy : configured;
  const candidates =
    preferredEntry && (!isBackupProviderInCooldown(preferredEntry.provider.id) || healthy.length === 0)
      ? [preferredEntry, ...baseCandidates.filter((e) => e.provider.id !== preferredEntry.provider.id)]
      : baseCandidates;

  const totalBudgetMs = Math.max(24_000, Math.min(params.timeoutMs || 52_000, 60_000));
  const startedAllAt = Date.now();
  let lastError: unknown;
  let lastFailedProvider: Exclude<AiProviderId, 'gemini'> | undefined;
  let lastFailedModel: string | undefined;
  let lastFailedReason: string | undefined;

  for (const { provider, apiKey } of candidates) {
    // Live re-check so sibling concurrent requests honor a cooldown recorded moments ago
    if (candidates.length > 1 && isBackupProviderInCooldown(provider.id)) {
      continue;
    }

    const discovered = await discoverLiveModelsForProvider(provider, apiKey);
    const allModels = Array.from(
      new Set((discovered && discovered.length > 0 ? discovered : provider.getModels()).filter(Boolean))
    );
    const healthyModels = allModels.filter((m) => !isBackupModelInCooldown(provider.id, m));
    // Skip providers whose every model already 404'd recently if another configured candidate exists
    if (healthyModels.length === 0 && candidates.length > 1) {
      continue;
    }
    const models = healthyModels.length > 0 ? healthyModels : allModels;

    let attemptedModelCount = 0;
    let providerNotFoundCount = 0;
    let providerTimeoutCount = 0;

    for (const model of models) {
      // Live re-checks before each HTTP call prevent concurrent Promise.all tasks from hammering dead models
      if (candidates.length > 1 && isBackupProviderInCooldown(provider.id)) {
        break;
      }
      if (models.length > 1 && isBackupModelInCooldown(provider.id, model)) {
        continue;
      }

      const remainingMs = totalBudgetMs - (Date.now() - startedAllAt);
      if (remainingMs < 6_000 && lastError) {
        break;
      }
      const perModelCap =
        provider.id === 'openrouter' && model === 'openrouter/free' ? 24_000 : 28_000;
      const perModelTimeout = Math.min(perModelCap, Math.max(8_000, remainingMs));

      attemptedModelCount += 1;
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
        const httpErr = err as BackupProviderHttpError;
        const status = httpErr?.httpStatus;
        const reason = httpErr?.isPolicyBlocked
          ? 'http_404_policy_blocked'
          : `http_${status ?? 'network_or_timeout'}`;
        lastFailedProvider = provider.id;
        lastFailedModel = model;
        lastFailedReason = reason;

        // Log recoverable per-model probe failures as warnings rather than fatal error bursts
        logWarn('ai_backup_attempt_failed', {
          provider: provider.id,
          model,
          taskName: params.taskName,
          latencyMs: Date.now() - attemptStarted,
          reason,
        });

        if (status === 429) {
          setBackupProviderCooldown(provider.id, 15 * 60 * 1000);
          break; // Move directly to next provider in failover chain
        }
        if (status === 401 || status === 402 || status === 403) {
          setBackupProviderCooldown(provider.id, 60 * 60 * 1000);
          break; // Misconfigured key or insufficient credits — skip remaining models on this provider
        }
        if (status === 404 && httpErr?.isPolicyBlocked) {
          setBackupProviderCooldown(provider.id, 60 * 60 * 1000);
          break; // Account-wide privacy/data policy blocks all free endpoints on this provider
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

    if (
      attemptedModelCount > 0 &&
      providerNotFoundCount > 0 &&
      providerNotFoundCount >= attemptedModelCount
    ) {
      setBackupProviderCooldown(provider.id, 30 * 60 * 1000);
    } else if (
      attemptedModelCount > 0 &&
      providerTimeoutCount > 0 &&
      providerTimeoutCount >= attemptedModelCount
    ) {
      setBackupProviderCooldown(provider.id, 2 * 60 * 1000);
    }
  }

  if (!params.suppressFinalErrorLog) {
    logAiEvent({
      event: 'ai_error',
      provider: lastFailedProvider || 'backup_chain',
      model: lastFailedModel || 'all_exhausted',
      taskName: params.taskName,
      latencyMs: Date.now() - startedAllAt,
      reason: lastFailedReason || 'all_backup_providers_failed',
    });
  }

  throw lastError || new Error('503 UNAVAILABLE: All configured backup AI providers failed.');
}
