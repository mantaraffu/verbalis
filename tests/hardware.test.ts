import { describe, expect, it } from 'vitest';
import {
  HARDWARE_PROTOCOL_VERSION,
  NEUTRAL_HARDWARE_TARGET,
  buildHardwarePayload,
  deriveMotion,
  emptyHardwareState,
  nextHardwareValues,
  smoothToward,
} from '../src/lib/hardware/protocol';

describe('hardware protocol', () => {
  it('starts disconnected when Web Serial is available', () => {
    const state = emptyHardwareState(true);
    expect(state.status).toBe('disconnected');
    expect(state.protocolVersion).toBe(HARDWARE_PROTOCOL_VERSION);
    expect(state.current.toxicity).toBe(1);
  });

  it('marks unsupported browsers without throwing', () => {
    const state = emptyHardwareState(false);
    expect(state.status).toBe('unsupported');
    expect(state.supported).toBe(false);
  });

  it('maps toxicity primarily and tension secondarily to motion', () => {
    expect(deriveMotion(1, 1)).toBe(0);
    expect(deriveMotion(10, 1)).toBeCloseTo(0.8, 5);
    expect(deriveMotion(1, 10)).toBeCloseTo(0.2, 5);
    expect(deriveMotion(10, 10)).toBe(1);
  });

  it('smooths motion without overshooting', () => {
    const target = {
      ...NEUTRAL_HARDWARE_TARGET,
      toxicity: 9,
      peakToxicity: 9,
      tension: 7,
      active: true,
    };
    const first = nextHardwareValues({ toxicity: 1, peakToxicity: 1, tension: 1, motion: 0 }, target);
    expect(first.toxicity).toBeGreaterThan(1);
    expect(first.toxicity).toBeLessThan(9);
    expect(first.tension).toBeGreaterThan(1);
    expect(first.tension).toBeLessThan(7);

    const second = nextHardwareValues(first, target);
    expect(second.toxicity).toBeGreaterThan(first.toxicity);
    expect(second.toxicity).toBeLessThanOrEqual(9);
    expect(second.peakToxicity).toBe(9);
  });

  it('slows the approach for ambiguous results', () => {
    const base = { ...NEUTRAL_HARDWARE_TARGET, toxicity: 9, tension: 7, active: true };
    const direct = nextHardwareValues(
      { toxicity: 1, peakToxicity: 1, tension: 1, motion: 0 },
      { ...base, ambiguous: false }
    );
    const ambiguous = nextHardwareValues(
      { toxicity: 1, peakToxicity: 1, tension: 1, motion: 0 },
      { ...base, ambiguous: true }
    );
    expect(ambiguous.toxicity).toBeLessThan(direct.toxicity);
    expect(ambiguous.tension).toBeLessThan(direct.tension);
  });

  it('builds a documented, clamped JSON payload without text', () => {
    const target = {
      ...NEUTRAL_HARDWARE_TARGET,
      toxicity: 99,
      peakToxicity: 12,
      tension: -3,
      style: 'sarcastic' as const,
      ambiguous: true,
      confidence: 2,
      active: true,
    };
    const payload = buildHardwarePayload(
      7,
      target,
      { toxicity: 7.25, peakToxicity: 8, tension: 4.44, motion: 0 },
      123456
    );
    expect(payload.v).toBe(1);
    expect(payload.type).toBe('state');
    expect(payload.seq).toBe(7);
    expect(payload.toxicity).toBe(7.3);
    expect(payload.peakToxicity).toBe(10);
    expect(payload.tension).toBe(4.4);
    expect(payload.style).toBe('sarcastic');
    expect(payload.confidence).toBe(1);
    expect(payload.motion).toBeGreaterThan(0);
    expect(payload.motion).toBeLessThanOrEqual(1);
    expect(JSON.stringify(payload)).not.toContain('text');
  });

  it('treats invalid input without propagating NaN', () => {
    expect(smoothToward(Number.NaN, 5, 0.2)).toBe(5);
    expect(smoothToward(2, Number.NaN, 0.2)).toBe(2);
    expect(smoothToward(2, 8, Number.NaN)).toBe(2);
  });
});
