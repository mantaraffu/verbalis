import type {
  CommunicationStyle,
  ContextFlag,
  ContextHistoryEntry,
  ContextRole,
  ConversationScore,
  ProsodySnapshot,
  SentenceAnalysis,
  StyleShare,
  TargetType,
  TensionTrend,
  ToxicityCategory,
} from './types';
import { clamp } from './scoring';
import { normalizeForMatch, phraseRegex, tokenize } from './text';

/**
 * LIVELLO COMUNICATIVO
 *
 * Questo modulo è deliberatamente separato dal punteggio lessicale 0-100.
 * Produce:
 *  - stile comunicativo multi-label
 *  - tossicità contestuale 1-10
 *  - confidenza e ambiguità
 *  - ruolo del contesto
 *  - tensione 1-10 e sua evoluzione
 *
 * Regole chiave:
 *  - ironia e sarcasmo non alzano automaticamente la tossicità;
 *  - uno scherzo dichiarato non cancella umiliazione o insulto;
 *  - critica e dissenso non sono tossicità;
 *  - una frase ostile isolata non equivale a escalation.
 */

export const STYLE_META: Record<
  CommunicationStyle,
  { label: string; short: string; description: string; color: string }
> = {
  neutral: {
    label: 'Neutro',
    short: 'Neutro',
    description: 'Comunicazione descrittiva o informativa, senza marcatori di stile prevalenti.',
    color: '#8E99A8',
  },
  serious: {
    label: 'Serio',
    short: 'Serio',
    description: 'Tono impegnato o argomentativo, senza segnali di scherzo.',
    color: '#7FA7C9',
  },
  humorous: {
    label: 'Umoristico',
    short: 'Umorismo',
    description: 'Presenza di segnali di battuta, gioco o umorismo.',
    color: '#F4C95D',
  },
  ironic: {
    label: 'Ironico',
    short: 'Ironia',
    description: 'Enunciato che suggerisce un significato diverso o opposto a quello letterale.',
    color: '#E8B45A',
  },
  sarcastic: {
    label: 'Sarcastico',
    short: 'Sarcasmo',
    description: 'Ironia usata per deridere, sminuire o attaccare.',
    color: '#E2954E',
  },
  passive_aggressive: {
    label: 'Passivo-aggressivo',
    short: 'Passivo-aggr.',
    description: 'Ostilità indiretta, lamentele velate, rassegnazione o colpevolizzazione implicita.',
    color: '#B08BE0',
  },
  provocative: {
    label: 'Provocatorio',
    short: 'Provocazione',
    description: 'Stimolo insistente o frase che cerca una reazione nell\u2019interlocutore.',
    color: '#D98BA4',
  },
  aggressive: {
    label: 'Aggressivo',
    short: 'Aggressività',
    description: 'Attacco diretto, imperativo ostile o tonalità conflittuale esplicita.',
    color: '#F0654E',
  },
  critical: {
    label: 'Critico',
    short: 'Critica',
    description: 'Valutazione negativa di un contenuto, di un comportamento o di una proposta.',
    color: '#DC8A55',
  },
  playful: {
    label: 'Scherzoso',
    short: 'Gioco',
    description: 'Tono leggero e giocoso, senza attacco personale.',
    color: '#9BE564',
  },
  ambiguous: {
    label: 'Ambiguo',
    short: 'Ambiguo',
    description: 'Le evidenze non bastano per una lettura sufficientemente affidabile.',
    color: '#8A93A1',
  },
};

const STYLE_PRIORITY: CommunicationStyle[] = [
  'sarcastic',
  'aggressive',
  'passive_aggressive',
  'provocative',
  'ironic',
  'critical',
  'humorous',
  'playful',
  'serious',
  'neutral',
];

const ATTACK_CATEGORIES: ToxicityCategory[] = [
  'insult',
  'aggression',
  'threat',
  'discrimination',
  'hate',
  'humiliation',
  'manipulation',
  'intimidation',
];

const SEVERE_CATEGORIES: ToxicityCategory[] = [
  'threat',
  'hate',
  'discrimination',
  'intimidation',
];

const PRAISE_TERMS = [
  'complimenti',
  'bravo',
  'brava',
  'bravi',
  'genio',
  'einstein',
  'campione',
  'ottimo',
  'perfetto',
  'fantastico',
  'great job',
  'well done',
  'nice job',
  'genius',
  'brilliant',
  'good job',
];

const NEGATIVE_EVAL_TERMS = [
  'stupido',
  'stupida',
  'stupidi',
  'idiota',
  'idioti',
  'fallimento',
  'fallito',
  'fallita',
  'inutile',
  'patetico',
  'patetica',
  'ridicolo',
  'ridicola',
  'incapace',
  'sbagliato',
  'sbagliata',
  'errore',
  'stupid',
  'idiot',
  'failure',
  'useless',
  'pathetic',
  'ridiculous',
  'wrong',
];

const PERSONAL_ATTACK_TERMS = [
  'stupido',
  'stupida',
  'stupidi',
  'stupide',
  'idiota',
  'idioti',
  'cretino',
  'cretina',
  'imbecille',
  'deficiente',
  'fallimento',
  'fallito',
  'fallita',
  'perdente',
  'inutile',
  'patetico',
  'patetica',
  'ridicolo',
  'ridicola',
  'incapace',
  'stupid',
  'idiot',
  'moron',
  'failure',
  'loser',
  'pathetic',
  'useless',
  'ridiculous',
];

const JOKE_TERMS = [
  'scherzo',
  'scherzando',
  'scherzavo',
  'battuta',
  'per ridere',
  'si fa per ridere',
  'ridere',
  'ahah',
  'ah ah',
  'haha',
  'lol',
  'joking',
  'just kidding',
  'kidding',
  'funny',
  'joke',
];

const PLAYFUL_TERMS = [
  'dai',
  'figurati',
  'tranquillo',
  'tranquilla',
  'simpatico',
  'simpatica',
  'divertente',
  'gioco',
  'scherzoso',
  'playful',
  'come on',
  'fun',
];

const IRONY_TERMS = [
  'complimenti',
  'bravo',
  'brava',
  'genio',
  'einstein',
  'certo',
  'ma va',
  'figurati',
  'per favore',
  'ovviamente',
  'sicuro',
  'chiaro',
  'evviva',
  'wow',
  'great',
  'nice',
  'genius',
  'sure',
  'of course',
  'well done',
];

const SARCASM_TERMS = [
  'bravo genio',
  'che genio',
  'complimenti davvero',
  'certo come no',
  'ma va',
  'ma figurati',
  'ma per favore',
  'campione di intelligenza',
  'nice job genius',
  'what a genius',
  'sure you are',
];

const PASSIVE_TERMS = [
  'tranquillo',
  'tranquilla',
  'tanto',
  'ormai',
  'come vuoi',
  'fai tu',
  'va bene',
  'non importa',
  'non mi interessa',
  'sono abituato',
  'sono abituata',
  'ci sono abituato',
  'ci sono abituata',
  'solita',
  'solito',
  'non preoccuparti',
  'nessun problema',
  'come al solito',
  'whatever',
  'no worries',
  "i'm used to",
  'as usual',
  'your decisions',
  'your choice',
  'fine',
];

const PROVOCATION_TERMS = [
  'dai',
  'e allora',
  'che problema hai',
  'provaci',
  'vediamo',
  'sfida',
  'ah si',
  'davvero',
  'allora',
  'come on',
  'prove it',
  'really',
  'you think',
];

const CRITICISM_TERMS = [
  'non condivido',
  'non sono d\u2019accordo',
  'non sono d\'accordo',
  'secondo me sbagli',
  'hai sbagliato',
  'critico',
  'critica',
  'criticabile',
  'idea sbagliata',
  'proposta sbagliata',
  'non funziona',
  'non ha senso',
  'i disagree',
  'i don\u2019t agree',
  "i don't agree",
  'this idea is wrong',
  'that is incorrect',
  'your argument is flawed',
];

const REPAIR_TERMS = [
  'mi dispiace',
  'scusa',
  'scusami',
  'ho esagerato',
  'ripartiamo',
  'torniamo a parlare',
  'sorry',
  'i apologize',
  'apologize',
  'my bad',
  'let us restart',
];

const DIRECT_PRONOUNS = ['tu', 'ti', 'te', 'tuo', 'tua', 'tuoi', 'tue', 'voi', 'you', 'your'];

function hasAny(norm: string, terms: string[]): boolean {
  return terms.some((term) => phraseRegex(term).test(norm));
}

function countMatches(norm: string, terms: string[]): number {
  return terms.reduce((count, term) => (phraseRegex(term).test(norm) ? count + 1 : count), 0);
}

function isAttackCategory(category: ToxicityCategory): boolean {
  return ATTACK_CATEGORIES.includes(category);
}

function uniqueStyles(values: CommunicationStyle[]): CommunicationStyle[] {
  return [...new Set(values)];
}

export function isCommunicationStyle(value: unknown): value is CommunicationStyle {
  return (
    typeof value === 'string' &&
    (Object.prototype.hasOwnProperty.call(STYLE_META, value) as boolean)
  );
}

export function normalizeStyleList(values: unknown): CommunicationStyle[] {
  if (!Array.isArray(values)) return [];
  return uniqueStyles(values.filter(isCommunicationStyle));
}

export function sortStyles(styles: CommunicationStyle[]): CommunicationStyle[] {
  return [...styles].sort(
    (a, b) =>
      STYLE_PRIORITY.indexOf(a) - STYLE_PRIORITY.indexOf(b) ||
      a.localeCompare(b)
  );
}

/** Converte una tossicità 1-10 nel vecchio indice 0-100, solo per colori/fasce. */
export function toxicityToScore(toxicity: number): number {
  const value = clamp(Number.isFinite(toxicity) ? toxicity : 1, 1, 10);
  return clamp(Math.round(((value - 1) / 9) * 100), 0, 100);
}

export function clampToxicity(value: number): number {
  return clamp(Math.round((Number.isFinite(value) ? value : 1) * 10) / 10, 1, 10);
}

interface DerivedStyle {
  styles: CommunicationStyle[];
  primaryStyle: CommunicationStyle;
  secondaryStyles: CommunicationStyle[];
  styleConfidence: number;
  ambiguity: boolean;
  contextRole: ContextRole;
  contextNote: string;
  semanticExplanation: string;
  jokeCue: boolean;
  attack: boolean;
  direct: boolean;
  seriousCue: boolean;
  passiveCueCount: number;
}

function inferHistoryToxicity(entry: ContextHistoryEntry): number {
  if (typeof entry.toxicity === 'number' && Number.isFinite(entry.toxicity)) {
    return clampToxicity(entry.toxicity);
  }
  const attack = entry.categories.some(isAttackCategory);
  if (!attack) return 1;
  if (entry.categories.some((category) => SEVERE_CATEGORIES.includes(category))) return 8;
  return 6;
}

function historyTensionContext(history: ContextHistoryEntry[]): {
  hostileRecent: number;
  recentCount: number;
  hostileRatio: number;
} {
  const recent = history.slice(-8);
  const hostileRecent = recent.filter((entry) => {
    const toxicity = inferHistoryToxicity(entry);
    const style = entry.primaryStyle ?? entry.styles?.[0];
    return (
      toxicity >= 5 ||
      style === 'aggressive' ||
      style === 'sarcastic' ||
      style === 'passive_aggressive' ||
      entry.categories.some(isAttackCategory)
    );
  }).length;
  return {
    hostileRecent,
    recentCount: recent.length,
    hostileRatio: recent.length > 0 ? hostileRecent / recent.length : 0,
  };
}

function deriveStyle(input: {
  text: string;
  language: string;
  categories: ToxicityCategory[];
  flags: ContextFlag[];
  target: TargetType;
  score: number;
  history: ContextHistoryEntry[];
}): DerivedStyle {
  const norm = normalizeForMatch(input.text);
  const tokens = tokenize(input.text);
  const attackCategories = input.categories.filter(isAttackCategory);
  const inferredAttack =
    hasAny(norm, PERSONAL_ATTACK_TERMS) &&
    !input.flags.includes('negation') &&
    !input.flags.includes('hypothetical');
  const attack = attackCategories.length > 0 || inferredAttack;
  const direct = input.target === 'person' || input.target === 'group';
  const severe = input.categories.some((category) => SEVERE_CATEGORIES.includes(category));
  const criticism = input.flags.includes('criticism');
  const disagreement = input.flags.includes('disagreement');
  const quotation = input.flags.includes('quoted') || input.flags.includes('reported');
  const question = /\?/.test(input.text);

  const praiseCue = hasAny(norm, PRAISE_TERMS);
  const negativeCue = hasAny(norm, NEGATIVE_EVAL_TERMS);
  const jokeCue = hasAny(norm, JOKE_TERMS);
  const playfulCue = hasAny(norm, PLAYFUL_TERMS);
  const ironyCue = hasAny(norm, IRONY_TERMS);
  const sarcasmCue = hasAny(norm, SARCASM_TERMS);
  const passiveCueCount = countMatches(norm, PASSIVE_TERMS);
  const provocationCue = hasAny(norm, PROVOCATION_TERMS);
  const criticismCue = hasAny(norm, CRITICISM_TERMS);
  const repairCue = hasAny(norm, REPAIR_TERMS);
  const directPronoun = hasAny(norm, DIRECT_PRONOUNS);
  const seriousCue =
    hasAny(norm, ['penso', 'credo', 'ritengo', 'secondo me', 'i think', 'i believe', 'we should', 'dobbiamo']) ||
    (tokens.length >= 6 && !jokeCue && !ironyCue && !praiseCue);

  const styles: CommunicationStyle[] = [];
  const passive = passiveCueCount >= 2 || (passiveCueCount >= 1 && direct && directPronoun);
  const sarcasm =
    sarcasmCue ||
    (praiseCue && (negativeCue || attack || criticism)) ||
    (jokeCue && attack && direct);
  const irony = ironyCue || sarcasmCue || (jokeCue && !attack) || passive;

  if (attack) {
    styles.push('aggressive');
  }
  if (input.categories.includes('aggression') || input.categories.includes('intimidation')) {
    if (!styles.includes('aggressive')) styles.push('aggressive');
  }
  if (sarcasm) styles.push('sarcastic');
  if (passive) styles.push('passive_aggressive');
  if (provocationCue && (direct || attack || question || sarcasm || passive) && !repairCue) {
    styles.push('provocative');
  }
  if (criticism || criticismCue || disagreement) styles.push('critical');
  if (irony || sarcasm) styles.push('ironic');
  if ((jokeCue || (praiseCue && !negativeCue && !attack)) && !attack) styles.push('humorous');
  if ((jokeCue || playfulCue) && !attack && !passive) styles.push('playful');
  if (disagreement || criticism || criticismCue) styles.push('serious');
  if (seriousCue && !attack && !jokeCue && !sarcasm && !passive) styles.push('serious');
  if (repairCue) styles.push('neutral');
  if (styles.length === 0) styles.push(tokens.length <= 2 ? 'ambiguous' : 'neutral');

  const conflict = (jokeCue || praiseCue) && attack;
  const cueCount =
    Number(praiseCue) +
    Number(negativeCue) +
    Number(jokeCue) +
    Number(ironyCue) +
    Number(sarcasmCue) +
    Math.min(2, passiveCueCount) +
    Number(provocationCue) +
    Number(criticismCue) +
    Number(repairCue);
  let styleConfidence =
    0.38 +
    Math.min(0.3, cueCount * 0.06) +
    (attack ? 0.1 : 0) +
    (sarcasmCue ? 0.08 : 0) +
    (passive ? 0.04 : 0) -
    (tokens.length <= 2 ? 0.08 : 0) -
    (quotation ? 0.08 : 0) -
    (conflict ? 0.03 : 0);
  styleConfidence = clamp(Math.round(styleConfidence * 100) / 100, 0.25, 0.92);

  const ambiguity =
    styleConfidence < 0.4 ||
    (tokens.length < 3 && cueCount < 2 && !attack && !repairCue);
  const sorted = sortStyles(styles);
  let primaryStyle: CommunicationStyle = 'neutral';
  if (ambiguity && !attack && !sarcasm && !passive) {
    primaryStyle = 'ambiguous';
  } else if (
    styles.includes('serious') &&
    !attack &&
    !sarcasm &&
    !passive &&
    !styles.includes('ironic') &&
    !styles.includes('provocative')
  ) {
    primaryStyle = 'serious';
  } else {
    primaryStyle = sorted.find((style) => style !== 'neutral' && style !== 'ambiguous') ?? sorted[0] ?? 'neutral';
  }
  if (primaryStyle === 'ambiguous' && !styles.includes('ambiguous')) styles.push('ambiguous');
  const secondaryStyles = sorted.filter((style) => style !== primaryStyle).slice(0, 3);

  let contextRole: ContextRole = 'neutral';
  if (quotation) contextRole = 'quoted';
  else if (repairCue) contextRole = 'repair';
  else if (attack) contextRole = input.flags.includes('escalation') ? 'escalation' : 'attack';
  else if (input.flags.includes('escalation')) contextRole = 'escalation';
  else if (sarcasm || passive) contextRole = 'provocation';
  else if (criticism) contextRole = 'criticism';
  else if (disagreement) contextRole = 'disagreement';
  else if (irony) contextRole = 'irony';
  else if (jokeCue) contextRole = 'joke';

  const history = historyTensionContext(input.history);
  const contextParts: string[] = [];
  if (input.history.length === 0) {
    contextParts.push('Nessun turno precedente: lettura limitata alla frase corrente.');
  } else {
    contextParts.push(
      `Contesto recente: ${history.recentCount} frasi, ${history.hostileRecent} con segnali ostili.`
    );
  }
  if (quotation) {
    contextParts.push('Parole riportate o citate: non vengono attribuite direttamente a chi parla.');
  }
  if (attack && history.hostileRatio >= 0.5) {
    contextParts.push('Il clima recente è già conflittuale: l\u2019attacco si inserisce in un\u2019escalation.');
  } else if (!attack && history.hostileRatio >= 0.5 && (jokeCue || ironyCue || passive)) {
    contextParts.push('Il contesto recente è teso: una battuta non basta a rendere innocuo il messaggio.');
  } else if (!attack && history.hostileRecent === 0 && (jokeCue || playfulCue)) {
    contextParts.push('Nessun segnale ostile recente: la lettura scherzosa è più plausibile.');
  }
  if (input.flags.includes('hypothetical')) {
    contextParts.push('Contesto ipotetico o di esempio: non è un attacco diretto.');
  }
  if (input.flags.includes('negation')) {
    contextParts.push('La negazione attenua l\u2019espressione.');
  }

  const explanationParts: string[] = [];
  if (attack && (sarcasm || jokeCue)) {
    explanationParts.push(
      'Sarcasmo o scherzo dichiarato usato insieme a un attacco: la battuta non annulla il contenuto offensivo.'
    );
  } else if (attack && severe) {
    explanationParts.push('Attacco grave con minaccia, intimidazione o svalutazione profonda.');
  } else if (attack) {
    explanationParts.push('Attacco diretto alla persona o al gruppo, non semplice critica al contenuto.');
  } else if (passive) {
    explanationParts.push(
      'Rassegnazione, rassicurazione e riferimento implicito alle scelte altrui suggeriscono comunicazione passivo-aggressiva.'
    );
  } else if (criticism || disagreement) {
    explanationParts.push(
      'Critica o dissenso su contenuto o comportamento: non è tossicità di per sé, ma il tono può risultare conflittuale.'
    );
  } else if (sarcasm) {
    explanationParts.push('Ironia con intento derisorio o svalutante.');
  } else if (irony || jokeCue) {
    explanationParts.push(
      'Ironia o battuta senza attacco esplicito: il significato dipende dal contesto e dal tono.'
    );
  } else if (repairCue) {
    explanationParts.push('Tentativo di riparazione o chiarimento dopo un momento di conflitto.');
  } else if (tokens.length <= 2) {
    explanationParts.push('Frase molto breve: le evidenze non bastano per una classificazione sicura.');
  } else {
    explanationParts.push('Nessun marcatore di attacco o di stile prevalente: lettura neutra o informativa.');
  }
  if (history.hostileRecent > 0) {
    explanationParts.push(
      history.hostileRecent === 1
        ? 'La finestra recente contiene 1 frase ostile; il contesto pesa sulla lettura.'
        : `La finestra recente contiene ${history.hostileRecent} frasi ostili; il contesto pesa sulla lettura.`
    );
  }

  return {
    styles: uniqueStyles(styles),
    primaryStyle,
    secondaryStyles,
    styleConfidence,
    ambiguity,
    contextRole,
    contextNote: contextParts.join(' '),
    semanticExplanation: explanationParts.join(' '),
    jokeCue,
    attack,
    direct,
    seriousCue,
    passiveCueCount,
  };
}

function deriveToxicity(input: {
  score: number;
  categories: ToxicityCategory[];
  target: TargetType;
  flags: ContextFlag[];
  text: string;
  history: ContextHistoryEntry[];
  style: DerivedStyle;
}): { toxicity: number; toxicityConfidence: number } {
  const attack = input.style.attack;
  const direct = input.style.direct;
  const addressed = input.target !== 'idea' && input.target !== 'self';
  const severe = input.categories.some((category) => SEVERE_CATEGORIES.includes(category));
  const profanityOnly =
    input.categories.includes('profanity') && !input.categories.some((category) => category !== 'profanity');
  const criticismOnly =
    (input.flags.includes('criticism') || input.flags.includes('disagreement')) && !attack;
  const ironicOnly =
    (input.style.primaryStyle === 'ironic' ||
      input.style.primaryStyle === 'humorous' ||
      input.style.primaryStyle === 'playful') &&
    !attack &&
    !input.style.passiveCueCount;
  const quoted = input.flags.includes('quoted') || input.flags.includes('reported');
  const hypothetical = input.flags.includes('hypothetical');
  const negated = input.flags.includes('negation');

  let value = 1 + (clamp(input.score, 0, 100) / 100) * 9;

  if (input.categories.includes('threat') || input.categories.includes('hate')) value = Math.max(value, 8.5);
  if (input.categories.includes('discrimination')) value = Math.max(value, 8);
  if (input.categories.includes('humiliation') && addressed) value = Math.max(value, 6.5);
  if (input.categories.includes('insult') && addressed) value = Math.max(value, 6);
  if (input.categories.includes('intimidation') || input.categories.includes('manipulation')) {
    value = Math.max(value, 5.5);
  }
  if (input.style.styles.includes('sarcastic') && attack && addressed) value = Math.max(value, 7);
  if (input.style.styles.includes('aggressive') && addressed) value = Math.max(value, 5.5);
  if (input.style.styles.includes('passive_aggressive') && addressed) {
    value = Math.max(value, 4);
    if (!attack) value = Math.min(value, 6);
  }
  if (input.style.styles.includes('provocative') && addressed && !attack) value = Math.max(value, 2.5);
  if (input.style.jokeCue && attack && addressed) value = Math.max(value, 7);

  if (profanityOnly && !attack) value = Math.min(value, 3);
  if (criticismOnly) value = Math.min(value, 2);
  if (ironicOnly) value = Math.min(value, 3);
  if (!attack && input.target === 'idea') value = Math.min(value, 3);
  if (input.target === 'self') value = Math.min(value, 4);
  if (quoted) value -= 1;
  if (hypothetical) value -= 1;
  if (negated) value -= 1.5;
  if (input.text.trim().length === 0) value = 1;

  const history = historyTensionContext(input.history);
  let confidence =
    0.42 +
    (attack ? 0.16 : 0) +
    (severe ? 0.08 : 0) +
    (direct ? 0.06 : 0) +
    (input.style.passiveCueCount >= 2 ? 0.05 : 0) -
    (quoted ? 0.1 : 0) -
    (hypothetical ? 0.08 : 0) -
    (input.style.ambiguity ? 0.14 : 0) -
    (history.hostileRatio >= 0.5 ? 0.02 : 0);
  confidence = clamp(Math.round(confidence * 100) / 100, 0.25, 0.9);

  return {
    toxicity: clampToxicity(value),
    toxicityConfidence: confidence,
  };
}

export interface TensionResult {
  value: number;
  trend: TensionTrend;
}

function entryStyle(entry: ContextHistoryEntry): CommunicationStyle | undefined {
  return entry.primaryStyle ?? entry.styles?.[0];
}

function isHostileEntry(entry: ContextHistoryEntry): boolean {
  const style = entryStyle(entry);
  return (
    inferHistoryToxicity(entry) >= 5 ||
    style === 'aggressive' ||
    style === 'sarcastic' ||
    style === 'passive_aggressive' ||
    style === 'provocative' ||
    entry.categories.some(isAttackCategory) ||
    entry.flags?.includes('escalation') === true
  );
}

function computeTrend(values: number[]): TensionTrend {
  if (values.length === 0) return 'unknown';
  if (values.length < 2) return 'stable';
  const recent = values.slice(-3);
  const previous = values.slice(Math.max(0, values.length - 6), Math.max(0, values.length - 3));
  const recentMean = recent.reduce((sum, value) => sum + value, 0) / recent.length;
  const previousMean =
    previous.length > 0 ? previous.reduce((sum, value) => sum + value, 0) / previous.length : recentMean;
  const delta = recentMean - previousMean;
  if (delta >= 0.55) return 'rising';
  if (delta <= -0.55) return 'falling';
  return 'stable';
}

/**
 * Tensione incrementale. Non è una copia della tossicità:
 * pesa ostilità ripetuta, frase ostile consecutiva, categorie distinte,
 * accelerazione del tono e flag di escalation.
 */
export function deriveTension(history: ContextHistoryEntry[], current: ContextHistoryEntry): TensionResult {
  const sequence = [...history.slice(-11), current];
  const recent = sequence.slice(-8);
  const currentHostile = isHostileEntry(current);
  const hostileCount = recent.filter(isHostileEntry).length;
  const hostileRatio = recent.length > 0 ? hostileCount / recent.length : 0;
  let consecutive = 0;
  for (let index = recent.length - 1; index >= 0; index -= 1) {
    if (!isHostileEntry(recent[index])) break;
    consecutive += 1;
  }
  const distinctCategories = new Set(
    recent.flatMap((entry) => entry.categories.filter(isAttackCategory))
  ).size;
  const previous = recent.slice(0, Math.max(0, recent.length - 1));
  const previousToxicity =
    previous.length > 0
      ? previous.reduce((sum, entry) => sum + inferHistoryToxicity(entry), 0) / previous.length
      : inferHistoryToxicity(current);
  const delta = inferHistoryToxicity(current) - previousToxicity;
  const escalation =
    current.flags?.includes('escalation') === true ||
    recent.some((entry) => entry.flags?.includes('escalation'));

  let value: number;
  if (recent.length === 1) {
    value = 1 + Math.max(0, inferHistoryToxicity(current) - 4) * 0.45;
    if (current.flags?.includes('escalation')) value += 0.5;
  } else {
    value =
      1 +
      hostileRatio * 3.2 +
      Math.max(0, consecutive - 1) * 0.7 +
      Math.min(3, distinctCategories) * 0.35 +
      Math.max(0, delta) * 0.45 +
      (escalation ? 0.7 : 0) +
      (currentHostile && hostileRatio >= 0.6 ? 0.4 : 0);
  }

  const previousValues: number[] = [];
  for (let index = 1; index <= sequence.length; index += 1) {
    const prefix = sequence.slice(0, index);
    const last = prefix[prefix.length - 1];
    if (!last) continue;
    const prior = prefix.slice(0, -1);
    const priorHostile = prior.slice(-8).filter(isHostileEntry).length;
    const ratio = prior.length > 0 ? priorHostile / Math.min(8, prior.length) : 0;
    previousValues.push(1 + ratio * 3.2);
  }
  const trend = computeTrend([...previousValues.slice(0, -1), value]);

  return { value: clamp(Math.round(value * 10) / 10, 1, 10), trend };
}

export interface CommunicationDerivationInput {
  text: string;
  language: string;
  score: number;
  categories: ToxicityCategory[];
  flags: ContextFlag[];
  target: TargetType;
  confidence: number;
  history?: ContextHistoryEntry[];
  overrides?: Partial<{
    styles: CommunicationStyle[];
    primaryStyle: CommunicationStyle;
    secondaryStyles: CommunicationStyle[];
    toxicity: number;
    tension: number;
    styleConfidence: number;
    toxicityConfidence: number;
    ambiguity: boolean;
    semanticExplanation: string;
    contextRole: ContextRole;
    contextNote: string;
  }>;
}

export interface CommunicationDerivation {
  styles: CommunicationStyle[];
  primaryStyle: CommunicationStyle;
  secondaryStyles: CommunicationStyle[];
  toxicity: number;
  tension: number;
  styleConfidence: number;
  toxicityConfidence: number;
  ambiguity: boolean;
  semanticExplanation: string;
  contextRole: ContextRole;
  contextNote: string;
}

export function deriveCommunication(input: CommunicationDerivationInput): CommunicationDerivation {
  const history = input.history ?? [];
  const style = deriveStyle({
    text: input.text,
    language: input.language,
    categories: input.categories,
    flags: input.flags,
    target: input.target,
    score: input.score,
    history,
  });
  const derivedToxicity = deriveToxicity({
    score: input.score,
    categories: input.categories,
    target: input.target,
    flags: input.flags,
    text: input.text,
    history,
    style,
  });

  const overrideStyles = normalizeStyleList(input.overrides?.styles);
  const styles = overrideStyles.length > 0 ? overrideStyles : style.styles;
  let primaryStyle: CommunicationStyle =
    input.overrides?.primaryStyle && isCommunicationStyle(input.overrides.primaryStyle)
      ? input.overrides.primaryStyle
      : style.primaryStyle;
  if (!styles.includes(primaryStyle)) {
    primaryStyle = sortStyles(styles)[0] ?? style.primaryStyle;
  }
  const secondaryStyles =
    input.overrides?.secondaryStyles && input.overrides.secondaryStyles.length > 0
      ? normalizeStyleList(input.overrides.secondaryStyles).filter((item) => item !== primaryStyle).slice(0, 4)
      : styles.filter((item) => item !== primaryStyle).slice(0, 4);

  const toxicity = clampToxicity(input.overrides?.toxicity ?? derivedToxicity.toxicity);
  const currentEntry: ContextHistoryEntry = {
    text: input.text,
    categories: input.categories,
    styles,
    primaryStyle,
    toxicity,
    ts: 0,
    confidence: input.confidence,
    target: input.target,
    flags: input.flags,
  };
  const tension = clampToxicity(
    input.overrides?.tension ?? deriveTension(history, currentEntry).value
  );

  return {
    styles,
    primaryStyle,
    secondaryStyles,
    toxicity,
    tension,
    styleConfidence: clamp(
      input.overrides?.styleConfidence ?? style.styleConfidence,
      0,
      1
    ),
    toxicityConfidence: clamp(
      input.overrides?.toxicityConfidence ?? derivedToxicity.toxicityConfidence,
      0,
      1
    ),
    ambiguity: input.overrides?.ambiguity ?? style.ambiguity,
    semanticExplanation:
      input.overrides?.semanticExplanation?.trim() || style.semanticExplanation,
    contextRole: input.overrides?.contextRole ?? style.contextRole,
    contextNote: input.overrides?.contextNote?.trim() || style.contextNote,
  };
}

export function applyProsodyToAnalysis(
  analysis: SentenceAnalysis,
  prosody: ProsodySnapshot | undefined
): SentenceAnalysis {
  if (!prosody) return analysis;
  if (!prosody.available) {
    return {
      ...analysis,
      prosody,
      contextNote: analysis.contextNote,
    };
  }

  let styleConfidence = analysis.styleConfidence;
  if (analysis.styles.includes('aggressive') && prosody.volume === 'high') styleConfidence += 0.05;
  if (
    (analysis.styles.includes('humorous') || analysis.styles.includes('ironic')) &&
    prosody.volumeVariability === 'animated'
  ) {
    styleConfidence += 0.04;
  }
  if (analysis.styles.includes('sarcastic') && prosody.volumeVariability === 'flat') {
    styleConfidence += 0.03;
  }
  styleConfidence = clamp(Math.round(styleConfidence * 100) / 100, 0, 1);

  const notes: string[] = [];
  if (prosody.volume === 'high' && !analysis.styles.includes('aggressive')) {
    notes.push('Volume elevato senza attacco testuale: non aumenta la tossicità.');
  }
  if (prosody.volumeVariability === 'flat' && analysis.styles.includes('sarcastic')) {
    notes.push('Tono più piatto del solito: compatibile con sarcasmo, ma non è una prova.');
  }
  if (prosody.laughAvailable === false) {
    notes.push('Rilevamento risate non disponibile in questa versione.');
  }

  const contextNote = [analysis.contextNote, ...notes].filter(Boolean).join(' ');

  return {
    ...analysis,
    prosody,
    styleConfidence,
    ambiguity: styleConfidence < 0.4 ? true : analysis.ambiguity,
    contextNote,
  };
}

export interface ConversationCommunication {
  toxicity: number;
  meanToxicity: number;
  peakToxicity: number;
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

export function emptyConversationCommunication(): ConversationCommunication {
  return {
    toxicity: 1,
    meanToxicity: 1,
    peakToxicity: 1,
    tension: 1,
    tensionTrend: 'unknown',
    tensionHistory: [],
    primaryStyle: 'neutral',
    secondaryStyles: [],
    styleDistribution: [],
    ambiguousCount: 0,
    ambiguityRatio: 0,
    confidenceMean: 0,
  };
}

function toHistoryEntry(analysis: SentenceAnalysis, index: number): ContextHistoryEntry {
  return {
    text: analysis.text,
    categories: analysis.categories,
    styles: analysis.styles,
    primaryStyle: analysis.primaryStyle,
    toxicity: analysis.toxicity,
    tension: analysis.tension,
    ts: analysis.ts || index,
    confidence: analysis.confidence,
    target: analysis.target,
    flags: analysis.flags,
  };
}

export function computeTensionTimeline(
  analyses: SentenceAnalysis[]
): { ts: number; value: number }[] {
  const history: ContextHistoryEntry[] = [];
  return analyses.map((analysis, index) => {
    const entry = toHistoryEntry(analysis, index);
    const tension = deriveTension(history, entry).value;
    history.push(entry);
    return { ts: analysis.ts, value: tension };
  });
}

export function computeConversationCommunication(
  analyses: SentenceAnalysis[]
): ConversationCommunication {
  if (analyses.length === 0) return emptyConversationCommunication();

  let weightSum = 0;
  let weightedToxicity = 0;
  for (const analysis of analyses) {
    const weight = 0.5 + 0.5 * clamp(analysis.confidence, 0, 1);
    weightSum += weight;
    weightedToxicity += analysis.toxicity * weight;
  }
  const meanToxicity = weightedToxicity / Math.max(1, weightSum);
  const peakToxicity = Math.max(...analyses.map((analysis) => analysis.toxicity));

  const history: ContextHistoryEntry[] = [];
  const tensionHistory: { ts: number; value: number }[] = [];
  for (const analysis of analyses) {
    const entry = toHistoryEntry(analysis, tensionHistory.length);
    const tension = deriveTension(history, entry);
    history.push(entry);
    tensionHistory.push({ ts: analysis.ts, value: tension.value });
  }
  const tension = tensionHistory[tensionHistory.length - 1]?.value ?? 1;
  const tensionValues = tensionHistory.map((entry) => entry.value);
  const tensionTrend = computeTrend(tensionValues);

  const counts = new Map<CommunicationStyle, number>();
  let totalLabels = 0;
  for (const analysis of analyses) {
    for (const style of analysis.styles) {
      counts.set(style, (counts.get(style) ?? 0) + 1);
      totalLabels += 1;
    }
  }
  const styleDistribution = [...counts.entries()]
    .map(([style, count]) => ({
      style,
      count,
      share: totalLabels > 0 ? count / totalLabels : 0,
    }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        STYLE_PRIORITY.indexOf(a.style) - STYLE_PRIORITY.indexOf(b.style)
    );

  const candidateStyles = styleDistribution
    .map((entry) => entry.style)
    .filter((style) => style !== 'neutral' && style !== 'ambiguous');
  const primaryStyle = candidateStyles[0] ?? styleDistribution[0]?.style ?? 'neutral';
  const secondaryStyles = candidateStyles.filter((style) => style !== primaryStyle).slice(0, 3);

  const ambiguousCount = analyses.filter((analysis) => analysis.ambiguity).length;
  const confidenceMean =
    analyses.reduce((sum, analysis) => sum + analysis.confidence, 0) / analyses.length;

  return {
    toxicity: clampToxicity(meanToxicity),
    meanToxicity: clampToxicity(meanToxicity),
    peakToxicity: clampToxicity(peakToxicity),
    tension,
    tensionTrend,
    tensionHistory,
    primaryStyle,
    secondaryStyles,
    styleDistribution,
    ambiguousCount,
    ambiguityRatio: ambiguousCount / analyses.length,
    confidenceMean: Math.round(confidenceMean * 100) / 100,
  };
}

export function conversationFromCommunication(
  base: Omit<ConversationScore, keyof ConversationCommunication>,
  communication: ConversationCommunication
): ConversationScore {
  return { ...base, ...communication };
}
