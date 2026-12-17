import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cable,
  Cloud,
  Cpu,
  FileAudio,
  FileText,
  FlaskConical,
  Info,
  Loader2,
  Monitor,
  Radio,
  Server,
  ShieldCheck,
  Trash2,
  Upload,
  Usb,
  X,
} from 'lucide-react';
import { Modal } from './Modal';
import type { SessionSnapshot } from '@/lib/session/SessionEngine';
import { sessionEngine } from '@/hooks/useSession';

export type SourcesTab = 'demo' | 'audio' | 'text' | 'hardware' | 'settings';

interface SourcesModalProps {
  open: boolean;
  initialTab: SourcesTab;
  snapshot: SessionSnapshot;
  onClose: () => void;
}

const EXAMPLE_TEXT =
  'Non sono d\u2019accordo con questa proposta, ma credo che possiamo discuterne.\n' +
  'Questa idea è completamente sbagliata: i dati non supportano le tue conclusioni.\n' +
  'Sei proprio stupido se pensi che possa funzionare così.\n' +
  'Scherzavo... o forse no, sei un idiota!\n' +
  'Non vali niente e nessuno ti vuole nel gruppo.\n' +
  'Tutti gli immigrati sono criminali, dovrebbero andarsene.\n' +
  'Mi dispiace, ho esagerato. Ripartiamo dal confronto sulle idee.';

const TABS: { key: SourcesTab; label: string; icon: typeof FlaskConical }[] = [
  { key: 'demo', label: 'Demo', icon: FlaskConical },
  { key: 'audio', label: 'Audio', icon: FileAudio },
  { key: 'text', label: 'Testo', icon: FileText },
  { key: 'hardware', label: 'Hardware', icon: Usb },
  { key: 'settings', label: 'Impostazioni', icon: Monitor },
];

export function SourcesModal({ open, initialTab, snapshot, onClose }: SourcesModalProps) {
  const [tab, setTab] = useState<SourcesTab>(initialTab);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setError(null);
      setRunning(false);
    }
  }, [open, initialTab]);

  const sttAvailable = Boolean(snapshot.health?.transcription.serverAvailable);
  const aiActive = Boolean(snapshot.health?.analysis.active);
  const maxMb = snapshot.health?.limits.maxUploadMb ?? 25;
  const busy = running || snapshot.busy;

  const chooseFile = (next: File | null) => {
    setError(null);
    if (!next) {
      setFile(null);
      return;
    }
    if (next.size > maxMb * 1024 * 1024) {
      setError(`Il file supera il limite di ${maxMb} MB.`);
      return;
    }
    setFile(next);
  };

  const analyzeAudio = async () => {
    if (!file) return;
    setError(null);
    setRunning(true);
    try {
      await sessionEngine.analyzeAudioFile(file);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Importazione non riuscita.');
    } finally {
      setRunning(false);
    }
  };

  const analyzeText = async () => {
    if (text.trim().length < 3) return;
    setError(null);
    setRunning(true);
    try {
      await sessionEngine.analyzeText(text);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Analisi non riuscita.');
    } finally {
      setRunning(false);
    }
  };

  const startDemo = async () => {
    setError(null);
    setRunning(true);
    try {
      await sessionEngine.startDemo();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Demo non avviata.');
    } finally {
      setRunning(false);
    }
  };

  const connectHardware = async () => {
    setError(null);
    setRunning(true);
    try {
      await sessionEngine.connectHardware();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Connessione hardware non riuscita.');
    } finally {
      setRunning(false);
    }
  };

  const disconnectHardware = async () => {
    setError(null);
    setRunning(true);
    try {
      await sessionEngine.disconnectHardware();
    } finally {
      setRunning(false);
    }
  };

  const clearTranscripts = () => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm('Cancellare trascrizioni, analisi e report dalla memoria? Impostazioni e consenso restano.')
    ) {
      return;
    }
    sessionEngine.clearTranscripts();
    onClose();
  };

  const action =
    tab === 'demo' ? (
      <button type="button" onClick={startDemo} disabled={busy} className="btn-primary text-xs">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5" />}
        Avvia demo
      </button>
    ) : tab === 'audio' ? (
      <button
        type="button"
        onClick={analyzeAudio}
        disabled={!file || !sttAvailable || busy}
        className="btn-primary text-xs"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
        Trascrivi e analizza
      </button>
    ) : tab === 'text' ? (
      <button
        type="button"
        onClick={analyzeText}
        disabled={text.trim().length < 3 || busy}
        className="btn-primary text-xs"
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
        Analizza testo
      </button>
    ) : (
      <button type="button" onClick={onClose} className="btn-primary text-xs">
        Fatto
      </button>
    );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Sorgenti e impostazioni"
      subtitle="Ascolta dal microfono, importa un audio, incolla un testo o prova la demo."
      icon={<Upload className="h-4 w-4" />}
      width="lg"
      footer={
        <>
          {busy ? (
            <span className="mr-auto inline-flex items-center gap-2 text-[10.5px] text-mist-400">
              <Loader2 className="h-3 w-3 animate-spin" />
              {snapshot.busyLabel || 'Elaborazione in corso…'}
            </span>
          ) : null}
          <button type="button" onClick={onClose} className="btn-ghost text-xs">
            Annulla
          </button>
          {action}
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-[11px] font-medium transition ${
                  active
                    ? 'border-toxic-calm/35 bg-toxic-calm/10 text-toxic-calm'
                    : 'border-white/[0.07] bg-white/[0.02] text-mist-400 hover:border-white/15 hover:text-mist-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {error ? (
          <div className="flex items-start gap-2 rounded-lg border border-toxic-critical/25 bg-toxic-critical/[0.07] px-3 py-2.5">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-toxic-critical" />
            <p className="text-[10.5px] leading-relaxed text-mist-300">{error}</p>
          </div>
        ) : null}

        {tab === 'demo' ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-toxic-caution/20 bg-toxic-caution/[0.04] p-4">
              <div className="flex items-center gap-2">
                <span className="rounded border border-toxic-caution/30 bg-toxic-caution/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-toxic-caution">
                  Demo
                </span>
                <p className="text-[12px] font-semibold text-mist-100">Conversazione dimostrativa</p>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-mist-400">
                Una conversazione di esempio in italiano, riprodotta con tempi scriptati. La trascrizione è
                simulata; <strong className="text-mist-200">l&apos;analisi di ogni frase è reale</strong> e usa
                lo stesso motore dell&apos;ascolto dal vivo.
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {['Dissenso', 'Critica', 'Volgarità', 'Insulto', 'Ironia', 'Umiliazione', 'Minaccia', 'Discriminazione'].map(
                  (label) => (
                    <span key={label} className="chip text-[9px]">
                      {label}
                    </span>
                  )
                )}
              </div>
            </div>
            <p className="text-[10px] leading-relaxed text-mist-500">
              La demo dura circa 50 secondi e genera automaticamente il report. Puoi interromperla con STOP.
              Non richiede microfono né chiavi API.
            </p>
          </div>
        ) : null}

        {tab === 'audio' ? (
          <div className="space-y-3">
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                const dropped = event.dataTransfer.files?.[0];
                if (dropped) chooseFile(dropped);
              }}
              className={`rounded-xl border-2 border-dashed p-6 text-center transition ${
                dragging
                  ? 'border-toxic-calm/60 bg-toxic-calm/[0.06]'
                  : 'border-white/[0.1] bg-white/[0.015] hover:border-white/20'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.mp4"
                className="hidden"
                onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
              />
              {file ? (
                <div className="flex items-center justify-center gap-3">
                  <FileAudio className="h-6 w-6 text-toxic-calm" />
                  <div className="text-left">
                    <p className="max-w-[240px] truncate text-[12px] font-medium text-mist-100">{file.name}</p>
                    <p className="text-[10px] text-mist-500">
                      {(file.size / (1024 * 1024)).toFixed(2)} MB
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      chooseFile(null);
                      if (inputRef.current) inputRef.current.value = '';
                    }}
                    className="icon-btn h-7 w-7"
                    aria-label="Rimuovi file"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <Upload className="mx-auto h-6 w-6 text-mist-500" />
                  <p className="mt-2 text-[12px] text-mist-300">
                    Trascina un file audio o{' '}
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                      className="text-toxic-calm underline decoration-toxic-calm/40 underline-offset-2 hover:decoration-toxic-calm"
                    >
                      scegli dal dispositivo
                    </button>
                  </p>
                  <p className="mt-1 text-[10px] text-mist-600">
                    MP3, WAV, M4A, OGG, WEBM · max {maxMb} MB
                  </p>
                </>
              )}
            </div>

            {sttAvailable ? (
              <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-mist-500">
                <ShieldCheck className="mt-px h-3 w-3 shrink-0 text-toxic-calm/70" />
                Il file viene inviato al servizio di trascrizione configurato ({snapshot.health?.transcription.model}),
                elaborato in memoria e non conservato. Nessun dato biometrico viene estratto.
              </p>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-toxic-caution/20 bg-toxic-caution/[0.05] px-3 py-2.5">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-toxic-caution" />
                <div className="text-[10.5px] leading-relaxed text-mist-400">
                  <p>
                    La trascrizione server non è configurata. Aggiungi <code className="text-mist-200">STT_API_KEY</code>,{' '}
                    <code className="text-mist-200">STT_BASE_URL</code> e <code className="text-mist-200">STT_MODEL</code>{' '}
                    nel file <code className="text-mist-200">.env</code>, poi riavvia il server.
                  </p>
                  <p className="mt-1">
                    Nel frattempo puoi usare la scheda <strong className="text-mist-200">Testo</strong> per
                    incollare una trascrizione, oppure l&apos;ascolto dal vivo con il browser.
                  </p>
                </div>
              </div>
            )}
          </div>
        ) : null}

        {tab === 'text' ? (
          <div className="space-y-3">
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={7}
              placeholder="Incolla qui una trascrizione da analizzare. Ogni frase sarà valutata nel contesto…"
              className="scroll-slim w-full resize-y rounded-xl border border-white/[0.1] bg-black/25 px-3 py-2.5 text-[12px] leading-relaxed text-mist-100 outline-none transition placeholder:text-mist-600 focus:border-toxic-calm/50"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setText(EXAMPLE_TEXT)}
                className="text-[10px] text-toxic-calm transition hover:underline"
              >
                Usa un testo di esempio
              </button>
              <span className="font-mono text-[9.5px] text-mist-600">
                {text.length} caratteri · timestamp stimati
              </span>
            </div>
            <p className="text-[10px] leading-relaxed text-mist-500">
              Il testo viene suddiviso in frasi e analizzato con lo stesso motore dell&apos;ascolto. Nessun
              audio viene coinvolto.
            </p>
          </div>
        ) : null}

        {tab === 'hardware' ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Usb className="h-4 w-4 text-toxic-calm" />
                <p className="text-[12px] font-semibold text-mist-100">Uscita per scultura / Arduino</p>
                <span className="chip ml-auto text-[9px]">
                  {!snapshot.hardware.supported
                    ? 'Web Serial non supportato'
                    : snapshot.hardware.status === 'connected'
                      ? 'Connesso'
                      : snapshot.hardware.status === 'connecting'
                        ? 'Connessione…'
                        : snapshot.hardware.status === 'error'
                          ? 'Errore'
                          : 'Scollegato'}
                </span>
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-mist-400">
                Il computer analizza testo e contesto; Arduino riceve solo i dati derivati e gestisce il
                movimento. La tossicità guida il movimento, la tensione lo modula, lo stile non deforma.
              </p>

              {!snapshot.hardware.supported ? (
                <div className="mt-3 flex items-start gap-2 rounded-lg border border-toxic-caution/20 bg-toxic-caution/[0.05] px-3 py-2.5">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-toxic-caution" />
                  <p className="text-[10px] leading-relaxed text-mist-400">
                    Web Serial richiede Chrome o Edge desktop, un gesto utente e una pagina servita da
                    localhost o HTTPS. In altri browser il collegamento diretto resta disabilitato; usa un
                    bridge seriale locale documentato in <code className="text-mist-200">docs/HARDWARE.md</code>.
                  </p>
                </div>
              ) : (
                <>
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    <div className="stat-card">
                      <p className="text-[9px] uppercase tracking-wider text-mist-500">Stato</p>
                      <p className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-mist-200">
                        <Radio className="h-3 w-3" />
                        {snapshot.hardware.portLabel ?? 'Nessuna porta'}
                      </p>
                    </div>
                    <div className="stat-card">
                      <p className="text-[9px] uppercase tracking-wider text-mist-500">Tossicità</p>
                      <p className="mt-1 font-display text-sm font-semibold tabular-nums text-mist-100">
                        {snapshot.hardware.current.toxicity.toFixed(1)}/10
                      </p>
                    </div>
                    <div className="stat-card">
                      <p className="text-[9px] uppercase tracking-wider text-mist-500">Tensione</p>
                      <p className="mt-1 font-display text-sm font-semibold tabular-nums text-mist-100">
                        {snapshot.hardware.current.tension.toFixed(1)}/10
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {snapshot.hardware.status === 'connected' ? (
                      <button
                        type="button"
                        onClick={() => void disconnectHardware()}
                        disabled={running}
                        className="btn-ghost text-[11px]"
                      >
                        {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Cable className="h-3.5 w-3.5" />}
                        Scollega
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void connectHardware()}
                        disabled={running}
                        className="btn-primary text-[11px]"
                      >
                        {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Usb className="h-3.5 w-3.5" />}
                        Collega Arduino
                      </button>
                    )}
                    <span className="self-center text-[9.5px] text-mist-600">
                      Protocollo v{snapshot.hardware.protocolVersion} · 115200 baud
                    </span>
                  </div>
                  {snapshot.hardware.error ? (
                    <p className="mt-2 rounded-lg border border-toxic-high/20 bg-toxic-high/[0.05] px-3 py-2 text-[10px] text-toxic-high/90">
                      {snapshot.hardware.error}
                    </p>
                  ) : null}
                </>
              )}
            </div>

            <div className="rounded-lg border border-white/[0.07] bg-black/25 p-3">
              <p className="eyebrow">Payload JSON Lines (una riga per messaggio)</p>
              <pre className="scroll-slim mt-2 overflow-x-auto text-[9.5px] leading-relaxed text-mist-400">
{`{"v":1,"type":"state","seq":42,"ts":1730000000000,
 "toxicity":7.2,"peakToxicity":8.1,"tension":5.4,
 "style":"sarcastic","ambiguous":false,"confidence":0.71,
 "motion":0.65,"active":true}`}
              </pre>
              <p className="mt-2 text-[9.5px] leading-relaxed text-mist-500">
                Aggiornamento ogni 100 ms con smoothing esponenziale. Le frasi ambigue rallentano
                l&apos;inseguimento per evitare scatti. Nessun testo, audio o dato biometrico viene inviato.
              </p>
            </div>

            <div className="flex items-start gap-2 rounded-lg bg-white/[0.02] px-3 py-2.5">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-toxic-calm/70" />
              <p className="text-[10px] leading-relaxed text-mist-500">
                Firmware di esempio: <code className="text-mist-300">hardware/verbalis_arduino.ino</code>.
                Guida completa, schema dei collegamenti e mapping motore in{' '}
                <code className="text-mist-300">docs/HARDWARE.md</code>.
              </p>
            </div>
          </div>
        ) : null}

        {tab === 'settings' ? (
          <div className="space-y-4">
            <div>
              <p className="eyebrow mb-2">Lingua</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { code: 'it', label: 'Italiano', hint: 'Lingua primaria' },
                  { code: 'en', label: 'English', hint: 'Pacchetto base' },
                ].map((language) => {
                  const active = snapshot.settings.language === language.code;
                  return (
                    <button
                      key={language.code}
                      type="button"
                      onClick={() =>
                        sessionEngine.setSettings({ language: language.code as 'it' | 'en' })
                      }
                      className={`rounded-lg border px-3 py-2 text-left transition ${
                        active
                          ? 'border-toxic-calm/35 bg-toxic-calm/[0.07]'
                          : 'border-white/[0.07] bg-white/[0.02] hover:border-white/15'
                      }`}
                    >
                      <p className={`text-[11.5px] font-medium ${active ? 'text-toxic-calm' : 'text-mist-200'}`}>
                        {language.label}
                      </p>
                      <p className="text-[9.5px] text-mist-600">{language.hint}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="eyebrow mb-2">Contesto breve</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { value: 30 as const, label: '30 secondi', hint: 'Reattivo, meno memoria' },
                  { value: 60 as const, label: '60 secondi', hint: 'Più contesto, escalation più chiara' },
                ].map((option) => {
                  const active = snapshot.settings.contextWindowSec === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => sessionEngine.setSettings({ contextWindowSec: option.value })}
                      className={`rounded-lg border px-3 py-2 text-left transition ${
                        active
                          ? 'border-toxic-calm/35 bg-toxic-calm/[0.07]'
                          : 'border-white/[0.07] bg-white/[0.02] hover:border-white/15'
                      }`}
                    >
                      <p className={`text-[11.5px] font-medium ${active ? 'text-toxic-calm' : 'text-mist-200'}`}>
                        {option.label}
                      </p>
                      <p className="text-[9.5px] text-mist-600">{option.hint}</p>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[9.5px] leading-relaxed text-mist-600">
                La finestra contestuale considera frasi recenti, ripetizioni e cambi di tono. Non viene
                usata per conservare dati oltre la sessione.
              </p>
            </div>

            <div className="rounded-lg border border-white/[0.07] bg-black/20 p-3">
              <div className="flex items-center gap-2">
                <Cpu className="h-3.5 w-3.5 text-mist-500" />
                <p className="eyebrow">Prosodia</p>
                <span className="ml-auto text-[9.5px] text-mist-500">
                  {snapshot.prosody?.available ? 'Indicatori attivi' : 'Solo dal vivo'}
                </span>
              </div>
              <p className="mt-2 text-[9.5px] leading-relaxed text-mist-500">
                Volume, variabilità, pause e ritmo sono derivati dal microfono e restano in memoria. Non
                identificano il parlante e non provano intenzioni. Il rilevamento risate non è disponibile:
                richiede un modello audio dedicato.
              </p>
            </div>

            <div className="rounded-lg border border-white/[0.07] bg-black/20 p-3">
              <p className="eyebrow">Conservazione e cancellazione</p>
              <p className="mt-2 text-[9.5px] leading-relaxed text-mist-500">
                Trascrizioni, analisi e report vivono solo in memoria fino alla cancellazione o alla chiusura
                della scheda. L&apos;audio non viene mai salvato. Puoi cancellare i contenuti senza toccare
                consenso e impostazioni.
              </p>
              <button
                type="button"
                onClick={clearTranscripts}
                className="btn-ghost mt-2.5 text-[10.5px]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Cancella trascrizioni e report
              </button>
            </div>

            <div>
              <p className="eyebrow mb-2">Trascrizione in tempo reale</p>
              <div className="space-y-1.5">
                {[
                  {
                    key: 'auto' as const,
                    label: 'Automatico',
                    hint: snapshot.browserSpeechAvailable
                      ? 'Usa il browser se disponibile, altrimenti il server'
                      : 'Usa il server Whisper',
                    icon: Monitor,
                    disabled: false,
                  },
                  {
                    key: 'browser' as const,
                    label: 'Browser (Web Speech)',
                    hint: snapshot.browserSpeechAvailable
                      ? 'Nessuna chiave API, trascrizione progressiva'
                      : 'Non supportato da questo browser',
                    icon: Monitor,
                    disabled: !snapshot.browserSpeechAvailable,
                  },
                  {
                    key: 'server' as const,
                    label: 'Server (Whisper)',
                    hint: sttAvailable
                      ? `Segmenti ogni 6s · ${snapshot.health?.transcription.model}`
                      : 'Non configurato (STT_API_KEY nel .env)',
                    icon: Server,
                    disabled: !sttAvailable,
                  },
                ].map((mode) => {
                  const Icon = mode.icon;
                  const active = snapshot.settings.transcriptionMode === mode.key;
                  return (
                    <button
                      key={mode.key}
                      type="button"
                      disabled={mode.disabled}
                      onClick={() => sessionEngine.setSettings({ transcriptionMode: mode.key })}
                      className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-40 ${
                        active
                          ? 'border-toxic-calm/35 bg-toxic-calm/[0.07]'
                          : 'border-white/[0.07] bg-white/[0.02] hover:border-white/15'
                      }`}
                    >
                      <Icon className={`h-3.5 w-3.5 ${active ? 'text-toxic-calm' : 'text-mist-500'}`} />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-[11px] font-medium ${active ? 'text-toxic-calm' : 'text-mist-200'}`}>
                          {mode.label}
                        </span>
                        <span className="block truncate text-[9.5px] text-mist-600">{mode.hint}</span>
                      </span>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full border ${
                          active ? 'border-toxic-calm bg-toxic-calm' : 'border-mist-600'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="eyebrow mb-2">Analisi AI</p>
              {aiActive ? (
                <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/[0.07] bg-white/[0.02] p-3">
                  <input
                    type="checkbox"
                    checked={snapshot.consent.cloud}
                    onChange={(event) =>
                      sessionEngine.giveConsent(snapshot.consent.mic, event.target.checked)
                    }
                    className="mt-0.5 h-4 w-4"
                  />
                  <span>
                    <span className="flex items-center gap-1.5 text-[11px] font-medium text-mist-100">
                      <Cloud className="h-3.5 w-3.5 text-toxic-calm" />
                      Invia il testo a {snapshot.health?.analysis.label}
                    </span>
                    <span className="mt-1 block text-[9.5px] leading-relaxed text-mist-500">
                      Se disattivato, VERBALIS usa il motore locale euristico. Nessun audio viene mai
                      inviato al provider AI. Puoi revocare il consenso in qualsiasi momento.
                    </span>
                  </span>
                </label>
              ) : (
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-3 text-[10px] leading-relaxed text-mist-500">
                  Nessun provider AI configurato. L&apos;analisi usa il motore locale a regole (trasparente,
                  nessun dato esterno). Per attivare l&apos;analisi semantica imposta{' '}
                  <code className="text-mist-300">AI_API_KEY</code> e{' '}
                  <code className="text-mist-300">AI_MODEL</code> nel file{' '}
                  <code className="text-mist-300">.env</code>.
                </div>
              )}
            </div>

            <div className="rounded-lg border border-white/[0.07] bg-black/20 p-3">
              <p className="eyebrow">Stato servizi</p>
              <div className="mt-2 space-y-1.5 text-[10px]">
                <div className="flex justify-between gap-3">
                  <span className="text-mist-500">Analisi</span>
                  <span className="text-right text-mist-300">
                    {snapshot.health?.analysis.label ?? 'Server non raggiungibile'}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-mist-500">Trascrizione</span>
                  <span className="text-right text-mist-300">
                    {snapshot.health?.transcription.label ?? 'Browser'}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-mist-500">API server</span>
                  <span className="text-right text-mist-300">
                    {snapshot.healthError ? 'Offline · analisi locale disponibile' : 'Online'}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-mist-500">Hardware</span>
                  <span className="text-right text-mist-300">
                    {snapshot.hardware.supported
                      ? snapshot.hardware.status === 'connected'
                        ? snapshot.hardware.portLabel ?? 'Connesso'
                        : 'Web Serial disponibile'
                      : 'Non supportato'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
