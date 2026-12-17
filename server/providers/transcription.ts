import { sttConfig } from '../env';
import { splitIntoSentences, estimateTimestamp } from '../../shared/text';
import type { TranscribeResponse, TranscribeSegment } from '../../shared/types';

export class TranscriptionError extends Error {
  constructor(
    message: string,
    readonly status = 502,
    readonly code = 'TRANSCRIPTION_FAILED'
  ) {
    super(message);
    this.name = 'TranscriptionError';
  }
}

interface WhisperSegment {
  start?: number;
  end?: number;
  text?: string;
}

interface WhisperResponse {
  text?: string;
  language?: string;
  duration?: number;
  segments?: WhisperSegment[];
}

async function callWhisper(
  file: Blob,
  filename: string,
  language: string,
  responseFormat: 'verbose_json' | 'json'
): Promise<{ status: number; body: string }> {
  const form = new FormData();
  form.append('file', file, filename);
  form.append('model', sttConfig.model);
  form.append('language', language.slice(0, 2).toLowerCase());
  form.append('response_format', responseFormat);
  form.append('temperature', '0');

  const headers: Record<string, string> = {};
  if (sttConfig.apiKey) headers.Authorization = `Bearer ${sttConfig.apiKey}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), sttConfig.timeoutMs);

  try {
    const response = await fetch(`${sttConfig.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers,
      body: form,
      signal: controller.signal,
    });
    const body = await response.text();
    return { status: response.status, body };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new TranscriptionError('Timeout durante la trascrizione audio.', 504, 'TRANSCRIPTION_TIMEOUT');
    }
    throw new TranscriptionError(
      `Impossibile contattare il servizio di trascrizione: ${
        error instanceof Error ? error.message : 'errore di rete'
      }`,
      502,
      'TRANSCRIPTION_UNREACHABLE'
    );
  } finally {
    clearTimeout(timeout);
  }
}

function parseBody(body: string): WhisperResponse {
  try {
    return JSON.parse(body) as WhisperResponse;
  } catch {
    throw new TranscriptionError('Il servizio di trascrizione ha restituito una risposta non valida.');
  }
}

function buildSegments(payload: WhisperResponse, text: string): TranscribeSegment[] {
  const segments = (payload.segments ?? [])
    .map((segment) => ({
      start: Number(segment.start ?? 0),
      end: Number(segment.end ?? segment.start ?? 0),
      text: (segment.text ?? '').trim(),
    }))
    .filter((segment) => segment.text.length > 0);

  if (segments.length > 0) return segments;

  const sentences = splitIntoSentences(text);
  const duration = Number(payload.duration ?? 0) || sentences.length * 3;
  return sentences.map((sentence, index) => {
    const start = estimateTimestamp(index, sentences.length, duration);
    const end = estimateTimestamp(index + 1, sentences.length, duration);
    return { start, end, text: sentence };
  });
}

/** Trascrive un file audio usando il provider STT configurato (Whisper compatibile). */
export async function transcribeAudio(
  buffer: Buffer,
  filename: string,
  mimetype: string,
  language: string
): Promise<TranscribeResponse> {
  if (!sttConfig.active) {
    throw new TranscriptionError(
      'La trascrizione server non è configurata. Aggiungi STT_API_KEY e STT_BASE_URL nel file .env, oppure usa la trascrizione del browser.',
      503,
      'STT_NOT_CONFIGURED'
    );
  }

  const file = new Blob([new Uint8Array(buffer)], { type: mimetype || 'audio/webm' });

  let result = await callWhisper(file, filename, language, 'verbose_json');
  if (result.status === 400 || result.status === 422) {
    // Alcuni endpoint compatibili non supportano verbose_json.
    result = await callWhisper(file, filename, language, 'json');
  }

  if (result.status < 200 || result.status >= 300) {
    const detail = result.body.slice(0, 300).replace(/\s+/g, ' ');
    throw new TranscriptionError(
      `Trascrizione non riuscita (HTTP ${result.status}). ${detail}`,
      result.status >= 500 ? 502 : 400,
      'TRANSCRIPTION_FAILED'
    );
  }

  const payload = parseBody(result.body);
  const text = (payload.text ?? '').trim();
  if (!text) {
    throw new TranscriptionError(
      'Nessun parlato riconosciuto nel file audio. Prova con un audio più chiaro o più lungo.',
      422,
      'EMPTY_TRANSCRIPT'
    );
  }

  return {
    text,
    segments: buildSegments(payload, text),
    language: payload.language ?? language,
    provider: sttConfig.provider,
    model: sttConfig.model,
    durationSec: Number(payload.duration ?? 0) || undefined,
  };
}

export function transcriptionMeta(): {
  provider: string;
  model: string;
  active: boolean;
  label: string;
} {
  return {
    provider: sttConfig.provider,
    model: sttConfig.model,
    active: sttConfig.active,
    label: sttConfig.label,
  };
}
