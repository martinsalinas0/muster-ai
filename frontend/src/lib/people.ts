import type { User } from './api';
import type { Expiry } from './papers';
import { isManager } from './roles';

/** The three kinds of people, by the address of their pages and their API. */
export type Kind = 'customers' | 'employees' | 'contractors';

/**
 * A customer, employee, or contractor. Which fields exist depends on the kind and,
 * for customers, on what the reader may see: a hidden field is missing, an empty one null.
 */
export interface Person {
  id: string;
  /** What is shown: the first and last name, or for a customer the business name if there is one. */
  name: string;
  firstName?: string | null;
  lastName?: string | null;
  /** Customers and contractors only. */
  businessName?: string | null;
  /** Null when they have no login. */
  userId?: string | null;
  /** How to reach them; for employees, also their login email. */
  email?: string | null;
  phone?: string | null;
  /** Employees only. An admin also handles money and can delete records. */
  role?: 'employee' | 'admin';
  jobTitle?: string | null;
  trade?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  notes?: string | null;
  isActive?: boolean;
  /** Contractors only: when their license or insurance runs out. */
  expiries?: Expiry[];
  createdAt?: string;
}

type TextField = Exclude<keyof Person, 'id' | 'name' | 'userId' | 'role' | 'isActive' | 'expiries' | 'createdAt'>;

interface FieldInfo {
  name: TextField;
  label: string;
  hint?: string;
  maxLength: number;
  type?: 'email' | 'tel';
  required?: boolean;
}

const firstName: FieldInfo = { name: 'firstName', label: 'First name', maxLength: 100 };
const lastName: FieldInfo = { name: 'lastName', label: 'Last name', maxLength: 100 };
export const BUSINESS_HINT = 'Optional. If filled in, this is the name shown, and the first and last name are the person to contact.';
const businessName: FieldInfo = { name: 'businessName', label: 'Business name', maxLength: 200, hint: BUSINESS_HINT };
const phone: FieldInfo = { name: 'phone', label: 'Phone', maxLength: 50, type: 'tel' };
const email: FieldInfo = { name: 'email', label: 'Contact email', maxLength: 254, type: 'email' };
const notes: FieldInfo = { name: 'notes', label: 'Notes', maxLength: 5000 };

interface KindInfo {
  title: string;
  one: string;
  /** The fields an edit may change. An employee's email is their login, so it is not one. */
  fields: FieldInfo[];
  canDeactivate: boolean;
  /** What else deleting one does. */
  deleting: string;
}

export const KINDS: Record<Kind, KindInfo> = {
  customers: {
    title: 'Customers',
    one: 'customer',
    fields: [
      firstName,
      lastName,
      businessName,
      phone,
      email,
      { name: 'addressLine1', label: 'Address', maxLength: 200 },
      { name: 'addressLine2', label: 'Apartment or suite', maxLength: 200 },
      { name: 'city', label: 'City', maxLength: 100 },
      { name: 'state', label: 'State', maxLength: 100 },
      { name: 'postalCode', label: 'ZIP', maxLength: 20 },
      notes,
    ],
    canDeactivate: false,
    deleting: 'Any login, photos, and equipment records they have are deleted too. This cannot be undone.',
  },
  employees: {
    title: 'Employees',
    one: 'employee',
    fields: [
      { ...firstName, required: true },
      { ...lastName, required: true },
      phone,
      { name: 'jobTitle', label: 'Job title', maxLength: 100 },
    ],
    canDeactivate: true,
    deleting:
      'Their login is deleted too, and their jobs become unassigned. To keep them on past jobs, deactivate them instead. This cannot be undone.',
  },
  contractors: {
    title: 'Contractors',
    one: 'contractor',
    fields: [
      { ...firstName, required: true },
      { ...lastName, required: true },
      { ...businessName, hint: 'Optional.' },
      phone,
      { ...email, required: true },
      { name: 'trade', label: 'Trade', maxLength: 100 },
      notes,
    ],
    canDeactivate: true,
    deleting:
      'Any login and paperwork they have are deleted too, and their jobs keep no contractor. To keep them on past jobs, deactivate them instead. Someone you still owe for a job cannot be deleted. This cannot be undone.',
  },
};

export const isKind = (text: string): text is Kind => Object.hasOwn(KINDS, text);

/** Who may add people of any kind. The API enforces the same rules. */
export const canAdd = isManager;

/** Who may edit and delete people of a kind. */
export const canManage = (user: User, kind: Kind) =>
  user.role === 'owner' || (user.role === 'admin' && kind !== 'employees');

/**
 * The name that is not the one shown, or null: a customer's contact person, or a
 * contractor's business.
 */
export function otherName(p: Person): { label: 'Contact' | 'Business'; name: string } | null {
  if (!p.businessName) return null;
  if (p.name !== p.businessName) return { label: 'Business', name: p.businessName };
  const person = [p.firstName, p.lastName].filter(Boolean).join(' ');
  return person ? { label: 'Contact', name: person } : null;
}

/** Tells apart people with the same name. */
export const personDetail = (p: Person) =>
  otherName(p)?.name || p.jobTitle || p.trade || p.phone || p.email || null;

/** A customer's address on one line, or an empty string. */
export function addressOf(p: Person): string {
  const region = [p.state, p.postalCode].filter(Boolean).join(' ');
  return [p.addressLine1, p.addressLine2, p.city, region].filter(Boolean).join(', ');
}

const tidy = (text: string | null | undefined) => (text ?? '').replaceAll('\r\n', '\n').trim();

/**
 * Turns the submitted form into an API request. Blank text clears a field.
 * When editing, the request holds only what changed, and may be empty.
 */
export function readPersonForm(
  kind: Kind,
  submitted: Record<string, string>,
  person?: Person,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const field of KINDS[kind].fields) {
    const value = tidy(submitted[field.name]);
    if (!person || value !== tidy(person[field.name])) body[field.name] = value;
  }
  if (person) return body;
  const login = { email: tidy(submitted['account.email']), password: submitted['account.password'] ?? '' };
  if (kind === 'employees') return { ...body, ...login };
  return submitted.hasLogin === undefined ? body : { ...body, account: login };
}

export interface PersonFilters {
  search: string;
  /** Empty for everyone. */
  isActive: '' | 'true' | 'false';
  page: number;
}

/** Reads the filters from a page address, ignoring anything that makes no sense. */
export function readPersonFilters(kind: Kind, params: { get(name: string): string | null }): PersonFilters {
  const page = params.get('page') ?? '';
  const active = params.get('isActive');
  return {
    search: (params.get('search') ?? '').trim().slice(0, 200),
    isActive: KINDS[kind].canDeactivate && (active === 'true' || active === 'false') ? active : '',
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

/** The filters as a query string, for the page address and for the API. */
export function personQuery({ search, isActive, page }: PersonFilters): string {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (isActive) params.set('isActive', isActive);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query && `?${query}`;
}
