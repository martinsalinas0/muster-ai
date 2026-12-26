import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors.ts';

interface ErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

function send(res: Parameters<ErrorRequestHandler>[2], status: number, error: ErrorBody) {
  res.status(status).json({ success: false, error });
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  send(res, 404, { code: 'NOT_FOUND', message: 'Route not found' });
};

function isPgError(err: unknown): err is { code: string; constraint?: string } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    typeof (err as { code: unknown }).code === 'string' &&
    /^[0-9A-Z]{5}$/.test((err as { code: string }).code) &&
    'severity' in err
  );
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (res.headersSent) {
    res.end();
    return;
  }

  if (err instanceof AppError) {
    const body: ErrorBody = { code: err.code, message: err.message };
    if (err.details !== undefined) body.details = err.details;
    send(res, err.status, body);
    return;
  }

  if (err instanceof ZodError) {
    send(res, 400, {
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return;
  }

  // Errors raised by body-parser (malformed JSON, oversized payloads).
  const type = (err as { type?: unknown }).type;
  if (type === 'entity.parse.failed') {
    send(res, 400, { code: 'INVALID_JSON', message: 'Malformed JSON body' });
    return;
  }
  if (type === 'entity.too.large') {
    send(res, 413, { code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' });
    return;
  }
  const status = (err as { status?: unknown }).status;
  if (typeof type === 'string' && typeof status === 'number' && status >= 400 && status < 500) {
    send(res, status, { code: 'BAD_REQUEST', message: 'Invalid request' });
    return;
  }

  if (isPgError(err)) {
    if (err.code === '23505') {
      send(res, 409, { code: 'CONFLICT', message: 'A record with these values already exists' });
      return;
    }
    if (err.code === '23503') {
      send(res, 409, { code: 'CONFLICT', message: 'The record is referenced by or references another record' });
      return;
    }
    // 22021: text PostgreSQL cannot store, such as a NUL character.
    // 22023: a parameter it does not know, such as a time zone.
    if (['22P02', '22007', '22008', '22021', '22023'].includes(err.code)) {
      send(res, 400, { code: 'BAD_REQUEST', message: 'Invalid input value' });
      return;
    }
  }

  console.error('Unhandled error', err);
  send(res, 500, { code: 'INTERNAL_ERROR', message: 'Internal server error' });
};
