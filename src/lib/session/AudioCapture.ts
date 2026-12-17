/** Acquisizione audio: microfono, livello RMS e registrazione a segmenti. */

export class MicrophoneCapture {
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private raf: number | null = null;
  private data: Uint8Array<ArrayBuffer> | null = null;
  private smooth = 0;
  private lastEmit = 0;

  onLevel: ((level: number) => void) | null = null;

  get active(): boolean {
    return this.stream !== null;
  }

  get mediaStream(): MediaStream | null {
    return this.stream;
  }

  async start(): Promise<MediaStream> {
    if (this.stream) return this.stream;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'Questo browser non supporta l\u2019accesso al microfono (getUserMedia). Usa Chrome, Edge o Safari aggiornati.'
      );
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    this.stream = stream;

    const AudioCtor = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioCtor) return stream;

    try {
      const context = new AudioCtor();
      if (context.state === 'suspended') await context.resume().catch(() => undefined);
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.8;
      source.connect(analyser);

      this.context = context;
      this.analyser = analyser;
      this.data = new Uint8Array(analyser.fftSize);
      this.loop();
    } catch {
      // Il livello è un enhancement: la registrazione funziona anche senza AnalyserNode.
    }

    return stream;
  }

  private loop = (): void => {
    if (!this.analyser || !this.data) return;
    this.analyser.getByteTimeDomainData(this.data);
    let sum = 0;
    for (let i = 0; i < this.data.length; i += 1) {
      const value = (this.data[i] - 128) / 128;
      sum += value * value;
    }
    const rms = Math.sqrt(sum / this.data.length);
    const level = Math.min(1, rms * 3.4);
    this.smooth = this.smooth * 0.7 + level * 0.3;

    const now = performance.now();
    if (now - this.lastEmit > 70) {
      this.lastEmit = now;
      this.onLevel?.(Math.round(this.smooth * 100) / 100);
    }

    this.raf = requestAnimationFrame(this.loop);
  };

  stop(): void {
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.analyser = null;
    this.data = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    const context = this.context;
    this.context = null;
    this.smooth = 0;
    this.onLevel?.(0);
    if (context && context.state !== 'closed') {
      void context.close().catch(() => undefined);
    }
  }
}

export interface ChunkRecorderOptions {
  onSegment: (blob: Blob, startedAtMs: number) => void;
  onError: (message: string) => void;
  flushMs?: number;
  timesliceMs?: number;
  getElapsedMs: () => number;
}

/**
 * Registra l'audio in chunk da ~1s e invia segmenti ogni N secondi.
 * L'ultimo chunk viene riutilizzato come sovrapposizione (1s) per ridurre
 * le parole tagliate a cavallo dei segmenti; il testo duplicato viene poi
 * rimosso con mergeOverlappingText.
 */
export class ChunkRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private dirty = false;
  private mimeType = 'audio/webm';
  private readonly opts: ChunkRecorderOptions;

  constructor(
    private readonly stream: MediaStream,
    options: ChunkRecorderOptions
  ) {
    this.opts = options;
  }

  static isSupported(): boolean {
    return typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined';
  }

  static pickMimeType(): string {
    if (!ChunkRecorder.isSupported()) return 'audio/webm';
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4',
    ];
    for (const candidate of candidates) {
      try {
        if (MediaRecorder.isTypeSupported(candidate)) return candidate;
      } catch {
        // ignore
      }
    }
    return '';
  }

  start(): void {
    if (!ChunkRecorder.isSupported()) {
      this.opts.onError('La registrazione audio non è supportata da questo browser.');
      return;
    }
    const mimeType = ChunkRecorder.pickMimeType();
    this.mimeType = mimeType || 'audio/webm';
    try {
      this.recorder = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined);
    } catch (error) {
      this.opts.onError(
        `Impossibile avviare la registrazione: ${error instanceof Error ? error.message : 'errore sconosciuto'}.`
      );
      return;
    }

    this.chunks = [];
    this.dirty = false;

    this.recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
        this.dirty = true;
      }
    };
    this.recorder.onerror = () => {
      this.opts.onError('Errore durante la registrazione audio.');
    };

    this.recorder.start(this.opts.timesliceMs ?? 1000);
    this.timer = setInterval(() => this.flush(), this.opts.flushMs ?? 6000);
  }

  private flush(): void {
    if (!this.dirty || this.chunks.length === 0) return;
    const blob = new Blob(this.chunks, { type: this.mimeType });
    const carry = this.chunks[this.chunks.length - 1];
    this.chunks = carry ? [carry] : [];
    this.dirty = false;

    if (blob.size > 1200) {
      // Lo start è approssimato: il segmento può contenere fino a ~1s di audio già inviato.
      this.opts.onSegment(blob, Math.max(0, this.opts.getElapsedMs() - 1000));
    }
  }

  pause(): void {
    if (this.recorder?.state === 'recording') {
      this.flush();
      this.recorder.pause();
      this.chunks = [];
      this.dirty = false;
    }
  }

  resume(): void {
    if (this.recorder?.state === 'paused') {
      this.recorder.resume();
    }
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const recorder = this.recorder;
    if (!recorder || recorder.state === 'inactive') {
      this.recorder = null;
      return;
    }

    await new Promise<void>((resolve) => {
      const done = () => resolve();
      recorder.addEventListener('stop', done, { once: true });
      try {
        recorder.stop();
      } catch {
        resolve();
      }
      setTimeout(done, 1800);
    });

    this.flush();
    this.recorder = null;
  }
}
