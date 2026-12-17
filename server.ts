import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { apiRouter } from './server/routes/apiRouter.ts';

async function bootstrapServer() {
  const app = express();
  const isProduction = process.env.NODE_ENV === 'production';
  const port = isProduction ? Number(process.env.PORT || 3000) : 3000;

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  const standardJsonParser = express.json({ limit: '1mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/cv/analyze') {
      next();
      return;
    }
    standardJsonParser(req, res, next);
  });

  app.use('/api', apiRouter);

  // Structured JSON error handler (e.g., payload too large / malformed JSON)
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      const message =
        _req.path === '/api/cv/analyze'
          ? 'Uploaded CV payload exceeds the 5 MB document size limit.'
          : 'Request JSON payload exceeds the 1 MB size limit.';
      res.status(413).json({
        error: message,
      });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Malformed JSON request payload.' });
      return;
    }
    const statusCode = err?.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (statusCode >= 500) {
      console.error('Unhandled server error:', err?.message || 'unknown error');
      res.status(statusCode).json({
        error: 'Unexpected server error.',
      });
      return;
    }
    res.status(statusCode).json({
      error: err?.message || 'Invalid request.',
    });
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`JOBBRIDGE AI server listening on http://0.0.0.0:${port}`);
  });
}

bootstrapServer().catch((error) => {
  console.error('Failed to start JOBBRIDGE AI server:', error);
  process.exit(1);
});
