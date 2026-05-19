import type { Request, Response, NextFunction } from 'express';
import { getPolicies, matchPolicies, type Policy } from '../services/policyCache';
import { checkSlidingWindow } from '../services/slidingWindow';
import { requestsBlocked, policyViolations } from './metrics';

function extractSubject(req: Request): { type: string; value: string } {
  const apiKey = req.headers['x-api-key'];
  if (apiKey) return { type: 'api_key', value: String(apiKey) };

  const userId = req.headers['x-user-id'];
  if (userId) return { type: 'user', value: String(userId) };

  const forwarded = req.headers['x-forwarded-for'];
  const ip = forwarded ? String(forwarded).split(',')[0].trim() : (req.ip ?? 'unknown');
  return { type: 'ip', value: ip };
}

function redisKey(policy: Policy, subjectType: string, subjectValue: string): string {
  return `rl:${policy.id}:${subjectType}:${subjectValue}`;
}

export async function rateLimiterMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { type: subjectType, value: subjectValue } = extractSubject(req);
    const resource = req.path;

    const policies = await getPolicies();
    const applicable = matchPolicies(policies, subjectType, subjectValue, resource);

    if (applicable.length === 0) {
      next();
      return;
    }

    const policy = applicable[0]; // highest priority wins
    const result = await checkSlidingWindow(
      redisKey(policy, subjectType, subjectValue),
      policy.limit_count,
      policy.window_seconds,
    );

    res.setHeader('X-RateLimit-Policy',    policy.name);
    res.setHeader('X-RateLimit-Limit',     policy.limit_count);
    res.setHeader('X-RateLimit-Remaining', result.remaining);
    res.setHeader('X-RateLimit-Reset',     result.resetAt);
    res.setHeader('X-RateLimit-Window',    policy.window_seconds);

    if (!result.allowed) {
      const retryAfter = result.resetAt - Math.floor(Date.now() / 1000);
      res.setHeader('Retry-After', retryAfter);

      requestsBlocked.inc({ subject_type: subjectType, policy_name: policy.name, resource });
      policyViolations.inc({
        policy_id:    String(policy.id),
        policy_name:  policy.name,
        subject_type: subjectType,
      });

      res.status(429).json({
        error:       'Too Many Requests',
        message:     `Rate limit exceeded. Retry in ${retryAfter}s.`,
        retryAfter,
        policy:      policy.name,
        limit:       policy.limit_count,
        window:      `${policy.window_seconds}s`,
      });
      return;
    }

    next();
  } catch (err) {
    // Fail open — a broken rate limiter should not take down the API
    console.error('[rate-limiter] error, failing open:', err);
    next();
  }
}
