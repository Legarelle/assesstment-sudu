import { Router } from 'express';
import type { OAuthController } from './oauth.controller.js';

export function createOAuthRouter(dependencies: { controller: OAuthController }): Router {
  const router = Router();
  router.get('/providers', dependencies.controller.status);
  router.get('/:provider', dependencies.controller.start);
  router.get('/:provider/callback', dependencies.controller.callback);
  return router;
}
