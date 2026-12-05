import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { apiRouter } from './server/routes/apiRouter.ts';

async function bootstrapServer() {
  const app = express();
  const isProduction = process.env.NODE_ENV === 'production';
  const port = isProduction ? Number(process.env.PORT || 3000) : 3000;

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', apiRouter);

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
