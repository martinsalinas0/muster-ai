import { z } from 'zod';
import { paginationShape } from '../../lib/pagination.ts';
import { nonEmpty } from '../../lib/validation.ts';

const body = z.string().trim().min(1, 'Required').max(5000);

export const jobParams = z.strictObject({ jobId: z.uuid('Invalid id') });
export const noteParams = z.strictObject({ jobId: z.uuid('Invalid id'), noteId: z.uuid('Invalid id') });

// Notes are internal unless the author explicitly shares them.
export const createNoteSchema = z.strictObject({
  body,
  visibleToCustomer: z.boolean().default(false),
  visibleToContractor: z.boolean().default(false),
});

export const updateNoteSchema = z
  .strictObject({
    body: body.optional(),
    visibleToCustomer: z.boolean().optional(),
    visibleToContractor: z.boolean().optional(),
  })
  .refine(nonEmpty, 'At least one field is required');

export const listNotesSchema = z.strictObject(paginationShape);

export type CreateNoteInput = z.output<typeof createNoteSchema>;
export type UpdateNoteInput = z.output<typeof updateNoteSchema>;
export type ListNotesInput = z.output<typeof listNotesSchema>;
