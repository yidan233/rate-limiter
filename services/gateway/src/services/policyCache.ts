import { getSubscriber } from './redis';
import { config } from '../config';

export interface Policy {
  id: number;
  name: string;
  subject_type: 'user' | 'api_key' | 'ip' | 'global';
  subject_value: string | null;
  resource_pattern: string;
  limit_count: number;
  window_seconds: number;
  priority: number;
  is_active: boolean;
  current_version: number;
}

interface CacheEntry {
  policies: Policy[];
  fetchedAt: number;
}

let cache: CacheEntry | null = null;

export async function initPolicySubscriber(): Promise<void> {
  const sub = getSubscriber();
  await sub.subscribe('policy:invalidate');
  sub.on('message', (_channel: string, message: string) => {
    console.log('[policy-cache] invalidated —', message);
    cache = null;
  });
}

async function fetchFromApi(): Promise<Policy[]> {
  const res = await fetch(`${config.policyApi.url}/policies?active=true`);
  if (!res.ok) throw new Error(`policy-api returned ${res.status}`);
  const body = (await res.json()) as { policies: Policy[] };
  return body.policies;
}

export async function getPolicies(): Promise<Policy[]> {
  const now = Date.now();
  if (cache && now - cache.fetchedAt < config.policyCacheTtl) {
    return cache.policies;
  }
  const policies = await fetchFromApi();
  cache = { policies, fetchedAt: now };
  return policies;
}

function globToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '.+')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]');
  return new RegExp(`^${escaped}$`);
}

export function matchPolicies(
  policies: Policy[],
  subjectType: string,
  subjectValue: string,
  resource: string,
): Policy[] {
  return policies
    .filter((p) => {
      if (!p.is_active) return false;

      if (p.subject_type !== 'global') {
        if (p.subject_type !== subjectType) return false;
        if (p.subject_value !== null && p.subject_value !== subjectValue) return false;
      }

      const pattern = p.resource_pattern;
      if (pattern === '*' || pattern === '**') return true;
      return globToRegex(pattern).test(resource);
    })
    .sort((a, b) => b.priority - a.priority);
}
