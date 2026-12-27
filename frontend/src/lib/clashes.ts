import { loadAll, spanOf } from './calendar';
import { isOver, type Job } from './jobs';

/** A time and the people who would be busy then. */
export interface Booking {
  /** The job itself, if it exists already. */
  id?: string;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  assignedEmployeeId: string | null;
  contractorId: string | null;
}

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
    const who = [
      job.assignedEmployeeId && job.assignedEmployeeId === booking.assignedEmployeeId && (job.assignedEmployeeName ?? 'The employee'),
      job.contractorId && job.contractorId === booking.contractorId && (job.contractorName ?? 'The contractor'),
    ].filter(Boolean);
    return who.length > 0 ? [{ job, who: who.join(' and ') }] : [];
  });
}

export async function findClashes(booking: Booking): Promise<Clash[]> {
  const span = spanOf(booking);
  if (!span) return [];
  // The API reads a job with one time as being at that moment only, so look an hour further.
  const between = { scheduledFrom: new Date(span.start - HOUR).toISOString(), scheduledTo: new Date(span.end + HOUR).toISOString() };
  const lists = await Promise.all(
    (['assignedEmployeeId', 'contractorId'] as const).map((field) => {
      const person = booking[field];
      return person ? loadAll<Job>(`/jobs?${new URLSearchParams({ ...between, [field]: person })}`) : [];
    }),
  );
  const jobs = new Map(lists.flat().map((job) => [job.id, job]));
  return clashesAmong(booking, [...jobs.values()]);
}
