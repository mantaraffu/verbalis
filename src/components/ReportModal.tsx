import { useEffect, useState } from 'react';
import {
  Activity,
  Download,
  FileText,
  MessagesSquare,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { SessionSummary, TensionTrend } from '@shared/types';
import { CATEGORY_META, bandForScore } from '@shared/scoring';
import { STYLE_META, toxicityToScore } from '@shared/communication';
import { Modal } from './Modal';
import { exportReportPdf } from '@/lib/pdf';
import { formatDuration, formatDate, sourceModeLabel } from '@/lib/format';

interface ReportModalProps {
  open: boolean;
  summary: SessionSummary | null;
  sourceMode: string;
  onClose: () => void;
  onDeleteAll: () => void;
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
    return <div className="mt-2 h-8 rounded-md border border-white/[0.05] bg-black/20" />;
  }
  const width = 240;
  const height = 38;
  const pad = 3;
  const points = values.map((value, index) => {
    const x = pad + (index / (values.length - 1)) * (width - pad * 2);
    const y = height - pad - ((Math.max(1, Math.min(10, value)) - 1) / 9) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mt-1 h-9 w-full" role="img" aria-label="Evoluzione della tensione">
      <line x1={pad} y1={height / 2} x2={width - pad} y2={height / 2} stroke="rgba(255,255,255,0.06)" />
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke="#F4C95D"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ReportModal({ open, summary, sourceMode, onClose, onDeleteAll }: ReportModalProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) setConfirmDelete(false);
  }, [open]);

  if (!summary) return null;

  const toxBand = bandForScore(toxicityToScore(summary.finalToxicity));
  const primary = STYLE_META[summary.primaryStyle];
  const secondary = summary.secondaryStyles.slice(0, 4);
  const distribution = summary.styleDistribution.filter((entry) => entry.style !== 'ambiguous').slice(0, 4);
  const tensionValues = summary.tensionHistory.map((entry) => entry.value);

  const stats = [
    { label: 'Durata', value: formatDuration(summary.durationMs) },
    { label: 'Frasi', value: `${summary.analyzedSentences}/${summary.totalSentences}` },
    { label: 'Tossicità media', value: `${summary.meanToxicity}/10` },
    { label: 'Picco', value: `${summary.peakToxicity}/10` },
    { label: 'Tensione', value: `${summary.tension}/10` },
    { label: 'Confidenza', value: `${Math.round(summary.confidenceMean * 100)}%` },
    { label: 'Frasi ≥ 5/10', value: `${summary.toxicSentences}` },
    { label: 'Ambigue', value: `${Math.round(summary.ambiguityRatio * 100)}%` },
  ];

  const handlePdf = () => {
    exportReportPdf(summary, {
      date: new Date(),
      sourceLabel: sourceModeLabel(sourceMode),
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Report della sessione"
      subtitle={`${sourceModeLabel(sourceMode)} · ${formatDate(new Date())}`}
      icon={<FileText className="h-4 w-4" />}
      width="xl"
      footer={
        <>
          {confirmDelete ? (
            <div className="mr-auto flex items-center gap-2">
              <span className="text-[11px] text-toxic-critical">Eliminare tutti i dati?</span>
              <button
                type="button"
                onClick={() => {
                  onDeleteAll();
                  setConfirmDelete(false);
                }}
                className="btn-danger px-2.5 py-1.5 text-[11px]"
              >
                Sì, elimina
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="btn-ghost px-2.5 py-1.5 text-[11px]"
              >
                Annulla
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="mr-auto inline-flex items-center gap-1.5 text-[11px] text-mist-500 transition hover:text-toxic-critical"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Elimina dati
            </button>
          )}
          <button type="button" onClick={onClose} className="btn-ghost text-xs">
            <X className="h-3.5 w-3.5" />
            Chiudi
          </button>
          <button type="button" onClick={handlePdf} className="btn-primary text-xs">
            <Download className="h-3.5 w-3.5" />
            Esporta PDF
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <div
          className="relative overflow-hidden rounded-2xl border p-4 sm:p-5"
          style={{
            borderColor: `${toxBand.color}30`,
            background: `linear-gradient(135deg, ${toxBand.color}12, rgba(255,255,255,0.015) 60%)`,
          }}
        >
          <div className="flex flex-wrap items-start gap-4">
            <div>
              <p className="eyebrow">Tossicità contestuale</p>
              <div className="mt-1 flex items-end gap-2">
                <span
                  className="font-display text-6xl font-semibold leading-none tabular-nums"
                  style={{ color: toxBand.color }}
                >
                  {summary.finalToxicity.toFixed(1)}
                </span>
                <span className="mb-1 font-display text-xs text-mist-500">/ 10</span>
              </div>
              <p className="mt-2 text-[9.5px] text-mist-600">
                Indice interno {summary.finalScore}/100 · {summary.band.short.toLowerCase()}
              </p>
            </div>
            <div className="min-w-[220px] flex-1 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-display text-sm font-semibold" style={{ color: toxBand.color }}>
                  {toxBand.label}
                </p>
                <span
                  className="rounded-full border px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    borderColor: `${primary.color}35`,
                    backgroundColor: `${primary.color}10`,
                    color: primary.color,
                  }}
                >
                  {primary.label}
                </span>
              </div>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-mist-400">{toxBand.description}</p>
              <p className="mt-2 text-[10px] leading-relaxed text-mist-500">
                Stile e tossicità sono dimensioni separate. La tossicità valuta il significato nel contesto,
                non la personalità.
              </p>
              <p className="mt-2 inline-flex items-center gap-1.5 text-[10px] text-mist-500">
                <ShieldCheck className="h-3 w-3 text-toxic-calm/70" />
                {summary.provider ? `Analisi AI · ${summary.provider}` : 'Analisi locale euristica'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} className="stat-card">
              <p className="text-[9px] uppercase tracking-wider text-mist-500">{stat.label}</p>
              <p className="mt-1 font-display text-lg font-semibold tabular-nums text-white">{stat.value}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
            <div className="flex items-center gap-2">
              <MessagesSquare className="h-3.5 w-3.5 text-mist-400" />
              <p className="eyebrow">Profilo comunicativo</p>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span
                className="rounded-full border px-2 py-0.5 text-[10.5px] font-semibold"
                style={{
                  borderColor: `${primary.color}40`,
                  backgroundColor: `${primary.color}12`,
                  color: primary.color,
                }}
              >
                {primary.label}
              </span>
              {secondary.map((style) => {
                const meta = STYLE_META[style];
                return (
                  <span
                    key={style}
                    className="rounded-full border px-1.5 py-0.5 text-[9.5px]"
                    style={{
                      borderColor: `${meta.color}30`,
                      backgroundColor: `${meta.color}0d`,
                      color: meta.color,
                    }}
                  >
                    {meta.label}
                  </span>
                );
              })}
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-mist-500">{primary.description}</p>
            {distribution.length > 0 ? (
              <div className="mt-3 space-y-1.5">
                {distribution.map((entry) => {
                  const meta = STYLE_META[entry.style];
                  return (
                    <div key={entry.style} className="flex items-center gap-2">
                      <span className="w-24 truncate text-[9.5px] text-mist-500">{meta.short}</span>
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(5, Math.round(entry.share * 100))}%`,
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

          <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-3.5 w-3.5 text-mist-400" />
                <p className="eyebrow">Tensione comunicativa</p>
              </div>
              <span className="text-[10px] font-medium" style={{ color: trendColor(summary.tensionTrend) }}>
                {trendLabel(summary.tensionTrend)}
              </span>
            </div>
            <p className="mt-2 font-display text-3xl font-semibold tabular-nums text-mist-100">
              {summary.tension.toFixed(1)}
              <span className="ml-1 text-[11px] font-normal text-mist-500">/10</span>
            </p>
            <TensionSparkline values={tensionValues} />
            <p className="mt-1 text-[10px] leading-relaxed text-mist-500">
              La tensione misura l&apos;accumulo del conflitto nel tempo. Una singola frase negativa non
              equivale automaticamente a escalation.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
          <p className="eyebrow">Riepilogo</p>
          <p className="mt-2 text-[12px] leading-relaxed text-mist-300">{summary.narrative}</p>
          <p className="mt-2 text-[9.5px] text-mist-600">
            Riepilogo generato dai dati della sessione (template deterministico).
          </p>
        </div>

        <div>
          <p className="eyebrow mb-2">Categorie maggiormente rilevate</p>
          {summary.categories.length === 0 ? (
            <p className="rounded-lg border border-toxic-calm/20 bg-toxic-calm/[0.04] px-3 py-2.5 text-[11.5px] text-toxic-calm/85">
              Nessuna categoria rilevata sopra la soglia semantica di 5/10.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {summary.categories.slice(0, 6).map((item) => {
                const meta = CATEGORY_META[item.category];
                return (
                  <div
                    key={item.category}
                    className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: meta.color }} />
                      <span className="truncate text-[11px] text-mist-200">{meta.label}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-mist-500">
                      {item.count}× · media interna {item.avgScore}/100
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <p className="eyebrow mb-2">Frasi più significative</p>
          {summary.topSentences.length === 0 ? (
            <p className="text-[11.5px] text-mist-500">
              Non ci sono frasi con tossicità contestuale sopra la neutralità da evidenziare.
            </p>
          ) : (
            <div className="space-y-2">
              {summary.topSentences.map((sentence) => {
                const meta = STYLE_META[sentence.primaryStyle];
                const sentenceBand = bandForScore(toxicityToScore(sentence.toxicity));
                return (
                  <div
                    key={sentence.id}
                    className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5"
                  >
                    <div className="flex items-start gap-3">
                      <span
                        className="mt-0.5 flex h-8 w-11 shrink-0 flex-col items-center justify-center rounded-md font-mono text-[12px] font-semibold leading-none tabular-nums"
                        style={{
                          backgroundColor: `${sentenceBand.color}1f`,
                          color: sentenceBand.color,
                        }}
                      >
                        {sentence.toxicity.toFixed(1)}
                        <span className="mt-0.5 text-[6.5px] font-normal opacity-80">su 10</span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] leading-relaxed text-mist-100">«{sentence.text}»</p>
                        <p className="mt-1 text-[10.5px] leading-relaxed text-mist-400">
                          {sentence.semanticExplanation}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          <span
                            className="rounded px-1.5 py-0.5 text-[8.5px] font-medium"
                            style={{ backgroundColor: `${meta.color}14`, color: meta.color }}
                          >
                            {meta.label}
                          </span>
                          {sentence.categories.map((category) => (
                            <span
                              key={category}
                              className="rounded px-1.5 py-0.5 text-[8.5px] font-medium"
                              style={{
                                backgroundColor: `${CATEGORY_META[category].color}14`,
                                color: CATEGORY_META[category].color,
                              }}
                            >
                              {CATEGORY_META[category].short}
                            </span>
                          ))}
                          <span className="text-[8.5px] text-mist-600">
                            confidenza {Math.round(sentence.confidence * 100)}%
                          </span>
                          {sentence.ambiguity ? (
                            <span className="text-[8.5px] text-toxic-caution/80">ambigua</span>
                          ) : null}
                        </div>
                      </div>
                      <span
                        className="hidden shrink-0 rounded px-1.5 py-0.5 text-[8.5px] sm:inline"
                        style={{ backgroundColor: `${meta.color}12`, color: meta.color }}
                      >
                        {sentence.source === 'ai' ? 'AI' : 'locale'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-toxic-caution/80" />
          <p className="text-[10px] leading-relaxed text-mist-500">
            La tossicità 1–10 e la tensione 1–10 sono indicatori del contenuto linguistico e del contesto,
            non misure scientifiche della personalità o dell&apos;intenzione di chi parla. La prosodia,
            quando disponibile, è un indizio tecnico e non una prova. Non usare questo report per diagnosi o
            giudizi sulla persona.
          </p>
        </div>
      </div>
    </Modal>
  );
}
