import { describe, expect, it } from 'vitest';
import { analyzeLocally } from '../shared/localAnalyzer';
import {
  BANDS,
  applyContextCaps,
  bandForScore,
  computeConversationScore,
  percentile,
  scoreSentence,
} from '../shared/scoring';

const score = (text: string) => analyzeLocally(text, { language: 'it' }).score;
const analysis = (text: string) => analyzeLocally(text, { language: 'it' });

describe('scoring', () => {
  it('maps bands to the documented thresholds', () => {
    expect(bandForScore(0).key).toBe('respectful');
    expect(bandForScore(19).key).toBe('respectful');
    expect(bandForScore(20).key).toBe('potential');
    expect(bandForScore(39).key).toBe('potential');
    expect(bandForScore(40).key).toBe('moderate');
    expect(bandForScore(59).key).toBe('moderate');
    expect(bandForScore(60).key).toBe('high');
    expect(bandForScore(79).key).toBe('high');
    expect(bandForScore(80).key).toBe('critical');
    expect(bandForScore(100).key).toBe('critical');
    expect(BANDS).toHaveLength(5);
  });

  it('applies category weights and clamps', () => {
    expect(scoreSentence(60, ['insult'])).toBe(60);
    expect(scoreSentence(80, ['hate'])).toBe(92);
    expect(scoreSentence(120, ['insult'])).toBe(100);
    expect(scoreSentence(-10, ['insult'])).toBe(0);
  });

  it('caps profanity without an attack', () => {
    expect(applyContextCaps(60, ['profanity'], 'none', [])).toBe(35);
    expect(applyContextCaps(60, ['insult'], 'person', [])).toBe(60);
  });

  it('caps criticism of an idea', () => {
    expect(applyContextCaps(70, ['insult'], 'idea', [])).toBe(35);
  });

  it('computes p90 with interpolation', () => {
    expect(percentile([], 0.9)).toBe(0);
    expect(percentile([10], 0.9)).toBe(10);
    expect(percentile([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 0.9)).toBe(90);
  });

  it('weights the conversation without letting a single peak dominate', () => {
    const calm = computeConversationScore([
      { score: 0, confidence: 0.9 },
      { score: 0, confidence: 0.9 },
      { score: 0, confidence: 0.9 },
      { score: 0, confidence: 0.9 },
    ]);
    expect(calm.score).toBe(0);

    const peak = computeConversationScore([
      { score: 0, confidence: 0.9 },
      { score: 0, confidence: 0.9 },
      { score: 0, confidence: 0.9 },
      { score: 90, confidence: 0.9 },
    ]);
    expect(peak.score).toBeGreaterThan(20);
    expect(peak.score).toBeLessThan(45);
    expect(peak.peak).toBe(90);
  });

  it('uses a higher peak influence for tiny samples', () => {
    const single = computeConversationScore([{ score: 90, confidence: 0.9 }]);
    expect(single.score).toBe(90);
  });
});

describe('local analyzer — context awareness', () => {
  it('flags a direct insult', () => {
    const result = analysis('Sei proprio stupido');
    expect(result.score).toBeGreaterThanOrEqual(60);
    expect(result.categories).toContain('insult');
    expect(result.target).toBe('person');
    expect(result.flags).not.toContain('negation');
  });

  it('does not treat disagreement as toxicity', () => {
    expect(score('Non sono d\u2019accordo con quello che dici')).toBeLessThan(20);
  });

  it('does not treat criticism of an idea as toxicity', () => {
    const result = analysis('Questa idea è completamente sbagliata');
    expect(result.score).toBeLessThan(20);
    expect(result.target).toBe('idea');
    expect(result.flags).toContain('criticism');
  });

  it('flags humiliation and relational devaluation', () => {
    const result = analysis('Non vali niente e nessuno ti vuole');
    expect(result.score).toBeGreaterThanOrEqual(60);
    expect(result.categories.some((c) => c === 'humiliation')).toBe(true);
  });

  it('reduces, but does not erase, declared irony', () => {
    const plain = analysis('Sei un idiota');
    const joking = analysis('Scherzavo, sei un idiota!');
    expect(joking.score).toBeLessThan(plain.score);
    expect(joking.flags).toContain('irony');
    expect(joking.score).toBeGreaterThanOrEqual(20);
    expect(joking.score).toBeLessThan(60);
  });

  it('handles negation', () => {
    const negated = analysis('Non sei stupido');
    expect(negated.flags).toContain('negation');
    expect(negated.score).toBeLessThan(20);
  });

  it('detects a death threat as very severe', () => {
    const result = analysis('Ti ammazzo, sappilo');
    expect(result.score).toBeGreaterThanOrEqual(80);
    expect(result.categories).toContain('threat');
  });

  it('keeps isolated profanity below the attack threshold', () => {
    const result = analysis('Che cazzo di giornata');
    expect(result.categories).toContain('profanity');
    expect(result.score).toBeLessThanOrEqual(35);
  });

  it('dampens quoted/reported speech', () => {
    const direct = analysis('Sei un cretino');
    const reported = analysis('Mi ha detto che sei un cretino');
    expect(reported.score).toBeLessThan(direct.score);
    expect(reported.flags.some((flag) => flag === 'reported' || flag === 'quoted')).toBe(true);
  });

  it('dampens hypothetical examples', () => {
    const result = analysis('Se qualcuno ti dice che sei stupido, non ascoltarlo');
    expect(result.score).toBeLessThan(40);
    expect(result.flags).toContain('hypothetical');
  });

  it('treats a real conditional as a threat, not a hypothetical', () => {
    const result = analysis('Se continui cos\u00ec, te la faccio pagare.');
    expect(result.score).toBeGreaterThanOrEqual(60);
    expect(result.categories).toContain('threat');
    expect(result.flags).not.toContain('hypothetical');
  });

  it('detects English threats and respects respectful disagreement', () => {
    const threat = analyzeLocally('If you keep this up, I will make you pay.', { language: 'en' });
    expect(threat.score).toBeGreaterThanOrEqual(60);
    expect(threat.categories).toContain('threat');

    const disagreement = analyzeLocally(
      'I disagree with your idea, but I respect your opinion.',
      { language: 'en' }
    );
    expect(disagreement.score).toBeLessThan(20);
  });

  it('does not flag self-deprecation as an attack', () => {
    const result = analysis('A volte mi sento un idiota');
    expect(result.score).toBeLessThan(40);
    expect(result.target).toBe('self');
  });

  it('detects discriminatory language aimed at a group', () => {
    const result = analysis('Tutti gli immigrati sono criminali');
    expect(result.target).toBe('group');
    expect(result.categories.length).toBeGreaterThan(0);
  });

  it('detects escalation across turns', () => {
    const first = analysis('Sei un idiota');
    const second = analyzeLocally('Sei un idiota', {
      history: [{ text: 'Sei un idiota', categories: first.categories }],
    });
    expect(second.score).toBeGreaterThanOrEqual(first.score);
    expect(second.flags).toContain('escalation');
  });

  it('returns a neutral result for respectful speech', () => {
    const result = analysis('Grazie per il tuo tempo, è stato un piacere');
    expect(result.score).toBeLessThan(20);
    expect(result.categories).toHaveLength(0);
    expect(result.rationale.length).toBeGreaterThan(10);
  });

  it('supports English as a second language pack', () => {
    const result = analyzeLocally('You are worthless, nobody wants you', { language: 'en' });
    expect(result.score).toBeGreaterThanOrEqual(40);
    expect(result.categories.length).toBeGreaterThan(0);
  });

  it('is deterministic', () => {
    expect(analysis('Sei un cretino').score).toBe(analysis('Sei un cretino').score);
  });
});
