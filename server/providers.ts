import { GoogleGenAI, Type } from '@google/genai';
import type {
  ChatModelOption,
  CriteriaPolicy,
  EmbeddingModelOption,
  ModelSelectionState,
  ProviderId,
  ProviderStatusItem,
  RouteChoice,
  SummaryIndex,
} from '../src/types/indexing';

const GEMINI_CHAT_MODELS: ChatModelOption[] = [
  {
    id: 'gemini-3.1-flash-lite',
    provider: 'gemini',
    label: 'Gemini 3.1 Flash Lite',
    costTier: 'low',
    costNote: 'Lowest-cost Gemini tier',
    speedTier: 'fast',
    reasoningTier: 'standard',
    contextWindow: 1000000,
  },
  {
    id: 'gemini-4-hydrogen',
    provider: 'gemini',
    label: 'Gemini 4 Hydrogen',
    costTier: 'low',
    costNote: 'Balanced default (free-tier eligible)',
    speedTier: 'fast',
    reasoningTier: 'strong',
    contextWindow: 1000000,
  },
  {
    id: 'gemini-4-neon',
    provider: 'gemini',
    label: 'Gemini 4 Neon',
    costTier: 'high',
    costNote: 'Requires paid API key',
    speedTier: 'deep',
    reasoningTier: 'frontier',
    contextWindow: 1000000,
    requiresPaidKey: true,
  },
];

const GEMINI_EMBED_MODELS: EmbeddingModelOption[] = [
  {
    id: 'gemini-embedding-2',
    provider: 'gemini',
    label: 'Gemini Embedding 2 (768d)',
    dimensions: 768,
    costTier: 'low',
    costNote: 'Fast multimodal & text embeddings',
  },
];

const AICREDITS_DEFAULT_CHAT_MODELS: ChatModelOption[] = [
  {
    id: 'deepseek/deepseek-v4.1-flash',
    provider: 'aicredits',
    label: 'DeepSeek V4.1 Flash (via AICredits)',
    costTier: 'low',
    costNote: 'Budget high-throughput gateway model',
    speedTier: 'fast',
    reasoningTier: 'strong',
    contextWindow: 128000,
  },
  {
    id: 'openai/gpt-5-mini',
    provider: 'aicredits',
    label: 'OpenAI GPT-5 Mini (via AICredits)',
    costTier: 'low',
    costNote: 'Balanced OpenAI gateway model',
    speedTier: 'fast',
    reasoningTier: 'strong',
    contextWindow: 200000,
  },
  {
    id: 'anthropic/claude-sonnet-4',
    provider: 'aicredits',
    label: 'Claude Sonnet 4 (via AICredits)',
    costTier: 'medium',
    costNote: 'Strong structured reasoning',
    speedTier: 'balanced',
    reasoningTier: 'frontier',
    contextWindow: 200000,
  },
];

const AICREDITS_DEFAULT_EMBED_MODELS: EmbeddingModelOption[] = [
  {
    id: 'openai/text-embedding-3-small',
    provider: 'aicredits',
    label: 'text-embedding-3-small (via AICredits)',
    dimensions: 1536,
    costTier: 'low',
    costNote: 'Compact OpenAI-compatible vectors',
  },
];

const OLLAMA_DEFAULT_CHAT_MODELS: ChatModelOption[] = [
  {
    id: 'qwen2.5:3b',
    provider: 'ollama',
    label: 'Qwen 2.5 3B (example2.py default)',
    costTier: 'free',
    costNote: 'Zero API cost (local machine)',
    speedTier: 'balanced',
    reasoningTier: 'standard',
    contextWindow: 4096,
  },
  {
    id: 'llama3.2:latest',
    provider: 'ollama',
    label: 'Llama 3.2 Local',
    costTier: 'free',
    costNote: 'Zero API cost (local machine)',
    speedTier: 'fast',
    reasoningTier: 'strong',
    contextWindow: 8192,
  },
];

const OLLAMA_DEFAULT_EMBED_MODELS: EmbeddingModelOption[] = [
  {
    id: 'nomic-embed-text',
    provider: 'ollama',
    label: 'nomic-embed-text (example2.py default)',
    dimensions: 768,
    costTier: 'free',
    costNote: 'Zero API cost (local machine)',
    queryInstruction: 'search_query:',
    textInstruction: 'search_document:',
  },
];

const OPENAI_DEFAULT_CHAT_MODELS: ChatModelOption[] = [
  {
    id: 'gpt-4o-mini',
    provider: 'openai',
    label: 'GPT-4o Mini',
    costTier: 'low',
    costNote: 'Low-cost OpenAI-compatible tier',
    speedTier: 'fast',
    reasoningTier: 'strong',
    contextWindow: 128000,
  },
];

const OPENAI_DEFAULT_EMBED_MODELS: EmbeddingModelOption[] = [
  {
    id: 'text-embedding-3-small',
    provider: 'openai',
    label: 'text-embedding-3-small',
    dimensions: 1536,
    costTier: 'low',
    costNote: '1536-dim OpenAI embeddings',
  },
];

let cachedAiCreditsModels: { fetchedAt: number; models: ChatModelOption[]; embeds: EmbeddingModelOption[] } | null = null;

export function validateSafeHttpUrl(rawUrl: string, allowLoopback: boolean): string {
  const trimmed = rawUrl.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are permitted.');
  }
  const host = parsed.hostname.toLowerCase();
  if (host === '169.254.169.254' || host === 'metadata.google.internal') {
    throw new Error('Cloud metadata endpoints are blocked.');
  }
  if (!allowLoopback && (host === 'localhost' || host === '127.0.0.1' || host === '::1')) {
    throw new Error('Loopback host is not allowed for this remote gateway.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getAiCreditsConfig(overrideBaseUrl?: string) {
  const apiKey = process.env.AICREDIT_API_KEY?.trim();
  const rawBase = overrideBaseUrl?.trim() || process.env.AICREDIT_BASE_URL?.trim() || 'https://api.aicredits.in/v1';
  const baseUrl = validateSafeHttpUrl(rawBase, false);
  return { apiKey, baseUrl, configured: Boolean(apiKey) };
}

function getOpenAiConfig(overrideBaseUrl?: string) {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const rawBase = overrideBaseUrl?.trim() || process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1';
  const baseUrl = validateSafeHttpUrl(rawBase, true);
  return { apiKey, baseUrl, configured: Boolean(apiKey) };
}

function getOllamaBaseUrl(overrideBaseUrl?: string): string {
  const rawBase = overrideBaseUrl?.trim() || process.env.OLLAMA_BASE_URL?.trim() || 'http://localhost:11434';
  return validateSafeHttpUrl(rawBase, true);
}

async function fetchAiCreditsCatalog(baseUrl: string, apiKey: string): Promise<{
  models: ChatModelOption[];
  embeds: EmbeddingModelOption[];
}> {
  if (cachedAiCreditsModels && Date.now() - cachedAiCreditsModels.fetchedAt < 60_000) {
    return { models: cachedAiCreditsModels.models, embeds: cachedAiCreditsModels.embeds };
  }

  try {
    const res = await fetch(`${baseUrl}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      return { models: AICREDITS_DEFAULT_CHAT_MODELS, embeds: AICREDITS_DEFAULT_EMBED_MODELS };
    }
    const data = (await res.json()) as { data?: Array<{ id: string }> };
    const rows = Array.isArray(data.data) ? data.data : [];
    const embeds: EmbeddingModelOption[] = [];
    const chats: ChatModelOption[] = [];

    for (const item of rows.slice(0, 40)) {
      const id = item.id;
      if (!id) continue;
      if (id.includes('embed')) {
        embeds.push({
          id,
          provider: 'aicredits',
          label: `${id} (AICredits)`,
          dimensions: id.includes('large') ? 3072 : 1536,
          costTier: 'low',
          costNote: 'AICredits catalog embedding model',
        });
      } else {
        const lower = id.toLowerCase();
        const isBudget = lower.includes('flash') || lower.includes('mini') || lower.includes('lite');
        const isFrontier = lower.includes('opus') || lower.includes('pro') || lower.includes('sonnet') || lower.includes('gpt-5') || lower.includes('gpt-6');
        chats.push({
          id,
          provider: 'aicredits',
          label: `${id} (AICredits)`,
          costTier: isBudget ? 'low' : isFrontier ? 'high' : 'medium',
          costNote: 'Live AICredits catalog model',
          speedTier: isBudget ? 'fast' : 'balanced',
          reasoningTier: isFrontier ? 'frontier' : 'strong',
          contextWindow: 128000,
        });
      }
    }

    const finalChats = chats.length > 0 ? chats : AICREDITS_DEFAULT_CHAT_MODELS;
    const finalEmbeds = embeds.length > 0 ? embeds : AICREDITS_DEFAULT_EMBED_MODELS;
    cachedAiCreditsModels = { fetchedAt: Date.now(), models: finalChats, embeds: finalEmbeds };
    return { models: finalChats, embeds: finalEmbeds };
  } catch {
    return { models: AICREDITS_DEFAULT_CHAT_MODELS, embeds: AICREDITS_DEFAULT_EMBED_MODELS };
  }
}

async function probeOllama(baseUrl: string): Promise<{
  reachable: boolean;
  chatModels: ChatModelOption[];
  embedModels: EmbeddingModelOption[];
}> {
  try {
    const res = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(1800) });
    if (!res.ok) {
      return { reachable: false, chatModels: OLLAMA_DEFAULT_CHAT_MODELS, embedModels: OLLAMA_DEFAULT_EMBED_MODELS };
    }
    const payload = (await res.json()) as { models?: Array<{ name: string }> };
    const tags = Array.isArray(payload.models) ? payload.models.map((m) => m.name) : [];
    const chats: ChatModelOption[] = [];
    const embeds: EmbeddingModelOption[] = [];
    for (const name of tags) {
      if (name.includes('embed')) {
        embeds.push({
          id: name,
          provider: 'ollama',
          label: `${name} (Local Ollama)`,
          dimensions: 768,
          costTier: 'free',
          costNote: 'Zero API cost (local machine)',
          queryInstruction: 'search_query:',
          textInstruction: 'search_document:',
        });
      } else {
        chats.push({
          id: name,
          provider: 'ollama',
          label: `${name} (Local Ollama)`,
          costTier: 'free',
          costNote: 'Zero API cost (local machine)',
          speedTier: 'balanced',
          reasoningTier: 'standard',
          contextWindow: 8192,
        });
      }
    }
    return {
      reachable: true,
      chatModels: chats.length > 0 ? chats : OLLAMA_DEFAULT_CHAT_MODELS,
      embedModels: embeds.length > 0 ? embeds : OLLAMA_DEFAULT_EMBED_MODELS,
    };
  } catch {
    return {
      reachable: false,
      chatModels: OLLAMA_DEFAULT_CHAT_MODELS,
      embedModels: OLLAMA_DEFAULT_EMBED_MODELS,
    };
  }
}

export async function getProvidersStatus(options?: {
  aicreditsBaseUrl?: string;
  ollamaBaseUrl?: string;
  openaiBaseUrl?: string;
}): Promise<ProviderStatusItem[]> {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
  const aiCredits = getAiCreditsConfig(options?.aicreditsBaseUrl);
  const openAi = getOpenAiConfig(options?.openaiBaseUrl);
  const ollamaUrl = getOllamaBaseUrl(options?.ollamaBaseUrl);

  const [aiCatalog, ollamaProbe] = await Promise.all([
    aiCredits.configured && aiCredits.apiKey
      ? fetchAiCreditsCatalog(aiCredits.baseUrl, aiCredits.apiKey)
      : Promise.resolve({ models: AICREDITS_DEFAULT_CHAT_MODELS, embeds: AICREDITS_DEFAULT_EMBED_MODELS }),
    probeOllama(ollamaUrl),
  ]);

  return [
    {
      id: 'gemini',
      name: 'Google Gemini',
      configured: hasGemini,
      reachable: hasGemini,
      note: hasGemini
        ? 'Server-side GEMINI_API_KEY active via @google/genai'
        : 'Set GEMINI_API_KEY in Settings > Secrets or .env',
      chatModels: GEMINI_CHAT_MODELS,
      embeddingModels: GEMINI_EMBED_MODELS,
    },
    {
      id: 'aicredits',
      name: 'AICredits API Gateway',
      configured: aiCredits.configured,
      reachable: aiCredits.configured,
      baseUrl: aiCredits.baseUrl,
      note: aiCredits.configured
        ? `Connected to ${aiCredits.baseUrl}`
        : 'Set AICREDIT_API_KEY in server environment (.env) to enable',
      chatModels: aiCatalog.models,
      embeddingModels: aiCatalog.embeds,
    },
    {
      id: 'ollama',
      name: 'Local Ollama (Windows / Desktop)',
      configured: ollamaProbe.reachable,
      reachable: ollamaProbe.reachable,
      baseUrl: ollamaUrl,
      note: ollamaProbe.reachable
        ? `Ollama reachable at ${ollamaUrl}`
        : `Run "ollama serve" locally at ${ollamaUrl} for zero-cost offline execution`,
      chatModels: ollamaProbe.chatModels,
      embeddingModels: ollamaProbe.embedModels,
    },
    {
      id: 'openai',
      name: 'OpenAI-Compatible Endpoint',
      configured: openAi.configured,
      reachable: openAi.configured,
      baseUrl: openAi.baseUrl,
      note: openAi.configured
        ? `Configured for ${openAi.baseUrl}`
        : 'Optional: set OPENAI_API_KEY in server environment (.env)',
      chatModels: OPENAI_DEFAULT_CHAT_MODELS,
      embeddingModels: OPENAI_DEFAULT_EMBED_MODELS,
    },
  ];
}

export function resolveSelectionByPolicy(
  policy: CriteriaPolicy,
  providers: ProviderStatusItem[],
  current?: Partial<ModelSelectionState>,
): ModelSelectionState {
  const gemini = providers.find((p) => p.id === 'gemini');
  const aicredits = providers.find((p) => p.id === 'aicredits');
  const ollama = providers.find((p) => p.id === 'ollama');
  const openai = providers.find((p) => p.id === 'openai');

  if (policy === 'manual' && current?.chatProvider && current.chatModel && current.embedProvider && current.embedModel) {
    return {
      policy,
      chatProvider: current.chatProvider,
      chatModel: current.chatModel,
      embedProvider: current.embedProvider,
      embedModel: current.embedModel,
      dimensions: current.dimensions ?? 768,
    };
  }

  if (policy === 'local_free') {
    const chatModel = ollama?.chatModels[0]?.id ?? 'qwen2.5:3b';
    const embedOpt = ollama?.embeddingModels[0];
    return {
      policy,
      chatProvider: 'ollama',
      chatModel,
      embedProvider: 'ollama',
      embedModel: embedOpt?.id ?? 'nomic-embed-text',
      dimensions: embedOpt?.dimensions ?? 768,
    };
  }

  if (policy === 'lowest_cost') {
    if (ollama?.reachable) {
      return {
        policy,
        chatProvider: 'ollama',
        chatModel: ollama.chatModels[0]?.id ?? 'qwen2.5:3b',
        embedProvider: 'ollama',
        embedModel: ollama.embeddingModels[0]?.id ?? 'nomic-embed-text',
        dimensions: ollama.embeddingModels[0]?.dimensions ?? 768,
      };
    }
    if (gemini?.configured) {
      return {
        policy,
        chatProvider: 'gemini',
        chatModel: 'gemini-3.1-flash-lite',
        embedProvider: 'gemini',
        embedModel: 'gemini-embedding-2',
        dimensions: 768,
      };
    }
    if (aicredits?.configured) {
      return {
        policy,
        chatProvider: 'aicredits',
        chatModel: aicredits.chatModels[0]?.id ?? 'deepseek/deepseek-v4.1-flash',
        embedProvider: 'aicredits',
        embedModel: aicredits.embeddingModels[0]?.id ?? 'openai/text-embedding-3-small',
        dimensions: aicredits.embeddingModels[0]?.dimensions ?? 1536,
      };
    }
  }

  if (policy === 'highest_reasoning') {
    if (aicredits?.configured) {
      const top = aicredits.chatModels.find((m) => m.reasoningTier === 'frontier') ?? aicredits.chatModels[0];
      return {
        policy,
        chatProvider: 'aicredits',
        chatModel: top?.id ?? 'anthropic/claude-sonnet-4',
        embedProvider: gemini?.configured ? 'gemini' : 'aicredits',
        embedModel: gemini?.configured ? 'gemini-embedding-2' : (aicredits.embeddingModels[0]?.id ?? 'openai/text-embedding-3-small'),
        dimensions: gemini?.configured ? 768 : (aicredits.embeddingModels[0]?.dimensions ?? 1536),
      };
    }
    if (gemini?.configured) {
      return {
        policy,
        chatProvider: 'gemini',
        chatModel: 'gemini-4-neon',
        embedProvider: 'gemini',
        embedModel: 'gemini-embedding-2',
        dimensions: 768,
      };
    }
  }

  // Balanced default
  if (gemini?.configured) {
    return {
      policy,
      chatProvider: 'gemini',
      chatModel: 'gemini-4-hydrogen',
      embedProvider: 'gemini',
      embedModel: 'gemini-embedding-2',
      dimensions: 768,
    };
  }
  if (aicredits?.configured) {
    return {
      policy,
      chatProvider: 'aicredits',
      chatModel: aicredits.chatModels[0]?.id ?? 'openai/gpt-5-mini',
      embedProvider: 'aicredits',
      embedModel: aicredits.embeddingModels[0]?.id ?? 'openai/text-embedding-3-small',
      dimensions: aicredits.embeddingModels[0]?.dimensions ?? 1536,
    };
  }
  if (openai?.configured) {
    return {
      policy,
      chatProvider: 'openai',
      chatModel: 'gpt-4o-mini',
      embedProvider: 'openai',
      embedModel: 'text-embedding-3-small',
      dimensions: 1536,
    };
  }

  return {
    policy,
    chatProvider: 'gemini',
    chatModel: 'gemini-4-hydrogen',
    embedProvider: 'gemini',
    embedModel: 'gemini-embedding-2',
    dimensions: 768,
  };
}

function getOpenAiCompatEndpoint(provider: ProviderId, overrides?: { aicreditsBaseUrl?: string; openaiBaseUrl?: string }) {
  if (provider === 'aicredits') {
    const cfg = getAiCreditsConfig(overrides?.aicreditsBaseUrl);
    if (!cfg.apiKey) {
      throw new Error('AICREDIT_API_KEY is not set in the server environment (.env or Secrets).');
    }
    return { baseUrl: cfg.baseUrl, apiKey: cfg.apiKey };
  }
  const cfg = getOpenAiConfig(overrides?.openaiBaseUrl);
  if (!cfg.apiKey) {
    throw new Error('OPENAI_API_KEY is not set in the server environment (.env or Secrets).');
  }
  return { baseUrl: cfg.baseUrl, apiKey: cfg.apiKey };
}

interface ParsedGeminiError {
  code?: number;
  status?: string;
  message: string;
  isDailyQuota: boolean;
  isPerMinuteQuota: boolean;
  isTransient: boolean;
  retryDelayMs?: number;
}

function parseGeminiErrorInfo(err: unknown): ParsedGeminiError {
  const raw = err instanceof Error ? err.message : String(err);
  let code: number | undefined;
  let status: string | undefined;
  let message = raw;
  const quotaIds: string[] = [];
  let retryDelayMs: number | undefined;

  try {
    const startIdx = raw.indexOf('{');
    if (startIdx >= 0) {
      const jsonObj = JSON.parse(raw.slice(startIdx)) as {
        error?: {
          code?: number;
          status?: string;
          message?: string;
          details?: Array<{
            '@type'?: string;
            retryDelay?: string;
            violations?: Array<{ quotaId?: string; description?: string }>;
          }>;
        };
      };
      if (jsonObj.error) {
        code = jsonObj.error.code;
        status = jsonObj.error.status;
        if (jsonObj.error.message) {
          message = jsonObj.error.message.split('\n')[0].trim();
        }
        for (const d of jsonObj.error.details ?? []) {
          if (typeof d.retryDelay === 'string') {
            const sec = parseFloat(d.retryDelay.replace(/s$/i, ''));
            if (Number.isFinite(sec) && sec > 0) {
              retryDelayMs = Math.ceil(sec * 1000);
            }
          }
          for (const v of d.violations ?? []) {
            if (v.quotaId) quotaIds.push(v.quotaId);
          }
        }
      }
    }
  } catch {
    // keep regex fallback
  }

  if (!retryDelayMs) {
    const match = raw.match(/Please retry in\s+([0-9.]+)s/i);
    if (match) {
      const sec = parseFloat(match[1]);
      if (Number.isFinite(sec) && sec > 0) {
        retryDelayMs = Math.ceil(sec * 1000);
      }
    }
  }

  const lower = raw.toLowerCase();
  const isDailyQuota =
    quotaIds.some((id) => id.includes('PerDay')) ||
    lower.includes('per day') ||
    lower.includes('requestsperday');
  const isPerMinuteQuota =
    quotaIds.some((id) => id.includes('PerMinute')) ||
    lower.includes('per minute') ||
    lower.includes('requestsperminute');
  const isRateLimit = code === 429 || status === 'RESOURCE_EXHAUSTED' || raw.includes('429');
  const isServerUnavailable = code === 503 || status === 'UNAVAILABLE' || raw.includes('503');

  return {
    code,
    status,
    message,
    isDailyQuota,
    isPerMinuteQuota,
    isTransient: !isDailyQuota && (isRateLimit || isServerUnavailable),
    retryDelayMs,
  };
}

async function withGeminiRetry<T>(
  fn: () => Promise<T>,
  options?: { maxAttempts?: number; modelHint?: string },
): Promise<T> {
  const maxAttempts = options?.maxAttempts ?? 3;
  const modelHint = options?.modelHint || 'Gemini';

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const info = parseGeminiErrorInfo(err);
      if (info.isDailyQuota) {
        throw new Error(
          `Gemini daily free-tier quota exceeded for ${modelHint}. Pick another model or provider in the UI (e.g., Gemini 3.1 Flash Lite, AICredits, or Local Ollama) or configure a paid GEMINI_API_KEY.`,
        );
      }

      if (!info.isTransient || attempt === maxAttempts - 1) {
        if (info.code === 429 || info.status === 'RESOURCE_EXHAUSTED') {
          throw new Error(
            `Gemini rate limit reached for ${modelHint}: ${info.message}. Wait ~1 minute, increase Chunk Size, or switch models in the UI.`,
          );
        }
        throw err instanceof Error ? err : new Error(info.message);
      }

      let delayMs = 800 * Math.pow(2, attempt);
      if (info.retryDelayMs) {
        delayMs = Math.min(Math.max(info.retryDelayMs + 2000, 5000), 75_000);
      } else if (info.code === 429 || info.status === 'RESOURCE_EXHAUSTED' || info.isPerMinuteQuota) {
        delayMs = Math.min(20_000 * (attempt + 1), 65_000);
      }

      console.warn(
        `[Gemini] Rate-limited/unavailable on ${modelHint} (attempt ${attempt + 1}/${maxAttempts}). Retrying in ${Math.round(delayMs / 1000)}s...`,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw new Error(`Gemini request failed for ${modelHint}.`);
}

export async function generateText(params: {
  provider: ProviderId;
  model: string;
  systemInstruction: string;
  prompt: string;
  overrides?: { aicreditsBaseUrl?: string; ollamaBaseUrl?: string; openaiBaseUrl?: string };
}): Promise<string> {
  if (params.provider === 'gemini') {
    const ai = getGeminiClient();
    const modelName = params.model || 'gemini-4-hydrogen';
    const response = await withGeminiRetry(
      () =>
        ai.models.generateContent({
          model: modelName,
          contents: params.prompt,
          config: {
            systemInstruction: params.systemInstruction,
          },
        }),
      { modelHint: modelName },
    );
    return (response.text ?? '').trim();
  }

  if (params.provider === 'ollama') {
    const baseUrl = getOllamaBaseUrl(params.overrides?.ollamaBaseUrl);
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: params.model || 'qwen2.5:3b',
        stream: false,
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content: params.prompt },
        ],
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Ollama chat error (${res.status}): ${errText}`);
    }
    const data = (await res.json()) as { message?: { content?: string } };
    return (data.message?.content ?? '').trim();
  }

  const { baseUrl, apiKey } = getOpenAiCompatEndpoint(params.provider, params.overrides);
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: params.model,
      messages: [
        { role: 'system', content: params.systemInstruction },
        { role: 'user', content: params.prompt },
      ],
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`${params.provider} chat error (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return (data.choices?.[0]?.message?.content ?? '').trim();
}

export async function generateSummaryIndex(params: {
  provider: ProviderId;
  model: string;
  fileName: string;
  chunks: Array<{ id: string; index: number; text: string }>;
  overrides?: { aicreditsBaseUrl?: string; ollamaBaseUrl?: string; openaiBaseUrl?: string };
}): Promise<SummaryIndex> {
  const joinedPreview = params.chunks
    .map((c) => `[Chunk ${c.id}]:\n${c.text.slice(0, 1400)}`)
    .join('\n\n---\n\n')
    .slice(0, 32000);

  if (params.provider === 'gemini') {
    const ai = getGeminiClient();
    const modelName = params.model || 'gemini-4-hydrogen';
    const response = await withGeminiRetry(
      () =>
        ai.models.generateContent({
          model: modelName,
          contents: `Analyze the document "${params.fileName}" segmented into chunks below and build a hierarchical Summary Index.\n\n${joinedPreview}`,
          config: {
          systemInstruction:
            'You construct crisp, factual SummaryIndex structures for RAG retrieval. Ground every statement in the provided text and cite exact chunk IDs.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              documentType: { type: Type.STRING, description: 'Document category, e.g., Resume / CV, Technical Spec, Runbook, Code Module' },
              executiveSummary: { type: Type.STRING, description: 'Concise 2-4 sentence executive abstract of the whole file.' },
              treeSummary: { type: Type.STRING, description: 'Tree-summarized synthesis combining all sections for SummaryIndex queries.' },
              keyThemes: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 6 concise topic labels.',
              },
              sections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    summary: { type: Type.STRING },
                    keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                    chunkIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['title', 'summary', 'keywords', 'chunkIds'],
                },
              },
            },
            required: ['documentType', 'executiveSummary', 'treeSummary', 'keyThemes', 'sections'],
          },
          },
        }),
      { modelHint: modelName },
    );

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      documentType?: string;
      executiveSummary?: string;
      treeSummary?: string;
      keyThemes?: string[];
      sections?: Array<{ title: string; summary: string; keywords: string[]; chunkIds: string[] }>;
    };

    return {
      documentType: parsed.documentType || 'Document',
      executiveSummary: parsed.executiveSummary || 'Summary generated from indexed chunks.',
      treeSummary: parsed.treeSummary || parsed.executiveSummary || '',
      keyThemes: Array.isArray(parsed.keyThemes) ? parsed.keyThemes.slice(0, 8) : [],
      sections: (Array.isArray(parsed.sections) ? parsed.sections : []).map((s, idx) => ({
        id: `sec-${idx + 1}`,
        title: s.title || `Section ${idx + 1}`,
        summary: s.summary || '',
        keywords: Array.isArray(s.keywords) ? s.keywords : [],
        chunkIds: Array.isArray(s.chunkIds) && s.chunkIds.length > 0 ? s.chunkIds : [params.chunks[0]?.id ?? 'chunk-0'],
      })),
      generatedAt: new Date().toISOString(),
      modelUsed: params.model,
      providerUsed: params.provider,
    };
  }

  // OpenAI-compatible (AICredits, OpenAI) or Ollama JSON prompt
  const rawJson = await generateText({
    provider: params.provider,
    model: params.model,
    systemInstruction:
      'Return ONLY valid JSON matching {"documentType": string, "executiveSummary": string, "treeSummary": string, "keyThemes": string[], "sections": [{"title": string, "summary": string, "keywords": string[], "chunkIds": string[]}]}. No markdown fences.',
    prompt: `Document: ${params.fileName}\n\nChunks:\n${joinedPreview}`,
    overrides: params.overrides,
  });

  const cleaned = rawJson.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned) as {
    documentType?: string;
    executiveSummary?: string;
    treeSummary?: string;
    keyThemes?: string[];
    sections?: Array<{ title: string; summary: string; keywords: string[]; chunkIds: string[] }>;
  };

  return {
    documentType: parsed.documentType || 'Document',
    executiveSummary: parsed.executiveSummary || '',
    treeSummary: parsed.treeSummary || parsed.executiveSummary || '',
    keyThemes: Array.isArray(parsed.keyThemes) ? parsed.keyThemes : [],
    sections: (Array.isArray(parsed.sections) ? parsed.sections : []).map((s, idx) => ({
      id: `sec-${idx + 1}`,
      title: s.title || `Section ${idx + 1}`,
      summary: s.summary || '',
      keywords: Array.isArray(s.keywords) ? s.keywords : [],
      chunkIds: Array.isArray(s.chunkIds) && s.chunkIds.length > 0 ? s.chunkIds : [params.chunks[0]?.id ?? 'chunk-0'],
    })),
    generatedAt: new Date().toISOString(),
    modelUsed: params.model,
    providerUsed: params.provider,
  };
}

export async function generateRouteChoice(params: {
  provider: ProviderId;
  model: string;
  query: string;
  collectionDescription: string;
  overrides?: { aicreditsBaseUrl?: string; ollamaBaseUrl?: string; openaiBaseUrl?: string };
}): Promise<RouteChoice> {
  const promptText = `Choose exactly one of these 2 options for the question.
(1) summary_tool: Useful for summarization questions, holistic document overviews, or evaluating overall profiles/themes (${params.collectionDescription}).
(2) vector_tool: Useful for retrieving specific facts, entities, qualifications, metrics, dates, or cross-document technical details from ChromaDB.

Question: ${params.query}
Return option index (1 or 2) and a concise reason.`;

  if (params.provider === 'gemini') {
    const ai = getGeminiClient();
    const modelName = params.model || 'gemini-4-hydrogen';
    const response = await withGeminiRetry(
      () =>
        ai.models.generateContent({
          model: modelName,
          contents: promptText,
          config: {
            systemInstruction: 'You are a LlamaIndex PydanticSingleSelector routing between Tool 1 (summary_tool) and Tool 2 (vector_tool).',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                index: { type: Type.INTEGER, description: '1 for summary_tool, 2 for vector_tool' },
                reason: { type: Type.STRING, description: 'Short 1-sentence reason for selecting this tool.' },
              },
              required: ['index', 'reason'],
            },
          },
        }),
      { modelHint: modelName },
    );
    const parsed = JSON.parse((response.text ?? '{}').trim()) as { index?: number; reason?: string };
    const index: 1 | 2 = parsed.index === 1 ? 1 : 2;
    return {
      index,
      toolName: index === 1 ? 'summary_tool' : 'vector_tool',
      reason: parsed.reason || (index === 1 ? 'Holistic summary request routed to SummaryIndex.' : 'Specific factual lookup routed to Chroma VectorStoreIndex.'),
    };
  }

  const raw = await generateText({
    provider: params.provider,
    model: params.model,
    systemInstruction: 'Return ONLY JSON: {"index": 1 | 2, "reason": "short sentence"}. No markdown.',
    prompt: promptText,
    overrides: params.overrides,
  });
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned) as { index?: number; reason?: string };
  const index: 1 | 2 = parsed.index === 1 ? 1 : 2;
  return {
    index,
    toolName: index === 1 ? 'summary_tool' : 'vector_tool',
    reason: parsed.reason || 'Routed based on query intent.',
  };
}

export async function generateRagReasoningAnswer(params: {
  provider: ProviderId;
  model: string;
  query: string;
  toolName: 'summary_tool' | 'vector_tool';
  contextBlocks: Array<{ id: string; fileName: string; recordType: string; text: string }>;
  overrides?: { aicreditsBaseUrl?: string; ollamaBaseUrl?: string; openaiBaseUrl?: string };
}): Promise<{ answer: string; reasoningSteps: string[] }> {
  const formattedContext = params.contextBlocks
    .map((b) => `[${b.id} | ${b.fileName} | ${b.recordType}]\n${b.text}`)
    .join('\n\n---\n\n');

  const promptText = `Query: ${params.query}
Selected Tool: ${params.toolName}

Retrieved Context:
${formattedContext}

Synthesize a clear, accurate answer grounded ONLY in the retrieved context above. Cite specific node IDs and filenames where relevant, and list 2-4 concise reasoning steps showing how evidence connects across the retrieved nodes.`;

  if (params.provider === 'gemini') {
    const ai = getGeminiClient();
    const modelName = params.model || 'gemini-4-hydrogen';
    const response = await withGeminiRetry(
      () =>
        ai.models.generateContent({
          model: modelName,
          contents: promptText,
          config: {
            systemInstruction: 'You are a grounded RAG reasoning synthesizer. Never fabricate facts outside the provided context.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                answer: { type: Type.STRING },
                reasoningSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['answer', 'reasoningSteps'],
            },
          },
        }),
      { modelHint: modelName },
    );
    const parsed = JSON.parse((response.text ?? '{}').trim()) as { answer?: string; reasoningSteps?: string[] };
    return {
      answer: parsed.answer || 'No grounded answer could be generated.',
      reasoningSteps: Array.isArray(parsed.reasoningSteps) ? parsed.reasoningSteps : [],
    };
  }

  const raw = await generateText({
    provider: params.provider,
    model: params.model,
    systemInstruction:
      'Return ONLY JSON: {"answer": string, "reasoningSteps": string[]}. Ground strictly in the provided context.',
    prompt: promptText,
    overrides: params.overrides,
  });
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    const parsed = JSON.parse(cleaned) as { answer?: string; reasoningSteps?: string[] };
    return {
      answer: parsed.answer || cleaned,
      reasoningSteps: Array.isArray(parsed.reasoningSteps) ? parsed.reasoningSteps : [],
    };
  } catch {
    return { answer: cleaned, reasoningSteps: [] };
  }
}

export async function embedTexts(params: {
  provider: ProviderId;
  model: string;
  texts: string[];
  mode: 'document' | 'query';
  dimensions?: number;
  overrides?: { aicreditsBaseUrl?: string; ollamaBaseUrl?: string; openaiBaseUrl?: string };
}): Promise<number[][]> {
  if (params.texts.length === 0) return [];

  if (params.provider === 'gemini') {
    const ai = getGeminiClient();
    const embedModelName = params.model || 'gemini-embedding-2';
    const vectors: number[][] = [];
    const batchSize = 20;
    for (let i = 0; i < params.texts.length; i += batchSize) {
      const slice = params.texts.slice(i, i + batchSize);
      const result = await withGeminiRetry(
        () =>
          ai.models.embedContent({
            model: embedModelName,
            contents: slice.map((text) => ({ parts: [{ text }] })),
            config: {
              outputDimensionality: params.dimensions ?? 768,
              taskType: params.mode === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT',
            },
          }),
        { maxAttempts: 6, modelHint: embedModelName },
      );
      const embeddings = result.embeddings ?? [];
      for (const emb of embeddings) {
        if (Array.isArray(emb.values)) {
          vectors.push(emb.values);
        }
      }
    }
    if (vectors.length !== params.texts.length) {
      throw new Error(`Expected ${params.texts.length} embeddings from Gemini, received ${vectors.length}.`);
    }
    return vectors;
  }

  if (params.provider === 'ollama') {
    const baseUrl = getOllamaBaseUrl(params.overrides?.ollamaBaseUrl);
    const prefix = params.mode === 'query' ? 'search_query: ' : 'search_document: ';
    const prefixed = params.texts.map((t) => (params.model.includes('nomic') ? `${prefix}${t}` : t));

    const res = await fetch(`${baseUrl}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: params.model || 'nomic-embed-text',
        input: prefixed,
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Ollama embed error (${res.status}): ${errText}`);
    }
    const data = (await res.json()) as { embeddings?: number[][] };
    if (!Array.isArray(data.embeddings) || data.embeddings.length !== params.texts.length) {
      throw new Error('Ollama returned invalid embedding array.');
    }
    return data.embeddings;
  }

  const { baseUrl, apiKey } = getOpenAiCompatEndpoint(params.provider, params.overrides);
  const res = await fetch(`${baseUrl}/embeddings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: params.model,
      input: params.texts,
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`${params.provider} embeddings error (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { data?: Array<{ index: number; embedding: number[] }> };
  const sorted = (data.data ?? []).sort((a, b) => a.index - b.index).map((d) => d.embedding);
  if (sorted.length !== params.texts.length) {
    throw new Error(`${params.provider} returned ${sorted.length} vectors for ${params.texts.length} texts.`);
  }
  return sorted;
}
