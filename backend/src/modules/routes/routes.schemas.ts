import { z } from 'zod';
import { MAX_PAGE_SIZE } from '../../lib/pagination.ts';
import { timeZoneQuery } from '../../lib/validation.ts';

const id = z.uuid('Invalid id');

const shape = {
  day: z.iso.date('Must be a date such as 2027-01-31'),
  /** Decides when the day begins. */
  timeZone: timeZoneQuery,
  /** Whose route. Contractors leave both out and get their own. */
  employeeId: id.optional(),
  contractorId: id.optional(),
};

/** One day never holds more stops than this. */
export const MAX_STOPS = MAX_PAGE_SIZE;

export const getRouteSchema = z.strictObject(shape);
export const saveRouteSchema = z.strictObject({
  ...shape,
  /** The jobs in their new order. An empty list goes back to the order of their times. */
  jobIds: z
    .array(id)
    .max(MAX_STOPS)
    .refine((ids) => new Set(ids).size === ids.length, 'A job can be there only once'),
});

export type GetRouteInput = z.output<typeof getRouteSchema>;
export type SaveRouteInput = z.output<typeof saveRouteSchema>;
