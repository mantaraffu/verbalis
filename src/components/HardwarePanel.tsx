import { useState } from 'react';
import { Cable, Loader2, Radio, Usb, Unplug } from 'lucide-react';
import type { SessionSnapshot } from '@/lib/session/SessionEngine';
import { sessionEngine } from '@/hooks/useSession';

interface HardwarePanelProps {
  snapshot: SessionSnapshot;
  onOpenHardware: () => void;
}

function statusMeta(snapshot: SessionSnapshot): { label: string; color: string } {
  const hardware = snapshot.hardware;
  if (!hardware.supported) return { label: 'Non supportato', color: '#74808F' };
  if (hardware.status === 'connected') return { label: 'Connesso', color: '#2FD8A8' };
  if (hardware.status === 'connecting') return { label: 'Connessione…', color: '#F4C95D' };
  if (hardware.status === 'error') return { label: 'Errore', color: '#F0654E' };
  return { label: 'Scollegato', color: '#74808F' };
}

export function HardwarePanel({ snapshot, onOpenHardware }: HardwarePanelProps) {
  const [busy, setBusy] = useState(false);
  const hardware = snapshot.hardware;
  const meta = statusMeta(snapshot);
  const current = hardware.current;
  const motion = current.motion;

  async function handleConnect(): Promise<void> {
    setBusy(true);
    try {
      await sessionEngine.connectHardware();
    } catch {
      // il motore mostra già una notifica con il dettaglio
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect(): Promise<void> {
    setBusy(true);
    try {
      await sessionEngine.disconnectHardware();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel overflow-hidden">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Uscita hardware</p>
          <p className="mt-1 text-[11px] text-mist-500">Arduino via USB seriale · protocollo v1</p>
        </div>
        <span className="chip">
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.color }} />
          {meta.label}
        </span>
      </div>

      <div className="space-y-3 p-4">
        {!hardware.supported ? (
          <div className="rounded-lg border border-toxic-caution/20 bg-toxic-caution/[0.05] px-3 py-2.5">
            <p className="text-[10.5px] leading-relaxed text-toxic-caution/90">
              Web Serial non è disponibile in questo browser. Usa Chrome o Edge desktop su localhost/HTTPS.
              La scultura può ricevere i dati tramite un piccolo bridge seriale documentato.
            </p>
          </div>
        ) : hardware.status === 'connected' ? (
          <>
            <div className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-black/20 px-3 py-2">
              <Radio className="h-3.5 w-3.5 text-toxic-calm" />
              <span className="min-w-0 flex-1 truncate text-[10.5px] text-mist-300">
                {hardware.portLabel ?? 'Arduino collegato'}
              </span>
              <span className="text-[9px] tabular-nums text-mist-600">{hardware.protocolVersion}.0</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="stat-card text-center">
                <p className="text-[9px] uppercase tracking-wider text-mist-500">Tox</p>
                <p className="mt-1 font-display text-base font-semibold tabular-nums text-mist-100">
                  {current.toxicity.toFixed(1)}
                </p>
              </div>
              <div className="stat-card text-center">
                <p className="text-[9px] uppercase tracking-wider text-mist-500">Picco</p>
                <p className="mt-1 font-display text-base font-semibold tabular-nums text-mist-100">
                  {current.peakToxicity.toFixed(1)}
                </p>
              </div>
              <div className="stat-card text-center">
                <p className="text-[9px] uppercase tracking-wider text-mist-500">Tensione</p>
                <p className="mt-1 font-display text-base font-semibold tabular-nums text-mist-100">
                  {current.tension.toFixed(1)}
                </p>
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between text-[9.5px] text-mist-500">
                <span>Movimento smussato</span>
                <span className="tabular-nums text-mist-300">{Math.round(motion * 100)}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                <div
                  className="h-full rounded-full bg-toxic-moderate transition-[width] duration-200"
                  style={{ width: `${Math.round(motion * 100)}%` }}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleDisconnect()}
              disabled={busy}
              className="btn-ghost w-full justify-center text-[11px]"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unplug className="h-3.5 w-3.5" />}
              Scollega Arduino
            </button>
          </>
        ) : (
          <>
            <p className="text-[10.5px] leading-relaxed text-mist-400">
              Invia solo tossicità corrente, picco e tensione. Lo stile non deforma la scultura e nessun
              testo o audio lascia il browser.
            </p>
            {hardware.error ? (
              <p className="rounded-lg border border-toxic-high/20 bg-toxic-high/[0.05] px-3 py-2 text-[10px] leading-relaxed text-toxic-high/90">
                {hardware.error}
              </p>
            ) : null}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleConnect()}
                disabled={busy}
                className="btn-primary flex-1 justify-center text-[11px]"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Usb className="h-3.5 w-3.5" />}
                Collega Arduino
              </button>
              <button type="button" onClick={onOpenHardware} className="btn-ghost text-[11px]">
                <Cable className="h-3.5 w-3.5" />
                Guida
              </button>
            </div>
          </>
        )}
        <p className="text-[9px] leading-relaxed text-mist-600">
          Movimento = 80% tossicità + 20% tensione. Aggiornamenti smussati ogni 100 ms; valori ambigui
          rallentano l&apos;inseguimento.
        </p>
      </div>
    </section>
  );
}
