import { z } from 'zod';
import { booleanQuery, paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, optionalText } from '../../lib/validation.ts';

const id = z.uuid('Invalid id');
const caption = optionalText(300);

export const customerParams = z.strictObject({ customerId: id });
export const customerPhotoParams = z.strictObject({ customerId: id, photoId: id });
export const jobParams = z.strictObject({ jobId: id });
export const jobPhotoParams = z.strictObject({ jobId: id, photoId: id });

export const listPhotosSchema = z.strictObject(paginationShape);
export const noQuerySchema = z.strictObject({});

/** Whoever adds a photo to a job must say who can see it. */
export const addJobPhotoSchema = z.strictObject({ visibleToCustomer: booleanQuery });

export const updateProfilePhotoSchema = z.strictObject({ caption }).refine(nonEmpty, 'At least one field is required');
export const updateJobPhotoSchema = z
  .strictObject({ caption, visibleToCustomer: z.boolean().optional() })
  .refine(nonEmpty, 'At least one field is required');

export const MAX_ATTACHED = 100;
export const photoIdsSchema = z
  .array(id)
  .max(MAX_ATTACHED)
  .transform((ids) => [...new Set(ids)]);
export const attachSchema = z.strictObject({ photoIds: photoIdsSchema });

export type ListPhotosInput = z.output<typeof listPhotosSchema>;
export type UpdatePhotoInput = z.output<typeof updateJobPhotoSchema>;
