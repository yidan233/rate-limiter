import express, { Request, Response, NextFunction } from 'express';
import { config } from './config';
import { waitForDb } from './db/mysql';
import policyRoutes from './routes/policies';

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'policy-api', ts: new Date().toISOString() });
});

app.use('/policies', policyRoutes);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[policy-api] unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

async function start(): Promise<void> {
  await waitForDb();
  app.listen(config.port, () => {
    console.log(`[policy-api] listening on port ${config.port}`);
  });
}

start().catch((err) => {
  console.error('[policy-api] fatal startup error:', err);
  process.exit(1);
});
