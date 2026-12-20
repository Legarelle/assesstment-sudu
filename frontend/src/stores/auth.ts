import { defineStore } from 'pinia';
import { loginRequest, registerRequest, type RegisterInput } from '../api/auth';
import { ApiError, getAuthToken, setAuthToken } from '../api/client';
import { decodeJwtSubject } from '../utils/jwt';

export type AuthStatus = 'checking' | 'login-required' | 'authenticated' | 'not-required';

export interface RegisterFieldErrors {
  username?: string;
  email?: string;
  password?: string;
}

export type RegisterOutcome =
  { ok: true } | { ok: false; message: string; fieldErrors: RegisterFieldErrors };

export const useAuthStore = defineStore('auth', {
  state: () => {
    const restoredToken = getAuthToken();
    return {
      status: (restoredToken ? 'authenticated' : 'checking') as AuthStatus,
      username: restoredToken ? decodeJwtSubject(restoredToken) : null,
      error: null as string | null,
      isLoggingIn: false,
      isRegistering: false,
    };
  },

  getters: {
    isAuthenticated: (state): boolean => state.status === 'authenticated',
  },

  actions: {
    async login(username: string, password: string): Promise<boolean> {
      if (this.isLoggingIn) return false;
      this.isLoggingIn = true;
      this.error = null;
      try {
        const result = await loginRequest(username, password);
        setAuthToken(result.token);
        this.username = decodeJwtSubject(result.token) ?? username.trim();
        this.status = 'authenticated';
        return true;
      } catch (error) {
        this.error =
          error instanceof ApiError ? error.message : 'Unable to sign in. Please try again.';
        return false;
      } finally {
        this.isLoggingIn = false;
      }
    },

    async register(input: RegisterInput): Promise<RegisterOutcome> {
      if (this.isRegistering) {
        return { ok: false, message: 'Registration is already in progress.', fieldErrors: {} };
      }
      this.isRegistering = true;
      try {
        const result = await registerRequest(input);
        setAuthToken(result.token);
        this.username = result.user.username;
        this.status = 'authenticated';
        this.error = null;
        return { ok: true };
      } catch (error) {
        if (error instanceof ApiError) {
          const fieldErrors: RegisterFieldErrors = {};
          for (const detail of error.details) {
            if (
              detail.field === 'username' ||
              detail.field === 'email' ||
              detail.field === 'password'
            ) {
              if (!fieldErrors[detail.field]) fieldErrors[detail.field] = detail.message;
            }
          }
          if (error.code === 'USERNAME_TAKEN') fieldErrors.username = error.message;
          if (error.code === 'EMAIL_TAKEN') fieldErrors.email = error.message;
          const hasFieldErrors = Object.keys(fieldErrors).length > 0;
          const bodyError = error.details.find((detail) => detail.field === 'body')?.message;
          return {
            ok: false,
            message: hasFieldErrors ? '' : (bodyError ?? error.message),
            fieldErrors,
          };
        }
        return {
          ok: false,
          message: 'Unable to create the account. Please try again.',
          fieldErrors: {},
        };
      } finally {
        this.isRegistering = false;
      }
    },

    /** Completes a social sign-in redirect: stores the issued JWT and marks the session signed in. */
    completeOAuth(token: string): void {
      setAuthToken(token);
      this.username = decodeJwtSubject(token);
      this.status = 'authenticated';
      this.error = null;
    },

    clearError(): void {
      this.error = null;
    },

    requireLogin(message: string | null = null): void {
      setAuthToken(null);
      this.status = 'login-required';
      this.username = null;
      this.error = message;
    },

    sessionExpired(): void {
      this.requireLogin('Your session has expired. Please sign in again.');
    },

    setNotRequired(): void {
      setAuthToken(null);
      this.status = 'not-required';
      this.username = null;
      this.error = null;
    },

    logout(): void {
      this.requireLogin();
    },
  },
});
