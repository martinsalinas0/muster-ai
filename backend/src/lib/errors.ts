export type ErrorDetails = Record<string, unknown> | unknown[];

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: ErrorDetails | undefined;

  constructor(status: number, code: string, message: string, details?: ErrorDetails) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: ErrorDetails) =>
  new AppError(400, 'BAD_REQUEST', message, details);

export const validationError = (details: ErrorDetails) =>
  new AppError(400, 'VALIDATION_ERROR', 'Request validation failed', details);

export const unauthorized = (message = 'Authentication required') =>
  new AppError(401, 'UNAUTHORIZED', message);

export const accountDisabled = () => new AppError(401, 'ACCOUNT_DISABLED', 'This account has been deactivated');

export const forbidden = (message = 'You do not have permission to perform this action') =>
  new AppError(403, 'FORBIDDEN', message);

export const notFound = (resource = 'Resource') => new AppError(404, 'NOT_FOUND', `${resource} not found`);

export const conflict = (message: string) => new AppError(409, 'CONFLICT', message);

export const invalidReference = (field: string) =>
  new AppError(422, 'INVALID_REFERENCE', `${field} does not reference an existing record`, { field });
