import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.resolve(__dirname, 'dist');
const port = Number(process.env.PORT) || 3000;

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '').toLowerCase();
  const host = String(req.headers.host || '');
  const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');

  if (proto === 'https' && !isLocal) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  if (
    process.env.FORCE_HTTPS === 'true' &&
    proto === 'http' &&
    !isLocal &&
    (req.method === 'GET' || req.method === 'HEAD') &&
    req.path !== '/api/health'
  ) {
    return res.redirect(301, `https://${host}${req.originalUrl}`);
  }

  return next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'nexora' });
});

if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('sw.js') || filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }),
  );

  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return next();
    }
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'Not found' });
    }
    const indexPath = path.join(distDir, 'index.html');
    if (fs.existsSync(indexPath)) {
      return res.sendFile(indexPath);
    }
    return next();
  });
}

app.listen(port, '0.0.0.0', () => {
  console.log(`NEXORA server listening on http://0.0.0.0:${port}`);
});
