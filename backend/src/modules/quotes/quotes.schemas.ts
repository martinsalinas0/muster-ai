import { z } from 'zod';
import { paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, requiredName, timeZoneQuery } from '../../lib/validation.ts';
import { emailSchema } from '../auth/auth.schemas.ts';
import { ONE_DISCOUNT, chargeFields, items, oneDiscount } from '../invoices/invoices.schemas.ts';

export const QUOTE_STATUSES = ['draft', 'sent', 'accepted', 'declined'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];

const reference = z.uuid('Invalid id');
const date = z.iso.date('Must be a date such as 2027-01-31');

export const createQuoteSchema = z.strictObject({
  customerId: reference,
  /** Where the work would be: one of the customer's places. */
  placeId: reference.nullable().optional(),
  title: requiredName,
  issuedOn: date,
  expiresOn: date,
  items,
  ...chargeFields,
  /** The request this quote answers. */
  workRequestId: reference.optional(),
}).refine(oneDiscount, ONE_DISCOUNT);

// Dates are compared in the service, against the stored ones.
export const updateQuoteSchema = z
  .strictObject({
    customerId: reference.optional(),
    placeId: reference.nullable().optional(),
    title: requiredName.optional(),
    issuedOn: date.optional(),
    expiresOn: date.optional(),
    items: items.optional(),
    ...chargeFields,
  })
  .refine(nonEmpty, 'At least one field is required')
  .refine(oneDiscount, ONE_DISCOUNT);

export const emailQuoteSchema = z.strictObject({ email: emailSchema });
/** The time zone decides whether the quote has expired. */
export const remindSchema = z.strictObject({ email: emailSchema, timeZone: timeZoneQuery.unwrap() });

/** The version of the quote that the person answering has seen. */
export const revisionShape = { revision: z.number().int().min(1) };
export const answerSchema = z.strictObject(revisionShape);

export const listQuotesSchema = z.strictObject({
  ...paginationShape,
  search: z.string().trim().min(1).max(200).optional(),
  // "expired" is a sent quote whose last day has passed.
  status: z.enum([...QUOTE_STATUSES, 'expired']).optional(),
  customerId: reference.optional(),
  jobId: reference.optional(),
  timeZone: timeZoneQuery,
});

export type CreateQuoteInput = z.output<typeof createQuoteSchema>;
export type UpdateQuoteInput = z.output<typeof updateQuoteSchema>;
export type ListQuotesInput = z.output<typeof listQuotesSchema>;
