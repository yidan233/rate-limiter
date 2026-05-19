import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { config } from './config';
import { metricsMiddleware, registry } from './middleware/metrics';
import { rateLimiterMiddleware } from './middleware/rateLimiter';
import { initPolicySubscriber } from './services/policyCache';

const app = express();

app.use(express.json());
app.use(metricsMiddleware);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'gateway', ts: new Date().toISOString() });
});

app.get('/metrics', async (_req, res) => {
  res.set('Content-Type', registry.contentType);
  res.end(await registry.metrics());
});

// Rate-limit then proxy all /api/* traffic to the mock backend
app.use(
  '/api',
  rateLimiterMiddleware,
  createProxyMiddleware({
    target: config.backend.url,
    changeOrigin: true,
    onError(err, _req, res) {
      console.error('[proxy] upstream error:', err.message);
      (res as express.Response).status(502).json({ error: 'Bad Gateway' });
    },
  }),
);

async function start(): Promise<void> {
  await initPolicySubscriber();
  app.listen(config.port, () => {
    console.log(`[gateway] listening on port ${config.port}`);
  });
}

start().catch((err) => {
  console.error('[gateway] fatal startup error:', err);
  process.exit(1);
});
