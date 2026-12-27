import { z } from 'zod';

const date = z.iso.date('Must be a date such as 2027-01-31');
const MAX_DAYS = 731;

export const exportParams = z.strictObject({ kind: z.enum(['invoices', 'payments', 'invoice-lines', 'customers']) });

/** Both days are included. */
export const rangeSchema = z
  .strictObject({ from: date, to: date })
  .refine(({ from, to }) => to >= from, { error: 'Must not be before the first day', path: ['to'] })
  .refine(({ from, to }) => (Date.parse(to) - Date.parse(from)) / 86_400_000 <= MAX_DAYS, {
    error: 'Choose at most two years',
    path: ['to'],
  });

export const noRangeSchema = z.strictObject({});

export type ExportKind = z.output<typeof exportParams>['kind'];
export type Range = z.output<typeof rangeSchema>;
