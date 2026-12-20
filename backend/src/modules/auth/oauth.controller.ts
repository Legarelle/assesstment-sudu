import type { RequestHandler, Response } from 'express';
import { NotFoundError } from '../../errors.js';
import type { AuthService } from './auth.service.js';
import { isOAuthProviderId, OAuthFlowError, type OAuthService } from './oauth.service.js';

export interface OAuthController {
  status: RequestHandler;
  start: RequestHandler;
  callback: RequestHandler;
}

function readQueryString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function createOAuthController(dependencies: {
  oauthService: OAuthService;
  authService: AuthService | null;
  frontendUrl: string;
}): OAuthController {
  const { oauthService, authService } = dependencies;
  const frontendBase = dependencies.frontendUrl.replace(/\/+$/, '');

  function redirectError(res: Response, code: string): void {
    res.redirect(302, `${frontendBase}/?oauth_error=${encodeURIComponent(code)}`);
  }

  function providerFromParam(raw: unknown): string | null {
    const value = Array.isArray(raw) ? raw[0] : raw;
    return typeof value === 'string' ? value : null;
  }

  return {
    status: (_req, res) => {
      res.status(200).json({ data: oauthService.status() });
    },

    start: (req, res, next) => {
      const provider = providerFromParam(req.params.provider);
      if (!provider || !isOAuthProviderId(provider)) {
        next(new NotFoundError('Sign-in provider was not found.'));
        return;
      }
      if (!oauthService.isConfigured(provider) || !authService) {
        redirectError(res, `${provider}_unavailable`);
        return;
      }
      try {
        res.redirect(302, oauthService.buildAuthorizeUrl(provider));
      } catch (error) {
        if (error instanceof OAuthFlowError) {
          redirectError(res, error.code);
          return;
        }
        next(error);
      }
    },

    callback: async (req, res, next) => {
      const provider = providerFromParam(req.params.provider);
      if (!provider || !isOAuthProviderId(provider)) {
        next(new NotFoundError('Sign-in provider was not found.'));
        return;
      }
      try {
        const profile = await oauthService.completeCallback(provider, {
          code: readQueryString(req.query.code),
          state: readQueryString(req.query.state),
          error: readQueryString(req.query.error),
        });
        if (!authService) {
          redirectError(res, 'not_configured');
          return;
        }
        const result = await authService.loginWithProvider({
          provider,
          providerSubject: profile.providerSubject,
          email: profile.email,
          usernameHint: profile.usernameHint,
        });
        res.redirect(302, `${frontendBase}/#oauth_token=${encodeURIComponent(result.token)}`);
      } catch (error) {
        if (error instanceof OAuthFlowError) {
          redirectError(res, error.code);
          return;
        }
        next(error);
      }
    },
  };
}
