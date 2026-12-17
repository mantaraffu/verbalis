import 'dotenv/config';

export type AnalysisProvider = 'openai' | 'groq' | 'openrouter' | 'ollama' | 'custom';
export type SttProvider = 'openai' | 'groq' | 'custom' | 'browser';

export interface AnalysisConfig {
  provider: AnalysisProvider | 'local';
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  active: boolean;
  label: string;
  reason?: string;
}

export interface SttConfig {
  provider: SttProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
  active: boolean;
  label: string;
  reason?: string;
}

const AI_DEFAULTS: Record<AnalysisProvider, { baseUrl: string; model: string; needsKey: boolean; label: string }> = {
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', needsKey: true, label: 'OpenAI' },
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    needsKey: true,
    label: 'Groq',
  },
  openrouter: {
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    needsKey: true,
    label: 'OpenRouter',
  },
  ollama: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'llama3.1', needsKey: false, label: 'Ollama (locale)' },
  custom: { baseUrl: '', model: '', needsKey: false, label: 'Endpoint personalizzato' },
};

const STT_DEFAULTS: Record<Exclude<SttProvider, 'browser'>, { baseUrl: string; model: string; label: string }> = {
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'whisper-1', label: 'OpenAI Whisper' },
  groq: { baseUrl: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3-turbo', label: 'Groq Whisper' },
  custom: { baseUrl: '', model: 'whisper-1', label: 'Whisper personalizzato' },
};

function env(name: string): string {
  return (process.env[name] ?? '').trim();
}

function parseProvider(): AnalysisProvider | 'local' {
  const raw = env('AI_PROVIDER').toLowerCase();
  if (!raw) return env('AI_API_KEY') ? 'openai' : 'local';
  if (raw === 'local' || raw === 'none' || raw === 'off') return 'local';
  if (raw in AI_DEFAULTS) return raw as AnalysisProvider;
  return 'local';
}

function resolveAnalysisConfig(): AnalysisConfig {
  const provider = parseProvider();
  if (provider === 'local') {
    return {
      provider: 'local',
      baseUrl: '',
      apiKey: '',
      model: '',
      timeoutMs: 45000,
      active: false,
      label: 'Analisi locale (euristica)',
      reason: 'Nessun provider AI configurato: viene usato il motore locale a regole, chiaramente etichettato.',
    };
  }

  const defaults = AI_DEFAULTS[provider];
  const baseUrl = (env('AI_BASE_URL') || defaults.baseUrl).replace(/\/+$/, '');
  const model = env('AI_MODEL') || defaults.model;
  const apiKey = env('AI_API_KEY');
  const timeoutMs = Number(env('AI_TIMEOUT_MS')) || 45000;
  const configured = Boolean(baseUrl && model);
  const keyOk = !defaults.needsKey || Boolean(apiKey);
  const active = configured && keyOk;

  return {
    provider,
    baseUrl,
    apiKey,
    model,
    timeoutMs,
    active,
    label: active ? `${defaults.label} · ${model}` : 'Analisi locale (euristica)',
    reason: active
      ? undefined
      : !keyOk
        ? `AI_API_KEY non configurata per ${defaults.label}.`
        : 'Configurazione AI incompleta (AI_BASE_URL / AI_MODEL).',
  };
}

function resolveSttConfig(ai: AnalysisConfig): SttConfig {
  const raw = env('STT_PROVIDER').toLowerCase();
  const provider: SttProvider =
    raw === 'browser'
      ? 'browser'
      : raw === 'groq'
        ? 'groq'
        : raw === 'custom'
          ? 'custom'
          : raw === 'openai'
            ? 'openai'
            : ai.provider !== 'local'
              ? 'openai'
              : 'browser';

  if (provider === 'browser') {
    return {
      provider,
      baseUrl: '',
      apiKey: '',
      model: '',
      timeoutMs: 60000,
      active: false,
      label: 'Trascrizione del browser',
      reason:
        'La trascrizione in tempo reale usa il motore del browser. Per l\u2019upload di file audio configura OpenAI Whisper o Groq Whisper.',
    };
  }

  const defaults = STT_DEFAULTS[provider];
  const baseUrl = (env('STT_BASE_URL') || (provider === 'custom' ? '' : defaults.baseUrl)).replace(/\/+$/, '');
  const model = env('STT_MODEL') || defaults.model;
  let apiKey = env('STT_API_KEY');

  const sameHost =
    ai.baseUrl &&
    baseUrl &&
    new URL(ai.baseUrl).host === new URL(baseUrl).host;
  if (!apiKey && sameHost) apiKey = ai.apiKey;

  const configured = Boolean(baseUrl && model);
  const active = configured && Boolean(apiKey);

  return {
    provider,
    baseUrl,
    apiKey,
    model,
    timeoutMs: 90000,
    active,
    label: active ? `${defaults.label} · ${model}` : 'Trascrizione server non configurata',
    reason: active
      ? undefined
      : 'STT_API_KEY / STT_BASE_URL non configurate. La trascrizione server (upload audio) è disabilitata.',
  };
}

export const analysisConfig = resolveAnalysisConfig();
export const sttConfig = resolveSttConfig(analysisConfig);

export const serverConfig = {
  port: Number(env('PORT')) || 8787,
  maxUploadMb: Number(env('MAX_UPLOAD_MB')) || 25,
  corsOrigins: env('CORS_ORIGINS')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  isProduction: env('NODE_ENV') === 'production',
  batchSize: 12,
};

/** Log di avvio senza mai stampare chiavi API. */
export function describeConfig(): Record<string, unknown> {
  return {
    analysis: {
      provider: analysisConfig.provider,
      model: analysisConfig.model || null,
      active: analysisConfig.active,
      reason: analysisConfig.reason ?? null,
    },
    transcription: {
      provider: sttConfig.provider,
      model: sttConfig.model || null,
      active: sttConfig.active,
    },
    maxUploadMb: serverConfig.maxUploadMb,
  };
}
