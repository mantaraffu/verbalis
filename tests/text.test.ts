import { describe, expect, it } from 'vitest';
import {
  mergeOverlappingText,
  normalizeForMatch,
  splitIntoSentences,
} from '../shared/text';

describe('text utilities', () => {
  it('splits sentences on terminal punctuation', () => {
    expect(splitIntoSentences('Ciao. Come stai? Bene!')).toEqual(['Ciao.', 'Come stai?', 'Bene!']);
  });

  it('keeps abbreviations together', () => {
    expect(splitIntoSentences('Vedi l\u2019art. 3 del decreto. Poi ne parliamo.')).toEqual([
      'Vedi l\u2019art. 3 del decreto.',
      'Poi ne parliamo.',
    ]);
  });

  it('keeps decimals together', () => {
    expect(splitIntoSentences('Il valore è 3.14 circa. Va bene.')).toEqual([
      'Il valore è 3.14 circa.',
      'Va bene.',
    ]);
  });

  it('handles multiple terminators', () => {
    expect(splitIntoSentences('Davvero?! Non ci credo...')).toEqual([
      'Davvero?!',
      'Non ci credo...',
    ]);
  });

  it('returns no empty fragments', () => {
    expect(splitIntoSentences('   ')).toEqual([]);
    expect(splitIntoSentences('...')).toEqual([]);
  });

  it('normalizes accents and quotes', () => {
    expect(normalizeForMatch('PERCH\u00c9 \u201cCOS\u00cc\u201d')).toBe('perche "cosi"');
  });

  it('merges overlapping whisper chunks without duplication', () => {
    const previous = 'Oggi parliamo di rispetto e di come';
    const incoming = 'di rispetto e di come si costruisce un dialogo';
    const result = mergeOverlappingText(previous, incoming);
    expect(result.overlapWords).toBe(5);
    expect(result.merged).toBe(
      'Oggi parliamo di rispetto e di come si costruisce un dialogo'
    );
  });

  it('concatenates chunks with no overlap', () => {
    const result = mergeOverlappingText('Prima parte.', 'Seconda parte.');
    expect(result.overlapWords).toBe(0);
    expect(result.merged).toBe('Prima parte. Seconda parte.');
  });
});
