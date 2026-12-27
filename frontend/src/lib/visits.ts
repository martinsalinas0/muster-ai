import { ApiError, api } from './api';
import { isOver, type JobStatus } from './jobs';
import { messageFor } from './messages';

const DAY = 86_400_000;

export interface Visit {
  status: JobStatus;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  visitEmailedAt?: string | null;
  visitEmailedStart?: string | null;
  visitEmailedEnd?: string | null;
}

/** The words on the button that emails the visit, or null when there is nothing to tell. */
export function visitEmailLabel(visit: Visit, now = Date.now()): string | null {
  const { status, scheduledStart: start, scheduledEnd: end } = visit;
  if (!start || status === 'completed' || Date.parse(end ?? start) < now) return null;
  if (status === 'cancelled') {
    // The emailed times are emptied once the customer has been told.
    return visit.visitEmailedAt && !visit.visitEmailedStart ? null : 'Email that it is cancelled';
  }
  if (!visit.visitEmailedStart) return 'Email the visit time';
  const same = visit.visitEmailedStart === start && (visit.visitEmailedEnd ?? null) === end;
  return same ? 'Email the time again' : 'Email the new time';
}

/** Offered from the day before, so nobody presses it for a visit weeks away. */
export const canBeOnTheWay = ({ status, scheduledStart }: Visit, now = Date.now()) =>
  !isOver(status) && (!scheduledStart || Date.parse(scheduledStart) <= now + DAY);

export const emailCustomer = <T>(jobId: string, kind: 'visit' | 'on_the_way') =>
  api.request<T>('POST', `/jobs/${jobId}/email`, {
    kind,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  });

/** The daily limit has its own words: waiting a few minutes would not help. */
export const emailProblem = (err: unknown) =>
  err instanceof ApiError && err.code === 'RATE_LIMITED' ? err.message : messageFor(err);
