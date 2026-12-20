import cors, { type CorsOptions } from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type Database from 'better-sqlite3';
import type { AppConfig } from './config.js';
import { createLogger, type Logger } from './logger.js';
import { createErrorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFound.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { createRequestLogger } from './middleware/requestLogger.js';
import { createAuthController } from './modules/auth/auth.controller.js';
import { createRequireAuth } from './modules/auth/auth.middleware.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createOAuthController } from './modules/auth/oauth.controller.js';
import { createUserRepository } from './modules/auth/user.repository.js';
import { createOAuthRouter } from './modules/auth/oauth.routes.js';
import { createOAuthService, type OAuthFetch } from './modules/auth/oauth.service.js';
import { createDocumentExtractionController } from './modules/orders/documentExtraction.controller.js';
import {
  createDocumentExtractionService,
  type GeminiFetch,
} from './modules/orders/documentExtraction.service.js';
import { createOrderAttachmentController } from './modules/orders/orderAttachment.controller.js';
import { createOrderAttachmentRepository } from './modules/orders/orderAttachment.repository.js';
import { createOrderAttachmentService } from './modules/orders/orderAttachment.service.js';
import { createOrderController } from './modules/orders/order.controller.js';
import { createOrderRepository } from './modules/orders/order.repository.js';
import { createOrderRouter } from './modules/orders/order.routes.js';
import { createOrderService } from './modules/orders/order.service.js';

export interface CreateAppOptions {
  db: Database.Database;
  config: AppConfig;
  clock?: () => Date;
  logger?: Logger;
  oauthFetch?: OAuthFetch;
  geminiFetch?: GeminiFetch;
}

function buildCorsOptions(allowedOrigins: string[]): CorsOptions {
  const allowAny = allowedOrigins.includes('*');
  return {
    origin: (origin, callback) => {
      if (!origin || allowAny || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  };
}

/** Builds the Express app without listening, so tests can inject their own database and clock. */
export function createApp(options: CreateAppOptions): Express {
  const { db, config } = options;
  const clock = options.clock ?? (() => new Date());
  const logger = options.logger ?? createLogger({ silent: config.nodeEnv === 'test' });

  const repository = createOrderRepository(db);
  const orderService = createOrderService({ repository, clock });
  const orderController = createOrderController(orderService);
  const orderAttachmentService = createOrderAttachmentService({
    orders: repository,
    attachments: createOrderAttachmentRepository(db),
    clock,
  });
  const orderAttachmentController = createOrderAttachmentController({
    service: orderAttachmentService,
    maxUploadBytes: config.documentExtraction.maxUploadBytes,
  });
  const documentExtractionService = createDocumentExtractionService({
    config: config.documentExtraction,
    fetchImpl: options.geminiFetch,
  });
  const documentExtractionController = createDocumentExtractionController({
    service: documentExtractionService,
    maxUploadBytes: config.documentExtraction.maxUploadBytes,
  });
  const extractRateLimiter = createRateLimiter(config.rateLimit, config.rateLimit.extractMax);
  const authService = config.auth
    ? createAuthService({ config: config.auth, users: createUserRepository(db), clock })
    : null;
  const requireAuth = createRequireAuth(config, authService);
  const oauthService = createOAuthService({
    config: config.oauth,
    jwtSecret: config.auth?.jwtSecret ?? null,
    fetchImpl: options.oauthFetch,
  });
  const oauthController = createOAuthController({
    oauthService,
    authService,
    frontendUrl: config.oauth.frontendUrl,
  });

  const app = express();
  app.disable('x-powered-by');
  app.use(createRequestLogger(logger));
  app.use(helmet());
  app.use(cors(buildCorsOptions(config.corsOrigins)));
  app.use('/api', createRateLimiter(config.rateLimit, config.rateLimit.max));
  app.use(express.json({ limit: config.jsonBodyLimit }));

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.use('/api/auth/oauth', createOAuthRouter({ controller: oauthController }));

  if (authService) {
    const authController = createAuthController(authService);
    const loginRateLimiter = createRateLimiter(config.rateLimit, config.rateLimit.loginMax);
    const registerRateLimiter = createRateLimiter(config.rateLimit, config.rateLimit.registerMax);
    app.use(
      '/api/auth',
      createAuthRouter({
        loginHandler: authController.login,
        loginRateLimiter,
        registerHandler: authController.register,
        registerRateLimiter,
      }),
    );
  }

  app.use(
    '/api/orders',
    createOrderRouter({
      controller: orderController,
      attachments: orderAttachmentController,
      extractDocument: documentExtractionController.extract,
      extractRateLimiter,
      maxUploadBytes: config.documentExtraction.maxUploadBytes,
      requireAuth,
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
