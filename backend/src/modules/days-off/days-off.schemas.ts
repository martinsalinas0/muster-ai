import { z } from 'zod';
import { paginationShape } from '../../lib/pagination.ts';

const reference = z.uuid('Invalid id');
const date = z.iso.date('Must be a date such as 2027-01-31');
const MAX_DAYS = 366;

export const listDaysOffSchema = z.strictObject({
  ...paginationShape,
  /** Only days off with at least one day from the first date to the second, both included. */
  from: date.optional(),
  to: date.optional(),
  employeeId: reference.optional(),
  contractorId: reference.optional(),
});

export const createDaysOffSchema = z
  .strictObject({ employeeId: reference.optional(), contractorId: reference.optional(), startsOn: date, endsOn: date })
  .refine((d) => Boolean(d.employeeId) !== Boolean(d.contractorId), {
    error: 'Give either an employee or a contractor',
    path: ['employeeId'],
  })
  .refine((d) => d.endsOn >= d.startsOn, { error: 'Must not be before the first day', path: ['endsOn'] })
  .refine((d) => (Date.parse(d.endsOn) - Date.parse(d.startsOn)) / 86_400_000 < MAX_DAYS, {
    error: 'Choose at most a year',
    path: ['endsOn'],
  });

export type ListDaysOffInput = z.output<typeof listDaysOffSchema>;
export type CreateDaysOffInput = z.output<typeof createDaysOffSchema>;
