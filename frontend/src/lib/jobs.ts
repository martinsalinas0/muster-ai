export const JOB_STATUSES = ['new', 'scheduled', 'in_progress', 'completed', 'cancelled'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const statusNames: Record<JobStatus, string> = {
  new: 'New',
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const isOver = (status: JobStatus) => status === 'completed' || status === 'cancelled';

/** How often a job comes back, in the time zone it was planned in. */
export interface Repeat {
  every: number;
  unit: 'week' | 'month' | 'year';
  timeZone: string;
}

/** Such as "Every week" or "Every 3 months". */
export const repeatText = ({ every, unit }: Pick<Repeat, 'every' | 'unit'>) =>
  every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`;

/** A job as owners and employees see it. Dates are ISO strings. */
export interface Job {
  id: string;
  customerId: string;
  customerName: string | null;
  contractorId: string | null;
  contractorName: string | null;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  title: string;
  description: string | null;
  status: JobStatus;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  serviceAddress: string | null;
  amountCents: number | null;
  completedAt: string | null;
  repeat: Repeat | null;
  /** The visit after this one, once this one is over. */
  nextJobId: string | null;
  /** When the customer was last emailed about the visit, and the times that email gave. */
  visitEmailedAt: string | null;
  visitEmailedStart: string | null;
  visitEmailedEnd: string | null;
  /** Contractors get this one too. */
  onTheWayEmailedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * A job as anyone may get it. Which optional fields are there depends on the
 * role: a contractor gets the customer's name and phone but no price, and a
 * customer gets the price and the names of who is coming.
 */
export type SharedJob = Omit<Job, StaffField> &
  Partial<Pick<Job, StaffField>> & {
    // For contractors, and only what the company has switched on.
    customerPhone?: string | null;
    customerEmail?: string | null;
    customerAddress?: string | null;
  };
type StaffField =
  | 'amountCents'
  | 'customerName'
  | 'contractorName'
  | 'assignedEmployeeName'
  | 'repeat'
  | 'nextJobId'
  | 'visitEmailedAt'
  | 'visitEmailedStart'
  | 'visitEmailedEnd'
  | 'onTheWayEmailedAt';

/** Who does the job, or an empty string. */
export const workersOf = (job: Pick<SharedJob, 'assignedEmployeeName' | 'contractorName'>) =>
  [job.assignedEmployeeName, job.contractorName].filter(Boolean).join(', ');

export interface Page<T> {
  items: T[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface JobFilters {
  search: string;
  status: JobStatus | '';
  page: number;
}

/** Reads the filters from a page address, ignoring anything that makes no sense. */
export function readJobFilters(params: { get(name: string): string | null }): JobFilters {
  const page = params.get('page') ?? '';
  const status = params.get('status') as JobStatus | null;
  return {
    search: (params.get('search') ?? '').trim().slice(0, 200),
    status: status && JOB_STATUSES.includes(status) ? status : '',
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

/** The filters as a query string, for the page address and for the API. */
export function jobQuery({ search, status, page }: JobFilters): string {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (status) params.set('status', status);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query && `?${query}`;
}

const day = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const dayAndTime = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export const formatDay = (iso: string) => day.format(new Date(iso));
export const formatTime = (iso: string) => dayAndTime.format(new Date(iso));
export const formatMoney = (cents: number) => dollars.format(cents / 100);

/** The schedule in the device's own time zone, or null if there is none. */
export function formatSchedule(start: string | null, end: string | null): string | null {
  if (start && end) return dayAndTime.formatRange(new Date(start), new Date(end));
  if (start) return dayAndTime.format(new Date(start));
  if (end) return `By ${dayAndTime.format(new Date(end))}`;
  return null;
}
