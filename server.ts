import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { resolveGoogleMapsShortUrl } from './api/resolve-maps-url.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();

  app.get('/api/resolve-maps-url', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!rawUrl) {
      res.status(400).json({ success: false, error: 'กรุณาระบุ url' });
      return;
    }

    try {
      const result = await resolveGoogleMapsShortUrl(rawUrl);
      res.status(200).json(result);
    } catch {
      res.status(200).json({
        success: false,
        error: 'ไม่สามารถเชื่อมต่อเพื่อแปลงลิงก์ย่อ Google Maps ได้ในขณะนี้',
      });
    }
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
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Land Portfolio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
