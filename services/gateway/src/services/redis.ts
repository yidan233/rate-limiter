import Redis from 'ioredis';
import { config } from '../config';

let client: Redis | null = null;
let subscriber: Redis | null = null;

export function getRedis(): Redis {
  if (!client) {
    client = new Redis(config.redis.url, { lazyConnect: false });
    client.on('error', (err) => console.error('[redis] client error:', err));
  }
  return client;
}

export function getSubscriber(): Redis {
  if (!subscriber) {
    subscriber = new Redis(config.redis.url, { lazyConnect: false });
    subscriber.on('error', (err) => console.error('[redis] subscriber error:', err));
  }
  return subscriber;
}
