import type { CompanyDetails } from './api';
import { dayFromNow, readCharges, type InvoiceItem, type Line } from './invoices';

export const QUOTE_STATUSES = ['draft', 'sent', 'expired', 'accepted', 'declined'] as const;
/** What a person sees. "expired" is a sent quote whose last day has passed. */
export type ShownQuoteStatus = (typeof QUOTE_STATUSES)[number];

export const quoteStatusNames: Record<ShownQuoteStatus, string> = {
  draft: 'Draft',
  sent: 'Waiting',
  expired: 'Expired',
  accepted: 'Accepted',
  declined: 'Declined',
};

/** A quote in a list. Dates without a time look like 2027-01-31. */
export interface Quote {
  id: string;
  number: number;
  /** Becomes the title of the job. */
  title: string;
  status: Exclude<ShownQuoteStatus, 'expired'>;
  /** Goes up with every edit. An answer names the one that was seen. */
  revision: number;
  customerId: string;
  customerName: string;
  customerAddress: string | null;
  placeId: string | null;
  placeLabel: string | null;
  /** Where the work is, when that is not the customer's own address. */
  workAddress: string | null;
  /** This and where it was emailed are only there for owners and admins. */
  customerEmail?: string | null;
  emailedAt?: string | null;
  emailedTo?: string | null;
  /** When they were last asked for an answer. */
  remindedAt?: string | null;
  jobId: string | null;
  jobTitle: string | null;
  issuedOn: string;
  expiresOn: string;
  message: string | null;
  taxMillipercent: number;
  subtotalCents: number;
  /** Set when the discount is a percentage. */
  discountMillipercent: number | null;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  depositCents: number | null;
  answeredAt: string | null;
  /** The company answers for customers who said so in person. */
  answeredBy: 'customer' | 'company' | null;
}

export interface FullQuote extends Quote {
  company: CompanyDetails;
  items: InvoiceItem[];
}

/** What it takes to show a quote, which is also what a private link gets. */
export type QuoteDocument = Omit<FullQuote, 'id' | 'customerId' | 'placeId' | 'placeLabel' | 'jobId' | 'jobTitle' | 'answeredBy'>;

/** Dates in this form sort as text. */
export const shownQuoteStatus = (
  { status, expiresOn }: Pick<Quote, 'status' | 'expiresOn'>,
  today = dayFromNow(),
): ShownQuoteStatus => (status === 'sent' && expiresOn < today ? 'expired' : status);

/** Turns the form into an API request, or into messages by field, named as the API names them. */
export function readQuoteForm(
  submitted: Record<string, string>,
  lines: readonly Line[],
): { body: Record<string, unknown> } | { errors: Record<string, string> } {
  const read = (name: string) => (submitted[name] ?? '').trim();
  const errors: Record<string, string> = {};
  const customerId = read('customerId');
  const title = read('title');
  const issuedOn = read('issuedOn');
  const expiresOn = read('expiresOn');
  if (!customerId) errors.customerId = 'Choose a customer';
  if (!title) errors.title = 'Enter a title';
  if (!issuedOn) errors.issuedOn = 'Enter a date';
  if (!expiresOn) errors.expiresOn = 'Enter a date';
  else if (issuedOn && expiresOn < issuedOn) errors.expiresOn = 'This is before the quote date';
  const charges = readCharges(submitted, lines, errors);
  if (Object.keys(errors).length > 0) return { errors };
  return { body: { customerId, placeId: read('placeId') || null, title, issuedOn, expiresOn, ...charges } };
}

export interface QuoteFilters {
  search: string;
  status: ShownQuoteStatus | '';
  page: number;
}

/** Reads the filters from a page address, ignoring anything that makes no sense. */
export function readQuoteFilters(params: { get(name: string): string | null }): QuoteFilters {
  const page = params.get('page') ?? '';
  const status = params.get('status') as ShownQuoteStatus | null;
  return {
    search: (params.get('search') ?? '').trim().slice(0, 200),
    status: status && QUOTE_STATUSES.includes(status) ? status : '',
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

function quoteParams({ search, status, page }: QuoteFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (status) params.set('status', status);
  if (page > 1) params.set('page', String(page));
  return params;
}

const withQuery = (params: URLSearchParams) => (params.size > 0 ? `/quotes?${params}` : '/quotes');

/** The address of the list page with these filters. */
export const quotesHref = (filters: Partial<QuoteFilters>) =>
  withQuery(quoteParams({ search: '', status: '', page: 1, ...filters }));

/** The same for the API, which needs the time zone to know what has expired. */
export function quotesPath(filters: QuoteFilters, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  const params = quoteParams(filters);
  if (filters.status === 'expired' && timeZone) params.set('timeZone', timeZone);
  return withQuery(params);
}
