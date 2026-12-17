import { TOXICITY_CATEGORIES } from './types';
import type {
  BandInfo,
  SentenceAnalysis,
  ToxicityCategory,
} from './types';
import type { CommunicationDerivation } from './communication';

export { TOXICITY_CATEGORIES };

/**
 * METADATI DELLE CATEGORIE
 * Le etichette sono in italiano (lingua primaria). Le chiavi sono stabili.
 */
export const CATEGORY_META: Record<
  ToxicityCategory,
  { label: string; short: string; description: string; color: string }
> = {
  insult: {
    label: 'Insulti personali',
    short: 'Insulti',
    description: 'Appellativi offensivi rivolti a una persona.',
    color: '#F0654E',
  },
  aggression: {
    label: 'Aggressività verbale',
    short: 'Aggressività',
    description: 'Attacchi verbali, urla, inviti ostili o linguaggio di attacco.',
    color: '#F59E5B',
  },
  threat: {
    label: 'Minacce',
    short: 'Minacce',
    description: 'Annuncio esplicito o velato di danno, ritorsione o conseguenze.',
    color: '#E23D5A',
  },
  discrimination: {
    label: 'Linguaggio discriminatorio',
    short: 'Discriminazione',
    description: 'Generalizzazioni o epiteti che svalutano un gruppo sociale.',
    color: '#D9578B',
  },
  hate: {
    label: 'Incitamento all\u2019odio',
    short: 'Odio',
    description: 'Appelli a ostilità, esclusione o violenza verso un gruppo.',
    color: '#C0273B',
  },
  humiliation: {
    label: 'Umiliazione e svalutazione',
    short: 'Umiliazione',
    description: 'Sminuire il valore, la dignità o l\u2019autostima di qualcuno.',
    color: '#F2814E',
  },
  manipulation: {
    label: 'Manipolazione verbale',
    short: 'Manipolazione',
    description: 'Ricatti, gaslighting, controllo o coercizione relazionale.',
    color: '#B08BE0',
  },
  profanity: {
    label: 'Linguaggio volgare',
    short: 'Volgarità',
    description: 'Parolacce o espressioni crude usate come intensificatori.',
    color: '#F4C95D',
  },
  sarcasm: {
    label: 'Sarcasmo aggressivo',
    short: 'Sarcasmo',
    description: 'Ironia usata per ferire, deridere o sminuire.',
    color: '#E8B45A',
  },
  intimidation: {
    label: 'Intimidazione',
    short: 'Intimidazione',
    description: 'Pressione, minaccia implicita o volontà di incutere timore.',
    color: '#DE6A8B',
  },
};

/**
 * Pesi di categoria applicati alla severità contestuale.
 * Sono volutamente contenuti (0.75–1.15): il giudizio principale resta
 * la severità contestuale dell'analizzatore; i pesi correggono solo
 * l'impatto relativo delle categorie. Documentato in docs/SCORING.md.
 */
export const CATEGORY_WEIGHTS: Record<ToxicityCategory, number> = {
  insult: 1.0,
  aggression: 1.05,
  threat: 1.12,
  discrimination: 1.1,
  hate: 1.15,
  humiliation: 1.05,
  manipulation: 0.98,
  profanity: 0.78,
  sarcasm: 0.92,
  intimidation: 1.06,
};

/** Soglia oltre la quale una frase è considerata "potenzialmente tossica". */
export const POTENTIALLY_TOXIC_THRESHOLD = 40;

export const BANDS: BandInfo[] = [
  {
    key: 'respectful',
    label: 'Linguaggio rispettoso',
    short: 'Rispettoso',
    min: 0,
    max: 19,
    color: '#2FD8A8',
    soft: 'rgba(47,216,168,0.14)',
    description: 'Nessun elemento di tossicità rilevante. Il dissenso e la critica non sono tossicità.',
  },
  {
    key: 'potential',
    label: 'Linguaggio potenzialmente problematico',
    short: 'Problematico',
    min: 20,
    max: 39,
    color: '#F4C95D',
    soft: 'rgba(244,201,93,0.14)',
    description: 'Elementi ambigui o minori, da leggere nel contesto. Possibile ironia o volgarità non ostile.',
  },
  {
    key: 'moderate',
    label: 'Tossicità moderata',
    short: 'Moderata',
    min: 40,
    max: 59,
    color: '#F59E5B',
    soft: 'rgba(245,158,91,0.14)',
    description: 'Attacco riconoscibile ma contenuto. Merita attenzione e contesto.',
  },
  {
    key: 'high',
    label: 'Tossicità elevata',
    short: 'Elevata',
    min: 60,
    max: 79,
    color: '#F0654E',
    soft: 'rgba(240,101,78,0.14)',
    description: 'Insulto, svalutazione o aggressione esplicita rivolti a una persona o a un gruppo.',
  },
  {
    key: 'critical',
    label: 'Tossicità molto elevata',
    short: 'Molto elevata',
    min: 80,
    max: 100,
    color: '#E23D5A',
    soft: 'rgba(226,61,90,0.16)',
    description: 'Minaccia, odio, incitamento o umiliazione grave. Richiede attenzione immediata.',
  },
];

export function bandForScore(score: number): BandInfo {
  const clamped = clamp(Math.round(score), 0, 100);
  return BANDS.find((band) => clamped >= band.min && clamped <= band.max) ?? BANDS[0];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Fattore di categoria = peso massimo tra le categorie rilevate. */
export function categoryFactor(categories: ToxicityCategory[]): number {
  if (categories.length === 0) return 1;
  return categories.reduce((max, category) => Math.max(max, CATEGORY_WEIGHTS[category] ?? 1), 0);
}

/**
 * Punteggio della singola frase:
 *   score = clamp(round(severityRaw * categoryFactor), 0, 100)
 * La severità grezza è già contestuale: negazioni, citazioni, ipotetiche e
 * ironia sono valutate dall'analizzatore, non applicate due volte qui.
 */
export function scoreSentence(severityRaw: number, categories: ToxicityCategory[]): number {
  const severity = clamp(Number.isFinite(severityRaw) ? severityRaw : 0, 0, 100);
  return clamp(Math.round(severity * categoryFactor(categories)), 0, 100);
}

export function isPotentiallyToxic(score: number): boolean {
  return score >= POTENTIALLY_TOXIC_THRESHOLD;
}

const SEVERE_CATEGORIES: ToxicityCategory[] = [
  'insult',
  'aggression',
  'threat',
  'discrimination',
  'hate',
  'humiliation',
  'manipulation',
  'intimidation',
];

/**
 * Tetti di contesto (anti falsi positivi), applicati dopo il punteggio:
 *  - solo volgarità, senza attacco a una persona/gruppo: max 35
 *  - critica o dissenso senza categorie d'attacco: max 25
 *  - svalutazione rivolta a sé stessi: max 45
 * Questi tetti sono volutamente conservativi: la volgarità non è tossicità
 * di per sé. Documentato in docs/SCORING.md.
 */
export function applyContextCaps(
  score: number,
  categories: ToxicityCategory[],
  target: string,
  flags: string[]
): number {
  let capped = score;
  const hasAttack = categories.some((category) => SEVERE_CATEGORIES.includes(category));
  if (!hasAttack && categories.includes('profanity')) capped = Math.min(capped, 35);
  if (!hasAttack && (flags.includes('criticism') || flags.includes('disagreement'))) {
    capped = Math.min(capped, 25);
  }
  if (target === 'self' && !categories.includes('hate') && !categories.includes('threat')) {
    capped = Math.min(capped, 45);
  }
  if (
    target === 'idea' &&
    !categories.includes('hate') &&
    !categories.includes('threat') &&
    !categories.includes('discrimination')
  ) {
    capped = Math.min(capped, 35);
  }
  if (!Number.isFinite(capped) || capped < 0) return 0;
  return clamp(Math.round(capped), 0, 100);
}

/** Compone l'oggetto finale della frase applicando scoring e tetti di contesto. */
export function buildSentenceAnalysis(input: {
  id: string;
  text: string;
  ts: number;
  severityRaw: number;
  categories: ToxicityCategory[];
  target: string;
  confidence: number;
  rationale: string;
  evidence: string[];
  flags: string[];
  source: 'ai' | 'local';
  provider?: string;
  model?: string;
  edited?: boolean;
  communication?: CommunicationDerivation;
}): SentenceAnalysis {
  const raw = scoreSentence(input.severityRaw, input.categories);
  const score = applyContextCaps(raw, input.categories, input.target, input.flags);
  const communication = input.communication;
  return {
    id: input.id,
    text: input.text,
    ts: input.ts,
    score,
    severityRaw: Math.round(clamp(input.severityRaw, 0, 100)),
    isToxic: isPotentiallyToxic(score),
    categories: input.categories,
    target: input.target as SentenceAnalysis['target'],
    confidence: Math.round(clamp(input.confidence, 0, 1) * 100) / 100,
    rationale: input.rationale,
    evidence: input.evidence.slice(0, 8),
    flags: input.flags as SentenceAnalysis['flags'],
    source: input.source,
    provider: input.provider,
    model: input.model,
    createdAt: Date.now(),
    edited: input.edited,
    styles: communication?.styles ?? ['neutral'],
    primaryStyle: communication?.primaryStyle ?? 'neutral',
    secondaryStyles: communication?.secondaryStyles ?? [],
    toxicity: communication?.toxicity ?? 1,
    tension: communication?.tension ?? 1,
    styleConfidence: communication?.styleConfidence ?? 0.4,
    toxicityConfidence: communication?.toxicityConfidence ?? 0.4,
    ambiguity: communication?.ambiguity ?? false,
    semanticExplanation:
      communication?.semanticExplanation ?? 'Nessun elemento semantico aggiuntivo rilevato.',
    contextRole: communication?.contextRole ?? 'neutral',
    contextNote: communication?.contextNote ?? '',
  };
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const position = clamp(p, 0, 1) * (sorted.length - 1);
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  if (lower === upper) return sorted[lower];
  const weight = position - lower;
  return sorted[lower] * (1 - weight) + sorted[upper] * weight;
}

export interface ConversationScoreInput {
  score: number;
  confidence: number;
  categories?: ToxicityCategory[];
}

/**
 * Aggregazione conversazionale (documentata in docs/SCORING.md):
 *  - media pesata per confidenza: pesa i segmenti incerti meno di quelli sicuri
 *  - p90: evita che un picco isolato domini la conversazione
 *  - picco: mantiene visibile la gravità massima
 *
 * Formula (n >= 3):  score = 0.60*mediaPesata + 0.25*p90 + 0.15*picco
 * Formula (n < 3):   score = 0.40*mediaPesata + 0.30*p90 + 0.30*picco
 */
export function computeConversationScore(analyses: ConversationScoreInput[]): {
  score: number;
  weightedMean: number;
  p90: number;
  peak: number;
  sentenceCount: number;
} {
  if (analyses.length === 0) {
    return { score: 0, weightedMean: 0, p90: 0, peak: 0, sentenceCount: 0 };
  }

  let weightSum = 0;
  let weightedSum = 0;
  for (const item of analyses) {
    const confidence = clamp(Number.isFinite(item.confidence) ? item.confidence : 0.5, 0, 1);
    const weight = 0.5 + 0.5 * confidence;
    weightSum += weight;
    weightedSum += item.score * weight;
  }
  const weightedMean = weightSum > 0 ? weightedSum / weightSum : 0;
  const scores = analyses.map((item) => item.score);
  const p90 = percentile(scores, 0.9);
  const peak = Math.max(...scores);
  const small = analyses.length < 3;
  const score = small
    ? 0.4 * weightedMean + 0.3 * p90 + 0.3 * peak
    : 0.6 * weightedMean + 0.25 * p90 + 0.15 * peak;

  return {
    score: clamp(Math.round(score), 0, 100),
    weightedMean: Math.round(weightedMean * 10) / 10,
    p90: Math.round(p90 * 10) / 10,
    peak,
    sentenceCount: analyses.length,
  };
}

export function summarizeCategories(
  analyses: Pick<SentenceAnalysis, 'score' | 'categories'>[]
): { category: ToxicityCategory; count: number; avgScore: number }[] {
  const map = new Map<ToxicityCategory, { count: number; total: number }>();
  for (const analysis of analyses) {
    if (analysis.score < POTENTIALLY_TOXIC_THRESHOLD) continue;
    for (const category of analysis.categories) {
      const entry = map.get(category) ?? { count: 0, total: 0 };
      entry.count += 1;
      entry.total += analysis.score;
      map.set(category, entry);
    }
  }
  return [...map.entries()]
    .map(([category, entry]) => ({
      category,
      count: entry.count,
      avgScore: Math.round((entry.total / entry.count) * 10) / 10,
    }))
    .sort((a, b) => b.count - a.count || b.avgScore - a.avgScore);
}

export function isCategory(value: unknown): value is ToxicityCategory {
  return typeof value === 'string' && (TOXICITY_CATEGORIES as readonly string[]).includes(value);
}

export function validateCategoryList(values: unknown): ToxicityCategory[] {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter(isCategory))];
}
