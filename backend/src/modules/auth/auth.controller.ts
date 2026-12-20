import type { RequestHandler } from 'express';
import { z } from 'zod';
import { ValidationError, type ErrorDetail } from '../../errors.js';
import type { AuthService } from './auth.service.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_PATTERN = /^[A-Za-z0-9._-]+$/;

export const loginSchema = z.object({
  username: z.string().trim().min(1),
  password: z.string().min(1),
});

export const registerSchema = z.object({
  username: z
    .string({ message: 'Username is required.' })
    .trim()
    .min(1, { message: 'Username is required.' })
    .min(3, { message: 'Username must be 3-30 characters.' })
    .max(30, { message: 'Username must be 3-30 characters.' })
    .regex(USERNAME_PATTERN, {
      message: 'Username can only contain letters, numbers, dots, dashes, and underscores.',
    }),
  email: z
    .string({ message: 'Email is required.' })
    .trim()
    .min(1, { message: 'Email is required.' })
    .max(254, { message: 'Email must be 254 characters or fewer.' })
    .refine((value) => EMAIL_PATTERN.test(value), { message: 'Enter a valid email address.' }),
  password: z
    .string({ message: 'Password is required.' })
    .min(8, { message: 'Password must be at least 8 characters.' })
    .max(72, { message: 'Password must be 72 characters or fewer.' }),
});

export function mapLoginIssues(error: z.ZodError): ErrorDetail[] {
  const details: ErrorDetail[] = [];
  for (const issue of error.issues) {
    const field = issue.path[0] === 'username' ? 'username' : 'password';
    if (details.some((detail) => detail.field === field)) continue;
    details.push({
      field,
      message: field === 'username' ? 'Username is required.' : 'Password is required.',
    });
  }
  return details;
}

export function mapRegisterIssues(error: z.ZodError): ErrorDetail[] {
  const details: ErrorDetail[] = [];
  for (const issue of error.issues) {
    const rawField = issue.path[0];
    if (rawField !== 'username' && rawField !== 'email' && rawField !== 'password') {
      if (!details.some((detail) => detail.field === 'body')) {
        details.push({ field: 'body', message: 'Request body must be a JSON object.' });
      }
      continue;
    }
    if (details.some((detail) => detail.field === rawField)) continue;
    const requiredMessage =
      rawField === 'username'
        ? 'Username is required.'
        : rawField === 'email'
          ? 'Email is required.'
          : 'Password is required.';
    details.push({
      field: rawField,
      message: issue.code === 'invalid_type' ? requiredMessage : issue.message,
    });
  }
  return details;
}

export function createAuthController(authService: AuthService): {
  login: RequestHandler;
  register: RequestHandler;
} {
  return {
    login: async (req, res) => {
      const parsed = loginSchema.safeParse(req.body as unknown);
      if (!parsed.success) throw new ValidationError(mapLoginIssues(parsed.error));
      const result = await authService.login(parsed.data.username, parsed.data.password);
      res.status(200).json({ data: result });
    },

    register: async (req, res) => {
      const parsed = registerSchema.safeParse(req.body as unknown);
      if (!parsed.success) throw new ValidationError(mapRegisterIssues(parsed.error));
      if (Buffer.byteLength(parsed.data.password, 'utf8') > 72) {
        throw new ValidationError([
          { field: 'password', message: 'Password must be 72 bytes or fewer.' },
        ]);
      }
      const result = await authService.register(parsed.data);
      res.status(201).json({ data: result });
    },
  };
}
