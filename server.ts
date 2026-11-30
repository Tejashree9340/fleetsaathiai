import cors from 'cors';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import http from 'http';
import { isIP } from 'node:net';
import path from 'path';
import { createApiRouter } from './server/routes/api.js';
import { fleetStore } from './server/store/fleetStore.js';

dotenv.config();

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  // Trust the first reverse-proxy hop (e.g., Cloud Run) for accurate client IP & rate limiting
  app.set('trust proxy', 1);

  app.use(
    cors({
      origin: true,
      credentials: false,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  // Request logger
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) return next();
    const start = Date.now();
    res.on('finish', () => {
      if (req.path === '/api/stream') return;
      const ms = Date.now() - start;
      console.log(`[API] ${req.method} ${req.path} ${res.statusCode} ${ms}ms`);
    });
    next();
  });

  // Rate limiting for REST API routes (skip SSE stream)
  const apiLimiter = rateLimit({
    windowMs: 60_000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path === '/stream',
    keyGenerator: (req) => {
      const forwarded = req.headers.forwarded;
      if (typeof forwarded === 'string') {
        const match = forwarded.match(/for="?([^;,"]+)/i);
        if (match?.[1]) {
          const cleaned = match[1]
            .trim()
            .replace(/^\[([^\]]+)\](?::\d+)?$/, '$1')
            .replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, '$1');
          if (isIP(cleaned) !== 0) {
            return ipKeyGenerator(cleaned);
          }
        }
      }
      return ipKeyGenerator(req.ip ?? req.socket?.remoteAddress ?? '127.0.0.1');
    },
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait a moment and try again.',
        },
      });
    },
  });

  app.use('/api', apiLimiter, createApiRouter(fleetStore));
  fleetStore.startSimulation();

  // Consistent error handler for malformed JSON or unhandled errors
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Server Error]', err.message);
    res.status(400).json({
      error: {
        code: 'BAD_REQUEST',
        message: err.message || 'Malformed request.',
      },
    });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`FleetSaathi AI listening on http://localhost:${PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}. Shutting down gracefully...`);
    fleetStore.stopSimulation();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
