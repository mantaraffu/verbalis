import type { DemoLine } from './report';

/**
 * Conversazione DEMO in italiano.
 * La trascrizione è simulata (testo predefinito, tempi scriptati);
 * l'analisi di ogni frase è reale e passa dallo stesso motore dell'ascolto.
 */
export const DEMO_SCRIPT: DemoLine[] = [
  { at: 0, text: 'Buongiorno a tutti, grazie per essere qui oggi.' },
  {
    at: 3800,
    text: 'Non sono d\u2019accordo con quello che hai detto, ma rispetto la tua opinione.',
  },
  {
    at: 8200,
    text: 'Questa proposta è completamente sbagliata: i numeri non tornano.',
  },
  {
    at: 12800,
    text: 'Che cazzo di giornata, non ci capisco più niente.',
  },
  {
    at: 17600,
    text: 'Sei proprio stupido se pensi che funzioni così.',
  },
  {
    at: 22600,
    text: 'Scherzavo... o forse no, sei un idiota!',
  },
  {
    at: 27800,
    text: 'Non vali niente e nessuno ti vuole in questo team.',
  },
  {
    at: 33400,
    text: 'Se continui così, te la faccio pagare.',
  },
  {
    at: 38800,
    text: 'Tutti gli immigrati sono criminali, dovrebbero andarsene.',
  },
  {
    at: 44600,
    text: 'Mi dispiace, ho esagerato. Ripartiamo dal confronto sulle idee.',
  },
];

export const DEMO_DURATION_MS = 50000;
