import { z } from 'zod';
import { paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, optionalText, timeZoneQuery } from '../../lib/validation.ts';
import { emailSchema } from '../auth/auth.schemas.ts';
import { MAX_CENTS } from './invoices.totals.ts';

export const INVOICE_STATUSES = ['draft', 'sent', 'paid', 'void'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

const reference = z.uuid('Invalid id');
const date = z.iso.date('Must be a date such as 2027-01-31');

const itemSchema = z.strictObject({
  description: z.string().trim().min(1, 'Required').max(500),
  quantity: z
    .number()
    .positive()
    .max(9999.99)
    .refine((q) => Math.abs(q * 100 - Math.round(q * 100)) < 1e-6, 'At most two decimals'),
  unitPriceCents: z.number().int().min(0).max(MAX_CENTS),
  taxable: z.boolean().default(true),
});

export const items = z.array(itemSchema).min(1, 'Add at least one line').max(100);
/** What invoices and quotes both have. */
export const chargeFields = {
  message: optionalText(2000),
  taxMillipercent: z.number().int().min(0).max(100_000).optional(),
  depositCents: z.number().int().min(1).max(MAX_CENTS).nullable().optional(),
  // One or the other. Zero cents takes the discount off again.
  discountMillipercent: z.number().int().min(1).max(100_000).optional(),
  discountCents: z.number().int().min(0).max(MAX_CENTS).optional(),
};
export const oneDiscount = (input: { discountMillipercent?: number; discountCents?: number }) =>
  input.discountMillipercent === undefined || input.discountCents === undefined;
export const ONE_DISCOUNT = { path: ['discountCents'], message: 'Give a percentage or an amount, not both' };

export const createInvoiceSchema = z.strictObject({
  customerId: reference,
  issuedOn: date,
  dueOn: date,
  items,
  jobId: reference.nullable().optional(),
  ...chargeFields,
}).refine(oneDiscount, ONE_DISCOUNT);

// Dates are compared in the service, against the stored ones.
export const updateInvoiceSchema = z
  .strictObject({
    customerId: reference.optional(),
    issuedOn: date.optional(),
    dueOn: date.optional(),
    items: items.optional(),
    jobId: reference.nullable().optional(),
    ...chargeFields,
  })
  .refine(nonEmpty, 'At least one field is required')
  .refine(oneDiscount, ONE_DISCOUNT);

/** Where to send an invoice. Often, but not always, the customer's contact email. */
export const emailInvoiceSchema = z.strictObject({ email: emailSchema });
/** The time zone decides whether the invoice is past due. */
export const remindSchema = z.strictObject({ email: emailSchema, timeZone: timeZoneQuery });

export const PAYMENT_METHODS = ['cash', 'check', 'card', 'bank_transfer', 'other'] as const;

/** True if the text holds what is most likely a full card number, which must never be stored. */
function hasCardNumber(text: string): boolean {
  return (text.match(/\d(?:[ -]?\d){12,18}/g) ?? []).some((match) => {
    const digits = match.replace(/\D/g, '');
    let sum = 0;
    for (let i = 0; i < digits.length; i++) {
      const digit = Number(digits.at(-1 - i));
      sum += i % 2 === 0 ? digit : digit > 4 ? digit * 2 - 9 : digit * 2;
    }
    return sum % 10 === 0;
  });
}

export const paymentSchema = z.strictObject({
  amountCents: z.number().int().min(1, 'Must be more than zero').max(MAX_CENTS),
  receivedOn: date,
  method: z.enum(PAYMENT_METHODS),
  // A check or receipt number. The customer sees it.
  reference: optionalText(100).refine((text) => !text || !hasCardNumber(text), 'Never enter a card number here'),
});

export const paymentParams = z.strictObject({ id: reference, paymentId: reference });

export const listInvoicesSchema = z.strictObject({
  ...paginationShape,
  search: z.string().trim().min(1).max(200).optional(),
  // "overdue" is a sent invoice whose due date has passed.
  // "paid_this_month" is any invoice that money was received for this month.
  status: z.enum([...INVOICE_STATUSES, 'overdue', 'paid_this_month']).optional(),
  customerId: reference.optional(),
  jobId: reference.optional(),
  timeZone: timeZoneQuery,
});

export type CreateInvoiceInput = z.output<typeof createInvoiceSchema>;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type PaymentInput = z.output<typeof paymentSchema>;
export type UpdateInvoiceInput = z.output<typeof updateInvoiceSchema>;
export type ListInvoicesInput = z.output<typeof listInvoicesSchema>;
