import type { CompanyDetails } from './api';
import { parsePrice, priceText } from './job-form';
import type { Job } from './jobs';

export const INVOICE_STATUSES = ['draft', 'sent', 'overdue', 'paid', 'void'] as const;
/** What a person sees. "overdue" is a sent invoice whose due date has passed. */
export type ShownStatus = (typeof INVOICE_STATUSES)[number];

export const invoiceStatusNames: Record<ShownStatus, string> = {
  draft: 'Draft',
  sent: 'Unpaid',
  overdue: 'Past due',
  paid: 'Paid',
  void: 'Void',
};

export interface InvoiceItem {
  description: string;
  quantity: number;
  unitPriceCents: number;
  taxable: boolean;
  amountCents: number;
}

export const paymentMethodNames = {
  cash: 'Cash',
  check: 'Check',
  card: 'Card',
  bank_transfer: 'Bank transfer',
  other: 'Other',
};

export interface Payment {
  id: string;
  amountCents: number;
  receivedOn: string;
  /** Null if it was recorded before methods existed. */
  method: keyof typeof paymentMethodNames | null;
  /** A check or receipt number. */
  reference: string | null;
}

/** How it was paid, such as "Check 1042". Empty if nobody recorded it. */
export const paymentText = ({ method, reference }: Pick<Payment, 'method' | 'reference'>) =>
  [method && paymentMethodNames[method], reference].filter(Boolean).join(' ');

/** An invoice in a list. Dates without a time look like 2027-01-31. */
export interface Invoice {
  id: string;
  number: number;
  status: Exclude<ShownStatus, 'overdue'>;
  customerId: string;
  customerName: string;
  customerAddress: string | null;
  /** Where its job was, when that is not the customer's own address. */
  workAddress: string | null;
  /** This and where it was emailed are only there for owners and admins. */
  customerEmail?: string | null;
  emailedAt?: string | null;
  emailedTo?: string | null;
  /** When they were last reminded to pay. */
  remindedAt?: string | null;
  jobId: string | null;
  jobTitle: string | null;
  issuedOn: string;
  dueOn: string;
  message: string | null;
  /** Thousandths of a percent: 8875 is 8.875%. */
  taxMillipercent: number;
  subtotalCents: number;
  /** Set when the discount is a percentage. */
  discountMillipercent: number | null;
  /** What the discount takes off, before tax. */
  discountCents: number;
  taxCents: number;
  totalCents: number;
  /** The sum of its payments so far. */
  paidCents: number;
  /** Asked for before the work starts. */
  depositCents: number | null;
  sentAt: string | null;
  paidAt: string | null;
  voidedAt: string | null;
}

export interface FullInvoice extends Invoice {
  company: CompanyDetails;
  items: InvoiceItem[];
  payments: Payment[];
}

/** What it takes to show an invoice, which is also what a private link gets. */
export type InvoiceDocument = Omit<FullInvoice, 'id' | 'customerId' | 'jobId' | 'sentAt' | 'paidAt' | 'voidedAt' | 'payments'> & {
  payments: Omit<Payment, 'id'>[];
  voidedAt?: string | null;
};

const two = (n: number) => String(n).padStart(2, '0');

/** The day on this device, some days from now, such as 2027-01-31. */
export function dayFromNow(days = 0, now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Dates in this form sort as text. */
export const shownStatus = ({ status, dueOn }: Pick<Invoice, 'status' | 'dueOn'>, today = dayFromNow()): ShownStatus =>
  status === 'sent' && dueOn < today ? 'overdue' : status;

const dateOnly = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** Never shifted by the time zone, because these dates have no time. */
export const formatDate = (date: string) => dateOnly.format(new Date(`${date}T00:00:00Z`));

export const taxText = (millipercent: number) => String(millipercent / 1000);

export function parseTax(text: string): number | null {
  const typed = text.trim().replace(/\s*%$/, '');
  if (typed === '') return 0;
  if (!/^(\d{1,3}(\.\d{0,3})?|\.\d{1,3})$/.test(typed)) return null;
  const millipercent = Math.round(Number(typed) * 1000);
  return millipercent <= 100_000 ? millipercent : null;
}

export function parseQuantity(text: string): number | null {
  const typed = text.trim();
  if (!/^(\d{1,4}(\.\d{0,2})?|\.\d{1,2})$/.test(typed)) return null;
  return Number(typed) || null;
}

// The API does the same sums, and its answer is the one that counts.
const divide = (n: number, by: number) => Math.floor((n + by / 2) / by);
const lineCents = (quantity: number, unitPriceCents: number) => divide(Math.round(quantity * 100) * unitPriceCents, 100);

/** `part / whole` of an amount. The product can be too large for a plain number. */
const shareOf = (cents: number, part: number, whole: number) =>
  whole === 0 ? 0 : Number((2n * BigInt(cents) * BigInt(part) + BigInt(whole)) / (2n * BigInt(whole)));

/** A discount on the whole invoice or quote, as typed. */
export interface TypedDiscount {
  kind: 'percent' | 'amount';
  text: string;
}

export function startDiscount(from?: Pick<Invoice, 'discountMillipercent' | 'discountCents'>): TypedDiscount {
  if (from?.discountMillipercent) return { kind: 'percent', text: taxText(from.discountMillipercent) };
  return from?.discountCents ? { kind: 'amount', text: priceText(from.discountCents) } : { kind: 'percent', text: '' };
}

/** The discount as the API takes it. Zero cents means none. */
export function parseDiscount({ kind, text }: TypedDiscount): { discountMillipercent: number } | { discountCents: number } | { error: string } {
  if (kind === 'percent') {
    const millipercent = parseTax(text);
    if (millipercent === null) return { error: 'Enter a percentage like 10' };
    return millipercent === 0 ? { discountCents: 0 } : { discountMillipercent: millipercent };
  }
  const price = parsePrice(text);
  return 'error' in price ? price : { discountCents: price.cents ?? 0 };
}

/** One line of the form, as typed. */
export interface Line {
  key: number;
  description: string;
  quantity: string;
  unitPrice: string;
  taxable: boolean;
}

/** Null while the line is not finished. */
export function lineTotal(line: Line): number | null {
  const quantity = parseQuantity(line.quantity);
  const price = parsePrice(line.unitPrice);
  return quantity === null || 'error' in price || price.cents === null ? null : lineCents(quantity, price.cents);
}

/** The totals while typing. Unfinished lines, and a discount that makes no sense, count as nothing. */
export function previewTotals(lines: readonly Line[], tax: string, discount: TypedDiscount) {
  const sum = (some: readonly Line[]) => some.reduce((total, line) => total + (lineTotal(line) ?? 0), 0);
  const subtotalCents = sum(lines);
  const read = parseDiscount(discount);
  const typed =
    'error' in read ? 0 : 'discountCents' in read ? read.discountCents : divide(subtotalCents * read.discountMillipercent, 100_000);
  const discountCents = typed > subtotalCents ? 0 : typed;
  // The discount is spread evenly, so the taxed lines lose their share of it.
  const taxable = sum(lines.filter((line) => line.taxable));
  const taxCents = divide((taxable - shareOf(discountCents, taxable, subtotalCents)) * (parseTax(tax) ?? 0), 100_000);
  return { subtotalCents, discountCents, taxCents, totalCents: subtotalCents - discountCents + taxCents };
}

/** The lines a form starts with: those of an invoice or quote, the job's price, or an empty one. */
export function startLines(from?: { items: readonly InvoiceItem[] }, job?: Job): Line[] {
  if (from) {
    return from.items.map((item, key) => ({
      key,
      description: item.description,
      quantity: String(item.quantity),
      unitPrice: priceText(item.unitPriceCents),
      taxable: item.taxable,
    }));
  }
  return [{ key: 0, description: job?.title ?? '', quantity: '1', unitPrice: priceText(job?.amountCents ?? null), taxable: true }];
}

type Errors = Record<string, string>;

/** Reads what invoices and quotes both have, and adds a message for each problem. */
export function readCharges(submitted: Record<string, string>, lines: readonly Line[], errors: Errors) {
  const taxMillipercent = parseTax(submitted.taxMillipercent ?? '');
  if (taxMillipercent === null) errors.taxMillipercent = 'Enter a percentage like 8.25';

  // The field is named after the kind of discount that was chosen.
  const typed: TypedDiscount =
    submitted.discountCents === undefined
      ? { kind: 'percent', text: submitted.discountMillipercent ?? '' }
      : { kind: 'amount', text: submitted.discountCents };
  const discount = parseDiscount(typed);
  const totals = previewTotals(lines, submitted.taxMillipercent ?? '', typed);
  if ('error' in discount) errors[typed.kind === 'percent' ? 'discountMillipercent' : 'discountCents'] = discount.error;
  else if ('discountCents' in discount && discount.discountCents > totals.subtotalCents) {
    errors.discountCents = 'The discount is more than the subtotal';
  }

  const deposit = parsePrice(submitted.depositCents ?? '');
  if ('error' in deposit) errors.depositCents = deposit.error;
  else if (deposit.cents === 0) errors.depositCents = 'Leave this empty for no deposit';
  else if ((deposit.cents ?? 0) > totals.totalCents) {
    errors.depositCents = 'The deposit is more than the total';
  }

  const items = lines.map((line, i) => {
    const description = line.description.trim();
    const quantity = parseQuantity(line.quantity);
    const price = parsePrice(line.unitPrice);
    if (!description) errors[`items.${i}.description`] = 'Describe this line';
    if (quantity === null) errors[`items.${i}.quantity`] = 'Enter a number like 1 or 2.5';
    if ('error' in price) errors[`items.${i}.unitPriceCents`] = price.error;
    else if (price.cents === null) errors[`items.${i}.unitPriceCents`] = 'Enter a price';
    return { description, quantity, unitPriceCents: 'cents' in price ? price.cents : null, taxable: line.taxable };
  });
  if (items.length === 0) errors.items = 'Add at least one line';

  return {
    taxMillipercent,
    ...('error' in discount ? {} : discount),
    depositCents: 'cents' in deposit ? deposit.cents : null,
    message: (submitted.message ?? '').replaceAll('\r\n', '\n').trim() || null,
    items,
  };
}

/** Turns the form into an API request, or into messages by field, named as the API names them. */
export function readInvoiceForm(
  submitted: Record<string, string>,
  lines: readonly Line[],
): { body: Record<string, unknown> } | { errors: Errors } {
  const read = (name: string) => (submitted[name] ?? '').trim();
  const errors: Errors = {};
  const customerId = read('customerId');
  const issuedOn = read('issuedOn');
  const dueOn = read('dueOn');
  if (!customerId) errors.customerId = 'Choose a customer';
  if (!issuedOn) errors.issuedOn = 'Enter a date';
  if (!dueOn) errors.dueOn = 'Enter a date';
  else if (issuedOn && dueOn < issuedOn) errors.dueOn = 'The due date is before the invoice date';
  const charges = readCharges(submitted, lines, errors);
  if (Object.keys(errors).length > 0) return { errors };
  return { body: { customerId, jobId: read('jobId') || null, issuedOn, dueOn, ...charges } };
}

/** Turns the payment form into an API request, or into messages by field. */
export function readPaymentForm(
  submitted: Record<string, string>,
  owedCents: number,
): { body: Record<string, unknown> } | { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const amount = parsePrice(submitted.amountCents ?? '');
  const amountCents = 'cents' in amount ? amount.cents : null;
  if ('error' in amount) errors.amountCents = amount.error;
  else if (!amountCents) errors.amountCents = 'Enter an amount';
  else if (amountCents > owedCents) errors.amountCents = 'This is more than what is still owed';
  const receivedOn = submitted.receivedOn ?? '';
  if (!receivedOn) errors.receivedOn = 'Enter a date';
  const method = submitted.method ?? '';
  if (!method) errors.method = 'Choose how it was paid';
  const reference = (submitted.reference ?? '').trim() || null;
  return Object.keys(errors).length > 0 ? { errors } : { body: { amountCents, receivedOn, method, reference } };
}

/** Invoices that money was received for this month. A filter, never a status. */
export const PAID_THIS_MONTH = 'paid_this_month';

export interface InvoiceFilters {
  search: string;
  status: ShownStatus | typeof PAID_THIS_MONTH | '';
  page: number;
}

/** Reads the filters from a page address, ignoring anything that makes no sense. */
export function readInvoiceFilters(params: { get(name: string): string | null }): InvoiceFilters {
  const page = params.get('page') ?? '';
  const status = params.get('status') as ShownStatus | typeof PAID_THIS_MONTH | null;
  return {
    search: (params.get('search') ?? '').trim().slice(0, 200),
    status: status && (status === PAID_THIS_MONTH || INVOICE_STATUSES.includes(status)) ? status : '',
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

function invoiceParams({ search, status, page }: InvoiceFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (status) params.set('status', status);
  if (page > 1) params.set('page', String(page));
  return params;
}

const withQuery = (params: URLSearchParams) => (params.size > 0 ? `/invoices?${params}` : '/invoices');

/** The address of the list page with these filters. */
export const invoicesHref = (filters: Partial<InvoiceFilters>) =>
  withQuery(invoiceParams({ search: '', status: '', page: 1, ...filters }));

/** The same for the API, which needs the time zone to know today's date. */
export function invoicesPath(filters: InvoiceFilters, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone): string {
  const params = invoiceParams(filters);
  if ((filters.status === 'overdue' || filters.status === PAID_THIS_MONTH) && timeZone) params.set('timeZone', timeZone);
  return withQuery(params);
}
