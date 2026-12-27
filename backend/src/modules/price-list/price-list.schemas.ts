import { z } from 'zod';
import { booleanQuery, paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, requiredName } from '../../lib/validation.ts';
import { MAX_CENTS } from '../invoices/invoices.totals.ts';

const kind = z.enum(['service', 'part']);
const unitPriceCents = z.number().int().min(0).max(MAX_CENTS);

export const createItemSchema = z.strictObject({
  kind,
  name: requiredName,
  unitPriceCents,
  taxable: z.boolean().default(true),
});

export const updateItemSchema = z
  .strictObject({
    name: requiredName.optional(),
    unitPriceCents: unitPriceCents.optional(),
    taxable: z.boolean().optional(),
    /** False takes it off the list, without deleting it. */
    isActive: z.boolean().optional(),
  })
  .refine(nonEmpty, 'At least one field is required');

export const listItemsSchema = z.strictObject({
  ...paginationShape,
  kind: kind.optional(),
  isActive: booleanQuery.optional(),
  search: z.string().trim().min(1).max(200).optional(),
});

export type PriceKind = z.output<typeof kind>;
export type CreateItemInput = z.output<typeof createItemSchema>;
export type UpdateItemInput = z.output<typeof updateItemSchema>;
export type ListItemsInput = z.output<typeof listItemsSchema>;
