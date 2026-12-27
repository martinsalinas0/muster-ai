import { ApiError, api } from './api';
import { findClashes, type Booking, type Clash } from './clashes';
import { findAway } from './days-off';
import { fromLocalInput, peopleIn, type JobBody } from './job-form';
import { paperProblems } from './papers';
import type { Person } from './people';

/** What a person should know before saving who does a job and when. Never stops them. */
export interface Warnings {
  clashes: Clash[];
  /** Papers of the job's contractors that will have run out. */
  expired: string[];
  /** Who is away then, in words. */
  away: string[];
}

export const NO_WARNINGS: Warnings = { clashes: [], expired: [], away: [] };
export const hasWarnings = ({ clashes, expired, away }: Warnings) => clashes.length > 0 || expired.length > 0 || away.length > 0;

/** The time and people in a job form. */
export const bookingOf = (values: Record<string, string | undefined>, id?: string): Booking => ({
  id,
  scheduledStart: fromLocalInput(values.scheduledStart ?? ''),
  scheduledEnd: fromLocalInput(values.scheduledEnd ?? ''),
  people: peopleIn(values),
});

const changesWork = (body: JobBody) => ['scheduledStart', 'scheduledEnd', 'contractorId', 'crew'].some((name) => name in body);

/** `body` is what changes, and `values` the whole form. */
export async function findWarnings(body: JobBody, values: Record<string, string | undefined>, id?: string): Promise<Warnings> {
  const booking = bookingOf(values, id);
  const [clashes, away, expired] = await Promise.all([
    findClashes(booking),
    findAway(booking),
    changesWork(body)
      ? Promise.all(
          booking.people
            .filter(({ kind }) => kind === 'contractor')
            .map(({ id: contractorId }) => findExpired(contractorId, values.scheduledEnd || values.scheduledStart || '')),
        )
      : [],
  ]);
  return { clashes, expired: expired.flat(), away };
}

/** Which of the contractor's papers will have run out by the job. */
async function findExpired(contractorId: string, time: string): Promise<string[]> {
  try {
    const { name, expiries = [] } = await api.request<Person>('GET', `/contractors/${contractorId}`);
    return paperProblems(expiries, time.slice(0, 10) || null).map((problem) => `${name}: ${problem}`);
  } catch (err) {
    // Deleted meanwhile: saving says so.
    if (err instanceof ApiError && err.status === 404) return [];
    throw err;
  }
}
