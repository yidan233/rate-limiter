import { Registry, Counter, Histogram, Gauge } from 'prom-client';
import type { Request, Response, NextFunction } from 'express';

export const registry = new Registry();

export const requestsTotal = new Counter({
  name: 'gateway_requests_total',
  help: 'Total HTTP requests received',
  labelNames: ['method', 'path', 'status'] as const,
  registers: [registry],
});

export const requestsBlocked = new Counter({
  name: 'gateway_requests_blocked_total',
  help: 'Requests rejected by the rate limiter',
  labelNames: ['subject_type', 'policy_name', 'resource'] as const,
  registers: [registry],
});

export const requestDuration = new Histogram({
  name: 'gateway_request_duration_seconds',
  help: 'End-to-end request duration in seconds',
  labelNames: ['method', 'path'] as const,
  buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [registry],
});

export const policyViolations = new Counter({
  name: 'gateway_policy_violations_total',
  help: 'Rate limit violations by policy and subject type',
  labelNames: ['policy_id', 'policy_name', 'subject_type'] as const,
  registers: [registry],
});

export const activeConnections = new Gauge({
  name: 'gateway_active_connections',
  help: 'Requests currently being processed',
  registers: [registry],
});

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();
  activeConnections.inc();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e9;
    const label = req.route?.path ?? req.path;
    requestsTotal.inc({ method: req.method, path: label, status: res.statusCode });
    requestDuration.observe({ method: req.method, path: label }, durationMs);
    activeConnections.dec();
  });

  next();
}
