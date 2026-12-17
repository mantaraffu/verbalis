import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApiRouter } from './routes';
import { describeConfig, serverConfig } from './env';
import { TranscriptionError } from './providers/transcription';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');

  if (serverConfig.isProduction) {
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        "connect-src 'self'",
        "media-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; ')
    );
  }
  next();
});

// CORS: stessa origine, localhost e origini configurate esplicitamente.
app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  if (!origin) return next();

  let originHost = '';
  try {
    originHost = new URL(origin).host;
  } catch {
    return res.status(403).json({ error: 'Origin non valida' });
  }

  const sameHost = Boolean(req.get('host')) && originHost === req.get('host');
  const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const allowed = sameHost || isLocalhost || serverConfig.corsOrigins.includes(origin);

  if (!allowed) {
    return res.status(403).json({ error: 'Origin non autorizzata' });
  }

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '600');

  if (req.method === 'OPTIONS') return res.sendStatus(204);
  return next();
});

app.use(express.json({ limit: '300kb' }));
app.use('/api', createApiRouter());

if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      index: false,
      maxAge: serverConfig.isProduction ? '1h' : 0,
    })
  );
  app.get('*', (req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Gestione errori centralizzata (multer, validazione, ecc.)
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof multer.MulterError) {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    res.status(tooLarge ? 413 : 400).json({
      error: 'File non valido',
      message: tooLarge
        ? `Il file supera il limite di ${serverConfig.maxUploadMb} MB.`
        : 'Caricamento del file non riuscito.',
      code: error.code,
    });
    return;
  }
  if (error instanceof TranscriptionError) {
    res.status(error.status).json({
      error: 'Trascrizione non riuscita',
      message: error.message,
      code: error.code,
    });
    return;
  }
  if (error instanceof Error) {
    console.error('[verbalis] errore non gestito:', error.message);
    res.status(500).json({
      error: 'Errore interno',
      message: 'Si è verificato un errore imprevisto. Riprova.',
      code: 'INTERNAL_ERROR',
    });
    return;
  }
  res.status(500).json({ error: 'Errore interno', code: 'INTERNAL_ERROR' });
});

const server = app.listen(serverConfig.port, process.env.HOST || '127.0.0.1', () => {
  console.log('');
  console.log('  VERBALIS — AI Speech Toxicity Analyzer');
  console.log(`  API    http://localhost:${serverConfig.port}/api/health`);
  if (fs.existsSync(distDir)) {
    console.log(`  App    http://localhost:${serverConfig.port}`);
  } else {
    console.log('  Dev UI http://localhost:5173 (avvia anche `npm run dev:web`)');
  }
  console.log('  Config', JSON.stringify(describeConfig()));
  console.log('');
});

function shutdown(signal: string) {
  console.log(`\n[verbalis] ${signal} ricevuto, chiusura in corso...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 4000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
