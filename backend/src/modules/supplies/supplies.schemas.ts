import { z } from 'zod';
import { booleanQuery, paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, timeZoneQuery } from '../../lib/validation.ts';

const id = z.uuid('Invalid id');
const name = z.string().trim().min(1, 'Required').max(200);
const quantity = z.number().int().min(1).max(9999);
const day = z.iso.date('Must be a date such as 2027-01-31').optional();

export const jobParams = z.strictObject({ jobId: id });
export const supplyParams = z.strictObject({ jobId: id, supplyId: id });
export const listOnJobSchema = z.strictObject(paginationShape);
export const createSupplySchema = z.strictObject({ name, quantity: quantity.default(1) });
export const updateSupplySchema = z
  .strictObject({ name: name.optional(), quantity: quantity.optional() })
  .refine(nonEmpty, 'At least one field is required');

/** Days are included, and begin in the time zone. Without any of them, every open job counts. */
export const listSuppliesSchema = z
  .strictObject({
    ...paginationShape,
    from: day,
    to: day,
    /** Only jobs without a date, or only jobs with one. */
    hasDate: booleanQuery.optional(),
    timeZone: timeZoneQuery,
  })
  .refine(({ from, to }) => !from || !to || from <= to, { error: 'to must not be before from', path: ['to'] });

/** Ticks or unticks several at once: the same part can be for more than one job. */
export const gotSchema = z.strictObject({ ids: z.array(id).min(1).max(500), isGot: z.boolean() });

export type ListOnJobInput = z.output<typeof listOnJobSchema>;
export type ListSuppliesInput = z.output<typeof listSuppliesSchema>;
export type CreateSupplyInput = z.output<typeof createSupplySchema>;
export type UpdateSupplyInput = z.output<typeof updateSupplySchema>;
