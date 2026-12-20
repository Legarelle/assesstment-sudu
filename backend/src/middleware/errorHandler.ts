import type { ErrorRequestHandler } from 'express';
import { AppError, BadRequestError, errorBody } from '../errors.js';
import type { Logger } from '../logger.js';

interface HttpLikeError extends Error {
  type?: string;
  status?: number;
}

function asHttpLikeError(error: unknown): HttpLikeError | null {
  if (error instanceof Error && ('status' in error || 'type' in error)) {
    return error as HttpLikeError;
  }
  return null;
}

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, req, res, _next) => {
    if (res.headersSent) return;
    const requestId = res.getHeader('x-request-id');

    if (error instanceof AppError) {
      const logFields = {
        requestId,
        method: req.method,
        path: req.path,
        status: error.status,
        code: error.code,
      };
      if (error.status >= 500) logger.error('request.failed', { ...logFields, error });
      else logger.warn('request.rejected', logFields);
      res.status(error.status).json(errorBody(error));
      return;
    }

    const httpError = asHttpLikeError(error);
    if (httpError && typeof httpError.status === 'number' && httpError.status < 500) {
      const badRequest = new BadRequestError(
        httpError.type === 'entity.too.large'
          ? 'Request body is too large.'
          : 'Request body is malformed.',
      );
      logger.warn('request.rejected', {
        requestId,
        method: req.method,
        path: req.path,
        status: badRequest.status,
        code: badRequest.code,
      });
      res.status(badRequest.status).json(errorBody(badRequest));
      return;
    }

    logger.error('request.failed', {
      requestId,
      method: req.method,
      path: req.path,
      error,
    });
    const internal = new AppError(500, 'INTERNAL_ERROR', 'An unexpected error occurred.');
    res.status(internal.status).json(errorBody(internal));
  };
}
