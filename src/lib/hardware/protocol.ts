import type { CommunicationStyle } from '@shared/types';

/**
 * Protocollo seriale VERBALIS v1 (JSON Lines, 115200 baud).
 * Ogni riga è un oggetto JSON autonomo. Arduino gestisce solo il movimento:
 * il computer invia dati già analizzati e smussati, non testo né audio.
 */
export const HARDWARE_PROTOCOL_VERSION = 1;
export const HARDWARE_BAUD_RATE = 115200;
export const HARDWARE_SEND_INTERVAL_MS = 100;

export interface HardwareValues {
  toxicity: number;
  peakToxicity: number;
  tension: number;
  motion: number;
}

export interface HardwareTargetInput {
  toxicity: number;
  peakToxicity: number;
  tension: number;
  style: CommunicationStyle;
  ambiguous: boolean;
  confidence: number;
  active: boolean;
}

export interface HardwarePayload {
  v: 1;
  type: 'state';
  seq: number;
  ts: number;
  toxicity: number;
  peakToxicity: number;
  tension: number;
  style: CommunicationStyle;
  ambiguous: boolean;
  confidence: number;
  motion: number;
  active: boolean;
}

export type HardwareStatus =
  | 'unsupported'
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export interface HardwareState {
  supported: boolean;
  status: HardwareStatus;
  portLabel: string | null;
  error: string | null;
  lastSentAt: number | null;
  protocolVersion: number;
  current: HardwareValues;
  target: HardwareTargetInput;
}

export const NEUTRAL_HARDWARE_TARGET: HardwareTargetInput = {
  toxicity: 1,
  peakToxicity: 1,
  tension: 1,
  style: 'neutral',
  ambiguous: false,
  confidence: 0,
  active: false,
};

export function emptyHardwareState(supported: boolean): HardwareState {
  return {
    supported,
    status: supported ? 'disconnected' : 'unsupported',
    portLabel: null,
    error: null,
    lastSentAt: null,
    protocolVersion: HARDWARE_PROTOCOL_VERSION,
    current: { toxicity: 1, peakToxicity: 1, tension: 1, motion: 0 },
    target: { ...NEUTRAL_HARDWARE_TARGET },
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function smoothToward(current: number, target: number, alpha: number): number {
  if (!Number.isFinite(current)) return Number.isFinite(target) ? target : 0;
  if (!Number.isFinite(target)) return current;
  if (!Number.isFinite(alpha)) return current;
  const safeAlpha = clamp(alpha, 0, 1);
  return current + (target - current) * safeAlpha;
}

/**
 * Movimento suggerito: 80% tossicità, 20% tensione.
 * Lo stile non entra nella formula: un'etichetta ironica non deforma la scultura.
 */
export function deriveMotion(toxicity: number, tension: number): number {
  const safeToxicity = clamp(toxicity, 1, 10);
  const safeTension = clamp(tension, 1, 10);
  return clamp(0.8 * ((safeToxicity - 1) / 9) + 0.2 * ((safeTension - 1) / 9), 0, 1);
}

export function buildHardwarePayload(
  seq: number,
  target: HardwareTargetInput,
  current: HardwareValues,
  at = Date.now()
): HardwarePayload {
  return {
    v: HARDWARE_PROTOCOL_VERSION,
    type: 'state',
    seq,
    ts: at,
    toxicity: Math.round(clamp(current.toxicity, 1, 10) * 10) / 10,
    peakToxicity: Math.round(clamp(target.peakToxicity, 1, 10) * 10) / 10,
    tension: Math.round(clamp(current.tension, 1, 10) * 10) / 10,
    style: target.style,
    ambiguous: target.ambiguous,
    confidence: Math.round(clamp(target.confidence, 0, 1) * 100) / 100,
    motion: Math.round(deriveMotion(current.toxicity, current.tension) * 1000) / 1000,
    active: target.active,
  };
}

export function nextHardwareValues(
  current: HardwareValues,
  target: HardwareTargetInput
): HardwareValues {
  const toxicity = clamp(target.toxicity, 1, 10);
  const tension = clamp(target.tension, 1, 10);
  // Una frase ambigua non deve produrre uno scatto: rallenta l'inseguimento.
  const alpha = target.ambiguous ? 0.045 : 0.12;
  const nextToxicity = smoothToward(current.toxicity, toxicity, alpha);
  const nextTension = smoothToward(current.tension, tension, target.ambiguous ? 0.035 : 0.08);
  return {
    toxicity: nextToxicity,
    peakToxicity: Math.max(current.peakToxicity, target.peakToxicity),
    tension: nextTension,
    motion: deriveMotion(nextToxicity, nextTension),
  };
}
