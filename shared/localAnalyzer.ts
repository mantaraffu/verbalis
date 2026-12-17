import {
  CATEGORY_META,
  buildSentenceAnalysis,
  clamp,
} from './scoring';
import { deriveCommunication } from './communication';
import { normalizeForMatch, phraseRegex, tokenize } from './text';
import { getLanguagePack } from './lexicon';
import type { MarkerSet, LanguagePack, LexiconEntry } from './lexicon/types';
import type {
  ContextFlag,
  ContextHistoryEntry,
  SentenceAnalysis,
  TargetType,
  ToxicityCategory,
} from './types';

/**
 * ANALIZZATORE LOCALE EURISTICO
 *
 * Non è un modello AI: è un motore a regole, trasparente e deterministico.
 * Viene usato quando non è configurata alcuna API AI (e come fallback in caso
 * di errore del provider). L'interfaccia lo etichetta sempre come
 * "Analisi locale (euristica)" per non spacciarlo per AI.
 *
 * Componenti:
 *  1. matching lessicale con confini di parola
 *  2. modulazione contestuale (negazione, citazione, ipotetico, ironia, target)
 *  3. rilevazione di critica/dissenso per evitare falsi positivi
 *  4. escalation su ripetizione delle categorie
 *  5. scoring condiviso con il provider AI (shared/scoring.ts)
 *  6. livello comunicativo separato: stile, tossicità 1-10, ambiguità, tensione
 */

export interface LocalAnalyzeOptions {
  language?: string;
  ts?: number;
  history?: ContextHistoryEntry[];
  edited?: boolean;
  id?: string;
}

interface RawMatch {
  entry: LexiconEntry;
  start: number;
  end: number;
  text: string;
  multiword: boolean;
}

interface QuoteSpan {
  start: number;
  end: number;
}

const ELLIPSIS_RE = /[.!?;,]/;

function collectQuoteSpans(text: string): QuoteSpan[] {
  const spans: QuoteSpan[] = [];
  let open = -1;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== '"') continue;
    if (open === -1) open = i;
    else {
      spans.push({ start: open, end: i });
      open = -1;
    }
  }
  return spans;
}

function findMatches(norm: string, pack: LanguagePack): RawMatch[] {
  const matches: RawMatch[] = [];
  const seen = new Set<string>();

  const push = (entry: LexiconEntry, match: RegExpMatchArray) => {
    const start = match.index ?? 0;
    const matched = match[0];
    if (!matched) return;
    const key = `${entry.id}:${start}:${matched.length}`;
    if (seen.has(key)) return;
    seen.add(key);
    matches.push({
      entry,
      start,
      end: start + matched.length,
      text: matched,
      multiword: /\s/.test(matched),
    });
  };

  for (const entry of pack.entries) {
    for (const term of entry.terms ?? []) {
      for (const match of norm.matchAll(phraseRegex(term))) push(entry, match);
    }
    for (const pattern of entry.patterns ?? []) {
      let regex: RegExp;
      try {
        regex = new RegExp(pattern, 'gi');
      } catch {
        continue;
      }
      for (const match of norm.matchAll(regex)) push(entry, match);
    }
  }

  return matches;
}

function setHasAny(norm: string, markerSet: MarkerSet | undefined): boolean {
  if (!markerSet) return false;
  for (const term of markerSet.terms) {
    if (phraseRegex(term).test(norm)) return true;
  }
  for (const pattern of markerSet.patterns ?? []) {
    try {
      if (new RegExp(pattern, 'i').test(norm)) return true;
    } catch {
      // pattern non valido: ignorato
    }
  }
  return false;
}

function hasMarkerBefore(
  norm: string,
  markerSet: MarkerSet | undefined,
  position: number,
  window = 60
): boolean {
  if (!markerSet) return false;
  const slice = norm.slice(Math.max(0, position - window), position);
  return setHasAny(slice, markerSet);
}

function clauseBefore(norm: string, position: number): string {
  const slice = norm.slice(Math.max(0, position - 70), position);
  let cut = -1;
  for (let i = slice.length - 1; i >= 0; i -= 1) {
    if (ELLIPSIS_RE.test(slice[i])) {
      cut = i;
      break;
    }
  }
  return cut >= 0 ? slice.slice(cut + 1) : slice;
}

function hasNegation(norm: string, position: number, pack: LanguagePack, entry: LexiconEntry): boolean {
  if (entry.negationSensitive === false) return false;
  const clause = clauseBefore(norm, position).trim();
  if (!clause) return false;
  // "non potevi fare una cosa più stupida" non è una negazione dell'insulto:
  // è una costruzione comparativa che intensifica la svalutazione.
  if (
    /\bnon (potevi|sapevi|riesci|riuscivi|eri in grado|avresti potuto)\b/.test(clause) &&
    /\b(piu|cosi|tanto|meglio|peggio)\b/.test(clause)
  ) {
    return false;
  }
  for (const blocker of pack.negationBlockers) {
    if (clause.includes(normalizeForMatch(blocker))) return false;
  }
  const tokens = tokenize(clause).map((token) => token.word);
  const window = tokens.slice(-6);
  return window.some((word) => pack.negators.includes(word));
}

function isInsideQuotes(norm: string, match: RawMatch, spans: QuoteSpan[]): boolean {
  if (spans.some((span) => match.start >= span.start && match.end <= span.end)) return true;
  const trimmed = norm.trim();
  return (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    trimmed.startsWith('"') ||
    trimmed.endsWith('"')
  );
}

function detectTarget(
  norm: string,
  pack: LanguagePack,
  hits: RawMatch[],
  flags: Set<ContextFlag>
): TargetType {
  if (flags.has('self_directed')) return 'self';
  if (hits.some((hit) => hit.entry.target === 'group') || setHasAny(norm, pack.groupTargets)) {
    return 'group';
  }
  if (setHasAny(norm, pack.directTargets)) return 'person';
  if (setHasAny(norm, pack.ideaTargets)) return 'idea';
  if (hits.length > 0) return 'unknown';
  return 'none';
}

function targetLabel(pack: LanguagePack, target: TargetType): string {
  switch (target) {
    case 'person':
      return pack.labels.targetPerson;
    case 'group':
      return pack.labels.targetGroup;
    case 'idea':
      return pack.labels.targetIdea;
    case 'self':
      return pack.labels.targetSelf;
    case 'none':
      return '';
    default:
      return pack.labels.targetUnknown;
  }
}

function uniqueEvidence(matches: RawMatch[]): string[] {
  const seen = new Set<string>();
  const evidence: string[] = [];
  for (const match of matches) {
    const normalized = normalizeForMatch(match.text);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    evidence.push(match.text.trim());
    if (evidence.length >= 6) break;
  }
  return evidence;
}

function buildLocalRationale(options: {
  pack: LanguagePack;
  severity: number;
  categories: ToxicityCategory[];
  flags: ContextFlag[];
  target: TargetType;
  evidence: string[];
  topEntry?: LexiconEntry;
  confidence: number;
}): string {
  const { pack, severity, categories, flags, target, evidence, topEntry, confidence } = options;
  const parts: string[] = [];

  if (categories.length > 0) {
    const meta = CATEGORY_META[categories[0]];
    parts.push(`${meta.label}: ${topEntry?.note ?? 'espressione potenzialmente tossica'}.`);
    if (evidence.length > 0) {
      parts.push(`Espressione rilevata: «${evidence[0]}».`);
    }
  } else if (flags.includes('negation')) {
    parts.push('Espressione potenzialmente offensiva ma negata nel contesto.');
  } else if (flags.includes('criticism') || flags.includes('disagreement')) {
    parts.push(pack.labels.criticism);
  } else if (severity < 20) {
    parts.push(pack.labels.respectfulNeutral);
  } else {
    parts.push('Elemento ambiguo rilevato dal lessico contestuale.');
  }

  if (flags.includes('reported')) parts.push(pack.labels.reported);
  else if (flags.includes('quoted')) parts.push(pack.labels.quoted);
  if (flags.includes('hypothetical')) parts.push(pack.labels.hypothetical);
  if (flags.includes('irony')) parts.push(pack.labels.irony);
  if (flags.includes('self_directed')) parts.push(pack.labels.selfDirected);
  if (flags.includes('escalation')) parts.push(pack.labels.escalation);

  const targetText = targetLabel(pack, target);
  if (targetText && categories.length > 0) parts.push(targetText + '.');

  parts.push(`Confidenza ${Math.round(confidence * 100)}% — analisi locale euristica, non AI.`);

  let rationale = parts.join(' ');
  if (rationale.length > 320) rationale = `${rationale.slice(0, 317)}…`;
  return rationale;
}

function detectEscalation(
  entry: LexiconEntry,
  history: ContextHistoryEntry[]
): number {
  let occurrences = 0;
  for (const item of history) {
    if (item.categories.includes(entry.category)) occurrences += 1;
  }
  return Math.min(12, occurrences * 3);
}

export function analyzeLocally(
  text: string,
  options: LocalAnalyzeOptions = {}
): SentenceAnalysis {
  const id = options.id ?? `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const ts = options.ts ?? 0;
  const pack = getLanguagePack(options.language ?? 'it');
  const history = options.history ?? [];
  const norm = normalizeForMatch(text);
  const matches = findMatches(norm, pack);
  const quoteSpans = collectQuoteSpans(norm);

  const isDisagreement = setHasAny(norm, pack.disagreement);
  const isCriticism = isDisagreement || setHasAny(norm, pack.criticism);
  const hasIrony = setHasAny(norm, pack.sarcasmMarkers);
  const hasDiminisher = setHasAny(norm, { terms: pack.diminishers });
  const hasIntensifier = setHasAny(norm, { terms: pack.intensifiers });
  const shouting = /[A-ZÀ-Ù]{4,}/.test(text) || /!{2,}/.test(text);
  const declaredJoke = setHasAny(norm, {
    terms: [
      'scherzo',
      'scherzando',
      'scherzavo',
      'sto scherzando',
      'era una battuta',
      'solo una battuta',
      'per scherzo',
      'joking',
      'just kidding',
      'just joking',
      'it was a joke',
    ],
  });
  const attackPresent = matches.some((match) =>
    [
      'insult',
      'aggression',
      'threat',
      'discrimination',
      'hate',
      'humiliation',
      'manipulation',
      'intimidation',
    ].includes(match.entry.category)
  );

  const adjusted: { match: RawMatch; severity: number; flags: ContextFlag[] }[] = [];

  for (const match of matches) {
    const flags = new Set<ContextFlag>(match.entry.flags ?? []);
    let severity = match.entry.severity;

    if (hasNegation(norm, match.start, pack, match.entry)) {
      severity *= 0.12;
      flags.add('negation');
    }
    if (isInsideQuotes(norm, match, quoteSpans)) {
      severity *= 0.45;
      flags.add('quoted');
    } else if (hasMarkerBefore(norm, pack.reportedMarkers, match.start, 70)) {
      severity *= 0.55;
      flags.add('reported');
    }
    if (hasMarkerBefore(norm, pack.hypotheticalMarkers, match.start, 45)) {
      severity *= 0.35;
      flags.add('hypothetical');
    }

    const selfDirected =
      hasMarkerBefore(norm, pack.selfTargets, match.start, 40) ||
      /^(sono|io sono|mi sento|i am|i feel)\b/.test(norm);
    if (selfDirected) {
      severity *= 0.55;
      flags.add('self_directed');
    }

    if (hasIrony) {
      // L'ironia non deve azzerare un attacco reale. Se c'è un attacco lessicale,
      // la riduzione è volutamente lieve; uno scherzo dichiarato non cancella
      // umiliazione o insulto (principio VERBALIS).
      severity *= attackPresent ? (declaredJoke ? 0.88 : 0.96) : 0.65;
      flags.add('irony');
    }
    if (hasDiminisher) {
      severity *= attackPresent ? (declaredJoke ? 0.96 : 0.9) : 0.8;
    }
    if (hasIntensifier) severity *= 1.1;
    if (setHasAny(norm, pack.directTargets) && !selfDirected) severity *= 1.08;
    if (shouting) severity *= 1.06;
    if (isDisagreement) flags.add('disagreement');
    if (isCriticism && !isDisagreement) flags.add('criticism');

    const boost = detectEscalation(match.entry, history);
    if (boost > 0) {
      severity += boost;
      flags.add('escalation');
    }

    adjusted.push({
      match,
      severity: clamp(Math.round(severity), 0, 100),
      flags: [...flags],
    });
  }

  const flags = new Set<ContextFlag>();
  for (const hit of adjusted) for (const flag of hit.flags) flags.add(flag);
  if (isCriticism) flags.add('criticism');
  if (isDisagreement) flags.add('disagreement');

  const target = detectTarget(
    norm,
    pack,
    matches,
    flags
  );

  let severity = 0;
  let categories: ToxicityCategory[] = [];
  let evidence: string[] = [];
  let topEntry: LexiconEntry | undefined;

  if (adjusted.length > 0) {
    const sorted = [...adjusted].sort((a, b) => b.severity - a.severity);
    severity = sorted[0].severity;
    topEntry = sorted[0].match.entry;
    categories = [...new Set(sorted.filter((hit) => hit.severity >= 18).map((hit) => hit.match.entry.category))];
    evidence = uniqueEvidence(sorted.map((hit) => hit.match));

    if (hasIrony && severity >= 18 && !categories.includes('sarcasm')) {
      categories = [...categories, 'sarcasm'];
    }
    if (categories.length === 0 && severity >= 20) {
      evidence = evidence.slice(0, 2);
    }
  } else if (isCriticism) {
    severity = isDisagreement ? 5 : 9;
    evidence = [];
    flags.add('criticism');
  } else if (hasIrony) {
    severity = 24;
    categories = ['sarcasm'];
    topEntry = {
      id: 'irony-marker',
      category: 'sarcasm',
      severity: 24,
      note: 'marcatore di ironia senza attacco esplicito',
    };
  }

  const multiword = adjusted.some((hit) => hit.match.multiword);
  let confidence = 0.44 + Math.min(0.2, adjusted.length * 0.05) + (multiword ? 0.05 : 0);
  if (flags.has('negation') || flags.has('quoted') || flags.has('hypothetical')) confidence -= 0.06;
  if (adjusted.length === 0) confidence = 0.5;
  confidence = clamp(Math.round(confidence * 100) / 100, 0.3, 0.72);

  const rationale = buildLocalRationale({
    pack,
    severity,
    categories,
    flags: [...flags],
    target,
    evidence,
    topEntry,
    confidence,
  });

  const base = buildSentenceAnalysis({
    id,
    text,
    ts,
    severityRaw: severity,
    categories,
    target,
    confidence,
    rationale,
    evidence,
    flags: [...flags],
    source: 'local',
    provider: 'local-heuristic',
    model: `lessico-${pack.code}-v1`,
    edited: options.edited,
  });

  const communication = deriveCommunication({
    text,
    language: pack.code,
    score: base.score,
    categories,
    flags: [...flags],
    target,
    confidence,
    history,
  });

  return { ...base, ...communication };
}

export function analyzeBatchLocally(
  sentences: { id: string; text: string; ts: number }[],
  language = 'it',
  history: ContextHistoryEntry[] = []
): SentenceAnalysis[] {
  const results: SentenceAnalysis[] = [];
  const rolling = [...history];
  for (const sentence of sentences) {
    const analysis = analyzeLocally(sentence.text, {
      id: sentence.id,
      ts: sentence.ts,
      language,
      history: rolling,
    });
    results.push(analysis);
    rolling.push({
      text: sentence.text,
      categories: analysis.categories,
      styles: analysis.styles,
      primaryStyle: analysis.primaryStyle,
      toxicity: analysis.toxicity,
      tension: analysis.tension,
      ts: analysis.ts,
      confidence: analysis.confidence,
      target: analysis.target,
      flags: analysis.flags,
    });
  }
  return results;
}
