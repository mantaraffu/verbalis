/** Utility testuali condivise (client + server). */

const ABBREVIATIONS = [
  'es',
  'ecc',
  'eccetera',
  'sig',
  'sigg',
  'dott',
  'dott.ssa',
  'prof',
  'avv',
  'ing',
  'arch',
  'geom',
  'rag',
  'on',
  'art',
  'cap',
  'pag',
  'fig',
  'tel',
  'n',
  'nn',
  'mr',
  'mrs',
  'dr',
  'st',
  'vs',
  'etc',
  'approx',
  'ca',
];

export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function stripDiacritics(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Normalizza per il matching: minuscolo, accenti rimossi, apostrofi uniformati. */
export function normalizeForMatch(text: string): string {
  return stripDiacritics(text.toLowerCase())
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”«»„]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface Token {
  word: string;
  start: number;
  end: number;
}

const WORD_RE = /[a-z0-9àèéìòùáíóúâêîôûäëïöüçñ']+/gi;

export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  for (const match of text.matchAll(WORD_RE)) {
    if (match.index === undefined) continue;
    tokens.push({ word: match[0], start: match.index, end: match.index + match[0].length });
  }
  return tokens;
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Regex con confini di parola tolleranti ad apostrofi e accenti. */
export function phraseRegex(phrase: string): RegExp {
  const normalized = normalizeForMatch(phrase);
  const body = escapeRegExp(normalized).replace(/\\?\s+/g, '\\s+');
  const boundary = "a-z0-9\\u00e0\\u00e8\\u00e9\\u00ec\\u00f2\\u00f9\\u00e1\\u00ed\\u00f3\\u00fa\\u00e2\\u00ea\\u00ee\\u00f4\\u00fb\\u00e4\\u00eb\\u00ef\\u00f6\\u00fc\\u00e7\\u00f1'";
  return new RegExp(`(?<![${boundary}])${body}(?![${boundary}])`, 'gi');
}

/** Divide il testo in frasi, rispettando abbreviazioni e decimali. */
export function splitIntoSentences(text: string): string[] {
  const clean = collapseWhitespace(text);
  if (!clean) return [];
  const sentences: string[] = [];
  let buffer = '';

  const push = () => {
    const trimmed = buffer.trim();
    if (trimmed.length > 0) sentences.push(trimmed);
    buffer = '';
  };

  for (let i = 0; i < clean.length; i += 1) {
    const char = clean[i];
    buffer += char;
    const isTerminator = char === '.' || char === '!' || char === '?' || char === '…';
    if (!isTerminator) continue;

    // Consuma punteggiatura terminale consecutiva (?!, ...)
    let j = i + 1;
    while (j < clean.length && /[.!?…]/.test(clean[j])) {
      buffer += clean[j];
      j += 1;
    }

    const next = clean[j];
    if (next !== undefined && next !== ' ') {
      i = j - 1;
      continue;
    }

    if (char === '.') {
      const lastWord = buffer
        .replace(/[.!?…]+$/, '')
        .split(/\s+/)
        .pop()
        ?.toLowerCase()
        ?.split(/['\u2019\u2018]/)
        .pop();
      const previousChar = clean[i - 1];
      if (lastWord && ABBREVIATIONS.includes(lastWord)) {
        i = j - 1;
        continue;
      }
      if (previousChar && /\d/.test(previousChar) && next && /\d/.test(next)) {
        i = j - 1;
        continue;
      }
      // Punto seguito da minuscola: probabile abbreviazione o errore, non dividere.
      const following = clean.slice(j).trimStart();
      if (following.length > 0 && /^[a-zàèéìòù]/.test(following)) {
        i = j - 1;
        continue;
      }
    }

    push();
    // salta gli spazi
    while (j < clean.length && clean[j] === ' ') j += 1;
    i = j - 1;
  }

  push();
  return sentences.filter((sentence) => /[a-z0-9àèéìòù]/i.test(sentence));
}

export interface MergeResult {
  merged: string;
  overlapWords: number;
}

/**
 * Unisce una nuova trascrizione con la precedente rimuovendo l'overlap
 * (usato per i chunk audio sovrapposti inviati a Whisper).
 */
export function mergeOverlappingText(previous: string, incoming: string): MergeResult {
  const prevWords = collapseWhitespace(previous).split(' ').filter(Boolean);
  const nextWords = collapseWhitespace(incoming).split(' ').filter(Boolean);
  if (prevWords.length === 0) return { merged: nextWords.join(' '), overlapWords: 0 };
  if (nextWords.length === 0) return { merged: prevWords.join(' '), overlapWords: 0 };

  const maxOverlap = Math.min(prevWords.length, nextWords.length, 24);
  for (let size = maxOverlap; size >= 2; size -= 1) {
    const prevSlice = prevWords.slice(-size).map((w) => normalizeForMatch(w));
    const nextSlice = nextWords.slice(0, size).map((w) => normalizeForMatch(w));
    if (prevSlice.every((word, index) => word === nextSlice[index])) {
      return {
        merged: [...prevWords, ...nextWords.slice(size)].join(' '),
        overlapWords: size,
      };
    }
  }
  return { merged: [...prevWords, ...nextWords].join(' '), overlapWords: 0 };
}

export function formatTimestamp(ms: number): string {
  const safe = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
}

/** Intervallo di tempo (ms) in cui una parola è stata pronunciata. */
export function estimateTimestamp(
  index: number,
  total: number,
  durationMs: number
): number {
  if (total <= 0) return 0;
  return Math.round((index / total) * durationMs);
}
