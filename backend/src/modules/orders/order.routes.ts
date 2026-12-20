import express, { Router, type RequestHandler } from 'express';
import { ACCEPTED_DOCUMENT_MIME_TYPES } from './documentExtraction.service.js';
import type { OrderController } from './order.controller.js';

export function createOrderRouter(dependencies: {
  controller: OrderController;
  extractDocument: RequestHandler;
  extractRateLimiter: RequestHandler;
  maxUploadBytes: number;
  requireAuth: RequestHandler;
}): Router {
  const router = Router();
  router.use(dependencies.requireAuth);
  router.get('/', dependencies.controller.list);
  router.get('/history', dependencies.controller.listHistory);
  router.post(
    '/extract',
    dependencies.extractRateLimiter,
    express.raw({
      type: [...ACCEPTED_DOCUMENT_MIME_TYPES],
      limit: dependencies.maxUploadBytes,
    }),
    dependencies.extractDocument,
  );
  router.post('/', dependencies.controller.create);
  router.patch('/:id', dependencies.controller.updateStatus);
  router.post('/:id/drop', dependencies.controller.drop);
  return router;
}
