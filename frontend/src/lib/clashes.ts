import { loadAll, spanOf } from './calendar';
import { isOver, peopleOn, type CrewMember, type Job } from './jobs';

/** A time and the people who would be busy then. */
export interface Booking {
  /** The job itself, if it exists already. */
  id?: string;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  people: Pick<CrewMember, 'kind' | 'id'>[];
}

/** The booking that a saved job is. */
export const bookingOfJob = (job: Job): Booking => ({
  id: job.id,
  scheduledStart: job.scheduledStart,
  scheduledEnd: job.scheduledEnd,
  people: peopleOn(job).map(({ kind, id }) => ({ kind, id })),
});

export interface Clash {
  job: Job;
  /** Who is on both jobs. */
  who: string;
}

const HOUR = 3_600_000;

/** The jobs that take one of the same people at the same time. Ending as another starts is fine. */
export function clashesAmong(booking: Booking, jobs: Job[]): Clash[] {
  const span = spanOf(booking);
  if (!span) return [];
  return jobs.flatMap((job) => {
    const other = spanOf(job);
    if (!other || job.id === booking.id || isOver(job.status)) return [];
    if (other.start >= span.end || other.end <= span.start) return [];
    const who = peopleOn(job)
      .filter(({ id }) => booking.people.some((person) => person.id === id))
      .map(({ name }) => name);
    return who.length > 0 ? [{ job, who: who.join(' and ') }] : [];
  });
}

export async function findClashes(booking: Booking): Promise<Clash[]> {
  const span = spanOf(booking);
  if (!span) return [];
  // The API reads a job with one time as being at that moment only, so look an hour further.
  const between = { scheduledFrom: new Date(span.start - HOUR).toISOString(), scheduledTo: new Date(span.end + HOUR).toISOString() };
  const lists = await Promise.all(
    booking.people.map(({ kind, id }) =>
      loadAll<Job>(`/jobs?${new URLSearchParams({ ...between, [kind === 'employee' ? 'assignedEmployeeId' : 'contractorId']: id })}`),
    ),
  );
  const jobs = new Map(lists.flat().map((job) => [job.id, job]));
  return clashesAmong(booking, [...jobs.values()]);
}
