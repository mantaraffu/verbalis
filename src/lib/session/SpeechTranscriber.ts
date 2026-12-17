/** Wrapper tipizzato attorno alla Web Speech API (trascrizione in tempo reale). */

export interface SpeechCallbacks {
  onInterim: (text: string) => void;
  onFinal: (text: string, timestampMs: number) => void;
  onError: (message: string, code: string) => void;
  onListeningChange?: (listening: boolean) => void;
}

export class BrowserSpeechTranscriber {
  private recognition: SpeechRecognition | null = null;
  private shouldRun = false;
  private paused = false;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private attempts = 0;
  private startedAt = 0;
  private callbacks: SpeechCallbacks | null = null;
  private lang = 'it-IT';
  private failedFatally = false;

  static isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  get listening(): boolean {
    return this.shouldRun && !this.paused;
  }

  start(language: string, callbacks: SpeechCallbacks): void {
    const Constructor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Constructor) {
      callbacks.onError(
        'Il riconoscimento vocale del browser non è disponibile. Usa Chrome/Edge oppure configura Whisper sul server.',
        'unsupported'
      );
      return;
    }

    this.stop();
    this.callbacks = callbacks;
    this.lang = language;
    this.shouldRun = true;
    this.paused = false;
    this.failedFatally = false;
    this.attempts = 0;
    this.startedAt = performance.now();
    this.spawn(Constructor);
  }

  private spawn(Constructor: SpeechRecognitionConstructor): void {
    const recognition = new Constructor();
    recognition.lang = this.lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      this.attempts = 0;
      this.callbacks?.onListeningChange?.(true);
    };

    recognition.onresult = (event: SpeechRecognitionEvent) => {
      let interim = '';
      const finals: string[] = [];
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const alternative = result[0];
        if (!alternative) continue;
        if (result.isFinal) finals.push(alternative.transcript);
        else interim += alternative.transcript;
      }
      this.callbacks?.onInterim(interim.trim());
      const timestamp = performance.now() - this.startedAt;
      for (const text of finals) {
        if (text.trim()) this.callbacks?.onFinal(text.trim(), timestamp);
      }
    };

    recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
      switch (event.error) {
        case 'not-allowed':
        case 'service-not-allowed':
          this.shouldRun = false;
          this.failedFatally = true;
          this.callbacks?.onError(
            'Permesso microfono negato. Consenti l\u2019accesso al microfono nelle impostazioni del browser e riprova.',
            event.error
          );
          break;
        case 'audio-capture':
          this.shouldRun = false;
          this.failedFatally = true;
          this.callbacks?.onError(
            'Nessun microfono disponibile o già occupato da un\u2019altra applicazione.',
            event.error
          );
          break;
        case 'network':
          this.callbacks?.onError(
            'Il servizio di riconoscimento vocale del browser non è raggiungibile. Puoi usare la trascrizione Whisper del server.',
            event.error
          );
          break;
        case 'no-speech':
        case 'aborted':
          break;
        case 'language-not-supported':
          this.shouldRun = false;
          this.failedFatally = true;
          this.callbacks?.onError('La lingua selezionata non è supportata dal browser.', event.error);
          break;
        default:
          this.callbacks?.onError(`Errore del riconoscimento vocale (${event.error}).`, event.error);
      }
    };

    recognition.onend = () => {
      this.callbacks?.onListeningChange?.(false);
      if (this.shouldRun && !this.paused && !this.failedFatally) this.scheduleRestart();
    };

    this.recognition = recognition;
    try {
      recognition.start();
    } catch (error) {
      if (error instanceof Error && error.name === 'InvalidStateError') {
        // già avviato: ignora
        return;
      }
      this.callbacks?.onError(
        `Impossibile avviare il riconoscimento vocale: ${error instanceof Error ? error.message : 'errore'}.`,
        'start-failed'
      );
    }
  }

  private scheduleRestart(): void {
    this.attempts += 1;
    if (this.attempts > 40) {
      this.shouldRun = false;
      this.callbacks?.onError(
        'Il riconoscimento vocale si è interrotto ripetutamente. Premi Stop e riavvia l\u2019ascolto.',
        'restart-loop'
      );
      return;
    }
    const delay = Math.min(2500, 250 * this.attempts);
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = setTimeout(() => {
      if (!this.shouldRun || this.paused) return;
      const Constructor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
      if (!Constructor) return;
      try {
        this.recognition?.start();
      } catch {
        this.spawn(Constructor);
      }
    }, delay);
  }

  pause(): void {
    this.paused = true;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = null;
    this.callbacks?.onInterim('');
    try {
      this.recognition?.stop();
    } catch {
      // ignore
    }
  }

  resume(): void {
    if (!this.callbacks) return;
    this.paused = false;
    this.shouldRun = true;
    this.failedFatally = false;
    try {
      this.recognition?.start();
    } catch {
      const Constructor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
      if (Constructor) this.spawn(Constructor);
    }
  }

  stop(): void {
    this.shouldRun = false;
    this.paused = false;
    this.failedFatally = false;
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = null;
    this.callbacks?.onInterim('');
    try {
      this.recognition?.abort();
    } catch {
      // ignore
    }
    this.recognition = null;
    this.callbacks?.onListeningChange?.(false);
  }
}
