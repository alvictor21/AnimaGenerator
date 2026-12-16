import express from 'express';
import cors from 'cors';
import exportRoutes from './routes/export.routes.js';
import uploadRoutes from './routes/upload.routes.js';
import { EXPORT_CONFIG } from './config/export.config.js';
import { ensureBaseDirectories } from './utils/file-manager.js';
import { cleanupStaleArtifacts } from './utils/cleanup.js';

const app = express();

app.use(
  cors({
    origin: [EXPORT_CONFIG.FRONTEND_ORIGIN, 'http://127.0.0.1:5173'],
    methods: ['GET', 'POST', 'DELETE']
  })
);

app.use(express.json({ limit: '6mb' }));

app.use('/api', exportRoutes);
app.use('/api', uploadRoutes);

app.use((err, req, res, next) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request payload exceeds maximum allowed size.' });
  }
  console.error('[server] Unhandled error:', err);
  return res.status(500).json({ error: 'Internal server error.' });
});

async function bootstrap() {
  await ensureBaseDirectories();
  await cleanupStaleArtifacts();

  app.listen(EXPORT_CONFIG.PORT, () => {
    console.log(`[backend] HTML Animation Studio API running at http://localhost:${EXPORT_CONFIG.PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('[backend] Failed to start server:', err);
  process.exit(1);
});
