import { z } from 'zod';
import { booleanQuery, paginationShape } from '../../lib/pagination.ts';
import { nonEmpty, optionalText, requiredName } from '../../lib/validation.ts';
import { emailSchema, passwordSchema } from '../auth/auth.schemas.ts';

const fields = {
  name: requiredName,
  // Contact email: required, and unique within the company.
  email: emailSchema,
  phone: optionalText(50),
  trade: optionalText(100),
  notes: optionalText(5000),
};

export const createContractorSchema = z.strictObject({
  ...fields,
  // Optional login for the contractor portal (role contractor).
  account: z.strictObject({ email: emailSchema, password: passwordSchema }).optional(),
});

export const updateContractorSchema = z
  .strictObject({
    ...fields,
    name: requiredName.optional(),
    email: emailSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine(nonEmpty, 'At least one field is required');

export const listContractorsSchema = z.strictObject({
  ...paginationShape,
  search: z.string().trim().min(1).max(200).optional(),
  isActive: booleanQuery.optional(),
});

export type CreateContractorInput = z.output<typeof createContractorSchema>;
export type UpdateContractorInput = z.output<typeof updateContractorSchema>;
export type ListContractorsInput = z.output<typeof listContractorsSchema>;
