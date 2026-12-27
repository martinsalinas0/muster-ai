import { loadAll, parseDate, spanOf } from './calendar';
import type { Booking } from './clashes';
import { dayFromNow, formatDate } from './invoices';
import { isOver, type Job } from './jobs';

/** When an employee or contractor is away. Never why. */
export interface DaysOff {
  id: string;
  employeeId: string | null;
  contractorId: string | null;
  personName: string;
  /** Dates without a time, such as 2027-01-31. Both days are included. */
  startsOn: string;
  endsOn: string;
}

type Dates = Pick<DaysOff, 'startsOn' | 'endsOn'>;

export const datesText = ({ startsOn, endsOn }: Dates) =>
  startsOn === endsOn ? formatDate(startsOn) : `${formatDate(startsOn)} to ${formatDate(endsOn)}`;

export const awayText = (off: DaysOff) => `${off.personName} is away ${datesText(off)}`;

const dayOf = (time: number) => dayFromNow(0, new Date(time));

/** The days between two moments. The second one, often midnight, is not included. */
export const daysBetween = (from: Date, to: Date) => ({ from: dayOf(from.getTime()), to: dayOf(to.getTime() - 1) });

export const daysOffPath = (query: Partial<Record<'from' | 'to' | 'employeeId' | 'contractorId', string>>) =>
  `/days-off?${new URLSearchParams(query)}`;

/** The days a job takes, or null without a time. */
export function daysOf(booking: Pick<Booking, 'scheduledStart' | 'scheduledEnd'>) {
  const span = spanOf(booking);
  return span && daysBetween(new Date(span.start), new Date(Math.max(span.end, span.start + 1)));
}

/** Who on the job is away on one of its days, in words. */
export async function findAway(booking: Booking): Promise<string[]> {
  const days = daysOf(booking);
  if (!days) return [];
  const lists = await Promise.all([
    booking.assignedEmployeeId ? loadAll<DaysOff>(daysOffPath({ ...days, employeeId: booking.assignedEmployeeId })) : [],
    booking.contractorId ? loadAll<DaysOff>(daysOffPath({ ...days, contractorId: booking.contractorId })) : [],
  ]);
  return lists.flat().map(awayText);
}

/** How many unfinished jobs someone already has on their days off. */
export async function jobsDuring({ employeeId, contractorId, startsOn, endsOn }: DaysOff): Promise<number> {
  const until = parseDate(endsOn)!;
  until.setDate(until.getDate() + 1);
  const jobs = await loadAll<Job>(
    `/jobs?${new URLSearchParams({
      scheduledFrom: parseDate(startsOn)!.toISOString(),
      scheduledTo: until.toISOString(),
      ...(employeeId ? { assignedEmployeeId: employeeId } : { contractorId: contractorId! }),
    })}`,
  );
  return jobs.filter(({ status }) => !isOver(status)).length;
}

/** Days off on the calendar, as whole days. */
export interface CalendarAway {
  away: DaysOff;
  start: Date;
  /** Midnight after the last day. */
  end: Date;
  allDay: true;
}

/** Those of one person, or of everyone when `person` is empty. */
export const visibleAway = (list: DaysOff[], person: string): CalendarAway[] =>
  list
    .filter((off) => !person || off.employeeId === person || off.contractorId === person)
    .map((away) => {
      const end = parseDate(away.endsOn)!;
      end.setDate(end.getDate() + 1);
      return { away, start: parseDate(away.startsOn)!, end, allDay: true };
    });

/** Turns the form into the dates to save, or into messages by field. */
export function readDaysOffForm(values: Record<string, string>): { dates: Dates } | { errors: Record<string, string> } {
  const { startsOn = '', endsOn = '' } = values;
  if (!startsOn) return { errors: { startsOn: 'Choose the first day' } };
  const dates = { startsOn, endsOn: endsOn || startsOn };
  if (dates.endsOn < startsOn) return { errors: { endsOn: 'The last day is before the first' } };
  if ((Date.parse(dates.endsOn) - Date.parse(startsOn)) / 86_400_000 >= 366) return { errors: { endsOn: 'Choose at most a year' } };
  return { dates };
}
