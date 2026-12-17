import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { analysisConfig, serverConfig, sttConfig } from './env';
import { analyzeBatchLocally } from '../shared/localAnalyzer';
import { validateCategoryList } from '../shared/scoring';
import { normalizeStyleList } from '../shared/communication';
import type {
  AnalyzeResponse,
  ContextFlag,
  ContextHistoryEntry,
  ProviderInfo,
  TargetType,
} from '../shared/types';
import { analyzeWithProvider, providerMeta } from './providers/analysis';
import { TranscriptionError, transcribeAudio, transcriptionMeta } from './providers/transcription';

const ProsodySchema = z.object({
  available: z.boolean(),
  reason: z.string().max(240).optional(),
  volume: z.enum(['low', 'moderate', 'high', 'unknown']).optional().default('unknown'),
  volumeVariability: z.enum(['flat', 'variable', 'animated', 'unknown']).optional().default('unknown'),
  speakingRate: z.enum(['slow', 'normal', 'fast', 'unknown']).optional().default('unknown'),
  emphasis: z.enum(['none', 'some', 'strong', 'unknown']).optional().default('unknown'),
  wordsPerMinute: z.number().min(0).max(400).optional(),
  pauseRatio: z.number().min(0).max(1).optional(),
  laughDetected: z.boolean().optional().default(false),
  laughAvailable: z.boolean().optional().default(false),
  confidence: z.number().min(0).max(1).optional().default(0),
  notes: z.array(z.string().max(200)).max(8).optional().default([]),
});

const AnalyzeSchema = z.object({
  language: z.string().min(2).max(8).default('it'),
  sentences: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        text: z.string().min(1).max(1500),
        ts: z.number().min(0).max(86_400_000),
        prosody: ProsodySchema.optional(),
      })
    )
    .min(1)
    .max(serverConfig.batchSize),
  history: z
    .array(
      z.object({
        text: z.string().max(1500),
        categories: z.array(z.string()).max(12),
        styles: z.array(z.string()).max(12).optional().default([]),
        primaryStyle: z.string().max(32).optional(),
        toxicity: z.number().min(1).max(10).optional(),
        tension: z.number().min(1).max(10).optional(),
        ts: z.number().min(0).max(86_400_000).optional(),
        confidence: z.number().min(0).max(1).optional(),
        target: z.string().max(16).optional(),
        flags: z.array(z.string()).max(12).optional().default([]),
      })
    )
    .max(24)
    .optional()
    .default([]),
});

const RateLimitSchema = z.object({
  language: z.string().min(2).max(8).default('it'),
});

const TARGETS = ['person', 'group', 'idea', 'self', 'unknown', 'none'] as const;
const CONTEXT_FLAGS = [
  'negation',
  'quoted',
  'reported',
  'hypothetical',
  'irony',
  'criticism',
  'disagreement',
  'self_directed',
  'escalation',
] as const;

interface Bucket {
  count: number;
  resetAt: number;
}

function rateLimit(max: number, windowMs: number) {
  const buckets = new Map<string, Bucket>();
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (buckets.size > 4000) {
      for (const [key, bucket] of buckets) {
        if (bucket.resetAt < now) buckets.delete(key);
      }
    }
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > max) {
      res.setHeader('Retry-After', Math.ceil((bucket.resetAt - now) / 1000));
      return res.status(429).json({
        error: 'Troppe richieste',
        message: 'Hai raggiunto il limite temporaneo di richieste. Riprova tra poco.',
        code: 'RATE_LIMITED',
      });
    }
    return next();
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: serverConfig.maxUploadMb * 1024 * 1024,
    files: 1,
    fields: 4,
  },
  fileFilter: (_req, file, callback) => {
    const allowed =
      file.mimetype.startsWith('audio/') ||
      file.mimetype.startsWith('video/') ||
      file.mimetype === 'application/octet-stream';
    if (!allowed) {
      callback(new Error('Formato non supportato: carica un file audio (mp3, wav, m4a, ogg, webm).'));
      return;
    }
    callback(null, true);
  },
});

function publicFallbackReason(error: unknown): string {
  const detail = error instanceof Error ? error.message : 'errore sconosciuto';
  const clean = detail.replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]').replace(/\s+/g, ' ').slice(0, 240);
  return `Provider AI non disponibile (${clean}). Analisi eseguita con il motore locale euristico.`;
}

export function createApiRouter(): Router {
  const router = Router();

  router.get('/health', (_req: Request, res: Response) => {
    const analysis = providerMeta();
    const transcription = transcriptionMeta();
    const payload: ProviderInfo = {
      analysis: {
        provider: analysis.active ? analysis.provider : 'local-heuristic',
        model: analysis.active ? analysis.model : 'lessico-v1',
        active: analysis.active,
        label: analysis.active ? analysis.label : 'Analisi locale (euristica)',
      },
      transcription: {
        provider: transcription.provider,
        model: transcription.model,
        active: transcription.active,
        label: transcription.label,
        serverAvailable: sttConfig.active,
        browserAvailable: true,
      },
      limits: {
        maxUploadMb: serverConfig.maxUploadMb,
        batchSize: serverConfig.batchSize,
      },
    };
    res.json(payload);
  });

  router.post('/analyze', rateLimit(180, 5 * 60 * 1000), async (req: Request, res: Response) => {
    const parsed = AnalyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Richiesta non valida',
        message: 'Le frasi da analizzare non rispettano il formato previsto.',
        code: 'INVALID_REQUEST',
        details: parsed.error.flatten(),
      });
      return;
    }

    const { language, sentences, history } = parsed.data;
    const normalizedHistory: ContextHistoryEntry[] = history.map((item) => ({
      text: item.text,
      categories: validateCategoryList(item.categories),
      styles: normalizeStyleList(item.styles),
      primaryStyle: normalizeStyleList([item.primaryStyle])[0],
      toxicity: item.toxicity,
      tension: item.tension,
      ts: item.ts,
      confidence: item.confidence,
      target: TARGETS.includes(item.target as TargetType) ? (item.target as TargetType) : undefined,
      flags: (item.flags ?? []).filter((flag): flag is ContextFlag =>
        (CONTEXT_FLAGS as readonly string[]).includes(flag)
      ),
    }));

    const localResponse = (fallbackReason?: string): AnalyzeResponse => ({
      results: analyzeBatchLocally(sentences, language, normalizedHistory),
      source: 'local',
      provider: 'local-heuristic',
      model: `lessico-${language}-v1`,
      fallbackReason,
    });

    if (!analysisConfig.active) {
      res.json(localResponse());
      return;
    }

    try {
      const result = await analyzeWithProvider(sentences, language, normalizedHistory);
      const response: AnalyzeResponse = {
        results: result.results,
        source: 'ai',
        provider: result.provider,
        model: result.model,
        fallbackReason:
          result.fallbackCount > 0
            ? `${result.fallbackCount} frase/i non sono state restituite correttamente dal modello: analizzate localmente.`
            : undefined,
      };
      res.json(response);
    } catch (error) {
      console.error(
        '[verbalis] analisi AI non disponibile:',
        error instanceof Error ? error.message : error
      );
      res.json(localResponse(publicFallbackReason(error)));
    }
  });

  router.get(
    '/transcribe/config',
    (_req: Request, res: Response) => {
      res.json({
        available: sttConfig.active,
        provider: sttConfig.provider,
        label: sttConfig.label,
        maxUploadMb: serverConfig.maxUploadMb,
        reason: sttConfig.reason,
      });
    }
  );

  router.post(
    '/transcribe',
    rateLimit(20, 10 * 60 * 1000),
    upload.single('audio'),
    async (req: Request, res: Response) => {
      if (!req.file) {
        res.status(400).json({
          error: 'File mancante',
          message: 'Nessun file audio ricevuto.',
          code: 'FILE_REQUIRED',
        });
        return;
      }

      const language = RateLimitSchema.safeParse(req.body).success
        ? String(req.body.language ?? 'it')
        : 'it';

      try {
        const result = await transcribeAudio(
          req.file.buffer,
          req.file.originalname || 'audio.webm',
          req.file.mimetype,
          language.slice(0, 2)
        );
        res.json(result);
      } catch (error) {
        if (error instanceof TranscriptionError) {
          res.status(error.status).json({
            error: 'Trascrizione non riuscita',
            message: error.message,
            code: error.code,
          });
          return;
        }
        console.error('[verbalis] errore trascrizione:', error);
        res.status(500).json({
          error: 'Trascrizione non riuscita',
          message: 'Errore interno durante la trascrizione.',
          code: 'TRANSCRIPTION_FAILED',
        });
      }
    }
  );

  router.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: 'Endpoint non trovato',
      message: 'L\u2019endpoint richiesto non esiste.',
      code: 'NOT_FOUND',
    });
  });

  return router;
}
