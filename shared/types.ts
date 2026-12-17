/**
 * VERBALIS — tipi condivisi tra client e server.
 * Unica fonte di verità per il contratto dati dell'analisi.
 */

export const TOXICITY_CATEGORIES = [
  'insult',
  'aggression',
  'threat',
  'discrimination',
  'hate',
  'humiliation',
  'manipulation',
  'profanity',
  'sarcasm',
  'intimidation',
] as const;

export type ToxicityCategory = (typeof TOXICITY_CATEGORIES)[number];

export type TargetType = 'person' | 'group' | 'idea' | 'self' | 'unknown' | 'none';

export type ContextFlag =
  | 'negation'
  | 'quoted'
  | 'reported'
  | 'hypothetical'
  | 'irony'
  | 'criticism'
  | 'disagreement'
  | 'self_directed'
  | 'escalation';

export type AnalysisSource = 'ai' | 'local';

/**
 * Stili comunicativi. Sono etichette indipendenti dalla tossicità: una frase
 * può essere ironica e aggressiva, oppure seria e critica senza essere tossica.
 * La classificazione è multi-label.
 */
export const COMMUNICATION_STYLES = [
  'neutral',
  'serious',
  'humorous',
  'ironic',
  'sarcastic',
  'passive_aggressive',
  'provocative',
  'aggressive',
  'critical',
  'playful',
  'ambiguous',
] as const;

export type CommunicationStyle = (typeof COMMUNICATION_STYLES)[number];

export type TensionTrend = 'rising' | 'falling' | 'stable' | 'unknown';

export type ContextRole =
  | 'neutral'
  | 'joke'
  | 'irony'
  | 'provocation'
  | 'criticism'
  | 'disagreement'
  | 'attack'
  | 'escalation'
  | 'repair'
  | 'quoted'
  | 'unknown';

/**
 * Indicatori prosodici derivati dal flusso audio (mai audio salvato).
 * Sono indizi, non prove di intenzione. Il rilevamento risate richiede un
 * modello audio dedicato e resta dichiaratamente non disponibile.
 */
export interface ProsodySnapshot {
  available: boolean;
  reason?: string;
  volume: 'low' | 'moderate' | 'high' | 'unknown';
  volumeVariability: 'flat' | 'variable' | 'animated' | 'unknown';
  speakingRate: 'slow' | 'normal' | 'fast' | 'unknown';
  emphasis: 'none' | 'some' | 'strong' | 'unknown';
  wordsPerMinute?: number;
  pauseRatio?: number;
  laughDetected: boolean;
  laughAvailable: boolean;
  confidence: number;
  notes: string[];
}

export interface CategoryHit {
  category: ToxicityCategory;
  /** Intensità locale 0..100 prima della calibrazione. */
  intensity: number;
  /** Termini/frammenti che hanno attivato la categoria. */
  evidence: string[];
}

/** Output normalizzato di un analizzatore (AI o locale). */
export interface SentenceAnalysis {
  id: string;
  text: string;
  /** Offset in ms dall'inizio della sessione. */
  ts: number;
  /** Punteggio finale 0..100 calcolato dal motore di scoring. */
  score: number;
  /** Intensità contestuale grezza 0..100 restituita dall'analizzatore. */
  severityRaw: number;
  /** true se score >= SOGLIA_POTENZIALE (40). */
  isToxic: boolean;
  categories: ToxicityCategory[];
  target: TargetType;
  confidence: number;
  /** Motivazione leggibile in italiano. */
  rationale: string;
  evidence: string[];
  flags: ContextFlag[];
  source: AnalysisSource;
  provider?: string;
  model?: string;
  createdAt: number;
  edited?: boolean;

  // --- Livello semantico / comunicativo (nuova analisi) ---
  /** Etichette di stile multiple. */
  styles: CommunicationStyle[];
  primaryStyle: CommunicationStyle;
  secondaryStyles: CommunicationStyle[];
  /** Tossicità contestuale 1..10, indipendente dallo stile. */
  toxicity: number;
  /** Tensione comunicativa 1..10 al momento della frase. */
  tension: number;
  styleConfidence: number;
  toxicityConfidence: number;
  /** true quando le evidenze non bastano per una lettura affidabile. */
  ambiguity: boolean;
  /** Spiegazione semantica breve, distinta dal rationale tecnico. */
  semanticExplanation: string;
  contextRole: ContextRole;
  contextNote: string;
  prosody?: ProsodySnapshot;
}

export interface Segment {
  id: string;
  text: string;
  startMs: number;
  endMs?: number;
  status: 'pending' | 'analyzing' | 'done' | 'error';
  analysis?: SentenceAnalysis;
  /** Indicatori vocali associati alla frase, se disponibili. */
  prosody?: ProsodySnapshot;
  error?: string;
  edited?: boolean;
}

export interface BandInfo {
  key: 'respectful' | 'potential' | 'moderate' | 'high' | 'critical';
  label: string;
  short: string;
  min: number;
  max: number;
  color: string;
  soft: string;
  description: string;
}

export interface StyleShare {
  style: CommunicationStyle;
  count: number;
  share: number;
}

export interface ConversationScore {
  score: number;
  band: BandInfo;
  sentenceCount: number;
  analyzedCount: number;
  weightedMean: number;
  p90: number;
  peak: number;
  toxicCount: number;
  dominantCategories: { category: ToxicityCategory; count: number }[];

  // --- Livello comunicativo ---
  /** Tossicità media della conversazione su scala 1..10. */
  toxicity: number;
  meanToxicity: number;
  peakToxicity: number;
  /** Tensione comunicativa corrente su scala 1..10. */
  tension: number;
  tensionTrend: TensionTrend;
  tensionHistory: { ts: number; value: number }[];
  primaryStyle: CommunicationStyle;
  secondaryStyles: CommunicationStyle[];
  styleDistribution: StyleShare[];
  ambiguousCount: number;
  ambiguityRatio: number;
  confidenceMean: number;
}

export interface SessionSummary {
  durationMs: number;
  startedAt: number;
  endedAt: number;
  totalSentences: number;
  analyzedSentences: number;
  toxicSentences: number;
  meanScore: number;
  peakScore: number;
  finalScore: number;
  band: BandInfo;
  categories: { category: ToxicityCategory; count: number; avgScore: number }[];
  topSentences: SentenceAnalysis[];
  narrative: string;
  narrativeSource: AnalysisSource | 'template';
  provider?: string;
  model?: string;

  // --- Livello comunicativo ---
  meanToxicity: number;
  peakToxicity: number;
  finalToxicity: number;
  tension: number;
  tensionTrend: TensionTrend;
  tensionHistory: { ts: number; value: number }[];
  primaryStyle: CommunicationStyle;
  secondaryStyles: CommunicationStyle[];
  styleDistribution: StyleShare[];
  confidenceMean: number;
  ambiguityRatio: number;
}

export interface ProviderInfo {
  analysis: {
    provider: string;
    model: string;
    active: boolean;
    label: string;
  };
  transcription: {
    provider: string;
    model: string;
    active: boolean;
    label: string;
    serverAvailable: boolean;
    browserAvailable?: boolean;
  };
  limits: {
    maxUploadMb: number;
    batchSize: number;
  };
}

export interface AnalyzeSentenceInput {
  id: string;
  text: string;
  ts: number;
  prosody?: ProsodySnapshot;
}

export interface ContextHistoryEntry {
  text: string;
  categories: ToxicityCategory[];
  styles?: CommunicationStyle[];
  toxicity?: number;
  tension?: number;
  ts?: number;
  confidence?: number;
  target?: TargetType;
  flags?: ContextFlag[];
  primaryStyle?: CommunicationStyle;
}

export interface AnalyzeRequest {
  language: string;
  sentences: AnalyzeSentenceInput[];
  /** Frasi già analizzate, usate per rilevare escalation/ripetizioni. */
  history?: ContextHistoryEntry[];
}

export interface AnalyzeResponse {
  results: SentenceAnalysis[];
  source: AnalysisSource;
  provider: string;
  model: string;
  fallbackReason?: string;
}

export interface TranscribeSegment {
  start: number;
  end: number;
  text: string;
}

export interface TranscribeResponse {
  text: string;
  segments: TranscribeSegment[];
  language: string;
  provider: string;
  model: string;
  durationSec?: number;
}

export type AppLanguage = 'it' | 'en';
