import { z } from 'zod';
import { analysisConfig } from '../env';
import {
  buildSentenceAnalysis,
  clamp,
  validateCategoryList,
} from '../../shared/scoring';
import {
  deriveCommunication,
  isCommunicationStyle,
  normalizeStyleList,
} from '../../shared/communication';
import type {
  AnalysisSource,
  CommunicationStyle,
  ContextFlag,
  ContextHistoryEntry,
  ContextRole,
  ProsodySnapshot,
  SentenceAnalysis,
  TargetType,
  ToxicityCategory,
} from '../../shared/types';
import { analyzeBatchLocally } from '../../shared/localAnalyzer';
import { buildSystemPrompt, buildUserPrompt } from '../prompts';

const CONTEXT_FLAGS: ContextFlag[] = [
  'negation',
  'quoted',
  'reported',
  'hypothetical',
  'irony',
  'criticism',
  'disagreement',
  'self_directed',
  'escalation',
];

const TARGETS: TargetType[] = ['person', 'group', 'idea', 'self', 'unknown', 'none'];

const CONTEXT_ROLES: ContextRole[] = [
  'neutral',
  'joke',
  'irony',
  'provocation',
  'criticism',
  'disagreement',
  'attack',
  'escalation',
  'repair',
  'quoted',
  'unknown',
];

const ResultSchema = z.object({
  id: z.string().optional(),
  severity: z.coerce.number().min(0).max(100),
  categories: z.array(z.string()).optional().default([]),
  target: z.string().optional().default('unknown'),
  confidence: z.coerce.number().min(0).max(1).optional().default(0.55),
  rationale: z.string().optional().default(''),
  evidence: z.array(z.string()).optional().default([]),
  flags: z.array(z.string()).optional().default([]),
  styles: z.array(z.string()).optional().default([]),
  primaryStyle: z.string().optional(),
  toxicity: z.coerce.number().min(1).max(10).optional(),
  tension: z.coerce.number().min(1).max(10).optional(),
  styleConfidence: z.coerce.number().min(0).max(1).optional(),
  toxicityConfidence: z.coerce.number().min(0).max(1).optional(),
  ambiguity: z.boolean().optional(),
  semanticExplanation: z.string().optional().default(''),
  contextRole: z.string().optional(),
  contextNote: z.string().optional().default(''),
});

const EnvelopeSchema = z.object({
  results: z.array(z.unknown()),
});

export interface ProviderAnalysisResult {
  results: SentenceAnalysis[];
  source: AnalysisSource;
  provider: string;
  model: string;
  fallbackCount: number;
}

class AiError extends Error {
  constructor(
    message: string,
    readonly retryable = false
  ) {
    super(message);
    this.name = 'AiError';
  }
}

function extractJson(content: string): unknown {
  let text = content.trim();
  text = text.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        // fall-through
      }
    }
    throw new AiError('Il provider AI ha restituito una risposta non valida (JSON non parsabile).');
  }
}

function sanitizeRationale(value: string): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length > 260 ? `${clean.slice(0, 257)}…` : clean;
}

async function requestCompletion(
  sentences: { id: string; text: string; ts: number; prosody?: ProsodySnapshot }[],
  language: string,
  history: ContextHistoryEntry[]
): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), analysisConfig.timeoutMs);

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (analysisConfig.apiKey) headers.Authorization = `Bearer ${analysisConfig.apiKey}`;
  if (analysisConfig.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://verbalis.local';
    headers['X-Title'] = 'VERBALIS';
  }

  try {
    const response = await fetch(`${analysisConfig.baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: analysisConfig.model,
        temperature: 0.1,
        max_tokens: 1400,
        messages: [
          { role: 'system', content: buildSystemPrompt(language) },
          { role: 'user', content: buildUserPrompt(sentences, language, history) },
        ],
        response_format: { type: 'json_object' },
      }),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const retryable = response.status === 429 || response.status >= 500;
      throw new AiError(
        `Provider AI ha risposto ${response.status}. ${body.slice(0, 240)}`.trim(),
        retryable
      );
    }

    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) throw new AiError('Il provider AI ha restituito una risposta vuota.', true);
    return content;
  } catch (error) {
    if (error instanceof AiError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AiError('Timeout del provider AI.', true);
    }
    throw new AiError(
      `Impossibile contattare il provider AI: ${error instanceof Error ? error.message : 'errore di rete'}`,
      true
    );
  } finally {
    clearTimeout(timeout);
  }
}

function toSentenceAnalysis(
  raw: z.infer<typeof ResultSchema>,
  sentence: { id: string; text: string; ts: number; prosody?: ProsodySnapshot },
  language: string,
  history: ContextHistoryEntry[]
): SentenceAnalysis {
  const categories: ToxicityCategory[] = validateCategoryList(raw.categories);
  const target: TargetType = TARGETS.includes(raw.target as TargetType)
    ? (raw.target as TargetType)
    : 'unknown';
  const flags = raw.flags.filter((flag): flag is ContextFlag =>
    (CONTEXT_FLAGS as string[]).includes(flag)
  );
  const rationale =
    sanitizeRationale(raw.rationale) ||
    'Analisi del modello linguistico: contenuto valutato nel contesto della frase.';

  const base = buildSentenceAnalysis({
    id: sentence.id,
    text: sentence.text,
    ts: sentence.ts,
    severityRaw: clamp(raw.severity, 0, 100),
    categories,
    target,
    confidence: clamp(raw.confidence, 0, 1),
    rationale,
    evidence: raw.evidence.map((item) => item.trim()).filter(Boolean),
    flags,
    source: 'ai',
    provider: analysisConfig.provider,
    model: analysisConfig.model,
  });

  const aiStyles = normalizeStyleList(raw.styles);
  const aiPrimary =
    raw.primaryStyle && isCommunicationStyle(raw.primaryStyle)
      ? (raw.primaryStyle as CommunicationStyle)
      : undefined;
  const aiContextRole =
    raw.contextRole && (CONTEXT_ROLES as string[]).includes(raw.contextRole)
      ? (raw.contextRole as ContextRole)
      : undefined;

  const communication = deriveCommunication({
    text: sentence.text,
    language,
    score: base.score,
    categories,
    flags,
    target,
    confidence: base.confidence,
    history,
    overrides: {
      styles: aiStyles.length > 0 ? aiStyles : undefined,
      primaryStyle: aiPrimary,
      toxicity: raw.toxicity,
      tension: raw.tension,
      styleConfidence: raw.styleConfidence,
      toxicityConfidence: raw.toxicityConfidence,
      ambiguity: raw.ambiguity,
      semanticExplanation: raw.semanticExplanation,
      contextRole: aiContextRole,
      contextNote: raw.contextNote,
    },
  });

  return { ...base, ...communication, prosody: sentence.prosody };
}

/**
 * Analizza un batch con il provider AI configurato.
 * Le frasi che il modello non restituisce correttamente vengono analizzate
 * con il motore locale (fallback parziale, tracciato in `fallbackCount`).
 */
export async function analyzeWithProvider(
  sentences: { id: string; text: string; ts: number; prosody?: ProsodySnapshot }[],
  language: string,
  history: ContextHistoryEntry[] = []
): Promise<ProviderAnalysisResult> {
  if (!analysisConfig.active) {
    throw new AiError(analysisConfig.reason ?? 'Provider AI non configurato.');
  }

  let content: string | undefined;
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      content = await requestCompletion(sentences, language, history);
      break;
    } catch (error) {
      lastError = error;
      const retryable = error instanceof AiError && error.retryable && attempt === 0;
      if (!retryable) break;
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
  }

  if (!content) {
    throw lastError instanceof Error ? lastError : new AiError('Analisi AI non disponibile.');
  }

  const envelope = EnvelopeSchema.safeParse(extractJson(content));
  if (!envelope.success) {
    throw new AiError('Il provider AI ha restituito un JSON con struttura inattesa.');
  }

  const parsed = envelope.data.results.map((item) => ResultSchema.safeParse(item));
  const byId = new Map<string, z.infer<typeof ResultSchema>>();
  const byIndex: (z.infer<typeof ResultSchema> | undefined)[] = [];

  parsed.forEach((result, index) => {
    if (!result.success) {
      byIndex[index] = undefined;
      return;
    }
    byIndex[index] = result.data;
    if (result.data.id) byId.set(result.data.id, result.data);
  });

  const results: SentenceAnalysis[] = [];
  const missing: { id: string; text: string; ts: number }[] = [];
  let fallbackCount = 0;

  sentences.forEach((sentence, index) => {
    const raw = byId.get(sentence.id) ?? byIndex[index];
    if (!raw) {
      missing.push(sentence);
      fallbackCount += 1;
      return;
    }
    results.push(toSentenceAnalysis(raw, sentence, language, history));
  });

  if (missing.length > 0) {
    const fallback = analyzeBatchLocally(missing, language, history);
    results.push(...fallback);
  }

  if (results.length === 0) {
    throw new AiError('Nessuna frase è stata analizzata dal provider AI.');
  }

  const order = new Map(sentences.map((sentence, index) => [sentence.id, index]));
  results.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));

  return {
    results,
    source: 'ai',
    provider: analysisConfig.provider,
    model: analysisConfig.model,
    fallbackCount,
  };
}

export function providerMeta(): {
  provider: string;
  model: string;
  active: boolean;
  label: string;
} {
  return {
    provider: analysisConfig.provider,
    model: analysisConfig.model,
    active: analysisConfig.active,
    label: analysisConfig.label,
  };
}
