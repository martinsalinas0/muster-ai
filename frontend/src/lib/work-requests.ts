import type { Job } from './jobs';
import { addressOf, type Person } from './people';

export const REQUEST_STATUSES = ['new', 'accepted', 'declined'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const requestStatusNames: Record<RequestStatus, string> = { new: 'New', accepted: 'Accepted', declined: 'Declined' };

/** What a customer sees of a request they sent. */
export interface OwnRequest {
  id: string;
  description: string;
  preferredTime: string | null;
  /** What the place they picked is called. */
  placeLabel: string | null;
  status: RequestStatus;
  createdAt: string;
}

/** A request as owners and admins see it: the name and details are what the person typed. */
export interface WorkRequest extends OwnRequest {
  name: string;
  firstName: string | null;
  lastName: string | null;
  businessName: string | null;
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  placeId: string | null;
  /** Empty until the company says who it is from. */
  customerId: string | null;
  customerName: string | null;
  /** Sent from a customer's login, so the customer cannot be changed. */
  fromCustomer: boolean;
  jobId: string | null;
  jobTitle: string | null;
  quoteId: string | null;
  quoteNumber: number | null;
}

export interface FullRequest extends WorkRequest {
  /** Customers with the same email or phone, while it has no customer. */
  matches: Person[];
}

export interface RequestLink {
  isOn: boolean;
  /** Empty until it is first turned on. */
  url: string | null;
}

/** Whose public form it is. */
export interface RequestForm {
  name: string;
  phone: string | null;
  logo: string | null;
}

export interface RequestFilters {
  status: RequestStatus | '';
  page: number;
}

/** Reads the filters from a page address, ignoring anything that makes no sense. */
export function readRequestFilters(params: { get(name: string): string | null }): RequestFilters {
  const page = params.get('page') ?? '';
  const status = params.get('status') as RequestStatus | null;
  return {
    status: status && REQUEST_STATUSES.includes(status) ? status : '',
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

const query = ({ status = '', page = 1 }: Partial<RequestFilters>) => {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (page > 1) params.set('page', String(page));
  return params.size > 0 ? `?${params}` : '';
};

/** The address of the list page with these filters, and of the same list in the API. */
export const requestsHref = (filters: Partial<RequestFilters>) => `/requests${query(filters)}`;
export const requestsPath = (filters: RequestFilters) => `/work-requests${query(filters)}`;

const FIELDS = [
  'firstName',
  'lastName',
  'businessName',
  'phone',
  'email',
  'addressLine1',
  'addressLine2',
  'city',
  'state',
  'postalCode',
  'description',
  'preferredTime',
  'website',
] as const;

const tidy = (text: string | undefined) => (text ?? '').replaceAll('\r\n', '\n').trim();

/** Turns the public form into an API request, or into messages by field. */
export function readPublicRequest(
  submitted: Record<string, string>,
): { body: Record<string, string> } | { errors: Record<string, string> } {
  const body = Object.fromEntries(FIELDS.map((name) => [name, tidy(submitted[name])]));
  const errors: Record<string, string> = {};
  if (!body.businessName) {
    if (!body.firstName) errors.firstName = 'Enter your first name';
    if (!body.lastName) errors.lastName = 'Enter your last name';
  }
  if (!body.phone && !body.email) errors.phone = 'Enter a phone number or an email';
  if (!body.addressLine1) errors.addressLine1 = 'Enter the address of the work';
  if (!body.description) errors.description = 'Say what you need';
  return Object.keys(errors).length > 0 ? { errors } : { body };
}

/** Stands for work that is not at any of their places. */
export const ELSEWHERE = 'elsewhere';

/** The same for customers who are logged in. Those with one place are not asked which. */
export function readOwnRequest(submitted: Record<string, string>) {
  const description = tidy(submitted.description);
  const { placeId } = submitted;
  const errors: Record<string, string> = {};
  if (placeId === '') errors.placeId = 'Choose where the work is';
  if (!description) errors.description = 'Say what you need';
  if (Object.keys(errors).length > 0) return { errors };
  const place = placeId && placeId !== ELSEWHERE ? { placeId } : {};
  return { body: { description, preferredTime: tidy(submitted.preferredTime), ...place } };
}

/** The person's own words, with when it suits them. */
const words = ({ description, preferredTime }: OwnRequest) =>
  preferredTime ? `${description}\n\nPreferred time: ${preferredTime}` : description;

/** A short title from the first line of what they asked for. */
function titleFrom(description: string): string {
  const line = description.split('\n')[0]!.trim();
  return line.length <= 60 ? line : `${line.slice(0, 60).replace(/\s+\S*$/, '')}...`;
}

/** What a new job starts with. */
export const jobFrom = (request: WorkRequest): Pick<Job, 'title' | 'description' | 'serviceAddress'> => ({
  title: titleFrom(request.description),
  description: words(request),
  serviceAddress: addressOf({ ...request, id: '' }) || null,
});

/** What a new quote starts with. The first line describes the work, still without a price. */
export const quoteFrom = (request: WorkRequest) => ({
  title: titleFrom(request.description),
  // A line holds up to 500 characters.
  line: request.description.replace(/\s+/g, ' ').slice(0, 500).trim(),
});

/** What a new place starts with: the address a stranger typed. A customer's own is already a place. */
export function newPlaceFrom({ fromCustomer, addressLine1, addressLine2, city, state, postalCode }: WorkRequest) {
  return fromCustomer ? undefined : { addressLine1, addressLine2, city, state, postalCode };
}

/** Who the job or quote is for, once that is settled. */
export const customerOf = ({ customerId, customerName }: WorkRequest): Person | null =>
  customerId ? { id: customerId, name: customerName ?? 'Unknown' } : null;
