import {
  Activity,
  BrainCircuit,
  Info,
  Mic,
  MicOff,
  ScanText,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import type { SessionSnapshot } from '@/lib/session/SessionEngine';
import { CATEGORY_META, bandForScore } from '@shared/scoring';
import { STYLE_META, toxicityToScore } from '@shared/communication';
import type { ContextFlag, ContextRole, TargetType } from '@shared/types';

const TARGET_LABELS: Record<TargetType, string> = {
  person: 'Una persona',
  group: 'Un gruppo sociale',
  idea: 'Un\u2019idea / il contenuto',
  self: 'Chi parla',
  unknown: 'Non identificabile',
  none: 'Nessun destinatario',
};

const FLAG_LABELS: Record<ContextFlag, string> = {
  negation: 'Negazione',
  quoted: 'Citazione',
  reported: 'Discorso riportato',
  hypothetical: 'Ipotetico',
  irony: 'Ironia',
  criticism: 'Critica',
  disagreement: 'Dissenso',
  self_directed: 'Autoriferito',
  escalation: 'Escalation',
};

const ROLE_LABELS: Record<ContextRole, string> = {
  neutral: 'Neutro',
  joke: 'Battuta',
  irony: 'Ironia',
  provocation: 'Provocazione',
  criticism: 'Critica',
  disagreement: 'Dissenso',
  attack: 'Attacco',
  escalation: 'Escalation',
  repair: 'Riparazione',
  quoted: 'Citazione',
  unknown: 'Non determinato',
};

interface AnalysisPanelProps {
  snapshot: SessionSnapshot;
}

export function AnalysisPanel({ snapshot }: AnalysisPanelProps) {
  const { segments, selectedId } = snapshot;

  const analyzed = segments.filter((segment) => segment.analysis);
  const selected =
    segments.find((segment) => segment.id === selectedId && segment.analysis) ??
    [...analyzed].sort((a, b) => (b.analysis?.toxicity ?? 0) - (a.analysis?.toxicity ?? 0))[0] ??
    segments.find((segment) => segment.id === selectedId) ??
    null;
  const analysis = selected?.analysis;
  const band = analysis ? bandForScore(toxicityToScore(analysis.toxicity)) : null;
  const localOnly = analysis?.source !== 'ai';
  const prosody = analysis?.prosody;

  return (
    <section className="panel flex h-full flex-col overflow-hidden">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Analisi della frase</p>
          <p className="mt-1 text-[11px] text-mist-500">
            {analysis ? `Segmento a ${Math.round((selected?.startMs ?? 0) / 1000)}s` : 'Seleziona una frase'}
          </p>
        </div>
        <span
          className={`chip ${
            analysis?.source === 'ai'
              ? 'border-toxic-calm/25 bg-toxic-calm/10 text-toxic-calm'
              : 'border-toxic-caution/25 bg-toxic-caution/10 text-toxic-caution'
          }`}
          title={
            analysis?.source === 'ai'
              ? `Analisi AI · ${analysis.provider ?? ''} ${analysis.model ?? ''}`
              : 'Motore locale a regole: non è un modello AI'
          }
        >
          {analysis?.source === 'ai' ? <Sparkles className="h-3 w-3" /> : <BrainCircuit className="h-3 w-3" />}
          {analysis?.source === 'ai' ? 'Analisi AI' : 'Locale · euristica'}
        </span>
      </div>

      <div className="scroll-slim flex-1 overflow-y-auto p-4 sm:p-5">
        {!analysis ? (
          <div className="flex h-full min-h-[300px] flex-col items-center justify-center px-4 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.02]">
              <ScanText className="h-6 w-6 text-mist-500" />
            </div>
            <p className="font-display text-sm font-medium text-mist-200">Nessuna frase selezionata</p>
            <p className="mt-1.5 max-w-[260px] text-xs leading-relaxed text-mist-500">
              Ogni frase riceve stile, tossicità 1–10, confidenza e una spiegazione semantica. Clicca un
              segmento della trascrizione per esplorare l&apos;analisi.
            </p>
          </div>
        ) : (
          <div className="animate-fade space-y-4">
            <div className="flex items-start gap-3.5">
              <div className="relative h-[80px] w-[80px] shrink-0">
                <svg viewBox="0 0 80 80" className="h-full w-full">
                  <circle cx="40" cy="40" r="33" fill="none" stroke="#1D232D" strokeWidth="6" />
                  <circle
                    cx="40"
                    cy="40"
                    r="33"
                    fill="none"
                    stroke={band?.color}
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 33}
                    strokeDashoffset={2 * Math.PI * 33 * (1 - analysis.toxicity / 10)}
                    transform="rotate(-90 40 40)"
                    style={{ transition: 'stroke-dashoffset 700ms ease' }}
                  />
                </svg>
                <span className="absolute inset-0 flex flex-col items-center justify-center">
                  <span
                    className="font-display text-[23px] font-semibold leading-none tabular-nums"
                    style={{ color: band?.color }}
                  >
                    {analysis.toxicity.toFixed(1)}
                  </span>
                  <span className="mt-0.5 text-[8px] uppercase tracking-wider text-mist-500">su 10</span>
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="font-display text-[13px] font-semibold" style={{ color: band?.color }}>
                    {band?.label}
                  </p>
                  {analysis.ambiguity ? (
                    <span className="rounded-full border border-toxic-caution/25 bg-toxic-caution/10 px-1.5 py-0.5 text-[9px] font-medium text-toxic-caution">
                      Ambiguo
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 line-clamp-3 text-[12.5px] leading-relaxed text-mist-200">
                  «{analysis.text}»
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {analysis.styles.map((style) => {
                    const meta = STYLE_META[style];
                    return (
                      <span
                        key={style}
                        className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-medium ${
                          style === analysis.primaryStyle ? 'ring-1 ring-inset' : ''
                        }`}
                        style={{
                          borderColor: `${meta.color}38`,
                          backgroundColor: `${meta.color}12`,
                          color: meta.color,
                        }}
                        title={meta.description}
                      >
                        {meta.label}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="stat-card">
                <p className="text-[9px] uppercase tracking-wider text-mist-500">Confidenza</p>
                <p className="mt-1 font-display text-sm font-semibold tabular-nums text-mist-100">
                  {Math.round(analysis.confidence * 100)}%
                </p>
              </div>
              <div className="stat-card">
                <p className="text-[9px] uppercase tracking-wider text-mist-500">Stile</p>
                <p className="mt-1 font-display text-sm font-semibold tabular-nums text-mist-100">
                  {Math.round(analysis.styleConfidence * 100)}%
                </p>
              </div>
              <div className="stat-card">
                <p className="text-[9px] uppercase tracking-wider text-mist-500">Tossicità</p>
                <p className="mt-1 font-display text-sm font-semibold tabular-nums text-mist-100">
                  {Math.round(analysis.toxicityConfidence * 100)}%
                </p>
              </div>
            </div>

            {analysis.categories.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {analysis.categories.map((category) => {
                  const meta = CATEGORY_META[category];
                  return (
                    <span
                      key={category}
                      className="inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-medium"
                      style={{
                        borderColor: `${meta.color}35`,
                        backgroundColor: `${meta.color}10`,
                        color: meta.color,
                      }}
                      title={meta.description}
                    >
                      <span className="h-1 w-1 rounded-full" style={{ backgroundColor: meta.color }} />
                      {meta.label}
                    </span>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-toxic-calm/20 bg-toxic-calm/[0.05] px-3 py-2 text-[11px] text-toxic-calm/90">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                Nessuna categoria di tossicità lessicale rilevata in questa frase.
              </div>
            )}

            <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3.5">
              <p className="eyebrow">Spiegazione semantica</p>
              <p className="mt-2 text-[12px] leading-relaxed text-mist-300">{analysis.semanticExplanation}</p>
              {analysis.rationale && analysis.rationale !== analysis.semanticExplanation ? (
                <p className="mt-2 border-t border-white/[0.06] pt-2 text-[10.5px] leading-relaxed text-mist-500">
                  {analysis.rationale}
                </p>
              ) : null}
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="eyebrow">Ruolo nel contesto</p>
                <span className="chip text-[9.5px]">{ROLE_LABELS[analysis.contextRole]}</span>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-mist-400">{analysis.contextNote}</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="stat-card">
                <p className="text-[9px] uppercase tracking-wider text-mist-500">Destinatario</p>
                <p className="mt-1 text-[11.5px] font-medium text-mist-200">
                  {TARGET_LABELS[analysis.target]}
                </p>
              </div>
              <div className="stat-card">
                <p className="text-[9px] uppercase tracking-wider text-mist-500">Tensione nel contesto</p>
                <p className="mt-1 text-[11.5px] font-medium tabular-nums text-mist-200">
                  {analysis.tension.toFixed(1)}/10
                </p>
              </div>
            </div>

            {prosody ? (
              <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3.5">
                <div className="flex items-center gap-2">
                  {prosody.available ? (
                    <Mic className="h-3.5 w-3.5 text-toxic-calm" />
                  ) : (
                    <MicOff className="h-3.5 w-3.5 text-mist-500" />
                  )}
                  <p className="eyebrow">Prosodia</p>
                  <span className="ml-auto text-[9.5px] text-mist-500">
                    {prosody.available
                      ? `Confidenza ${Math.round(prosody.confidence * 100)}%`
                      : 'Non disponibile'}
                  </span>
                </div>
                {prosody.available ? (
                  <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[10.5px] text-mist-400">
                    <span>Volume: <strong className="font-medium text-mist-200">{prosody.volume}</strong></span>
                    <span>Variabilità: <strong className="font-medium text-mist-200">{prosody.volumeVariability}</strong></span>
                    <span>Ritmo: <strong className="font-medium text-mist-200">{prosody.speakingRate}</strong></span>
                    <span>Enfasi: <strong className="font-medium text-mist-200">{prosody.emphasis}</strong></span>
                    {typeof prosody.wordsPerMinute === 'number' ? (
                      <span>Parole/min: <strong className="font-medium text-mist-200">{prosody.wordsPerMinute}</strong></span>
                    ) : null}
                    {typeof prosody.pauseRatio === 'number' ? (
                      <span>Pause: <strong className="font-medium text-mist-200">{Math.round(prosody.pauseRatio * 100)}%</strong></span>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-2 text-[10.5px] leading-relaxed text-mist-500">
                    {prosody.reason ?? 'La prosodia non è disponibile per questa frase.'}
                  </p>
                )}
                <p className="mt-2 flex items-start gap-1.5 text-[9.5px] leading-relaxed text-mist-600">
                  <Activity className="mt-px h-3 w-3 shrink-0" />
                  Indizi tecnici, non prove di intenzione. Rilevamento risate non disponibile in questa
                  versione.
                </p>
              </div>
            ) : null}

            {analysis.flags.length > 0 ? (
              <div>
                <p className="eyebrow">Segnali di contesto</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {analysis.flags.map((flag) => (
                    <span key={flag} className="chip text-[9.5px]">
                      {FLAG_LABELS[flag] ?? flag}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex items-start gap-2 rounded-lg bg-white/[0.02] px-3 py-2.5">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mist-500" />
              <p className="text-[10px] leading-relaxed text-mist-500">
                La confidenza non è la tossicità: indica quanto sono solide le evidenze. Il dissenso e la
                critica non sono trattati come tossicità; ironia e scherzo non cancellano un attacco.
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-white/[0.06] px-4 py-2.5">
        <p className="flex items-start gap-1.5 text-[9.5px] leading-relaxed text-mist-600">
          {localOnly ? (
            <TriangleAlert className="mt-px h-3 w-3 shrink-0 text-toxic-caution/70" />
          ) : (
            <BrainCircuit className="mt-px h-3 w-3 shrink-0 text-toxic-calm/70" />
          )}
          {localOnly
            ? 'Motore locale a regole (non AI): lessico e stile contestuali trasparenti. Configura un provider AI per l\u2019analisi semantica avanzata.'
            : `Analisi semantica via ${analysis?.provider ?? 'provider AI'}${
                analysis?.model ? ` · ${analysis.model}` : ''
              }. Le frasi sono inviate al provider solo con il tuo consenso.`}
        </p>
      </div>
    </section>
  );
}
