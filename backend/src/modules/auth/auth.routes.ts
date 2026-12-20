import { Router, type RequestHandler } from 'express';

export function createAuthRouter(dependencies: {
  loginHandler: RequestHandler;
  loginRateLimiter: RequestHandler;
  registerHandler: RequestHandler;
  registerRateLimiter: RequestHandler;
}): Router {
  const router = Router();
  router.post('/login', dependencies.loginRateLimiter, dependencies.loginHandler);
  router.post('/register', dependencies.registerRateLimiter, dependencies.registerHandler);
  return router;
}
