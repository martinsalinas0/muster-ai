import { z } from 'zod';
import { paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, optionalText } from '../../lib/validation.ts';
import { MAX_CENTS } from '../invoices/invoices.totals.ts';

const id = z.uuid('Invalid id');
const kind = z.enum(['part', 'contractor', 'other']);
const description = optionalText(200);
const amountCents = z.number().int().min(1, 'Must be more than zero').max(MAX_CENTS);

export const jobParams = z.strictObject({ jobId: id });
export const costParams = z.strictObject({ jobId: id, costId: id });
export const listCostsSchema = z.strictObject(paginationShape);
export const createCostSchema = z.strictObject({ kind, description, amountCents });
export const updateCostSchema = z
  .strictObject({ kind: kind.optional(), description, amountCents: amountCents.optional() })
  .refine(nonEmpty, 'At least one field is required');

export type ListCostsInput = z.output<typeof listCostsSchema>;
export type CreateCostInput = z.output<typeof createCostSchema>;
export type UpdateCostInput = z.output<typeof updateCostSchema>;
