import {
  HARDWARE_BAUD_RATE,
  HARDWARE_PROTOCOL_VERSION,
  HARDWARE_SEND_INTERVAL_MS,
  NEUTRAL_HARDWARE_TARGET,
  buildHardwarePayload,
  emptyHardwareState,
  nextHardwareValues,
  type HardwareState,
  type HardwareTargetInput,
} from './protocol';

interface SerialPortInfo {
  usbVendorId?: number;
  usbProductId?: number;
}

interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  writable: WritableStream<Uint8Array> | null;
  getInfo?(): SerialPortInfo;
}

interface SerialDisconnectEvent {
  target: SerialPortLike;
}

interface SerialLike {
  requestPort(options?: unknown): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
  addEventListener(
    type: 'disconnect',
    listener: (event: SerialDisconnectEvent) => void
  ): void;
  removeEventListener(
    type: 'disconnect',
    listener: (event: SerialDisconnectEvent) => void
  ): void;
}

function getSerial(): SerialLike | null {
  if (typeof navigator === 'undefined') return null;
  return (navigator as unknown as { serial?: SerialLike }).serial ?? null;
}

function portLabel(port: SerialPortLike): string {
  const info = port.getInfo?.();
  if (info?.usbVendorId !== undefined && info.usbProductId !== undefined) {
    return `USB ${info.usbVendorId.toString(16)}:${info.usbProductId.toString(16)}`;
  }
  return 'Arduino USB seriale';
}

/**
 * Ponte Web Serial verso Arduino.
 *
 * - richiede un browser Chromium e un gesto utente per concedere la porta;
 * - invia solo dati derivati (tossicità, picco, tensione, stile, confidenza);
 * - non invia audio né trascrizioni;
 * - smussa i valori e degrada con grazia se il cavo viene scollegato.
 */
export class HardwareBridge {
  private state: HardwareState;
  private port: SerialPortLike | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private seq = 0;
  private writing = false;
  private lastEmit = 0;
  private readonly supported: boolean;
  private readonly onDisconnect = (event: SerialDisconnectEvent): void => {
    if (this.port && event.target === this.port) {
      this.fail('Arduino scollegato: connessione seriale persa.');
    }
  };

  constructor(private readonly onChange: (state: HardwareState) => void) {
    const serial = getSerial();
    this.supported = Boolean(serial);
    this.state = emptyHardwareState(this.supported);
    serial?.addEventListener('disconnect', this.onDisconnect);
  }

  getState(): HardwareState {
    return this.state;
  }

  private emit(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastEmit < 220) return;
    this.lastEmit = now;
    this.onChange({ ...this.state });
  }

  update(input: HardwareTargetInput): void {
    this.state = {
      ...this.state,
      target: { ...input },
      current: {
        ...this.state.current,
        peakToxicity: Math.max(this.state.current.peakToxicity, input.peakToxicity),
      },
    };
    this.emit();
  }

  reset(): void {
    this.state = {
      ...this.state,
      target: { ...NEUTRAL_HARDWARE_TARGET },
      current: { toxicity: 1, peakToxicity: 1, tension: 1, motion: 0 },
    };
    this.emit(true);
  }

  async connect(): Promise<void> {
    const serial = getSerial();
    if (!serial) {
      throw new Error(
        'Web Serial non è disponibile in questo browser. Usa Chrome/Edge desktop su localhost o HTTPS.'
      );
    }
    if (this.state.status === 'connected' || this.state.status === 'connecting') return;

    this.state = { ...this.state, status: 'connecting', error: null };
    this.emit(true);

    try {
      const port = await serial.requestPort();
      await port.open({ baudRate: HARDWARE_BAUD_RATE });
      this.port = port;
      this.writer = port.writable?.getWriter() ?? null;
      if (!this.writer) throw new Error('La porta seriale non è scrivibile.');
      this.state = {
        ...this.state,
        status: 'connected',
        portLabel: portLabel(port),
        error: null,
      };
      this.seq = 0;
      this.startLoop();
      await this.write({
        v: HARDWARE_PROTOCOL_VERSION,
        type: 'hello',
        app: 'VERBALIS',
        baud: HARDWARE_BAUD_RATE,
      });
      this.emit(true);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Connessione seriale non riuscita.';
      this.state = { ...this.state, status: 'error', error: message };
      this.emit(true);
      throw new Error(message);
    }
  }

  async disconnect(): Promise<void> {
    this.stopLoop();
    const writer = this.writer;
    const port = this.port;
    this.writer = null;
    this.port = null;
    try {
      await writer?.close();
    } catch {
      // il writer può essere già chiuso dal distacco fisico
    }
    try {
      await port?.close();
    } catch {
      // ignore
    }
    this.state = {
      ...this.state,
      status: this.supported ? 'disconnected' : 'unsupported',
      error: null,
      portLabel: null,
    };
    this.emit(true);
  }

  private fail(message: string): void {
    this.stopLoop();
    const writer = this.writer;
    const port = this.port;
    this.writer = null;
    this.port = null;
    void writer?.close().catch(() => undefined);
    void port?.close().catch(() => undefined);
    this.state = {
      ...this.state,
      status: 'error',
      error: message,
      portLabel: null,
    };
    this.emit(true);
  }

  private startLoop(): void {
    this.stopLoop();
    this.timer = setInterval(() => {
      void this.tick();
    }, HARDWARE_SEND_INTERVAL_MS);
  }

  private stopLoop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async tick(): Promise<void> {
    if (!this.writer || this.state.status !== 'connected') return;
    if (this.writing) return;
    this.writing = true;
    try {
      const current = nextHardwareValues(this.state.current, this.state.target);
      this.state = {
        ...this.state,
        current,
        lastSentAt: Date.now(),
      };
      this.seq += 1;
      const sentAt = this.state.lastSentAt ?? Date.now();
      await this.write(buildHardwarePayload(this.seq, this.state.target, current, sentAt));
      this.emit();
    } catch (error) {
      this.fail(
        `Invio seriale non riuscito: ${error instanceof Error ? error.message : 'errore sconosciuto'}.`
      );
    } finally {
      this.writing = false;
    }
  }

  private async write(payload: unknown): Promise<void> {
    if (!this.writer) return;
    const line = `${JSON.stringify(payload)}\n`;
    await this.writer.write(new TextEncoder().encode(line));
  }

  dispose(): void {
    this.stopLoop();
    const serial = getSerial();
    serial?.removeEventListener('disconnect', this.onDisconnect);
    void this.disconnect();
  }
}
