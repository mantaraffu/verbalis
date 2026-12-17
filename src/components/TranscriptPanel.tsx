import { useEffect, useRef, useState } from 'react';
import {
  Check,
  FileAudio,
  FlaskConical,
  Loader2,
  Mic,
  Pencil,
  Radio,
  RotateCcw,
  X,
} from 'lucide-react';
import type { SessionSnapshot } from '@/lib/session/SessionEngine';
import { sessionEngine } from '@/hooks/useSession';
import { bandForScore } from '@shared/scoring';
import { formatTimestamp } from '@/lib/format';
import type { Segment } from '@shared/types';

interface TranscriptPanelProps {
  snapshot: SessionSnapshot;
  onDemo: () => void;
  onOpenSources: () => void;
}

function ScoreBadge({ score }: { score: number }) {
  const band = bandForScore(score);
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums"
      style={{ backgroundColor: `${band.color}1F`, color: band.color }}
    >
      {score}
    </span>
  );
}

export function TranscriptPanel({ snapshot, onDemo, onOpenSources }: TranscriptPanelProps) {
  const { segments, interim, phase, selectedId, sourceMode } = snapshot;
  const [filter, setFilter] = useState<'all' | 'toxic'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(true);

  const visible =
    filter === 'toxic'
      ? segments.filter((segment) => (segment.analysis?.score ?? 0) >= 40)
      : segments;

  const analyzingCount = segments.filter((segment) => segment.status === 'analyzing').length;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (pinnedRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [segments.length, interim, analyzingCount]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
  };

  const beginEdit = (segment: Segment) => {
    setEditingId(segment.id);
    setDraft(segment.text);
    sessionEngine.selectSegment(segment.id);
  };

  const commitEdit = () => {
    if (!editingId) return;
    void sessionEngine.editSegment(editingId, draft);
    setEditingId(null);
  };

  return (
    <section className="panel flex h-full min-h-[520px] flex-col overflow-hidden">
      <div className="panel-header">
        <div className="flex items-center gap-2.5">
          <div>
            <p className="eyebrow">Trascrizione</p>
            <p className="mt-1 text-[11px] text-mist-500">
              {segments.length} {segments.length === 1 ? 'segmento' : 'segmenti'}
              {analyzingCount > 0 ? ` · ${analyzingCount} in analisi` : ''}
            </p>
          </div>
          {phase === 'listening' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-toxic-calm/30 bg-toxic-calm/10 px-2 py-1 text-[10px] font-medium text-toxic-calm">
              <Radio className="h-3 w-3 animate-pulse" />
              LIVE
            </span>
          ) : null}
          {sourceMode === 'demo' ? (
            <span className="chip border-toxic-caution/25 bg-toxic-caution/10 text-toxic-caution">DEMO</span>
          ) : null}
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-white/[0.07] bg-black/20 p-0.5">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`rounded-md px-2 py-1 text-[10px] font-medium transition ${
              filter === 'all' ? 'bg-white/10 text-white' : 'text-mist-500 hover:text-mist-300'
            }`}
          >
            Tutte
          </button>
          <button
            type="button"
            onClick={() => setFilter('toxic')}
            className={`rounded-md px-2 py-1 text-[10px] font-medium transition ${
              filter === 'toxic' ? 'bg-white/10 text-white' : 'text-mist-500 hover:text-mist-300'
            }`}
          >
            Tossiche
          </button>
        </div>
      </div>

      <div ref={scrollRef} onScroll={onScroll} className="scroll-slim flex-1 overflow-y-auto px-3 py-3 sm:px-4">
        {segments.length === 0 && !interim ? (
          <div className="flex h-full min-h-[380px] flex-col items-center justify-center px-4 text-center">
            <div className="relative mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/[0.08] bg-white/[0.02]">
              <span className="absolute inset-0 rounded-2xl border border-toxic-calm/20 animate-pulse-soft" />
              <Mic className="h-6 w-6 text-toxic-calm/80" />
            </div>
            <p className="font-display text-sm font-medium text-mist-200">La trascrizione apparirà qui</p>
            <p className="mt-1.5 max-w-[300px] text-xs leading-relaxed text-mist-500">
              Premi <span className="text-mist-300">START LISTENING</span> e parla. Oppure prova la demo,
              importa un file audio o incolla un testo.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <button type="button" onClick={onDemo} className="btn-ghost text-xs">
                <FlaskConical className="h-3.5 w-3.5" />
                Prova la demo
              </button>
              <button type="button" onClick={onOpenSources} className="btn-ghost text-xs">
                <FileAudio className="h-3.5 w-3.5" />
                Importa
              </button>
            </div>
          </div>
        ) : null}

        {visible.length === 0 && filter === 'toxic' && segments.length > 0 ? (
          <p className="p-6 text-center text-xs text-mist-500">
            Nessuna frase sopra la soglia di 40/100. Buon segno.
          </p>
        ) : null}

        <div className="space-y-2">
          {visible.map((segment) => {
            const analysis = segment.analysis;
            const band = analysis ? bandForScore(analysis.score) : null;
            const selected = segment.id === selectedId;
            const editing = segment.id === editingId;
            const tint = analysis && analysis.score >= 20 ? band?.soft : 'transparent';
            const borderColor = selected
              ? 'rgba(47,216,168,0.55)'
              : analysis && analysis.score >= 40
                ? `${band?.color}66`
                : 'rgba(255,255,255,0.06)';

            return (
              <div
                key={segment.id}
                role="button"
                tabIndex={0}
                aria-pressed={selected}
                onClick={() => sessionEngine.selectSegment(segment.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    sessionEngine.selectSegment(segment.id);
                  }
                }}
                className="group relative cursor-pointer rounded-xl border px-3 py-2.5 transition-all duration-200 hover:border-white/20"
                style={{
                  borderColor,
                  backgroundColor: selected ? 'rgba(47,216,168,0.045)' : tint,
                }}
              >
                {analysis && analysis.score >= 40 ? (
                  <span
                    className="absolute inset-y-2 left-0 w-[2.5px] rounded-full"
                    style={{ backgroundColor: band?.color }}
                  />
                ) : null}

                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] tabular-nums text-mist-600">
                    {formatTimestamp(segment.startMs)}
                  </span>
                  {segment.edited ? (
                    <span className="rounded bg-white/[0.06] px-1 py-0.5 text-[8.5px] uppercase tracking-wide text-mist-500">
                      corretta
                    </span>
                  ) : null}
                  {segment.status === 'analyzing' ? (
                    <span className="inline-flex items-center gap-1 text-[9.5px] text-mist-500">
                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                      analisi
                    </span>
                  ) : null}
                  {segment.status === 'error' ? (
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        sessionEngine.retrySegment(segment.id);
                      }}
                      className="inline-flex items-center gap-1 text-[9.5px] text-toxic-critical hover:underline"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      riprova
                    </button>
                  ) : null}
                  <span className="ml-auto flex items-center gap-2">
                    {analysis && analysis.categories.length > 0 && analysis.score >= 20 ? (
                      <span className="hidden items-center gap-1 text-[9.5px] text-mist-500 sm:inline-flex">
                        {analysis.categories.slice(0, 2).map((category) => (
                          <span key={category} className="h-1 w-1 rounded-full" style={{ backgroundColor: band?.color }} />
                        ))}
                      </span>
                    ) : null}
                    {analysis ? <ScoreBadge score={analysis.score} /> : null}
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        beginEdit(segment);
                      }}
                      className="rounded p-1 text-mist-600 opacity-0 transition hover:bg-white/10 hover:text-white focus:opacity-100 group-hover:opacity-100"
                      aria-label="Correggi trascrizione"
                      title="Correggi trascrizione"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  </span>
                </div>

                {editing ? (
                  <div className="mt-2" onClick={(event) => event.stopPropagation()}>
                    <textarea
                      autoFocus
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) commitEdit();
                        if (event.key === 'Escape') setEditingId(null);
                      }}
                      rows={3}
                      className="w-full resize-none rounded-lg border border-white/15 bg-ink-900 px-2.5 py-2 text-[13px] leading-relaxed text-white outline-none focus:border-toxic-calm/60"
                    />
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <span className="text-[9.5px] text-mist-600">
                        Ctrl+Invio per salvare · la frase viene rianalizzata
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-md border border-white/10 px-2 py-1 text-[10px] text-mist-400 hover:text-white"
                        >
                          <X className="inline h-3 w-3" /> Annulla
                        </button>
                        <button
                          type="button"
                          onClick={commitEdit}
                          className="rounded-md bg-toxic-calm/90 px-2 py-1 text-[10px] font-medium text-ink-950 hover:bg-toxic-calm"
                        >
                          <Check className="inline h-3 w-3" /> Salva
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1.5 pr-4 text-[13px] leading-relaxed text-mist-100">{segment.text}</p>
                )}

                {analysis && analysis.score >= 40 && analysis.categories.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {analysis.categories.slice(0, 4).map((category) => (
                      <span
                        key={category}
                        className="rounded px-1.5 py-0.5 text-[9px] font-medium"
                        style={{ backgroundColor: `${band?.color}14`, color: band?.color }}
                      >
                        {category.replace('_', ' ')}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {interim ? (
          <div className="mt-2 rounded-xl border border-dashed border-toxic-calm/25 bg-toxic-calm/[0.03] px-3 py-2.5">
            <div className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-toxic-calm" />
              <span className="text-[9px] uppercase tracking-wider text-toxic-calm/70">in ascolto</span>
            </div>
            <p className="mt-1 text-[13px] italic leading-relaxed text-mist-300">
              {interim}
              <span className="ml-0.5 inline-block h-3.5 w-[2px] translate-y-0.5 animate-blink bg-toxic-calm" />
            </p>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-2.5 text-[10px] text-mist-600">
        <span className="inline-flex items-center gap-1.5">
          <Pencil className="h-3 w-3" />
          Clicca una frase per selezionarla e correggerla
        </span>
        <span>{snapshot.conversation.score} / 100 complessivo</span>
      </div>
    </section>
  );
}
