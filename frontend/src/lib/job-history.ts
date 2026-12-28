import { formatMoney, formatTime, repeatText, statusNames, type JobStatus, type Repeat } from './jobs';

export interface HistoryEntry {
  id: string;
  /** Null for a customer who accepted a quote through a private link. */
  byName: string | null;
  action: 'created' | 'repeated' | 'changed' | 'emailed';
  changes: { field: string; from: unknown; to: unknown }[];
  createdAt: string;
}

const time = (value: unknown) => formatTime(value as string);

const FIELDS: Record<string, { label: string; show: (value: unknown) => string }> = {
  customer: { label: 'Customer', show: String },
  employee: { label: 'Employee', show: String },
  contractor: { label: 'Contractor', show: String },
  crew: { label: 'Also on the job', show: String },
  status: { label: 'Status', show: (value) => statusNames[value as JobStatus] ?? String(value) },
  scheduledStart: { label: 'Start', show: time },
  scheduledEnd: { label: 'End', show: time },
  title: { label: 'Title', show: (value) => `"${value}"` },
  place: { label: 'Place', show: String },
  serviceAddress: { label: 'Address', show: String },
  amountCents: { label: 'Price', show: (value) => formatMoney(value as number) },
  repeat: { label: 'Repeats', show: (value) => repeatText(value as Repeat).toLowerCase() },
};

const EMAILS: Record<string, string> = {
  booked: 'Emailed the customer the visit time',
  moved: 'Emailed the customer the new visit time',
  cancelled: 'Emailed the customer that the visit is cancelled',
  report: 'Emailed the customer the job report',
  on_the_way: 'Emailed the customer "on my way"',
};

/** What happened, one line for each thing. */
export function historyLines({ action, changes }: Pick<HistoryEntry, 'action' | 'changes'>): string[] {
  const first = changes[0];
  if (action === 'created') return [first?.field === 'quote' ? `Created the job from quote #${first.to}` : 'Created the job'];
  if (action === 'repeated') return ['Created as the next visit of a repeating job'];
  if (action === 'emailed') return [EMAILS[String(first?.to)] ?? 'Emailed the customer'];
  return changes.map(({ field, from, to }) => {
    if (field === 'description') return 'Description changed';
    if (field === 'callbackOf') return to === null ? `No longer a callback (was for "${from}")` : `Marked as a callback for "${to}"`;
    const known = FIELDS[field];
    if (!known) return 'Changed something else';
    const { label, show } = known;
    if (from === null) return `${label} set to ${show(to)}`;
    if (to === null) return `${label} removed (was ${show(from)})`;
    return `${label} changed from ${show(from)} to ${show(to)}`;
  });
}
