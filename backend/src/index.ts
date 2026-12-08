import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { config } from './config/env';
import { pool } from './config/db';
import { runMigrations } from './db/migrate';
import { errorHandler } from './middleware/errorHandler';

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

// Standard Middlewares
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

// Health Check Endpoint
// Local/Docker: /health. Vercel: /health (rewritten), /api/health and /api/v1/health.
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

// API Gateway v1 (ADR-013)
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

// Serve Frontend Production Build (ADR-013 Monorepo Single-Container)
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

  // Catch-all for React Router SPA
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

// Global Error Handler
app.use(errorHandler);

// Start Server and automatically run migrations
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

// On Vercel the Express app is exported and invoked by the serverless wrapper
// (api/[...all].ts). Never bind a port or run migrations on a cold start.
if (process.env.VERCEL !== '1' && require.main === module) {
  startServer();
}

export default app;
