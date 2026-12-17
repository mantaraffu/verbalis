import type { ContextFlag, TargetType, ToxicityCategory } from '../types';

export interface LexiconEntry {
  id: string;
  category: ToxicityCategory;
  /** Severità base 0..100, prima delle modulazioni contestuali. */
  severity: number;
  terms?: string[];
  /** Regex applicate al testo normalizzato (minuscolo, senza accenti). */
  patterns?: string[];
  /** Target implicito dell'espressione. */
  target?: TargetType;
  /** Flag impliciti (es. una minaccia è anche intimidazione). */
  flags?: ContextFlag[];
  /** Se false, un "non" precedente non annulla l'espressione (es. "non vali niente"). */
  negationSensitive?: boolean;
  /** Frammento di motivazione, in italiano. */
  note: string;
}

export interface MarkerSet {
  terms: string[];
  patterns?: string[];
}

export interface LanguagePack {
  code: string;
  label: string;
  speechCode: string;
  entries: LexiconEntry[];
  criticism: MarkerSet;
  disagreement: MarkerSet;
  positive: MarkerSet;
  groupTargets: MarkerSet;
  ideaTargets: MarkerSet;
  selfTargets: MarkerSet;
  directTargets: MarkerSet;
  negators: string[];
  /** Espressioni in cui un negatore non nega davvero ("non c'è dubbio"). */
  negationBlockers: string[];
  intensifiers: string[];
  diminishers: string[];
  sarcasmMarkers: MarkerSet;
  reportedMarkers: MarkerSet;
  hypotheticalMarkers: MarkerSet;
  quotationIntro: MarkerSet;
  labels: {
    respectfulNeutral: string;
    criticism: string;
    disagreement: string;
    negation: string;
    quoted: string;
    reported: string;
    hypothetical: string;
    irony: string;
    selfDirected: string;
    escalation: string;
    intensifier: string;
    diminisher: string;
    directAddress: string;
    targetPerson: string;
    targetGroup: string;
    targetIdea: string;
    targetSelf: string;
    targetUnknown: string;
    matched: string;
  };
}
