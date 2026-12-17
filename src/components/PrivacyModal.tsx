import { useEffect, useState } from 'react';
import {
  Cloud,
  Database,
  EyeOff,
  Lock,
  MicOff,
  ShieldCheck,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import type { ProviderInfo } from '@shared/types';
import { Modal } from './Modal';

interface PrivacyModalProps {
  open: boolean;
  health: ProviderInfo | null;
  onClose: () => void;
  onDeleteAll: () => void;
}

export function PrivacyModal({ open, health, onClose, onDeleteAll }: PrivacyModalProps) {
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    if (!open) setConfirm(false);
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Privacy e sicurezza"
      subtitle="Come VERBALIS tratta audio, testo e dati di analisi."
      icon={<ShieldCheck className="h-4 w-4" />}
      width="lg"
      footer={
        <>
          {confirm ? (
            <div className="mr-auto flex items-center gap-2">
              <span className="text-[11px] text-toxic-critical">Eliminare trascrizioni e report?</span>
              <button
                type="button"
                onClick={() => {
                  onDeleteAll();
                  setConfirm(false);
                }}
                className="btn-danger px-2.5 py-1.5 text-[11px]"
              >
                Sì, elimina
              </button>
              <button
                type="button"
                onClick={() => setConfirm(false)}
                className="btn-ghost px-2.5 py-1.5 text-[11px]"
              >
                Annulla
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirm(true)}
              className="mr-auto inline-flex items-center gap-1.5 text-[11px] text-mist-500 transition hover:text-toxic-critical"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Elimina tutti i dati
            </button>
          )}
          <button type="button" onClick={onClose} className="btn-ghost text-xs">
            Chiudi
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-2.5 sm:grid-cols-2">
          {[
            {
              icon: MicOff,
              title: 'Audio mai salvato',
              text: 'Il flusso del microfono viene elaborato in tempo reale. Nessun file audio viene scritto su disco, né sul client né sul server.',
            },
            {
              icon: Database,
              title: 'Testo solo in memoria',
              text: 'La trascrizione, le analisi e i report vivono nella memoria del browser. Non c\u2019è database, non c\u2019è cronologia persistente, non c\u2019è account. Puoi cancellarli in ogni momento.',
            },
            {
              icon: Cloud,
              title: 'Terze parti solo con consenso',
              text: 'Il testo raggiunge un provider AI soltanto se lo autorizzi esplicitamente. L\u2019audio non viene mai inviato al provider AI.',
            },
            {
              icon: EyeOff,
              title: 'Nessun riconoscimento biometrico',
              text: 'Non identifichiamo chi parla e non usiamo la voce per diagnosi o giudizi sulla personalità. La prosodia è solo un indicatore tecnico derivato, non una prova di intenzione.',
            },
            {
              icon: Lock,
              title: 'Hardware senza contenuti',
              text: 'La scultura/Arduino riceve solo tossicità, picco e tensione già calcolati. Nessun testo, audio o dato biometrico viene inviato via seriale.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
                <div className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5 text-toxic-calm" />
                  <p className="text-[11.5px] font-semibold text-mist-100">{item.title}</p>
                </div>
                <p className="mt-1.5 text-[10.5px] leading-relaxed text-mist-500">{item.text}</p>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-black/20 p-4">
          <p className="eyebrow">Configurazione attuale</p>
          <div className="mt-3 space-y-2.5 text-[11px]">
            <div className="flex items-start justify-between gap-4">
              <span className="text-mist-500">Analisi del linguaggio</span>
              <span className="text-right text-mist-200">
                {health?.analysis.active ? health.analysis.label : 'Motore locale euristico (nessun dato esterno)'}
              </span>
            </div>
            <div className="flex items-start justify-between gap-4">
              <span className="text-mist-500">Trascrizione</span>
              <span className="text-right text-mist-200">
                {health?.transcription.label ?? 'Riconoscimento vocale del browser'}
              </span>
            </div>
            <div className="flex items-start justify-between gap-4">
              <span className="text-mist-500">Prosodia</span>
              <span className="text-right text-mist-200">
                Indicatori derivati dal microfono · risate non disponibili
              </span>
            </div>
            <div className="flex items-start justify-between gap-4">
              <span className="text-mist-500">Uscita hardware</span>
              <span className="text-right text-mist-200">
                Solo metriche derivate via Web Serial · nessun testo
              </span>
            </div>
            <div className="flex items-start justify-between gap-4">
              <span className="text-mist-500">Chiavi API</span>
              <span className="inline-flex items-center gap-1.5 text-right text-mist-200">
                <Lock className="h-3 w-3 text-toxic-calm" />
                Solo lato server, mai nel frontend
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-2 text-[10.5px] leading-relaxed text-mist-500">
          <p>
            <strong className="text-mist-300">Trascrizione del browser.</strong> Il riconoscimento vocale
            integrato nel browser può essere erogato dal fornitore del browser stesso (es. Google per Chrome).
            VERBALIS non controlla quel trattamento: consulta le informative del tuo browser.
          </p>
          <p>
            <strong className="text-mist-300">Trascrizione server (Whisper).</strong> Se configurata, i
            segmenti audio vengono inviati al provider scelto per la trascrizione, senza essere conservati dal
            server VERBALIS (elaborazione in memoria).
          </p>
          <p>
            <strong className="text-mist-300">Prosodia.</strong> Volume, variabilità, pause e ritmo sono
            calcolati come indicatori aggregati dal flusso del microfono e restano in memoria. Non
            identifichiamo il parlante e non trattiamo questi indicatori come prove di intenzione. Il
            rilevamento delle risate non è disponibile in questa versione.
          </p>
          <p>
            <strong className="text-mist-300">Hardware.</strong> Se colleghi Arduino o una scultura via Web
            Serial, il browser invia solo tossicità corrente, picco e tensione, con smoothing. Nessun testo,
            audio o identificatore personale viene trasmesso. Il collegamento è sempre avviato da un gesto
            esplicito e può essere interrotto in ogni momento.
          </p>
          <p>
            <strong className="text-mist-300">Conservazione.</strong> Trascrizioni, analisi, prosodia e report
            restano in memoria fino alla cancellazione manuale o alla chiusura della scheda. L&apos;audio non
            viene mai salvato. La finestra contestuale (30/60 secondi) non conserva dati oltre la sessione.
          </p>
          <p>
            <strong className="text-mist-300">Sicurezza.</strong> Le chiavi API risiedono esclusivamente nel
            processo server. Il client non le riceve mai. Il server applica limiti di richiesta, validazione
            degli input e header di sicurezza.
          </p>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-toxic-caution/20 bg-toxic-caution/[0.04] px-3 py-2.5">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-toxic-caution/80" />
          <p className="text-[10px] leading-relaxed text-mist-400">
            VERBALIS valuta il contenuto linguistico, non la persona. Non usare i punteggi per decisioni su
            individui, diagnosi o valutazioni di personalità. Il modello può sbagliare: verifica sempre il
            contesto.
          </p>
        </div>
      </div>
    </Modal>
  );
}
