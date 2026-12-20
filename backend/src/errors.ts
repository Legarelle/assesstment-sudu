export type ErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'INVALID_TRANSITION'
  | 'EMAIL_TAKEN'
  | 'USERNAME_TAKEN'
  | 'ORDER_DROPPED'
  | 'ALREADY_DROPPED'
  | 'VALIDATION_ERROR'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'EXTRACTION_UNAVAILABLE'
  | 'EXTRACTION_FAILED'
  | 'INTERNAL_ERROR'
  | 'RATE_LIMITED';

export interface ErrorDetail {
  field: string;
  message: string;
}

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: ErrorDetail[],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Malformed request.') {
    super(400, 'BAD_REQUEST', message);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication is required.') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found.') {
    super(404, 'NOT_FOUND', message);
  }
}

export class InvalidTransitionError extends AppError {
  constructor(message: string) {
    super(409, 'INVALID_TRANSITION', message);
  }
}

export class EmailTakenError extends AppError {
  constructor(message = 'An account with this email already exists.') {
    super(409, 'EMAIL_TAKEN', message);
  }
}

export class UsernameTakenError extends AppError {
  constructor(message = 'That username is already taken.') {
    super(409, 'USERNAME_TAKEN', message);
  }
}

export class OrderDroppedError extends AppError {
  constructor(id: string) {
    super(409, 'ORDER_DROPPED', `Order ${id} is in history and cannot be changed.`);
  }
}

export class AlreadyDroppedError extends AppError {
  constructor(id: string) {
    super(409, 'ALREADY_DROPPED', `Order ${id} is already in history.`);
  }
}

export class ValidationError extends AppError {
  constructor(details: ErrorDetail[], message = 'Request validation failed.') {
    super(422, 'VALIDATION_ERROR', message, details);
  }
}

export class UnsupportedMediaTypeError extends AppError {
  constructor(message = 'Unsupported media type.') {
    super(415, 'UNSUPPORTED_MEDIA_TYPE', message);
  }
}

export class ExtractionUnavailableError extends AppError {
  constructor(
    message = 'AI document extraction is not configured. Add GEMINI_API_KEY to the API environment and restart the server.',
  ) {
    super(503, 'EXTRACTION_UNAVAILABLE', message);
  }
}

export class ExtractionFailedError extends AppError {
  constructor(message = 'The AI service could not read this document. Please try again.') {
    super(502, 'EXTRACTION_FAILED', message);
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests. Please wait and try again.') {
    super(429, 'RATE_LIMITED', message);
  }
}

export function errorBody(error: AppError): {
  error: { code: ErrorCode; message: string; details?: ErrorDetail[] };
} {
  return {
    error: {
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    },
  };
}
