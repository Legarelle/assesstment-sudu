import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { RateLimitConfig } from '../config.js';
import { RateLimitError, errorBody } from '../errors.js';

export function createRateLimiter(config: RateLimitConfig, limit: number): RequestHandler {
  const rateLimitError = new RateLimitError();
  return rateLimit({
    windowMs: config.windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => !config.enabled,
    handler: (_req, res) => {
      res.status(rateLimitError.status).json(errorBody(rateLimitError));
    },
  });
}
