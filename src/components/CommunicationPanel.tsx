import { Activity, Gauge, MessagesSquare, ShieldQuestion } from 'lucide-react';
import type { SessionSnapshot } from '@/lib/session/SessionEngine';
import { STYLE_META, toxicityToScore } from '@shared/communication';
import { bandForScore } from '@shared/scoring';
import type { TensionTrend } from '@shared/types';

interface CommunicationPanelProps {
  snapshot: SessionSnapshot;
}

function trendLabel(trend: TensionTrend): string {
  if (trend === 'rising') return 'In salita';
  if (trend === 'falling') return 'In calo';
  if (trend === 'stable') return 'Stabile';
  return 'Non determinata';
}

function trendColor(trend: TensionTrend): string {
  if (trend === 'rising') return '#F0654E';
  if (trend === 'falling') return '#2FD8A8';
  if (trend === 'stable') return '#F4C95D';
  return '#74808F';
}

function TensionSparkline({ values }: { values: number[] }) {
  if (values.length < 2) {
    return (
      <div className="flex h-8 items-center justify-center rounded-md border border-white/[0.05] bg-black/20 text-[9px] text-mist-600">
        Servono almeno due frasi per la curva
      </div>
    );
  }
  const width = 180;
  const height = 34;
  const pad = 3;
  const points = values.map((value, index) => {
    const x = pad + (index / (values.length - 1)) * (width - pad * 2);
    const y = height - pad - ((Math.max(1, Math.min(10, value)) - 1) / 9) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const lastY = points[points.length - 1]?.split(',')[1];
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-9 w-full"
      role="img"
      aria-label="Evoluzione della tensione"
    >
      <line x1={pad} y1={height / 2} x2={width - pad} y2={height / 2} stroke="rgba(255,255,255,0.06)" />
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke="#F4C95D"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {lastY ? <circle cx={width - pad} cy={lastY} r="2.4" fill="#F4C95D" /> : null}
    </svg>
  );
}

export function CommunicationPanel({ snapshot }: CommunicationPanelProps) {
  const { conversation, segments } = snapshot;
  const analyzed = segments.filter((segment) => segment.analysis).length;
  const primary = STYLE_META[conversation.primaryStyle];
  const secondary = conversation.secondaryStyles.slice(0, 3);
  const band = bandForScore(toxicityToScore(conversation.toxicity));
  const topDistribution = conversation.styleDistribution
    .filter((entry) => entry.style !== 'ambiguous')
    .slice(0, 4);
  const tensionValues = conversation.tensionHistory.map((entry) => entry.value);

  return (
    <section className="panel overflow-hidden">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Communication Analysis</p>
          <p className="mt-1 text-[11px] text-mist-500">Stile, tossicità e tensione sono dimensioni separate</p>
        </div>
        <span
          className="chip"
          style={{
            borderColor: `${primary.color}35`,
            backgroundColor: `${primary.color}12`,
            color: primary.color,
          }}
        >
          <MessagesSquare className="h-3 w-3" />
          {analyzed > 0 ? primary.label : 'in attesa'}
        </span>
      </div>

      <div className="space-y-3 p-4 sm:p-5">
        {analyzed === 0 ? (
          <div className="flex min-h-[150px] flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.08] px-4 text-center">
            <MessagesSquare className="h-6 w-6 text-mist-600" />
            <p className="mt-2 text-xs font-medium text-mist-300">Nessuna conversazione analizzata</p>
            <p className="mt-1 max-w-[280px] text-[10.5px] leading-relaxed text-mist-500">
              Avvia l&apos;ascolto o la demo per vedere stile prevalente, tossicità 1–10 e andamento della
              tensione.
            </p>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="eyebrow">Stile prevalente</p>
                  <span className="text-[9px] uppercase tracking-wider text-mist-600">Multi-label</span>
                </div>
                <p
                  className="mt-1.5 font-display text-lg font-semibold leading-tight"
                  style={{ color: primary.color }}
                >
                  {primary.label}
                </p>
                <p className="mt-1 text-[10.5px] leading-relaxed text-mist-400">{primary.description}</p>
                {secondary.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {secondary.map((style) => {
                      const meta = STYLE_META[style];
                      return (
                        <span
                          key={style}
                          className="rounded-full border px-1.5 py-0.5 text-[9.5px] font-medium"
                          style={{
                            borderColor: `${meta.color}35`,
                            backgroundColor: `${meta.color}10`,
                            color: meta.color,
                          }}
                          title={meta.description}
                        >
                          {meta.label}
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-2.5 text-[10px] text-mist-600">Nessuna etichetta secondaria prevalente.</p>
                )}
                {topDistribution.length > 0 ? (
                  <div className="mt-3 space-y-1.5">
                    {topDistribution.map((entry) => {
                      const meta = STYLE_META[entry.style];
                      return (
                        <div key={entry.style} className="flex items-center gap-2">
                          <span className="w-20 truncate text-[9.5px] text-mist-500">{meta.short}</span>
                          <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(6, Math.round(entry.share * 100))}%`,
                                backgroundColor: meta.color,
                              }}
                            />
                          </div>
                          <span className="w-4 text-right text-[9px] tabular-nums text-mist-500">
                            {entry.count}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              <div className="flex flex-col gap-3">
                <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3.5">
                  <div className="flex items-center justify-between">
                    <p className="eyebrow">Confidenza media</p>
                    <Gauge className="h-3.5 w-3.5 text-mist-500" />
                  </div>
                  <p className="mt-1.5 font-display text-2xl font-semibold tabular-nums text-mist-100">
                    {Math.round(conversation.confidenceMean * 100)}%
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                    <div
                      className="h-full rounded-full bg-mist-300"
                      style={{ width: `${Math.round(conversation.confidenceMean * 100)}%` }}
                    />
                  </div>
                  <p className="mt-2 text-[9.5px] leading-relaxed text-mist-500">
                    Indica la solidità delle evidenze, non la gravità. Frasi ambigue:{' '}
                    <span className="tabular-nums text-mist-300">
                      {conversation.ambiguousCount}/{analyzed}
                    </span>
                    {conversation.ambiguityRatio > 0
                      ? ` (${Math.round(conversation.ambiguityRatio * 100)}%)`
                      : ''}
                    .
                  </p>
                </div>

                <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3.5">
                  <div className="flex items-center justify-between">
                    <p className="eyebrow">Tensione comunicativa</p>
                    <span className="text-[9.5px] font-medium" style={{ color: trendColor(conversation.tensionTrend) }}>
                      {trendLabel(conversation.tensionTrend)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-end justify-between gap-2">
                    <p className="font-display text-2xl font-semibold tabular-nums text-mist-100">
                      {conversation.tension.toFixed(1)}
                      <span className="ml-0.5 text-[11px] font-normal text-mist-500">/10</span>
                    </p>
                    <span className="flex items-center gap-1 text-[9px] text-mist-500">
                      <Activity className="h-3 w-3" />
                      evoluzione
                    </span>
                  </div>
                  <TensionSparkline values={tensionValues} />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="stat-card">
                <p className="text-[9px] uppercase tracking-wider text-mist-500">Tossicità media</p>
                <p className="mt-1 font-display text-lg font-semibold tabular-nums" style={{ color: band.color }}>
                  {conversation.meanToxicity.toFixed(1)}
                  <span className="ml-0.5 text-[10px] font-normal text-mist-500">/10</span>
                </p>
              </div>
              <div className="stat-card">
                <p className="text-[9px] uppercase tracking-wider text-mist-500">Picco</p>
                <p className="mt-1 font-display text-lg font-semibold tabular-nums text-mist-100">
                  {conversation.peakToxicity.toFixed(1)}
                  <span className="ml-0.5 text-[10px] font-normal text-mist-500">/10</span>
                </p>
              </div>
              <div className="stat-card">
                <p className="text-[9px] uppercase tracking-wider text-mist-500">Tensione</p>
                <p className="mt-1 font-display text-lg font-semibold tabular-nums text-mist-100">
                  {conversation.tension.toFixed(1)}
                  <span className="ml-0.5 text-[10px] font-normal text-mist-500">/10</span>
                </p>
              </div>
              <div className="stat-card">
                <p className="text-[9px] uppercase tracking-wider text-mist-500">Ambigue</p>
                <p className="mt-1 font-display text-lg font-semibold tabular-nums text-mist-100">
                  {Math.round(conversation.ambiguityRatio * 100)}%
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
              <ShieldQuestion className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mist-500" />
              <p className="text-[10px] leading-relaxed text-mist-500">
                Stile e tossicità non coincidono: una battuta può essere pungente senza essere tossica, e
                uno scherzo dichiarato non annulla un&apos;umiliazione. La tensione misura l&apos;accumulo
                del conflitto, non la gravità della singola frase.
              </p>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
