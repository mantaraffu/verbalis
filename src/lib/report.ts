import { CATEGORY_META, bandForScore, computeConversationScore, summarizeCategories } from '@shared/scoring';
import { computeConversationCommunication, STYLE_META } from '@shared/communication';
import type { BandInfo, Segment, SessionSummary, TensionTrend, ToxicityCategory } from '@shared/types';
import { formatDuration } from '@shared/text';

export interface DemoLine {
  at: number;
  text: string;
}

export interface BuildSummaryInput {
  segments: Segment[];
  durationMs: number;
  startedAt: number;
  endedAt: number;
  provider?: string;
  model?: string;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function categoryList(categories: { category: ToxicityCategory; count: number }[]): string {
  return categories
    .slice(0, 3)
    .map((item) => `${CATEGORY_META[item.category].label.toLowerCase()} (${item.count})`)
    .join(', ');
}

function trendLabel(trend: TensionTrend): string {
  if (trend === 'rising') return 'in salita';
  if (trend === 'falling') return 'in calo';
  if (trend === 'stable') return 'stabile';
  return 'non determinata';
}

export function buildNarrative(
  summary: Omit<SessionSummary, 'narrative' | 'narrativeSource'>
): string {
  const parts: string[] = [];
  if (summary.analyzedSentences === 0) {
    return 'Non sono state analizzate frasi in questa sessione. Avvia l\u2019ascolto o importa un contenuto per ottenere una valutazione.';
  }

  parts.push(
    `La sessione ha analizzato ${summary.analyzedSentences} frasi in ${formatDuration(summary.durationMs)}.`
  );
  parts.push(
    `Lo stile prevalente è ${STYLE_META[summary.primaryStyle].label.toLowerCase()}. La tossicità media è ${summary.meanToxicity}/10, con un picco di ${summary.peakToxicity}/10.`
  );
  parts.push(
    `La tensione comunicativa è ${summary.tension}/10 (${trendLabel(summary.tensionTrend)}). L'indice contestuale interno è ${summary.finalScore}/100 (${summary.band.label.toLowerCase()}).`
  );
  parts.push(
    `Confidenza media delle etichette ${Math.round(summary.confidenceMean * 100)}%; il ${Math.round(
      summary.ambiguityRatio * 100
    )}% delle frasi resta ambiguo.`
  );

  if (summary.toxicSentences === 0) {
    parts.push('Non sono state rilevate frasi con tossicità moderata o superiore.');
  } else {
    parts.push(
      `${summary.toxicSentences} ${
        summary.toxicSentences === 1 ? 'frase supera' : 'frasi superano'
      } la soglia di 5/10. Le categorie più presenti sono: ${categoryList(summary.categories)}.`
    );
  }

  const worst = summary.topSentences[0];
  if (worst) {
    const excerpt = worst.text.length > 150 ? `${worst.text.slice(0, 147)}…` : worst.text;
    parts.push(
      `La frase più critica è «${excerpt}» (${worst.toxicity}/10, stile ${STYLE_META[worst.primaryStyle].label.toLowerCase()}).`
    );
  }

  if (summary.band.key === 'respectful' || summary.band.key === 'potential') {
    parts.push(
      'Il linguaggio è risultato prevalentemente rispettoso o ambiguo: critica, dissenso e volgarità isolata non sono state automaticamente trattate come tossicità.'
    );
  }

  parts.push(
    'Il punteggio valuta il contenuto linguistico, non la persona, e non costituisce una misura scientifica o un giudizio sulla personalità.'
  );

  return parts.join(' ');
}

export function buildSessionSummary(input: BuildSummaryInput): SessionSummary {
  const analyses = input.segments
    .map((segment) => segment.analysis)
    .filter((analysis): analysis is NonNullable<Segment['analysis']> => Boolean(analysis));

  const scores = analyses.map((analysis) => analysis.score);
  const conversation = computeConversationScore(
    analyses.map((analysis) => ({
      score: analysis.score,
      confidence: analysis.confidence,
      categories: analysis.categories,
    }))
  );

  const categories = summarizeCategories(analyses);
  const topSentences = [...analyses]
    .filter((analysis) => analysis.toxicity > 1.05)
    .sort((a, b) => b.toxicity - a.toxicity || b.score - a.score)
    .slice(0, 5);
  const communication = computeConversationCommunication(analyses);

  const base = {
    durationMs: Math.max(0, input.durationMs),
    startedAt: input.startedAt,
    endedAt: input.endedAt,
    totalSentences: input.segments.length,
    analyzedSentences: analyses.length,
    toxicSentences: analyses.filter((analysis) => analysis.toxicity >= 5).length,
    meanScore: Math.round(mean(scores) * 10) / 10,
    peakScore: scores.length > 0 ? Math.max(...scores) : 0,
    finalScore: conversation.score,
    band: bandForScore(conversation.score) as BandInfo,
    categories,
    topSentences,
    provider: input.provider,
    model: input.model,
    meanToxicity: communication.meanToxicity,
    peakToxicity: communication.peakToxicity,
    finalToxicity: communication.toxicity,
    tension: communication.tension,
    tensionTrend: communication.tensionTrend,
    tensionHistory: communication.tensionHistory,
    primaryStyle: communication.primaryStyle,
    secondaryStyles: communication.secondaryStyles,
    styleDistribution: communication.styleDistribution,
    confidenceMean: communication.confidenceMean,
    ambiguityRatio: communication.ambiguityRatio,
  };

  return {
    ...base,
    narrative: buildNarrative(base),
    narrativeSource: 'template',
  };
}
