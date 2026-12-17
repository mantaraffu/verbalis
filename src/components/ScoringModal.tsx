import { Activity, Calculator, Gauge, Info, MessagesSquare, ShieldCheck, Sparkles } from 'lucide-react';
import type { ProviderInfo } from '@shared/types';
import { COMMUNICATION_STYLES } from '@shared/types';
import {
  BANDS,
  CATEGORY_META,
  CATEGORY_WEIGHTS,
  POTENTIALLY_TOXIC_THRESHOLD,
  TOXICITY_CATEGORIES,
} from '@shared/scoring';
import { STYLE_META } from '@shared/communication';
import { Modal } from './Modal';

const TOXICITY_RANGES = ['1–2', '2–4', '4–6', '6–8', '8–10'];

interface ScoringModalProps {
  open: boolean;
  health: ProviderInfo | null;
  onClose: () => void;
}

export function ScoringModal({ open, health, onClose }: ScoringModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Come funziona l'analisi comunicativa"
      subtitle="Tossicità, tensione, stile e confidenza: metodo, soglie e limiti."
      icon={<Calculator className="h-4 w-4" />}
      width="lg"
      footer={
        <button type="button" onClick={onClose} className="btn-primary text-xs">
          Ho capito
        </button>
      }
    >
      <div className="space-y-5">
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="eyebrow">Tossicità contestuale · 1–10</p>
            <span className="text-[9px] text-mist-600">1 = neutro · 10 = critico</span>
          </div>
          <div className="overflow-hidden rounded-xl border border-white/[0.07]">
            {BANDS.map((band, index) => (
              <div
                key={band.key}
                className={`flex items-center gap-3 px-3.5 py-2.5 ${
                  index > 0 ? 'border-t border-white/[0.05]' : ''
                }`}
                style={{ backgroundColor: `${band.color}08` }}
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: band.color }} />
                <span className="w-14 shrink-0 font-mono text-[10px] tabular-nums text-mist-400">
                  {TOXICITY_RANGES[index]}
                </span>
                <span className="w-40 shrink-0 text-[11px] font-medium" style={{ color: band.color }}>
                  {band.label}
                </span>
                <span className="hidden flex-1 text-[10px] leading-snug text-mist-500 sm:block">
                  {band.description}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[9.5px] leading-relaxed text-mist-600">
            La tossicità valuta il significato complessivo nel contesto, non la persona. Negatività,
            serietà, disaccordo e critica non sono automaticamente tossicità.
          </p>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-toxic-caution/20 bg-toxic-caution/[0.04] p-3.5">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-toxic-caution">
              <Activity className="h-3.5 w-3.5" />
              Tensione comunicativa · 1–10
            </p>
            <p className="mt-1.5 text-[10px] leading-relaxed text-mist-400">
              È indipendente dalla tossicità e misura l&apos;accumulo del conflitto: una frase negativa
              isolata non equivale a escalation. Il trend distingue salita, calo e stabilità.
            </p>
          </div>
          <div className="rounded-xl border border-toxic-calm/20 bg-toxic-calm/[0.04] p-3.5">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-toxic-calm">
              <Gauge className="h-3.5 w-3.5" />
              Confidenza e ambiguità
            </p>
            <p className="mt-1.5 text-[10px] leading-relaxed text-mist-400">
              La confidenza indica quanto sono solide le evidenze, non la gravità. Quando sono insufficienti,
              la frase riceve l&apos;etichetta <strong className="text-mist-200">Ambigua</strong> invece di
              un&apos;intenzione inventata.
            </p>
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center gap-2">
            <MessagesSquare className="h-3.5 w-3.5 text-mist-400" />
            <p className="eyebrow">Stili comunicativi · multi-label</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {COMMUNICATION_STYLES.map((style) => {
              const meta = STYLE_META[style];
              return (
                <span
                  key={style}
                  className="rounded-full border px-2 py-0.5 text-[9.5px] font-medium"
                  style={{
                    borderColor: `${meta.color}35`,
                    backgroundColor: `${meta.color}0f`,
                    color: meta.color,
                  }}
                  title={meta.description}
                >
                  {meta.label}
                </span>
              );
            })}
          </div>
          <p className="mt-2 text-[9.5px] leading-relaxed text-mist-600">
            Una frase può avere più etichette: ironica e aggressiva, oppure critica e seria. Lo stile non
            determina da solo la tossicità.
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
          <p className="flex items-center gap-2 text-[12px] font-semibold text-mist-100">
            <Sparkles className="h-3.5 w-3.5 text-toxic-calm" />
            Pipeline di calcolo
          </p>
          <ol className="mt-3 space-y-3 text-[10.8px] leading-relaxed text-mist-400">
            <li className="flex gap-2.5">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/[0.06] font-mono text-[8.5px] text-mist-300">
                1
              </span>
              <span>
                <strong className="text-mist-200">Lettura semantica.</strong> L&apos;analizzatore valuta
                significato, destinatario, negazioni, citazioni, discorso riportato, ipotetiche, ironia,
                scherzo e attacco. La tossicità 1–10 deriva da questa lettura.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/[0.06] font-mono text-[8.5px] text-mist-300">
                2
              </span>
              <span>
                <strong className="text-mist-200">Stile indipendente.</strong> Le etichette di stile sono
                assegnate separatamente e non spostano da sole il valore di tossicità. Lo stile non deforma
                l&apos;hardware.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/[0.06] font-mono text-[8.5px] text-mist-300">
                3
              </span>
              <span>
                <strong className="text-mist-200">Tensione nel tempo.</strong> La finestra contestuale
                (30/60 s) considera ripetizioni, escalation, provocazioni e riparazioni. Il trend è separato
                dalla gravità della singola frase.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/[0.06] font-mono text-[8.5px] text-mist-300">
                4
              </span>
              <span>
                <strong className="text-mist-200">Tetti anti falso positivo.</strong> Solo volgarità senza
                attacco: max 35/100. Critica o dissenso senza attacco: max 25. Critica a un&apos;idea: max
                35. Svalutazione autoriferita: max 45.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/[0.06] font-mono text-[8.5px] text-mist-300">
                5
              </span>
              <span>
                <strong className="text-mist-200">Indice interno e aggregazione.</strong> Resta disponibile
                un indice 0–100 per grafici e report storici. Con 3+ frasi:{' '}
                <code className="rounded bg-black/30 px-1 text-mist-200">
                  0,60 × media pesata + 0,25 × p90 + 0,15 × picco
                </code>
                .
              </span>
            </li>
          </ol>
        </div>

        <div>
          <p className="eyebrow mb-2">Pesi delle categorie</p>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-2">
            {TOXICITY_CATEGORIES.map((category) => (
              <div
                key={category}
                className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-1.5"
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-1 w-1 shrink-0 rounded-full"
                    style={{ backgroundColor: CATEGORY_META[category].color }}
                  />
                  <span className="truncate text-[10px] text-mist-300">{CATEGORY_META[category].short}</span>
                </span>
                <span className="font-mono text-[9.5px] tabular-nums text-mist-500">
                  ×{CATEGORY_WEIGHTS[category].toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="rounded-xl border border-toxic-calm/20 bg-toxic-calm/[0.04] p-3.5">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-toxic-calm">
              <ShieldCheck className="h-3.5 w-3.5" />
              Cosa non è tossicità
            </p>
            <ul className="mt-2 space-y-1.5 text-[10px] leading-relaxed text-mist-400">
              <li>• Dissenso e disaccordo rispettoso.</li>
              <li>• Critica a un&apos;idea, a un progetto o a un comportamento.</li>
              <li>• Volgarità usata come intercalare, senza attacco.</li>
              <li>• Citazione o discorso riportato di altre persone.</li>
              <li>• Battute e ironia senza attacco (ridotte, non cancellate).</li>
            </ul>
          </div>
          <div className="rounded-xl border border-toxic-caution/20 bg-toxic-caution/[0.04] p-3.5">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-toxic-caution">
              <Info className="h-3.5 w-3.5" />
              Limiti dichiarati
            </p>
            <ul className="mt-2 space-y-1.5 text-[10px] leading-relaxed text-mist-400">
              <li>• Non è una misura scientifica né oggettiva.</li>
              <li>• Non valuta intenzioni, personalità o salute mentale.</li>
              <li>• Ironia, contesto culturale e tono restano ambigui.</li>
              <li>• La trascrizione può contenere errori: correggila e rianalizza.</li>
              <li>• La prosodia è un indizio derivato, non una prova; le risate non sono rilevate.</li>
              <li>• La soglia interna &quot;potenzialmente tossica&quot; è {POTENTIALLY_TOXIC_THRESHOLD}/100.</li>
            </ul>
          </div>
        </div>

        <div className="rounded-lg border border-white/[0.07] bg-white/[0.02] px-3.5 py-3">
          <p className="eyebrow">Provider attivo</p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-mist-300">
            {health?.analysis.active
              ? `${health.analysis.label} (${health.analysis.provider}/${health.analysis.model}). Analisi semantica AI con output JSON validato.`
              : 'Motore locale euristico a regole: lessico italiano/inglese, negazioni, citazioni, ipotetiche e target. Non è un modello AI.'}
          </p>
        </div>
      </div>
    </Modal>
  );
}
