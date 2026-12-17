import {
  FileAudio,
  Loader2,
  Mic,
  Pause,
  Play,
  ShieldCheck,
  Square,
  Waves,
} from 'lucide-react';
import type { SessionSnapshot } from '@/lib/session/SessionEngine';
import { sessionEngine } from '@/hooks/useSession';
import { formatDuration, sourceModeLabel } from '@/lib/format';

const MIC_LABELS: Record<SessionSnapshot['micState'], string> = {
  off: 'Microfono spento',
  requesting: 'Richiesta accesso…',
  active: 'Microfono attivo',
  paused: 'In pausa',
  denied: 'Permesso negato',
  error: 'Errore microfono',
};

const MIC_COLORS: Record<SessionSnapshot['micState'], string> = {
  off: '#4C5563',
  requesting: '#F4C95D',
  active: '#2FD8A8',
  paused: '#F4C95D',
  denied: '#E23D5A',
  error: '#E23D5A',
};

const BARS = 36;

interface ControlPanelProps {
  snapshot: SessionSnapshot;
  onStart: () => void;
  onOpenSources: () => void;
  onOpenReport: () => void;
}

export function ControlPanel({ snapshot, onStart, onOpenSources, onOpenReport }: ControlPanelProps) {
  const { phase, micState, micLevel, elapsedMs, sourceMode, consent, sttMode, report } = snapshot;
  const listening = phase === 'listening';
  const paused = phase === 'paused';
  const processing = phase === 'processing' || phase === 'requesting';
  const micColor = MIC_COLORS[micState];
  const activeLevel = phase === 'listening' ? micLevel : 0;

  return (
    <section className="panel flex h-full flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Sessione</p>
          <p className="mt-1 font-display text-3xl font-medium tabular-nums tracking-tight text-white">
            {formatDuration(elapsedMs)}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium"
            style={{
              borderColor: `${micColor}44`,
              backgroundColor: `${micColor}12`,
              color: micColor,
            }}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${listening ? 'animate-pulse-soft' : ''}`}
              style={{ backgroundColor: micColor, boxShadow: `0 0 8px ${micColor}` }}
            />
            {MIC_LABELS[micState]}
          </span>
          <span className="text-[10px] text-mist-600">
            {sourceMode === 'demo'
              ? 'DEMO · analisi reale'
              : sttMode === 'server'
                ? 'Whisper server'
                : sttMode === 'browser'
                  ? 'Speech del browser'
                  : sourceModeLabel(sourceMode)}
          </span>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-3">
        <div className="flex h-8 items-end justify-center gap-[3px]" aria-hidden="true">
          {Array.from({ length: BARS }, (_, index) => {
            const shape = Math.sin(((index + 0.5) / BARS) * Math.PI);
            const variance = 0.55 + 0.45 * Math.abs(Math.sin(index * 1.7));
            const height = 3 + Math.min(1, activeLevel * 1.55) * shape * variance * 27;
            const glowing = activeLevel > 0.08 && shape > 0.35;
            return (
              <span
                key={index}
                className="w-[3px] rounded-full transition-all duration-100 ease-out sm:w-[4px]"
                style={{
                  height: `${Math.max(3, height)}px`,
                  backgroundColor: glowing ? '#2FD8A8' : '#2A323E',
                  opacity: listening ? 0.95 : 0.55,
                }}
              />
            );
          })}
        </div>
        <div className="mt-2 flex items-center justify-between text-[10px] text-mist-600">
          <span className="inline-flex items-center gap-1">
            <Waves className="h-3 w-3" />
            Livello input
          </span>
          <span className="tabular-nums">{Math.round(activeLevel * 100)}%</span>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-2">
        {phase === 'idle' || phase === 'stopped' ? (
          <>
            <button
              type="button"
              onClick={onStart}
              className="group relative flex h-[52px] w-full items-center justify-center gap-2.5 overflow-hidden rounded-xl bg-toxic-calm font-display text-[13px] font-semibold uppercase tracking-[0.16em] text-ink-950 shadow-[0_14px_44px_-16px_rgba(47,216,168,0.8)] transition-all hover:bg-[#4ae7bd] active:translate-y-px"
            >
              <span className="absolute inset-0 bg-gradient-to-r from-white/0 via-white/25 to-white/0 opacity-0 transition group-hover:animate-pulse-soft group-hover:opacity-100" />
              <Mic className="h-4 w-4" />
              Start listening
            </button>
            {!consent.mic ? (
              <p className="text-center text-[10px] text-mist-600">
                Richiede il consenso all&apos;accesso al microfono
              </p>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={onOpenSources} className="btn-ghost text-xs">
                <FileAudio className="h-3.5 w-3.5" />
                Importa audio
              </button>
              <button
                type="button"
                onClick={onOpenReport}
                disabled={!report}
                className="btn-ghost text-xs"
              >
                Report
              </button>
            </div>
          </>
        ) : null}

        {phase === 'requesting' ? (
          <button type="button" disabled className="btn-primary h-[52px] w-full">
            <Loader2 className="h-4 w-4 animate-spin" />
            Attivazione microfono…
          </button>
        ) : null}

        {listening || paused ? (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => (listening ? sessionEngine.pause() : sessionEngine.resume())}
              className={paused ? 'btn-primary h-[48px]' : 'btn-ghost h-[48px]'}
            >
              {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              {paused ? 'Riprendi' : 'Pausa'}
            </button>
            <button
              type="button"
              onClick={() => void sessionEngine.stop()}
              className="btn-danger h-[48px]"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Stop
            </button>
          </div>
        ) : null}

        {processing ? (
          <button type="button" disabled className="btn-ghost h-[48px] w-full">
            <Loader2 className="h-4 w-4 animate-spin" />
            {snapshot.busyLabel || 'Elaborazione…'}
          </button>
        ) : null}
      </div>

      {sourceMode === 'demo' && snapshot.demoTotalMs ? (
        <div className="mt-3">
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full bg-toxic-caution transition-all duration-300"
              style={{
                width: `${Math.min(100, (elapsedMs / snapshot.demoTotalMs) * 100)}%`,
              }}
            />
          </div>
          <p className="mt-1.5 text-[10px] text-mist-600">
            Conversazione demo · trascrizione simulata, punteggi reali
          </p>
        </div>
      ) : null}

      <div className="mt-auto space-y-3 pt-4">
        <div className="divider" />
        <p className="flex items-start gap-2 text-[10.5px] leading-relaxed text-mist-500">
          <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0 text-toxic-calm/80" />
          L&apos;audio è elaborato in tempo reale e non viene mai salvato. Le trascrizioni restano in memoria e
          puoi eliminarle in qualsiasi momento.
        </p>
      </div>
    </section>
  );
}
