import { repeatText, type CrewMember, type Job, type Repeat } from './jobs';

/** What the job form holds: the API's field names, with every value as text. */
const FIELDS = [
  'title',
  'customerId',
  'assignedEmployeeId',
  'contractorId',
  'crew',
  'scheduledStart',
  'scheduledEnd',
  'placeId',
  'serviceAddress',
  'amountCents',
  'description',
  'status',
  'repeat',
  'callbackOfId',
] as const;
type FieldName = (typeof FIELDS)[number];
export type JobValues = Record<FieldName, string>;

type Member = Pick<CrewMember, 'kind' | 'id'>;
type BodyValue = string | number | null | Repeat | Member[];
export type JobBody = Partial<Record<FieldName, BodyValue>>;

/** The crew as the form holds it, such as "employee:1 contractor:2". */
export const crewText = (crew: Member[]) => crew.map(({ kind, id }) => `${kind}:${id}`).join(' ');

const readCrew = (text: string): Member[] =>
  text.split(' ').flatMap((each) => {
    const [kind, id] = each.split(':');
    return id && (kind === 'employee' || kind === 'contractor') ? [{ kind, id }] : [];
  });

/** Everyone a job form names, once each. */
export function peopleIn(values: Record<string, string | undefined>): Member[] {
  const people: Member[] = [
    ...(values.assignedEmployeeId ? [{ kind: 'employee' as const, id: values.assignedEmployeeId }] : []),
    ...(values.contractorId ? [{ kind: 'contractor' as const, id: values.contractorId }] : []),
    ...readCrew(values.crew ?? ''),
  ];
  return people.filter(({ id }, i) => people.findIndex((other) => other.id === id) === i);
}

/** A rhythm as the form holds it, such as "3 month". Empty for a job that does not repeat. */
const repeatValue = (repeat: Repeat | null | undefined) => (repeat ? `${repeat.every} ${repeat.unit}` : '');

const RHYTHMS = ['1 week', '2 week', '1 month', '3 month', '6 month', '1 year'];

/** The choices of the form, with the job's own if it is a different one. */
export function repeatChoices(job?: Job): { value: string; label: string }[] {
  const own = repeatValue(job?.repeat);
  const values = own && !RHYTHMS.includes(own) ? [...RHYTHMS, own] : RHYTHMS;
  return values.map((value) => ({ value, label: repeatText(readRepeat(value)!) }));
}

function readRepeat(value: string): Repeat | null {
  const match = /^(\d{1,2}) (week|month|year)$/.exec(value);
  if (!match) return null;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  return { every: Number(match[1]), unit: match[2] as Repeat['unit'], timeZone };
}

// The API stores cents in a 32-bit integer.
const MAX_CENTS = 2_147_483_647;

/** Reads a typed price digit by digit, so no cent is lost. Null means blank. */
export function parsePrice(text: string): { cents: number | null } | { error: string } {
  const typed = text.trim();
  if (typed === '') return { cents: null };
  const match = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d{0,2}))?$/.exec(typed);
  const whole = match?.[1] ?? '';
  const part = match?.[2] ?? '';
  if (!match || whole + part === '') return { error: 'Enter an amount like 149.99' };
  const cents = Number(whole.replaceAll(',', '') || '0') * 100 + Number(part.padEnd(2, '0'));
  if (cents > MAX_CENTS) return { error: 'This amount is too large' };
  return { cents };
}

export const priceText = (cents: number | null) =>
  cents === null ? '' : `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

/** An ISO time as a date input shows it, in the device's time zone. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, '0');
  const year = String(d.getFullYear()).padStart(4, '0');
  return `${year}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** The reverse. A date and time without a zone is read as the device's own. */
export const fromLocalInput = (text: string) => (text ? new Date(text).toISOString() : null);

/** The latest time the inputs take, so that a year has four digits. */
export const LATEST_TIME = '9999-12-31T23:59';

// Read as UTC, so a change of the clocks does not change the length someone sees.
const wallTime = (local: string) => Date.parse(`${local}Z`);

/** How long a job takes, from what the time inputs hold, or null without a sensible answer. */
export function lengthBetween(start: string, end: string): number | null {
  const length = wallTime(end) - wallTime(start);
  return length >= 0 ? length : null;
}

/** The end after the start moves: just as long after it. */
export function moveEnd(start: string, end: string, length: number | null): string {
  if (!start || !end || length === null) return end;
  const moved = new Date(wallTime(start) + length).toISOString().slice(0, 16);
  return moved <= LATEST_TIME && /^\d{4}-/.test(moved) ? moved : end;
}

export function jobValues(job?: Job): JobValues {
  return {
    title: job?.title ?? '',
    customerId: job?.customerId ?? '',
    assignedEmployeeId: job?.assignedEmployeeId ?? '',
    contractorId: job?.contractorId ?? '',
    crew: crewText(job?.crew ?? []),
    scheduledStart: toLocalInput(job?.scheduledStart ?? null),
    scheduledEnd: toLocalInput(job?.scheduledEnd ?? null),
    placeId: job?.placeId ?? '',
    serviceAddress: job?.serviceAddress ?? '',
    amountCents: priceText(job?.amountCents ?? null),
    description: job?.description ?? '',
    status: job?.status ?? 'new',
    repeat: repeatValue(job?.repeat),
    callbackOfId: job?.callbackOfId ?? '',
  };
}

/** What a return visit starts with. It costs the customer nothing unless someone changes that. */
export const callbackValues = (first: Job): Partial<JobValues> => ({
  title: `Return visit: ${first.title}`.slice(0, 200),
  serviceAddress: first.serviceAddress ?? '',
  amountCents: '0.00',
  callbackOfId: first.id,
});

const tidy = (text: string | undefined) => (text ?? '').replaceAll('\r\n', '\n').trim();

/**
 * Turns the submitted form into an API request, or into messages by field.
 * When editing, the request holds only what changed, so it does not undo
 * someone else's changes to other fields. It may then be empty.
 */
export function readJobForm(
  submitted: Record<string, string>,
  job?: Job,
): { body: JobBody } | { errors: Record<string, string> } {
  const before = jobValues(job);
  const values = {} as JobValues;
  for (const name of FIELDS) values[name] = tidy(submitted[name]);
  const changed = (name: FieldName) => values[name] !== tidy(before[name]);

  const errors: Record<string, string> = {};
  if (!values.title) errors.title = 'Enter a title';
  if (!values.customerId) errors.customerId = 'Choose a customer';

  const price = parsePrice(values.amountCents);
  if ('error' in price) errors.amountCents = price.error;

  // An untouched time keeps its seconds, which the input does not show.
  const time = (name: 'scheduledStart' | 'scheduledEnd') =>
    changed(name) ? fromLocalInput(values[name]) : (job?.[name] ?? null);
  const start = time('scheduledStart');
  const end = time('scheduledEnd');
  if (start && end && new Date(end) < new Date(start)) errors.scheduledEnd = 'The end is before the start';
  const repeat = readRepeat(values.repeat);
  if (repeat && !start) errors.scheduledStart = 'A job that repeats needs a start';

  if (Object.keys(errors).length > 0) return { errors };

  const all: Record<FieldName, BodyValue> = {
    title: values.title,
    customerId: values.customerId,
    assignedEmployeeId: values.assignedEmployeeId || null,
    contractorId: values.contractorId || null,
    crew: readCrew(values.crew).filter(({ id }) => id !== values.assignedEmployeeId && id !== values.contractorId),
    scheduledStart: start,
    scheduledEnd: end,
    placeId: values.placeId || null,
    serviceAddress: values.serviceAddress || null,
    amountCents: 'cents' in price ? price.cents : null,
    description: values.description || null,
    status: values.status,
    repeat,
    callbackOfId: values.callbackOfId || null,
  };
  if (!job) return { body: all };

  const body: JobBody = {};
  for (const name of FIELDS) {
    // "20" and "20.00" are the same price.
    const differs = name === 'amountCents' ? all.amountCents !== job.amountCents : changed(name);
    if (differs) body[name] = all[name];
  }
  // Otherwise the API takes the new place's own address.
  if (body.placeId) body.serviceAddress = all.serviceAddress;
  return { body };
}

/** Reads a form that holds only a job's people or only its times. A new job that gets a start is scheduled. */
export function readQuickEdit(submitted: Record<string, string>, job: Job) {
  const status = job.status === 'new' && submitted.scheduledStart ? 'scheduled' : job.status;
  return readJobForm({ ...jobValues(job), ...submitted, status }, job);
}
