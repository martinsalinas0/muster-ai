import { rateLimit } from 'express-rate-limit';

/**
 * Per-IP limiter for auth endpoints. Uses the in-memory store, so limits
 * are per process; use a shared store (for example Redis) when running
 * more than one instance.
 */
export function authRateLimiter(options: { limit: number; windowMs: number; skipFailedRequests?: boolean }) {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    skipFailedRequests: options.skipFailedRequests ?? false,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later' },
      });
    },
  });
}
