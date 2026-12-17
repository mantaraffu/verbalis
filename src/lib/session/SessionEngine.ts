import type {
  AppLanguage,
  ContextHistoryEntry,
  ConversationScore,
  ProsodySnapshot,
  ProviderInfo,
  Segment,
  SentenceAnalysis,
  SessionSummary,
} from '@shared/types';
import {
  bandForScore,
  computeConversationScore,
  summarizeCategories,
} from '@shared/scoring';
import {
  applyProsodyToAnalysis,
  computeConversationCommunication,
  emptyConversationCommunication,
} from '@shared/communication';
import { analyzeBatchLocally } from '@shared/localAnalyzer';
import { mergeOverlappingText, splitIntoSentences } from '@shared/text';
import { analyzeSentences, fetchHealth, transcribeAudio } from '../api';
import { buildSessionSummary } from '../report';
import { DEMO_DURATION_MS, DEMO_SCRIPT } from '../demoScript';
import { BrowserSpeechTranscriber } from './SpeechTranscriber';
import { ChunkRecorder, MicrophoneCapture } from './AudioCapture';
import { ProsodyTracker, unavailableProsody } from '../prosody/ProsodyTracker';
import { HardwareBridge } from '../hardware/HardwareBridge';
import { emptyHardwareState, type HardwareState } from '../hardware/protocol';

export type Phase = 'idle' | 'requesting' | 'listening' | 'paused' | 'processing' | 'stopped';
export type SourceMode = 'live' | 'demo' | 'file' | 'text';
export type TranscriptionMode = 'auto' | 'browser' | 'server';
export type MicState = 'off' | 'requesting' | 'active' | 'paused' | 'denied' | 'error';

export interface Notice {
  id: string;
  tone: 'info' | 'success' | 'warn' | 'error';
  title: string;
  message?: string;
}

export interface Settings {
  language: AppLanguage;
  transcriptionMode: TranscriptionMode;
  /** Finestra mobile del contesto breve: 30 o 60 secondi. */
  contextWindowSec: 30 | 60;
}

export interface ConsentState {
  mic: boolean;
  cloud: boolean;
}

export interface SessionSnapshot {
  phase: Phase;
  sourceMode: SourceMode;
  segments: Segment[];
  interim: string;
  selectedId: string | null;
  elapsedMs: number;
  micLevel: number;
  micState: MicState;
  health: ProviderInfo | null;
  healthError: string | null;
  notices: Notice[];
  report: SessionSummary | null;
  busy: boolean;
  busyLabel: string;
  consent: ConsentState;
  settings: Settings;
  conversation: ConversationScore;
  analysisSource: 'ai' | 'local' | 'unknown';
  analysisProvider: string | null;
  analysisModel: string | null;
  fallbackReason: string | null;
  browserSpeechAvailable: boolean;
  mediaRecorderAvailable: boolean;
  sttMode: 'browser' | 'server' | null;
  demoTotalMs: number | null;
  prosody: ProsodySnapshot | null;
  hardware: HardwareState;
}

const SETTINGS_KEY = 'verbalis.settings.v1';
const CONSENT_KEY = 'verbalis.consent.v1';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function emptyConversation(): ConversationScore {
  return {
    score: 0,
    band: bandForScore(0),
    sentenceCount: 0,
    analyzedCount: 0,
    weightedMean: 0,
    p90: 0,
    peak: 0,
    toxicCount: 0,
    dominantCategories: [],
    ...emptyConversationCommunication(),
  };
}

function buildConversation(segments: Segment[]): ConversationScore {
  const analyses = segments
    .map((segment) => segment.analysis)
    .filter((analysis): analysis is SentenceAnalysis => Boolean(analysis));
  const conversation = computeConversationScore(
    analyses.map((analysis) => ({
      score: analysis.score,
      confidence: analysis.confidence,
      categories: analysis.categories,
    }))
  );
  return {
    score: conversation.score,
    band: bandForScore(conversation.score),
    sentenceCount: segments.length,
    analyzedCount: analyses.length,
    weightedMean: conversation.weightedMean,
    p90: conversation.p90,
    peak: conversation.peak,
    toxicCount: analyses.filter((analysis) => analysis.score >= 40).length,
    dominantCategories: summarizeCategories(analyses)
      .slice(0, 3)
      .map((item) => ({ category: item.category, count: item.count })),
    ...computeConversationCommunication(analyses),
  };
}

function loadSettings(): Settings {
  const fallback: Settings = {
    language: 'it',
    transcriptionMode: 'auto',
    contextWindowSec: 60,
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      language: parsed.language === 'en' ? 'en' : 'it',
      transcriptionMode:
        parsed.transcriptionMode === 'browser' || parsed.transcriptionMode === 'server'
          ? parsed.transcriptionMode
          : 'auto',
      contextWindowSec: parsed.contextWindowSec === 30 ? 30 : 60,
    };
  } catch {
    return fallback;
  }
}

function loadConsent(): ConsentState {
  try {
    const raw = sessionStorage.getItem(CONSENT_KEY);
    if (!raw) return { mic: false, cloud: false };
    const parsed = JSON.parse(raw) as Partial<ConsentState>;
    return { mic: Boolean(parsed.mic), cloud: Boolean(parsed.cloud) };
  } catch {
    return { mic: false, cloud: false };
  }
}

function saveConsent(consent: ConsentState): void {
  try {
    sessionStorage.setItem(CONSENT_KEY, JSON.stringify(consent));
  } catch {
    // storage non disponibile: il consenso resta in memoria
  }
}

function normalizeForDedupe(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export class SessionEngine {
  private listeners = new Set<() => void>();
  private snapshot: SessionSnapshot;

  private readonly mic = new MicrophoneCapture();
  private speech: BrowserSpeechTranscriber | null = null;
  private recorder: ChunkRecorder | null = null;
  private prosodyTracker: ProsodyTracker | null = null;
  private readonly hardware: HardwareBridge;

  private ticker: ReturnType<typeof setInterval> | null = null;
  private analysisTimer: ReturnType<typeof setTimeout> | null = null;
  private demoTimers: ReturnType<typeof setTimeout>[] = [];
  private noticeTimers = new Map<string, ReturnType<typeof setTimeout>>();

  private runStartedAt = 0;
  private elapsedBeforePause = 0;
  private sessionStartedAt = 0;
  private analyzing = false;
  private generation = 0;
  private segmentCounter = 0;
  private lastFinals: { text: string; at: number }[] = [];
  private serverText = '';
  private transcriptionQueue: { blob: Blob; startMs: number }[] = [];
  private draining = false;
  private fallbackNotified = false;

  constructor() {
    const settings = loadSettings();
    const consent = loadConsent();
    this.snapshot = {
      phase: 'idle',
      sourceMode: 'live',
      segments: [],
      interim: '',
      selectedId: null,
      elapsedMs: 0,
      micLevel: 0,
      micState: 'off',
      health: null,
      healthError: null,
      notices: [],
      report: null,
      busy: false,
      busyLabel: '',
      consent,
      settings,
      conversation: emptyConversation(),
      analysisSource: 'unknown',
      analysisProvider: null,
      analysisModel: null,
      fallbackReason: null,
      browserSpeechAvailable: BrowserSpeechTranscriber.isSupported(),
      mediaRecorderAvailable: ChunkRecorder.isSupported(),
      sttMode: null,
      demoTotalMs: null,
      prosody: null,
      hardware: emptyHardwareState(
        typeof navigator !== 'undefined' && 'serial' in navigator
      ),
    };
    this.hardware = new HardwareBridge((state) => this.emit({ hardware: state }));
    void this.refreshHealth();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): SessionSnapshot => this.snapshot;

  private emit(patch: Partial<SessionSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) listener();
  }

  private setSegments(segments: Segment[], patch: Partial<SessionSnapshot> = {}): void {
    const conversation = buildConversation(segments);
    this.emit({ segments, conversation, ...patch });
    this.syncHardware(segments, conversation);
  }

  private syncHardware(segments: Segment[], conversation: ConversationScore): void {
    const analyzed = segments.filter((segment) => segment.analysis);
    const latest = analyzed[analyzed.length - 1]?.analysis;
    this.hardware.update({
      toxicity: conversation.toxicity,
      peakToxicity: conversation.peakToxicity,
      tension: conversation.tension,
      style: conversation.primaryStyle,
      ambiguous: latest?.ambiguity ?? false,
      confidence: latest?.confidence ?? conversation.confidenceMean,
      active: analyzed.length > 0 && conversation.toxicity > 1.05,
    });
  }

  private getElapsed(): number {
    return this.elapsedBeforePause + (this.runStartedAt ? Date.now() - this.runStartedAt : 0);
  }

  private isActive(): boolean {
    return (
      this.snapshot.phase === 'listening' ||
      this.snapshot.phase === 'paused' ||
      this.snapshot.phase === 'requesting'
    );
  }

  private cloudEnabled(): boolean {
    return this.snapshot.consent.cloud || this.snapshot.sourceMode === 'demo';
  }

  // ------------------------------------------------------------------ HEALTH

  async refreshHealth(): Promise<void> {
    try {
      const health = await fetchHealth();
      this.emit({
        health,
        healthError: null,
        analysisSource:
          this.snapshot.analysisSource === 'unknown' && health.analysis.active ? 'unknown' : this.snapshot.analysisSource,
      });
      if (!health.transcription.serverAvailable) {
        // nessun avviso: la trascrizione del browser resta disponibile
      }
    } catch (error) {
      this.emit({
        healthError:
          error instanceof Error
            ? error.message
            : 'Il server API non è raggiungibile. La trascrizione del browser e l\u2019analisi locale restano disponibili.',
      });
    }
  }

  // ------------------------------------------------------------------ HARDWARE

  async connectHardware(): Promise<void> {
    try {
      await this.hardware.connect();
      this.notify(
        'success',
        'Arduino collegato',
        'Invio dei dati derivati attivo: tossicità, picco e tensione. Nessun testo o audio viene inviato.'
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Connessione seriale non riuscita.';
      this.notify('error', 'Hardware non collegato', message);
      throw error;
    }
  }

  async disconnectHardware(): Promise<void> {
    await this.hardware.disconnect();
    this.notify('info', 'Arduino scollegato', 'Il collegamento seriale è stato chiuso.');
  }

  // ---------------------------------------------------------------- CONSENSO

  giveConsent(mic: boolean, cloud: boolean): void {
    const consent = { mic, cloud };
    saveConsent(consent);
    this.emit({ consent });
    if (cloud && !mic) {
      this.notify(
        'info',
        'Analisi su provider AI',
        'Hai autorizzato l\u2019invio del testo al provider AI. Nessun audio viene inviato.'
      );
    }
  }

  setSettings(patch: Partial<Settings>): void {
    const settings = { ...this.snapshot.settings, ...patch };
    this.emit({ settings });
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
    if (patch.language && this.isActive()) {
      this.notify(
        'warn',
        'Lingua aggiornata',
        'La nuova lingua sarà usata al prossimo avvio dell\u2019ascolto.'
      );
    }
  }

  // ----------------------------------------------------------------- NOTICES

  notify(tone: Notice['tone'], title: string, message?: string): void {
    const duplicate = this.snapshot.notices.find(
      (notice) => notice.title === title && notice.message === message
    );
    if (duplicate) return;

    const id = `notice_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const notice: Notice = { id, tone, title, message };
    const notices = [...this.snapshot.notices, notice].slice(-4);
    this.emit({ notices });

    const timer = setTimeout(() => this.dismissNotice(id), tone === 'error' ? 10000 : 6500);
    this.noticeTimers.set(id, timer);
  }

  dismissNotice(id: string): void {
    const timer = this.noticeTimers.get(id);
    if (timer) clearTimeout(timer);
    this.noticeTimers.delete(id);
    this.emit({ notices: this.snapshot.notices.filter((notice) => notice.id !== id) });
  }

  selectSegment(id: string | null): void {
    this.emit({ selectedId: id });
  }

  // ------------------------------------------------------------- LIVE AUDIO

  private resolveSttMode(): 'browser' | 'server' {
    const preference = this.snapshot.settings.transcriptionMode;
    const browserOk = this.snapshot.browserSpeechAvailable;
    const serverOk = Boolean(this.snapshot.health?.transcription.serverAvailable) && this.snapshot.mediaRecorderAvailable;

    if (preference === 'browser') {
      if (!browserOk) {
        throw new Error(
          'Il riconoscimento vocale del browser non è disponibile. Imposta "Server (Whisper)" nelle impostazioni o usa Chrome/Edge.'
        );
      }
      return 'browser';
    }
    if (preference === 'server') {
      if (!serverOk) {
        throw new Error(
          'La trascrizione server non è configurata o MediaRecorder non è supportato. Configura STT_API_KEY nel file .env.'
        );
      }
      return 'server';
    }
    if (browserOk) return 'browser';
    if (serverOk) return 'server';
    throw new Error(
      'Nessun motore di trascrizione disponibile. Usa Chrome/Edge per il riconoscimento del browser oppure configura Whisper sul server.'
    );
  }

  async startLive(): Promise<void> {
    if (this.isActive()) return;
    if (!this.snapshot.consent.mic) {
      this.notify('warn', 'Consenso richiesto', 'Autorizza l\u2019accesso al microfono per iniziare l\u2019ascolto.');
      return;
    }

    this.resetSessionData();
    this.generation += 1;
    this.emit({
      phase: 'requesting',
      sourceMode: 'live',
      micState: 'requesting',
      micLevel: 0,
      interim: '',
      sttMode: null,
    });

    try {
      const stream = await this.mic.start();
      this.prosodyTracker = new ProsodyTracker();
      this.emit({ prosody: this.prosodyTracker.snapshot() });
      this.mic.onLevel = (level) => {
        this.prosodyTracker?.observeLevel(level);
        this.emit({
          micLevel: level,
          prosody: this.prosodyTracker?.snapshot() ?? null,
        });
      };

      const mode = this.resolveSttMode();
      this.emit({ sttMode: mode });

      if (mode === 'browser') {
        this.startBrowserSpeech();
      } else {
        this.startServerRecorder(stream);
      }

      this.sessionStartedAt = Date.now();
      this.beginClock();
      this.emit({ phase: 'listening', micState: 'active' });
    } catch (error) {
      this.cleanupAudio();
      const message = error instanceof Error ? error.message : 'Errore sconosciuto.';
      const denied = /not-allowed|permission|denied/i.test(message);
      this.emit({
        phase: 'idle',
        micState: denied ? 'denied' : 'error',
        micLevel: 0,
        sttMode: null,
      });
      this.notify(
        denied ? 'warn' : 'error',
        denied ? 'Permesso microfono negato' : 'Microfono non disponibile',
        message
      );
    }
  }

  private startBrowserSpeech(): void {
    const speech = new BrowserSpeechTranscriber();
    this.speech = speech;
    const speechCode = this.snapshot.settings.language === 'en' ? 'en-US' : 'it-IT';

    speech.start(speechCode, {
      onInterim: (text) => this.emit({ interim: text }),
      onFinal: (text, timestamp) => this.handleFinalText(text, timestamp),
      onError: (message, code) => {
        this.notify('error', 'Riconoscimento vocale', message);
        if (['not-allowed', 'audio-capture', 'unsupported', 'start-failed', 'language-not-supported'].includes(code)) {
          void this.abortListening();
        }
      },
      onListeningChange: (listening) => {
        if (!this.isActive()) return;
        if (listening) this.emit({ micState: 'active' });
        else if (this.snapshot.phase === 'listening') this.emit({ micState: 'active' });
      },
    });
  }

  private startServerRecorder(stream: MediaStream): void {
    const recorder = new ChunkRecorder(stream, {
      onSegment: (blob, startedAtMs) => this.enqueueTranscription(blob, startedAtMs),
      onError: (message) => this.notify('error', 'Registrazione audio', message),
      flushMs: 6000,
      getElapsedMs: () => this.getElapsed(),
    });
    this.recorder = recorder;
    this.serverText = '';
    recorder.start();
  }

  private async abortListening(): Promise<void> {
    this.clearDemoTimers();
    if (this.snapshot.phase === 'listening') this.pauseClock();
    this.cleanupAudio();
    this.emit({
      phase: 'idle',
      micState: 'error',
      micLevel: 0,
      interim: '',
      busy: false,
      busyLabel: '',
    });
    if (this.snapshot.segments.length > 0) {
      await this.flushAllPending();
      await this.finalizeSession();
    }
  }

  private beginClock(): void {
    if (this.ticker) clearInterval(this.ticker);
    this.runStartedAt = Date.now();
    this.emit({ elapsedMs: this.getElapsed() });
    this.ticker = setInterval(() => {
      this.emit({ elapsedMs: this.getElapsed() });
      this.autoStopDemoIfNeeded();
    }, 250);
  }

  private pauseClock(): void {
    if (this.runStartedAt) {
      this.elapsedBeforePause += Date.now() - this.runStartedAt;
      this.runStartedAt = 0;
    }
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    this.emit({ elapsedMs: this.elapsedBeforePause });
  }

  pause(): void {
    if (this.snapshot.phase !== 'listening') return;
    if (this.snapshot.sttMode === 'browser') this.speech?.pause();
    else this.recorder?.pause();
    this.pauseClock();
    this.emit({ phase: 'paused', micState: 'paused', interim: '' });
  }

  resume(): void {
    if (this.snapshot.phase !== 'paused') return;
    this.runStartedAt = this.startedForResume();
    if (this.snapshot.sttMode === 'browser') this.speech?.resume();
    else this.recorder?.resume();
    this.emit({ phase: 'listening', micState: 'active' });
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = setInterval(() => {
      this.emit({ elapsedMs: this.getElapsed() });
      this.autoStopDemoIfNeeded();
    }, 250);
  }

  private startedForResume(): number {
    return Date.now();
  }

  async stop(auto = false): Promise<void> {
    if (!this.isActive()) return;

    this.clearDemoTimers();
    if (this.snapshot.phase === 'listening') this.pauseClock();

    this.emit({
      phase: 'processing',
      micState: 'off',
      micLevel: 0,
      interim: '',
      busy: true,
      busyLabel: this.snapshot.sttMode === 'server' ? 'Trascrizione finale…' : 'Completamento analisi…',
    });

    try {
      this.speech?.stop();
      this.speech = null;

      if (this.recorder) {
        await this.recorder.stop();
        this.recorder = null;
      }
      await this.waitForTranscription();

      this.mic.stop();
      this.mic.onLevel = null;

      this.emit({ busyLabel: 'Analisi delle frasi…' });
      await this.flushAllPending();

      await this.finalizeSession();
      if (auto) {
        this.notify('info', 'Demo completata', 'Il report della conversazione dimostrativa è pronto.');
      }
    } catch (error) {
      this.notify(
        'error',
        'Errore durante la chiusura',
        error instanceof Error ? error.message : 'Errore sconosciuto.'
      );
      await this.finalizeSession();
    } finally {
      this.emit({ busy: false, busyLabel: '' });
    }
  }

  private async finalizeSession(): Promise<void> {
    const segments = this.snapshot.segments;
    const durationMs = Math.round(this.getElapsed());
    const report = buildSessionSummary({
      segments,
      durationMs,
      startedAt: this.sessionStartedAt || Date.now() - durationMs,
      endedAt: Date.now(),
      provider: this.snapshot.analysisSource === 'ai' ? this.snapshot.analysisProvider ?? undefined : undefined,
      model: this.snapshot.analysisSource === 'ai' ? this.snapshot.analysisModel ?? undefined : undefined,
    });
    const conversation = buildConversation(segments);
    this.emit({
      phase: 'stopped',
      report,
      elapsedMs: durationMs,
      micState: 'off',
      micLevel: 0,
      conversation,
    });
    this.syncHardware(segments, conversation);
  }

  private cleanupAudio(): void {
    this.speech?.stop();
    this.speech = null;
    if (this.recorder) {
      void this.recorder.stop();
      this.recorder = null;
    }
    this.mic.onLevel = null;
    this.mic.stop();
  }

  // ------------------------------------------------------------ TRASCRIZIONE

  private enqueueTranscription(blob: Blob, startMs: number): void {
    this.transcriptionQueue.push({ blob, startMs });
    void this.drainTranscription();
  }

  private async drainTranscription(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    const generation = this.generation;

    try {
      while (this.transcriptionQueue.length > 0) {
        const item = this.transcriptionQueue.shift();
        if (!item) break;
        try {
          const result = await transcribeAudio(item.blob, this.snapshot.settings.language);
          if (generation !== this.generation) continue;
          const previous = this.serverText;
          const { merged } = mergeOverlappingText(previous, result.text);
          const newPart = merged.slice(previous.length).trim();
          this.serverText = merged;
          if (newPart) this.handleFinalText(newPart, item.startMs);
        } catch (error) {
          if (generation !== this.generation) continue;
          this.notify(
            'error',
            'Trascrizione del segmento non riuscita',
            error instanceof Error ? error.message : 'Errore di rete.'
          );
        }
      }
    } finally {
      this.draining = false;
    }
  }

  private async waitForTranscription(): Promise<void> {
    const deadline = Date.now() + 20000;
    while ((this.transcriptionQueue.length > 0 || this.draining) && Date.now() < deadline) {
      await sleep(150);
    }
  }

  handleFinalText(rawText: string, timestampMs: number): void {
    const text = rawText.trim();
    if (text.length < 2) return;

    const normalized = normalizeForDedupe(text);
    const now = Date.now();
    this.lastFinals = this.lastFinals.filter((entry) => now - entry.at < 8000);
    if (this.lastFinals.some((entry) => entry.text === normalized)) return;
    this.lastFinals.push({ text: normalized, at: now });

    const sentences = splitIntoSentences(text);
    if (sentences.length === 0) return;

    this.prosodyTracker?.observeSpeech(text);
    const prosody =
      this.prosodyTracker?.snapshot() ??
      unavailableProsody('Prosodia non disponibile per questa modalità.');

    const base = Math.max(0, timestampMs);
    const newSegments: Segment[] = sentences.map((sentence, index) => ({
      id: this.nextSegmentId(),
      text: sentence,
      startMs: Math.round(base + index * 1200),
      status: 'pending',
      prosody,
    }));

    const segments = [...this.snapshot.segments, ...newSegments];
    this.setSegments(segments, {
      selectedId: this.snapshot.selectedId ?? newSegments[0]?.id ?? null,
    });
    this.queueAnalysis();
  }

  private nextSegmentId(): string {
    this.segmentCounter += 1;
    return `seg_${Date.now().toString(36)}_${this.segmentCounter}`;
  }

  // ----------------------------------------------------------------- ANALISI

  private queueAnalysis(delay = 500): void {
    if (this.analysisTimer) clearTimeout(this.analysisTimer);
    this.analysisTimer = setTimeout(() => {
      this.analysisTimer = null;
      void this.flushAnalysis();
    }, delay);
  }

  retrySegment(id: string): void {
    const segments = this.snapshot.segments.map((segment) =>
      segment.id === id ? { ...segment, status: 'pending' as const, error: undefined } : segment
    );
    this.setSegments(segments);
    this.queueAnalysis(50);
  }

  async editSegment(id: string, text: string): Promise<void> {
    const clean = text.trim();
    if (!clean) return;
    const segments = this.snapshot.segments.map((segment) =>
      segment.id === id
        ? {
            ...segment,
            text: clean,
            analysis: undefined,
            status: 'pending' as const,
            edited: true,
            error: undefined,
          }
        : segment
    );
    this.setSegments(segments);
    this.notify('info', 'Trascrizione aggiornata', 'La frase è stata rianalizzata con il testo corretto.');
    this.queueAnalysis(80);
  }

  deleteSegment(id: string): void {
    const segments = this.snapshot.segments.filter((segment) => segment.id !== id);
    this.setSegments(segments, {
      selectedId: this.snapshot.selectedId === id ? segments[0]?.id ?? null : this.snapshot.selectedId,
    });
  }

  private async flushAnalysis(): Promise<void> {
    if (this.analyzing) return;
    const pending = this.snapshot.segments.filter((segment) => segment.status === 'pending');
    if (pending.length === 0) return;

    const generation = this.generation;
    const batch = pending.slice(0, 6);
    const batchIds = new Set(batch.map((segment) => segment.id));
    this.analyzing = true;
    this.setSegments(
      this.snapshot.segments.map((segment) =>
        batchIds.has(segment.id) ? { ...segment, status: 'analyzing' as const } : segment
      )
    );

    const reference = Math.max(
      this.getElapsed(),
      this.snapshot.segments[this.snapshot.segments.length - 1]?.startMs ?? 0
    );
    const windowMs = this.snapshot.settings.contextWindowSec * 1000;
    const analyzed = this.snapshot.segments.filter((segment) => segment.analysis);
    const withinWindow = analyzed.filter(
      (segment) => reference - segment.startMs <= windowMs
    );
    const historySegments = (withinWindow.length >= 3 ? withinWindow : analyzed).slice(-10);
    const history: ContextHistoryEntry[] = historySegments.map((segment) => {
      const analysis = segment.analysis;
      return {
        text: analysis?.text ?? segment.text,
        categories: analysis?.categories ?? [],
        styles: analysis?.styles,
        primaryStyle: analysis?.primaryStyle,
        toxicity: analysis?.toxicity,
        tension: analysis?.tension,
        ts: segment.startMs,
        confidence: analysis?.confidence,
        target: analysis?.target,
        flags: analysis?.flags,
      };
    });

    const payload = batch.map((segment) => ({
      id: segment.id,
      text: segment.text,
      ts: segment.startMs,
      prosody: segment.prosody,
    }));

    try {
      const useAi = Boolean(this.snapshot.health?.analysis.active) && this.cloudEnabled();
      if (useAi) {
        const response = await analyzeSentences({
          language: this.snapshot.settings.language,
          sentences: payload,
          history,
        });
        if (generation !== this.generation) return;
        this.applyAnalyses(
          response.results,
          response.source,
          response.provider,
          response.model,
          response.fallbackReason
        );
        if (response.fallbackReason) this.notifyFallback(response.fallbackReason);
      } else {
        const results = analyzeBatchLocally(payload, this.snapshot.settings.language, history);
        if (generation !== this.generation) return;
        this.applyAnalyses(results, 'local', 'local-heuristic', `lessico-${this.snapshot.settings.language}-v1`);
      }
    } catch (error) {
      if (generation !== this.generation) return;
      const results = analyzeBatchLocally(payload, this.snapshot.settings.language, history);
      this.applyAnalyses(results, 'local', 'local-heuristic', `lessico-${this.snapshot.settings.language}-v1`);
      this.notifyFallback(
        error instanceof Error ? error.message : 'Il provider AI non è raggiungibile.'
      );
    } finally {
      this.analyzing = false;
      if (generation === this.generation && this.snapshot.segments.some((segment) => segment.status === 'pending')) {
        this.queueAnalysis(120);
      }
    }
  }

  private applyAnalyses(
    results: SentenceAnalysis[],
    source: 'ai' | 'local',
    provider: string,
    model: string,
    fallbackReason?: string
  ): void {
    const map = new Map(results.map((analysis) => [analysis.id, analysis]));
    const segments = this.snapshot.segments.map((segment) => {
      const analysis = map.get(segment.id);
      if (!analysis) return segment;
      const enriched = applyProsodyToAnalysis(
        analysis,
        segment.prosody ?? analysis.prosody
      );
      return { ...segment, analysis: enriched, status: 'done' as const, error: undefined };
    });

    const selectedId = this.snapshot.selectedId ?? results[0]?.id ?? null;
    this.setSegments(segments, {
      selectedId,
      analysisSource: source,
      analysisProvider: provider,
      analysisModel: model,
      fallbackReason: fallbackReason ?? (source === 'ai' ? null : this.snapshot.fallbackReason),
    });
  }

  private notifyFallback(reason: string): void {
    if (this.fallbackNotified) return;
    this.fallbackNotified = true;
    this.emit({ fallbackReason: reason });
    this.notify('warn', 'Analisi locale attiva', reason);
  }

  private async flushAllPending(): Promise<void> {
    if (this.analysisTimer) {
      clearTimeout(this.analysisTimer);
      this.analysisTimer = null;
    }
    const deadline = Date.now() + 30000;

    while (Date.now() < deadline) {
      const hasPending = this.snapshot.segments.some(
        (segment) => segment.status === 'pending' || segment.status === 'analyzing'
      );
      if (!hasPending && !this.analyzing) return;
      if (!this.analyzing) {
        await this.flushAnalysis();
      }
      await sleep(200);
    }

    // Timeout: marcature trasparenti, il report usa ciò che è stato analizzato.
    const segments = this.snapshot.segments.map((segment) =>
      segment.status === 'pending' || segment.status === 'analyzing'
        ? { ...segment, status: 'error' as const, error: 'Analisi non completata in tempo.' }
        : segment
    );
    this.setSegments(segments);
    this.notify('warn', 'Analisi parziale', 'Alcune frasi non sono state analizzate in tempo. Puoi riprovare dalla trascrizione.');
  }

  // -------------------------------------------------------------------- DEMO

  async startDemo(): Promise<void> {
    if (this.isActive()) {
      await this.stop();
    }
    this.resetSessionData();
    this.generation += 1;
    this.clearDemoTimers();
    this.emit({
      sourceMode: 'demo',
      phase: 'listening',
      micState: 'off',
      micLevel: 0,
      sttMode: null,
      demoTotalMs: DEMO_DURATION_MS,
      busy: false,
      busyLabel: '',
    });
    this.sessionStartedAt = Date.now();
    this.beginClock();

    for (const line of DEMO_SCRIPT) {
      this.demoTimers.push(
        setTimeout(() => {
          if (this.snapshot.sourceMode !== 'demo') return;
          this.addManualSegment(line.text, line.at);
        }, line.at)
      );
    }
    this.notify(
      'info',
      'Modalità DEMO',
      'La trascrizione è simulata con tempi scriptati; l\u2019analisi di ogni frase è reale.'
    );
  }

  private autoStopDemoIfNeeded(): void {
    if (this.snapshot.sourceMode === 'demo' && this.getElapsed() >= DEMO_DURATION_MS) {
      void this.stop(true);
    }
  }

  private addManualSegment(text: string, startMs: number): void {
    const segment: Segment = {
      id: this.nextSegmentId(),
      text,
      startMs,
      status: 'pending',
      prosody: unavailableProsody('Modalità DEMO: la prosodia non è simulata.'),
    };
    const segments = [...this.snapshot.segments, segment];
    this.setSegments(segments, {
      selectedId: this.snapshot.selectedId ?? segment.id,
    });
    this.queueAnalysis(120);
  }

  private clearDemoTimers(): void {
    for (const timer of this.demoTimers) clearTimeout(timer);
    this.demoTimers = [];
  }

  // --------------------------------------------------------------- FILE/TESTO

  async analyzeAudioFile(file: File): Promise<void> {
    if (this.isActive()) await this.stop();
    this.resetSessionData();
    this.generation += 1;
    this.emit({
      sourceMode: 'file',
      phase: 'processing',
      busy: true,
      busyLabel: 'Trascrizione dell\u2019audio in corso…',
      micState: 'off',
      demoTotalMs: null,
    });
    this.sessionStartedAt = Date.now();

    try {
      const result = await transcribeAudio(file, this.snapshot.settings.language);
      const segments: Segment[] = [];
      let sentenceCursor = 0;

      for (const chunk of result.segments) {
        const sentences = splitIntoSentences(chunk.text);
        const duration = Math.max(0, chunk.end - chunk.start) * 1000;
        sentences.forEach((sentence, index) => {
          segments.push({
            id: this.nextSegmentId(),
            text: sentence,
            startMs: Math.round(chunk.start * 1000 + (duration * index) / Math.max(1, sentences.length)),
            endMs: Math.round(chunk.start * 1000 + (duration * (index + 1)) / Math.max(1, sentences.length)),
            status: 'pending',
            prosody: unavailableProsody(
              'File audio: la prosodia non viene analizzata in questa versione.'
            ),
          });
          sentenceCursor += 1;
        });
      }

      if (segments.length === 0) {
        throw new Error('Nessuna frase riconosciuta nel file audio.');
      }

      this.setSegments(segments, {
        selectedId: segments[0]?.id ?? null,
        busyLabel: 'Analisi delle frasi…',
      });
      await this.flushAllPending();

      const estimated = result.durationSec
        ? result.durationSec * 1000
        : segments[segments.length - 1]?.endMs ?? sentenceCursor * 3000;
      this.emit({ elapsedMs: estimated });
      await this.finalizeSession();
      this.notify(
        'success',
        'Analisi completata',
        `${segments.length} frasi analizzate dal file ${file.name}. L\u2019audio non è stato salvato.`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Errore sconosciuto.';
      this.emit({ phase: 'idle', busy: false, busyLabel: '', elapsedMs: 0 });
      this.notify('error', 'Importazione non riuscita', message);
      throw error;
    } finally {
      this.emit({ busy: false, busyLabel: '' });
    }
  }

  async analyzeText(text: string): Promise<void> {
    if (this.isActive()) await this.stop();
    this.resetSessionData();
    this.generation += 1;
    const sentences = splitIntoSentences(text);
    if (sentences.length === 0) {
      throw new Error('Il testo non contiene frasi analizzabili.');
    }

    this.emit({
      sourceMode: 'text',
      phase: 'processing',
      busy: true,
      busyLabel: 'Analisi del testo…',
      micState: 'off',
    });
    this.sessionStartedAt = Date.now();

    const segments: Segment[] = sentences.map((sentence, index) => ({
      id: this.nextSegmentId(),
      text: sentence,
      startMs: index * 4000,
      endMs: (index + 1) * 4000,
      status: 'pending',
      prosody: unavailableProsody('Testo importato: la prosodia non è disponibile.'),
    }));

    this.setSegments(segments, { selectedId: segments[0]?.id ?? null });
    await this.flushAllPending();
    this.emit({ elapsedMs: sentences.length * 4000 });
    await this.finalizeSession();
    this.emit({ busy: false, busyLabel: '' });
    this.notify('success', 'Testo analizzato', `${sentences.length} frasi elaborate. Timestamp stimati.`);
  }

  // ------------------------------------------------------------------ RESET

  private resetSessionData(): void {
    this.generation += 1;
    this.clearDemoTimers();
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    if (this.analysisTimer) clearTimeout(this.analysisTimer);
    this.analysisTimer = null;
    this.analyzing = false;
    this.runStartedAt = 0;
    this.elapsedBeforePause = 0;
    this.sessionStartedAt = 0;
    this.lastFinals = [];
    this.serverText = '';
    this.transcriptionQueue = [];
    this.fallbackNotified = false;
    this.analyzing = false;
    this.prosodyTracker?.reset();
    this.prosodyTracker = null;
    this.hardware.reset();

    this.emit({
      segments: [],
      interim: '',
      selectedId: null,
      elapsedMs: 0,
      report: null,
      busy: false,
      busyLabel: '',
      conversation: emptyConversation(),
      analysisSource: 'unknown',
      analysisProvider: null,
      analysisModel: null,
      fallbackReason: null,
      sttMode: null,
      demoTotalMs: null,
      micLevel: 0,
      prosody: null,
    });
  }

  /** Cancella solo le trascrizioni e i risultati, conservando impostazioni e consenso. */
  clearTranscripts(): void {
    this.cleanupAudio();
    this.resetSessionData();
    this.emit({
      phase: 'idle',
      sourceMode: 'live',
      micState: 'off',
      notices: this.snapshot.notices,
    });
    this.notify('success', 'Trascrizioni cancellate', 'Frasi, analisi e report sono stati rimossi dalla memoria.');
  }

  clearAll(): void {
    this.cleanupAudio();
    this.resetSessionData();
    for (const timer of this.noticeTimers.values()) clearTimeout(timer);
    this.noticeTimers.clear();
    this.emit({
      phase: 'idle',
      sourceMode: 'live',
      micState: 'off',
      notices: [],
      consent: { mic: false, cloud: false },
      elapsedMs: 0,
    });
    try {
      sessionStorage.removeItem(CONSENT_KEY);
    } catch {
      // ignore
    }
  }
}

export const sessionEngine = new SessionEngine();
