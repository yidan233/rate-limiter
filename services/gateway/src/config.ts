export const config = {
  port: parseInt(process.env.PORT ?? '3000', 10),
  redis: {
    url: process.env.REDIS_URL ?? 'redis://localhost:6379',
  },
  policyApi: {
    url: process.env.POLICY_API_URL ?? 'http://localhost:3001',
  },
  backend: {
    url: process.env.BACKEND_URL ?? 'http://localhost:3002',
  },
  // How long (ms) to cache the policy list in memory before re-fetching
  policyCacheTtl: parseInt(process.env.POLICY_CACHE_TTL ?? '30000', 10),
};
