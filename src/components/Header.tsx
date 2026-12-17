import {
  ChevronDown,
  CircleHelp,
  FlaskConical,
  Languages,
  RotateCcw,
  Settings2,
  Shield,
  Upload,
  Usb,
} from 'lucide-react';
import type { SessionSnapshot } from '@/lib/session/SessionEngine';
import { sessionEngine } from '@/hooks/useSession';
import type { SourcesTab } from './SourcesModal';

interface HeaderProps {
  snapshot: SessionSnapshot;
  onOpenSources: (tab: SourcesTab) => void;
  onDemo: () => void;
  onPrivacy: () => void;
  onScoring: () => void;
}

export function Header({ snapshot, onOpenSources, onDemo, onPrivacy, onScoring }: HeaderProps) {
  const { health, healthError, settings, phase, consent } = snapshot;
  const aiActive = Boolean(health?.analysis.active);
  const cloudOn = aiActive && consent.cloud;
  const busySession = phase === 'listening' || phase === 'paused' || phase === 'requesting';
  const hardwareColor =
    snapshot.hardware.status === 'connected'
      ? '#2FD8A8'
      : snapshot.hardware.status === 'connecting'
        ? '#F4C95D'
        : snapshot.hardware.status === 'error'
          ? '#F0654E'
          : '#74808F';
  const hardwareLabel = !snapshot.hardware.supported
    ? 'Web Serial non supportato'
    : snapshot.hardware.status === 'connected'
      ? `Arduino connesso${snapshot.hardware.portLabel ? ` · ${snapshot.hardware.portLabel}` : ''}`
      : 'Collega Arduino / scultura';

  const provider = healthError
    ? { label: 'Server offline', color: '#F4C95D', detail: 'Analisi locale disponibile' }
    : cloudOn
      ? { label: `AI · ${health?.analysis.provider ?? 'provider'}`, color: '#2FD8A8', detail: health?.analysis.label ?? '' }
      : aiActive
        ? { label: 'Locale · privacy', color: '#F4C95D', detail: 'AI configurata ma non autorizzata' }
        : { label: 'Locale · euristica', color: '#F4C95D', detail: 'Nessun provider AI configurato' };

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.06] bg-ink-950/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-2 px-3 sm:gap-3 sm:px-5 lg:px-8">
        <a href="#top" className="flex min-w-0 items-center gap-2.5" title="Torna all'inizio">
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-toxic-calm/25 bg-gradient-to-br from-toxic-calm/20 via-ink-800 to-ink-900 shadow-[0_0_24px_-6px_rgba(47,216,168,0.55)]">
            <svg viewBox="0 0 32 32" className="h-5 w-5" aria-hidden="true">
              <g stroke="#2FD8A8" strokeWidth="2" strokeLinecap="round">
                <path d="M6 16h1.6" />
                <path d="M10.4 11.5v9" />
                <path d="M14.8 7.5v17" />
                <path d="M19.2 12.5v7" />
                <path d="M23.6 10.5v11" />
                <path d="M28 16h-1.6" />
              </g>
            </svg>
          </span>
          <span className="min-w-0">
            <span className="block font-display text-[17px] font-semibold leading-none tracking-[0.02em] text-white">
              VERBALIS
            </span>
            <span className="mt-1 block truncate text-[8.5px] font-medium uppercase tracking-[0.2em] text-mist-500">
              Speech toxicity analyzer
            </span>
          </span>
        </a>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => onOpenSources('settings')}
            className="hidden items-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.02] px-2.5 py-1.5 text-left transition hover:border-white/15 md:flex"
            title={`${provider.label}${provider.detail ? ` — ${provider.detail}` : ''}`}
          >
            <span className="relative flex h-2 w-2">
              <span
                className="absolute inset-0 rounded-full opacity-40 blur-[2px]"
                style={{ backgroundColor: provider.color }}
              />
              <span className="relative h-2 w-2 rounded-full" style={{ backgroundColor: provider.color }} />
            </span>
            <span className="max-w-[150px] truncate text-[10px] font-medium text-mist-300">
              {provider.label}
            </span>
            <Settings2 className="h-3 w-3 text-mist-600" />
          </button>

          {healthError ? (
            <button
              type="button"
              onClick={() => void sessionEngine.refreshHealth()}
              className="icon-btn"
              title="Riprova la connessione al server"
              aria-label="Riprova connessione"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          ) : null}

          <div className="relative">
            <Languages className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mist-500" />
            <select
              value={settings.language}
              disabled={busySession}
              onChange={(event) =>
                sessionEngine.setSettings({ language: event.target.value as 'it' | 'en' })
              }
              className="h-9 appearance-none rounded-lg border border-white/[0.08] bg-white/[0.02] pl-8 pr-6 text-[11px] text-mist-300 outline-none transition hover:border-white/15 disabled:opacity-40"
              aria-label="Lingua della trascrizione"
            >
              <option value="it">IT</option>
              <option value="en">EN</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-mist-600" />
          </div>

          <button
            type="button"
            onClick={onDemo}
            className="btn-ghost h-9 px-2.5 text-[11px]"
            title="Avvia la conversazione demo"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Demo</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenSources('hardware')}
            className="icon-btn relative h-9 w-9"
            title={hardwareLabel}
            aria-label={hardwareLabel}
          >
            <Usb className="h-4 w-4" />
            <span
              className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full ring-2 ring-ink-950"
              style={{ backgroundColor: hardwareColor }}
            />
          </button>

          <button
            type="button"
            onClick={() => onOpenSources('audio')}
            className="btn-ghost h-9 px-2.5 text-[11px]"
            title="Importa audio o testo"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Importa</span>
          </button>

          <div className="mx-0.5 hidden h-6 w-px bg-white/[0.07] sm:block" />

          <button
            type="button"
            onClick={onPrivacy}
            className="icon-btn h-9 w-9"
            title="Privacy e sicurezza"
            aria-label="Privacy e sicurezza"
          >
            <Shield className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onScoring}
            className="icon-btn h-9 w-9"
            title="Come funziona il punteggio"
            aria-label="Metodo di scoring"
          >
            <CircleHelp className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
