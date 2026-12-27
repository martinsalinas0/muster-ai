import { z } from 'zod';
import { paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, requiredName } from '../../lib/validation.ts';

export const MAX_SAVED_STEPS = 50;

const id = z.uuid('Invalid id');
const step = z.string().trim().min(1, 'Required').max(300);
const items = z.array(step).min(1, 'Add at least one step').max(MAX_SAVED_STEPS);

export const listSchema = z.strictObject(paginationShape);

export const createChecklistSchema = z.strictObject({ name: requiredName, items });
export const updateChecklistSchema = z
  .strictObject({ name: requiredName.optional(), items: items.optional() })
  .refine(nonEmpty, 'At least one field is required');

export const jobParams = z.strictObject({ jobId: id });
export const itemParams = z.strictObject({ jobId: id, itemId: id });

/** One step typed in, or every step of a saved list. */
export const addStepsSchema = z.union([z.strictObject({ text: step }), z.strictObject({ checklistId: id })]);
export const tickSchema = z.strictObject({ isDone: z.boolean() });

export type ListInput = z.output<typeof listSchema>;
export type CreateChecklistInput = z.output<typeof createChecklistSchema>;
export type UpdateChecklistInput = z.output<typeof updateChecklistSchema>;
export type AddStepsInput = z.output<typeof addStepsSchema>;
