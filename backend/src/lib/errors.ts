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

// 400 rather than 401: the session is fine, so a client must not try to refresh it.
export const invalidPassword = () => new AppError(400, 'INVALID_PASSWORD', 'Current password is incorrect');

export const invalidResetToken = () =>
  new AppError(400, 'INVALID_RESET_TOKEN', 'This reset link is invalid or has expired');

export const invalidEmailLink = () =>
  new AppError(400, 'INVALID_EMAIL_LINK', 'This link is invalid or has expired');

export const invalidInvitation = () =>
  new AppError(400, 'INVALID_INVITATION', 'This invitation is invalid, expired, or already used');

export const tooManyResetLinks = () =>
  new AppError(429, 'RATE_LIMITED', 'Too many reset links were sent to this person; try again in an hour');

export const tooManyEmailLinks = () =>
  new AppError(429, 'RATE_LIMITED', 'Too many links were sent; try again in an hour');

export const tooManyEmails = () =>
  new AppError(429, 'RATE_LIMITED', 'Too many emails were sent to customers today; try again tomorrow');

export const tooManyRequests = () =>
  new AppError(429, 'RATE_LIMITED', 'Too many requests were sent today; try again tomorrow');

export const emailFailed = () => new AppError(502, 'EMAIL_FAILED', 'The email could not be sent');

export const photosNotSetUp = () => new AppError(503, 'PHOTOS_NOT_SET_UP', 'Photos are not set up yet');

export const photoStorageFailed = () =>
  new AppError(502, 'PHOTO_STORAGE_FAILED', 'The photo storage could not be reached');

export const forbidden = (message = 'You do not have permission to perform this action') =>
  new AppError(403, 'FORBIDDEN', message);

export const notFound = (resource = 'Resource') => new AppError(404, 'NOT_FOUND', `${resource} not found`);

export const conflict = (message: string) => new AppError(409, 'CONFLICT', message);

export const invalidReference = (field: string) =>
  new AppError(422, 'INVALID_REFERENCE', `${field} does not reference an existing record`, { field });
