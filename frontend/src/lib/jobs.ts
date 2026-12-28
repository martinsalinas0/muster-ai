export const JOB_STATUSES = ['new', 'scheduled', 'in_progress', 'completed', 'cancelled'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const statusNames: Record<JobStatus, string> = {
  new: 'New',
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

/** Lists that go by more than the status, which the dashboard counts too. */
export const JOB_VIEWS = ['today', 'needs_attention', 'late', 'unassigned', 'problems', 'open', 'completed_this_month'] as const;
export type JobView = (typeof JOB_VIEWS)[number];

export const viewNames: Record<JobView, string> = {
  today: "Today's jobs",
  needs_attention: 'Needs attention',
  late: 'Late',
  unassigned: 'Not assigned',
  problems: 'Problems',
  open: 'Not finished',
  completed_this_month: 'Completed this month',
};

const isView = (text: string): text is JobView => (JOB_VIEWS as readonly string[]).includes(text);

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

/** The place of a job, as staff see it. Its address is the job's own. */
export interface JobPlace {
  label: string;
  isMain: boolean;
  contactName: string | null;
  contactPhone: string | null;
  entryNote: string | null;
}

/** Someone on a job besides its main employee and contractor. */
export interface CrewMember {
  kind: 'employee' | 'contractor';
  id: string;
  name: string;
}

/** A job as owners and employees see it. Dates are ISO strings. */
export interface Job {
  id: string;
  customerId: string;
  customerName: string | null;
  contractorId: string | null;
  contractorName: string | null;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  crew: CrewMember[];
  title: string;
  description: string | null;
  status: JobStatus;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  placeId: string | null;
  place: JobPlace | null;
  serviceAddress: string | null;
  amountCents: number | null;
  completedAt: string | null;
  repeat: Repeat | null;
  /** The visit after this one, once this one is over. */
  nextJobId: string | null;
  /** The earlier job that this return visit puts right. */
  callbackOfId: string | null;
  callbackOfTitle: string | null;
  /** When the customer was last emailed about the visit, and the times that email gave. */
  visitEmailedAt: string | null;
  visitEmailedStart: string | null;
  visitEmailedEnd: string | null;
  /** Contractors get this one too. */
  onTheWayEmailedAt: string | null;
  /** When the customer was last sent the report of what was done. */
  reportEmailedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * A job as anyone may get it. Which optional fields are there depends on the
 * role: a contractor gets the customer's name and phone but no price, and a
 * customer gets the price and the names of who is coming.
 */
export type SharedJob = Omit<Job, StaffField> &
  Partial<Omit<Pick<Job, StaffField>, 'crew' | 'place'>> & {
    /** A customer gets what it is called; a contractor who to call and how to get in. */
    place: Partial<JobPlace> | null;
    /** A customer gets only the names, and a contractor nothing. */
    crew?: { name: string }[];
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
  | 'crew'
  | 'placeId'
  | 'place'
  | 'repeat'
  | 'nextJobId'
  | 'callbackOfId'
  | 'callbackOfTitle'
  | 'visitEmailedAt'
  | 'visitEmailedStart'
  | 'visitEmailedEnd'
  | 'onTheWayEmailedAt'
  | 'reportEmailedAt';

/** Who does the job, or an empty string. */
export const workersOf = (job: Pick<SharedJob, 'assignedEmployeeName' | 'contractorName' | 'crew'>) =>
  [job.assignedEmployeeName, job.contractorName, ...(job.crew ?? []).map(({ name }) => name)].filter(Boolean).join(', ');

/** Everyone on a job, the main ones first. */
export const peopleOn = (
  job: Pick<Job, 'assignedEmployeeId' | 'assignedEmployeeName' | 'contractorId' | 'contractorName' | 'crew'>,
): CrewMember[] => [
  ...(job.assignedEmployeeId ? [{ kind: 'employee' as const, id: job.assignedEmployeeId, name: job.assignedEmployeeName ?? 'The employee' }] : []),
  ...(job.contractorId ? [{ kind: 'contractor' as const, id: job.contractorId, name: job.contractorName ?? 'The contractor' }] : []),
  ...job.crew,
];

export interface Page<T> {
  items: T[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface JobFilters {
  search: string;
  status: JobStatus | JobView | '';
  page: number;
}

/** Reads the filters from a page address, ignoring anything that makes no sense. */
export function readJobFilters(params: { get(name: string): string | null }): JobFilters {
  const page = params.get('page') ?? '';
  const status = params.get('status') as JobStatus | JobView | null;
  return {
    search: (params.get('search') ?? '').trim().slice(0, 200),
    status: status && (isView(status) || JOB_STATUSES.includes(status)) ? status : '',
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

function jobParams({ search, status, page }: JobFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (status) params.set('status', status);
  if (page > 1) params.set('page', String(page));
  return params;
}

const withQuery = (params: URLSearchParams) => (params.size > 0 ? `?${params}` : '');

/** The filters as a query string for the page address. */
export const jobQuery = (filters: JobFilters) => withQuery(jobParams(filters));

/** The same for the API, which needs the time zone to know when today and this month begin. */
export function jobsPath(filters: JobFilters, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  const params = jobParams(filters);
  if (isView(filters.status)) {
    params.delete('status');
    params.set('view', filters.status);
    if (timeZone) params.set('timeZone', timeZone);
  }
  return `/jobs${withQuery(params)}`;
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
