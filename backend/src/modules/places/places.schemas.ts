import { z } from 'zod';
import { paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, optionalText } from '../../lib/validation.ts';

const id = z.uuid('Invalid id');
const addressLine1 = z.string().trim().min(1, 'Required').max(200);

const fields = {
  name: optionalText(200),
  addressLine2: optionalText(200),
  city: optionalText(100),
  state: optionalText(100),
  postalCode: optionalText(20),
  contactName: optionalText(200),
  contactPhone: optionalText(50),
  entryNote: optionalText(1000),
};

export const createPlaceSchema = z.strictObject({ ...fields, addressLine1 });

/** `isActive: false` takes a place off the list. Nothing deletes one. */
export const updatePlaceSchema = z
  .strictObject({ ...fields, addressLine1: addressLine1.optional(), isActive: z.boolean().optional() })
  .refine(nonEmpty, 'At least one field is required');

export const listPlacesSchema = z.strictObject(paginationShape);
export const placesParams = z.object({ customerId: id });
export const placeParams = z.object({ customerId: id, id });

export type CreatePlaceInput = z.output<typeof createPlaceSchema>;
export type UpdatePlaceInput = z.output<typeof updatePlaceSchema>;
export type ListPlacesInput = z.output<typeof listPlacesSchema>;
