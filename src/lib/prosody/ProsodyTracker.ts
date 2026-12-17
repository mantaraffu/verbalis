import type { ProsodySnapshot } from '@shared/types';

interface LevelSample {
  value: number;
  at: number;
}

interface SpeechSample {
  words: number;
  at: number;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Raccoglie indicatori prosodici grezzi dal microfono.
 *
 * Non salva audio, non identifica il parlante e non produce emozioni.
 * Volume, variabilità, pause e ritmo sono indizi tecnici che possono
 * abbassare la confidenza o segnalare ambiguità, mai prove di intenzione.
 * Il rilevamento delle risate richiede un modello audio dedicato e non è
 * disponibile in questa architettura.
 */
export class ProsodyTracker {
  private levels: LevelSample[] = [];
  private speech: SpeechSample[] = [];
  private startedAt = now();

  reset(): void {
    this.levels = [];
    this.speech = [];
    this.startedAt = now();
  }

  observeLevel(level: number, at = now()): void {
    if (!Number.isFinite(level)) return;
    this.levels.push({ value: Math.min(1, Math.max(0, level)), at });
    const cutoff = at - 10_000;
    if (this.levels.length > 900 || this.levels[0]?.at < cutoff) {
      this.levels = this.levels.filter((sample) => sample.at >= cutoff).slice(-900);
    }
  }

  observeSpeech(text: string, at = now()): void {
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    if (words === 0) return;
    this.speech.push({ words, at });
    const cutoff = at - 30_000;
    this.speech = this.speech.filter((sample) => sample.at >= cutoff).slice(-30);
  }

  snapshot(): ProsodySnapshot {
    const at = now();
    const levels = this.levels.filter((sample) => at - sample.at <= 10_000);
    if (levels.length < 12 || at - this.startedAt < 1200) {
      return unavailableProsody('Campioni vocali insufficienti: attendi qualche secondo di parlato.');
    }

    const values = levels.map((sample) => sample.value);
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const max = Math.max(...values);
    const variance =
      values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    const deviation = Math.sqrt(variance);
    const relativeVariability = mean > 0.01 ? deviation / mean : 0;
    const pauseRatio = values.filter((value) => value < 0.055).length / values.length;
    const silent = mean < 0.018;

    const volume: ProsodySnapshot['volume'] = silent
      ? 'unknown'
      : mean < 0.08
        ? 'low'
        : mean < 0.27
          ? 'moderate'
          : 'high';

    const volumeVariability: ProsodySnapshot['volumeVariability'] = silent
      ? 'unknown'
      : relativeVariability < 0.22
        ? 'flat'
        : relativeVariability < 0.55
          ? 'variable'
          : 'animated';

    const emphasis: ProsodySnapshot['emphasis'] = silent
      ? 'unknown'
      : max > mean * 2.6
        ? 'strong'
        : max > mean * 1.8
          ? 'some'
          : 'none';

    const recentSpeech = this.speech.filter((sample) => at - sample.at <= 30_000);
    let wordsPerMinute: number | undefined;
    if (recentSpeech.length >= 2) {
      const spanMs = Math.max(2000, at - recentSpeech[0].at);
      const words = recentSpeech.reduce((sum, sample) => sum + sample.words, 0);
      wordsPerMinute = Math.round((words / spanMs) * 60_000);
    }
    const speakingRate: ProsodySnapshot['speakingRate'] =
      wordsPerMinute === undefined
        ? 'unknown'
        : wordsPerMinute < 95
          ? 'slow'
          : wordsPerMinute > 175
            ? 'fast'
            : 'normal';

    const durationSec = (at - this.startedAt) / 1000;
    const notes: string[] = [
      'Indicatori derivati dal microfono: non identificano il parlante e non provano intenzioni.',
      'L\u2019auto-gain del microfono può rendere il volume relativo, non assoluto.',
    ];
    if (silent) notes.push('Livello molto basso: possibile silenzio o microfono lontano.');
    if (pauseRatio > 0.45 && !silent) notes.push('Molte pause: il ritmo può influenzare la lettura del tono.');
    notes.push('Rilevamento risate non disponibile: richiede un modello audio dedicato.');

    return {
      available: true,
      volume,
      volumeVariability,
      speakingRate,
      emphasis,
      wordsPerMinute,
      pauseRatio: round(pauseRatio),
      laughDetected: false,
      laughAvailable: false,
      confidence: round(Math.min(0.72, 0.35 + Math.min(0.25, durationSec / 40) + Math.min(0.12, levels.length / 5000))),
      notes,
    };
  }
}

export function unavailableProsody(reason: string): ProsodySnapshot {
  return {
    available: false,
    reason,
    volume: 'unknown',
    volumeVariability: 'unknown',
    speakingRate: 'unknown',
    emphasis: 'unknown',
    laughDetected: false,
    laughAvailable: false,
    confidence: 0,
    notes: [reason, 'La prosodia non modifica la tossicità: resta un dato non disponibile.'],
  };
}
