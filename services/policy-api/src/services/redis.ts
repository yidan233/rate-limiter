import Redis from 'ioredis';
import { config } from '../config';

let client: Redis | null = null;

export function getRedis(): Redis {
  if (!client) {
    client = new Redis(config.redis.url);
    client.on('error', (err) => console.error('[redis]', err));
  }
  return client;
}

export async function publishInvalidation(reason: string): Promise<void> {
  await getRedis().publish('policy:invalidate', reason);
}
