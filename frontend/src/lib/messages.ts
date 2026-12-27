import { ApiError } from './api';

/** What to tell the person when a request fails. */
export function messageFor(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Something went wrong. Try again.';
  switch (err.code) {
    case 'NETWORK':
      return 'Cannot reach Muster. Check your connection and try again.';
    case 'RATE_LIMITED':
      return 'Too many tries. Wait a few minutes and try again.';
    case 'ACCOUNT_DISABLED':
      return 'This account has been deactivated. Contact your company to turn it back on.';
    case 'VALIDATION_ERROR':
      return 'Check the highlighted fields.';
    case 'INVALID_REFERENCE':
      return 'Something you chose no longer exists. Choose again.';
    case 'INVALID_PASSWORD':
      return 'Your current password is not right.';
    case 'EMAIL_FAILED':
      return 'The email could not be sent. Check the address and try again.';
    case 'PHOTOS_NOT_SET_UP':
      return 'Photos and files are not set up yet.';
    case 'PHOTO_STORAGE_FAILED':
      return 'Photos and files cannot be reached right now. Try again in a moment.';
    case 'PAYLOAD_TOO_LARGE':
      return 'This is too large to send.';
    case 'INTERNAL_ERROR':
      return 'Something went wrong on our side. Try again.';
    default:
      return err.message;
  }
}
