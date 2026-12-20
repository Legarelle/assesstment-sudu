import type { RequestHandler } from 'express';
import type { AppConfig } from '../../config.js';
import { UnauthorizedError } from '../../errors.js';
import type { AuthService } from './auth.service.js';

export function createRequireAuth(
  config: AppConfig,
  authService: AuthService | null,
): RequestHandler {
  return (req, res, next) => {
    if (!config.auth || !authService) {
      next();
      return;
    }
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      next(new UnauthorizedError('Authentication is required.'));
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token) {
      next(new UnauthorizedError('Authentication is required.'));
      return;
    }
    try {
      res.locals.authUser = authService.verifyToken(token);
      next();
    } catch (error) {
      next(error);
    }
  };
}
