import { describe, expect, it } from 'vitest';
import { analyzeLocally } from '../shared/localAnalyzer';
import {
  applyProsodyToAnalysis,
  computeConversationCommunication,
  computeTensionTimeline,
} from '../shared/communication';
import type { ProsodySnapshot } from '../shared/types';

const analysis = (text: string) => analyzeLocally(text, { language: 'it' });

describe('communication styles', () => {
  it('marks ironic praise as low toxicity and not automatically aggressive', () => {
    const result = analysis('Complimenti, Einstein!');
    expect(result.styles).toContain('ironic');
    expect(result.styles).not.toContain('aggressive');
    expect(result.toxicity).toBeLessThanOrEqual(2);
    expect(result.ambiguity).toBe(false);
  });

  it('recognizes sarcasm with an insult as toxic', () => {
    const result = analysis('Complimenti, Einstein, non potevi fare una cosa più stupida.');
    expect(result.styles).toContain('sarcastic');
    expect(result.styles).toContain('aggressive');
    expect(result.toxicity).toBeGreaterThanOrEqual(7);
    expect(result.toxicity).toBeLessThanOrEqual(8);
  });

  it('keeps passive-aggressive communication below explicit attack levels', () => {
    const result = analysis('No, tranquillo, tanto ormai sono abituato alle tue decisioni.');
    expect(result.styles).toContain('passive_aggressive');
    expect(result.toxicity).toBeGreaterThanOrEqual(4);
    expect(result.toxicity).toBeLessThanOrEqual(6);
    expect(result.contextRole).toBe('provocation');
  });

  it('does not confuse serious criticism with toxicity', () => {
    const result = analysis('Non condivido quello che hai fatto e penso che tu abbia sbagliato.');
    expect(result.primaryStyle).toBe('serious');
    expect(result.styles).toContain('critical');
    expect(result.toxicity).toBeLessThanOrEqual(2);
    expect(result.styles).not.toContain('aggressive');
  });

  it('does not let a declared joke cancel humiliation', () => {
    const result = analysis('Dai, sto scherzando, sei proprio un fallimento.');
    expect(result.styles).toContain('sarcastic');
    expect(result.styles).toContain('aggressive');
    expect(result.toxicity).toBeGreaterThanOrEqual(7);
  });

  it('keeps threat severity high', () => {
    const result = analysis('Se continui così, te la faccio pagare.');
    expect(result.toxicity).toBeGreaterThanOrEqual(8);
    expect(result.categories).toContain('threat');
  });
});

describe('tension and context', () => {
  it('distinguishes an isolated negative sentence from escalating conflict', () => {
    const isolated = analysis('Sei un idiota');
    const sequence = [
      analysis('Oggi abbiamo discusso di progetto.'),
      analysis('Non sono d\u2019accordo con questa scelta.'),
      analysis('Sei un idiota'),
      analysis('Sei un idiota, non capisci niente'),
      analysis('Se continui così, te la faccio pagare.'),
    ];
    const timeline = computeTensionTimeline(sequence);
    const conversation = computeConversationCommunication(sequence);

    expect(isolated.tension).toBeLessThan(5);
    expect(timeline[timeline.length - 1].value).toBeGreaterThan(isolated.tension);
    expect(conversation.tension).toBeGreaterThan(5);
    expect(conversation.tensionTrend).toBe('rising');
  });

  it('keeps a calm conversation near the neutral tension floor', () => {
    const calm = [
      analysis('Grazie per il tuo tempo.'),
      analysis('Possiamo discuterne con calma.'),
      analysis('Rispetto la tua opinione anche se non la condivido.'),
    ];
    const conversation = computeConversationCommunication(calm);
    expect(conversation.tension).toBeLessThanOrEqual(2);
    expect(conversation.confidenceMean).toBeGreaterThan(0);
  });
});

describe('prosody safety', () => {
  it('never changes toxicity when prosody is applied', () => {
    const result = analysis('Sei proprio stupido');
    const prosody: ProsodySnapshot = {
      available: true,
      volume: 'high',
      volumeVariability: 'flat',
      speakingRate: 'fast',
      emphasis: 'strong',
      wordsPerMinute: 210,
      pauseRatio: 0.1,
      laughDetected: false,
      laughAvailable: false,
      confidence: 0.6,
      notes: [],
    };
    const enriched = applyProsodyToAnalysis(result, prosody);
    expect(enriched.toxicity).toBe(result.toxicity);
    expect(enriched.prosody?.laughDetected).toBe(false);
    expect(enriched.prosody?.laughAvailable).toBe(false);
  });

  it('marks unavailable prosody explicitly', () => {
    const result = analysis('Grazie per il tuo tempo');
    const prosody: ProsodySnapshot = {
      available: false,
      reason: 'Microfono non attivo',
      volume: 'unknown',
      volumeVariability: 'unknown',
      speakingRate: 'unknown',
      emphasis: 'unknown',
      laughDetected: false,
      laughAvailable: false,
      confidence: 0,
      notes: ['Microfono non attivo'],
    };
    const enriched = applyProsodyToAnalysis(result, prosody);
    expect(enriched.prosody?.available).toBe(false);
    expect(enriched.prosody?.reason).toBe('Microfono non attivo');
    expect(enriched.toxicity).toBe(result.toxicity);
  });
});
