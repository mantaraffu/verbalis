import { useEffect, useState } from 'react';
import { Cloud, Mic, ShieldCheck, TriangleAlert } from 'lucide-react';
import type { ProviderInfo } from '@shared/types';
import { Modal } from './Modal';

interface ConsentModalProps {
  open: boolean;
  health: ProviderInfo | null;
  initialMic: boolean;
  initialCloud: boolean;
  onClose: () => void;
  onAccept: (mic: boolean, cloud: boolean) => void;
}

export function ConsentModal({
  open,
  health,
  initialMic,
  initialCloud,
  onClose,
  onAccept,
}: ConsentModalProps) {
  const [mic, setMic] = useState(initialMic);
  const [cloud, setCloud] = useState(initialCloud);

  useEffect(() => {
    if (open) {
      setMic(initialMic);
      setCloud(initialCloud);
    }
  }, [open, initialMic, initialCloud]);

  const aiAvailable = Boolean(health?.analysis.active);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Consenso e privacy"
      subtitle="Prima di attivare il microfono, leggi cosa succede ai tuoi dati."
      icon={<ShieldCheck className="h-4 w-4" />}
      width="md"
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-ghost text-xs">
            Annulla
          </button>
          <button
            type="button"
            disabled={!mic}
            onClick={() => onAccept(mic, cloud)}
            className="btn-primary text-xs"
          >
            <Mic className="h-3.5 w-3.5" />
            Acconsento e avvia
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-3">
          {[
            { title: 'Nessun audio salvato', text: 'Il flusso del microfono è elaborato in tempo reale e scartato.' },
            { title: 'Trascrizioni in memoria', text: 'Nessun salvataggio su disco o database. Puoi eliminarle.' },
            { title: 'Nessun riconoscimento biometrico', text: 'Non identifichiamo persone né analizziamo la personalità.' },
          ].map((item) => (
            <div key={item.title} className="rounded-lg border border-white/[0.07] bg-white/[0.02] p-3">
              <p className="text-[11px] font-semibold text-mist-200">{item.title}</p>
              <p className="mt-1 text-[10px] leading-relaxed text-mist-500">{item.text}</p>
            </div>
          ))}
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5 transition hover:border-white/15">
          <input
            type="checkbox"
            checked={mic}
            onChange={(event) => setMic(event.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-white/20 bg-transparent"
          />
          <span>
            <span className="flex items-center gap-1.5 text-[12px] font-semibold text-white">
              <Mic className="h-3.5 w-3.5 text-toxic-calm" />
              Accesso al microfono (obbligatorio)
            </span>
            <span className="mt-1 block text-[10.5px] leading-relaxed text-mist-400">
              Autorizzo VERBALIS ad accedere al microfono per trascrivere il parlato durante questa
              sessione. Posso revocare il permesso dal browser in qualsiasi momento.
            </span>
          </span>
        </label>

        {aiAvailable ? (
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5 transition hover:border-white/15">
            <input
              type="checkbox"
              checked={cloud}
              onChange={(event) => setCloud(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-white/20 bg-transparent"
            />
            <span>
              <span className="flex items-center gap-1.5 text-[12px] font-semibold text-white">
                <Cloud className="h-3.5 w-3.5 text-toxic-calm" />
                Analisi AI su provider esterno (opzionale)
              </span>
              <span className="mt-1 block text-[10.5px] leading-relaxed text-mist-400">
                Autorizzo l&apos;invio del <strong className="text-mist-200">testo trascritto</strong> a{' '}
                {health?.analysis.label ?? 'provider AI'} per l&apos;analisi semantica.{' '}
                <strong className="text-mist-200">Nessun audio viene inviato.</strong> Se non acconsenti,
                VERBALIS usa il motore locale a regole, chiaramente etichettato.
              </span>
            </span>
          </label>
        ) : (
          <div className="flex items-start gap-2 rounded-xl border border-toxic-caution/20 bg-toxic-caution/[0.05] p-3">
            <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-toxic-caution" />
            <p className="text-[10.5px] leading-relaxed text-mist-400">
              Nessun provider AI è configurato: l&apos;analisi userà il motore locale euristico, che non
              invia dati a terze parti. Puoi configurarne uno nel file <code className="text-mist-200">.env</code>{' '}
              del server.
            </p>
          </div>
        )}

        <div className="rounded-lg bg-white/[0.02] px-3 py-2.5">
          <p className="text-[10px] leading-relaxed text-mist-500">
            L&apos;audio non viene registrato né conservato. Il testo resta nella memoria del browser per la
            durata della sessione e viene eliminato con &quot;Elimina dati&quot; o chiudendo la pagina. Nessun
            dato è usato per addestrare modelli.
          </p>
        </div>
      </div>
    </Modal>
  );
}
