import type {
  AnalyzeRequest,
  AnalyzeResponse,
  ProviderInfo,
  TranscribeResponse,
} from '@shared/types';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

async function withTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  message: string
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await run(controller.signal);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError(message, 408, 'TIMEOUT');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const record = payload as { message?: string; error?: string; code?: string } | null;
    throw new ApiError(
      record?.message ?? record?.error ?? `Richiesta non riuscita (HTTP ${response.status}).`,
      response.status,
      record?.code
    );
  }

  if (payload === null) {
    throw new ApiError('Il server ha restituito una risposta vuota.', response.status, 'EMPTY_RESPONSE');
  }

  return payload as T;
}

export async function fetchHealth(): Promise<ProviderInfo> {
  return withTimeout(
    async (signal) => {
      const response = await fetch(`${BASE}/api/health`, { signal, headers: { Accept: 'application/json' } });
      return parseResponse<ProviderInfo>(response);
    },
    6000,
    'Il server API non risponde. Verifica che `npm run dev:api` sia attivo.'
  );
}

export async function analyzeSentences(request: AnalyzeRequest): Promise<AnalyzeResponse> {
  return withTimeout(
    async (signal) => {
      const response = await fetch(`${BASE}/api/analyze`, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(request),
      });
      return parseResponse<AnalyzeResponse>(response);
    },
    70000,
    'Analisi non completata per timeout.'
  );
}

export async function transcribeAudio(file: File | Blob, language: string): Promise<TranscribeResponse> {
  const name = file instanceof File ? file.name : 'segment.webm';
  const form = new FormData();
  form.append('audio', file, name);
  form.append('language', language);

  return withTimeout(
    async (signal) => {
      const response = await fetch(`${BASE}/api/transcribe`, {
        method: 'POST',
        signal,
        body: form,
        headers: { Accept: 'application/json' },
      });
      return parseResponse<TranscribeResponse>(response);
    },
    150000,
    'Trascrizione non completata per timeout.'
  );
}

export function isServerUnavailable(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status === undefined || error.status === 408 || error.status === 502 || error.status === 503;
  }
  return error instanceof TypeError;
}
