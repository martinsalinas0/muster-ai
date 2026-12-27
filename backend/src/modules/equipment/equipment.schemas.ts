import { z } from 'zod';
import { paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, optionalText, requiredName } from '../../lib/validation.ts';

const id = z.uuid('Invalid id');
const date = z.iso.date('Must be a date such as 2027-01-31').nullable().optional();

const shared = {
  make: optionalText(200),
  model: optionalText(200),
  serialNumber: optionalText(200),
  location: optionalText(200),
  installedOn: date,
  warrantyUntil: date,
};
// For staff. Which place it is at is not something contractors are told.
const internal = { notes: optionalText(5000), placeId: id.nullable().optional() };

/** The customer it belongs to, or a job of that customer, which it is then linked to. */
export const createEquipmentSchema = z
  .strictObject({ customerId: id.optional(), jobId: id.optional(), name: requiredName, ...shared, ...internal })
  .refine((e) => (e.customerId === undefined) !== (e.jobId === undefined), {
    error: 'Give either customerId or jobId',
    path: ['customerId'],
  });

export const updateEquipmentSchema = z
  .strictObject({ name: requiredName.optional(), ...shared, ...internal, isActive: z.boolean().optional() })
  .refine(nonEmpty, 'At least one field is required');

// Contractors work through their jobs, and are never told of the notes.
export const createOnJobSchema = z.strictObject({ jobId: id, name: requiredName, ...shared });
export const updateOnJobSchema = z
  .strictObject({ name: requiredName.optional(), ...shared })
  .refine(nonEmpty, 'At least one field is required');

export const listEquipmentSchema = z.strictObject({
  ...paginationShape,
  customerId: id.optional(),
  jobId: id.optional(),
  placeId: id.optional(),
});

export const jobParams = z.strictObject({ jobId: id });
export const attachSchema = z.strictObject({
  equipmentIds: z
    .array(id)
    .max(50)
    .transform((ids) => [...new Set(ids)]),
});

export type CreateEquipmentInput = z.output<typeof createEquipmentSchema>;
export type UpdateEquipmentInput = z.output<typeof updateEquipmentSchema>;
export type ListEquipmentInput = z.output<typeof listEquipmentSchema>;
