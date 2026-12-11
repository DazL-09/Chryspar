import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { config } from './config/env';
import { pool } from './config/db';
import { runMigrations } from './db/migrate';
import { errorHandler, requestIdMiddleware } from './middleware/errorHandler';

import authRoutes from './routes/authRoutes';
import productRoutes from './routes/productRoutes';
import inventoryRoutes from './routes/inventoryRoutes';
import categoryRoutes from './routes/categoryRoutes';
import userRoutes from './routes/userRoutes';
import storeRoutes from './routes/storeRoutes';
import dashboardRoutes from './routes/dashboardRoutes';
import syncRoutes from './routes/syncRoutes';
import orderRoutes from './routes/orderRoutes';
import shiftRoutes from './routes/shiftRoutes';
import reportRoutes from './routes/reportRoutes';
import auditRoutes from './routes/auditRoutes';
import deviceRoutes from './routes/deviceRoutes';
import mediaRoutes from './routes/mediaRoutes';

const app = express();

app.use(requestIdMiddleware);
app.use(helmet());
const allowedOrigins = Array.from(new Set([...config.corsOrigins, ...config.defaultCorsOrigins]));
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
  })
);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

const healthCheck = async (_req: express.Request, res: express.Response) => {
  const timestamp = new Date().toISOString();
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'healthy', database: 'connected', timestamp });
  } catch (error) {
    console.error('[Health] Database check failed:', error);
    res.status(503).json({ status: 'unhealthy', database: 'disconnected', timestamp });
  }
};
app.get('/health', healthCheck);
app.get('/api/health', healthCheck);

const apiRouter = express.Router();
apiRouter.use('/auth', authRoutes);
apiRouter.use('/products', productRoutes);
apiRouter.use('/inventory', inventoryRoutes);
apiRouter.use('/categories', categoryRoutes);
apiRouter.use('/users', userRoutes);
apiRouter.use('/stores', storeRoutes);
apiRouter.use('/dashboard', dashboardRoutes);
apiRouter.use('/sync', syncRoutes);
apiRouter.use('/orders', orderRoutes);
apiRouter.use('/shifts', shiftRoutes);
apiRouter.use('/reports', reportRoutes);
apiRouter.use('/audit-logs', auditRoutes);
apiRouter.use('/devices', deviceRoutes);
apiRouter.use('/media', mediaRoutes);
apiRouter.get('/health', healthCheck);

app.use('/api/v1', apiRouter);

const handlePairLanding: express.RequestHandler = (req, res) => {
  const rawParam = typeof req.params.code === 'string' ? req.params.code.trim() : '';
  const rawQuery = typeof req.query.code === 'string' ? req.query.code.trim() : '';
  const rawCode = rawParam || rawQuery;
  const validCode = /^[A-Za-z0-9_-]{16,128}$/.test(rawCode) ? rawCode : '';
  const deepLink = validCode
    ? `chryspar://pair?code=${encodeURIComponent(validCode)}`
    : 'chryspar://pair';
  const webLink = validCode
    ? `https://chryspar.vercel.app/p/${encodeURIComponent(validCode)}`
    : '';
  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  ${validCode ? `<meta http-equiv="refresh" content="0;url=${escapeHtml(deepLink)}" />` : ''}
  <title>Pasangkan Perangkat Chryspar</title>
  <style>
    body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#f9fafb;color:#18181b;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}
    .card{max-width:420px;width:100%;background:#fff;border:1px solid #e4e4e7;border-radius:20px;padding:28px;text-align:center}
    h1{font-size:20px;margin:0 0 8px}
    p{font-size:14px;color:#71717a;line-height:1.5;margin:0 0 20px}
    .btn{display:block;background:#18181b;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:14px 20px;border-radius:9999px;margin-bottom:14px}
    .code{background:#f4f4f5;border:1px solid #e4e4e7;border-radius:12px;padding:12px;font-family:monospace;font-size:12px;word-break:break-all;color:#18181b}
  </style>
</head>
<body>
  <div class="card">
    <h1>Hubungkan Perangkat POS</h1>
    <p>Ketuk tombol di bawah untuk membuka aplikasi Chryspar. Jika aplikasi tidak terbuka otomatis, salin link berikut ke menu <b>Gunakan Link Pairing</b> di aplikasi.</p>
    <a class="btn" href="${escapeHtml(deepLink)}">Buka Aplikasi Chryspar</a>
    ${webLink ? `<div class="code">${escapeHtml(webLink)}</div>` : ''}
  </div>
</body>
</html>`);
};

app.get('/pair', handlePairLanding);
app.get('/p/:code', handlePairLanding);

const clientDistCandidates = [
  path.resolve(__dirname, '../../frontend/dist'),
  path.resolve(__dirname, '../frontend/dist'),
  path.resolve(process.cwd(), 'frontend/dist'),
  path.resolve('/app/frontend/dist'),
];

let clientDistPath = clientDistCandidates.find((p) => fs.existsSync(p));

if (clientDistPath) {
  console.log(`[Static] Serving frontend static assets from: ${clientDistPath}`);
  app.use(express.static(clientDistPath));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return next();
    }
    res.sendFile(path.join(clientDistPath!, 'index.html'));
  });
} else {
  console.log('[Static] Frontend dist folder not found. Running in API-only mode.');
  app.get('/', (req, res) => {
    res.json({
      message: 'Chryspar API is running.',
      version: '1.0.0',
      apiDocs: '/api/v1',
    });
  });
}

app.use(errorHandler);

async function startServer() {
  try {
    console.log('[App] Checking and running database migrations...');
    await runMigrations();
    console.log('[App] Migrations verified.');
  } catch (err) {
    console.warn('[App] Warning: Database migration failed on startup (will retry on next restart):', err);
  }

  app.listen(config.port, () => {
    console.log(`[Chryspar] Server is listening on port ${config.port} (Environment: ${config.nodeEnv})`);
  });
}

if (process.env.VERCEL !== '1' && require.main === module) {
  startServer();
}

export default app;
